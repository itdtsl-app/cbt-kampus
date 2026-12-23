// Skenario uji beban k6: N peserta mengerjakan ujian dari login sampai dikumpulkan.
// Dijalankan oleh scripts/loadtest-exam.sh (jangan dijalankan manual tanpa variabel env).
//
// Alur tiap peserta (meniru aplikasi sebenarnya):
//   login -> list_my_exams -> start_exam -> record_client_ip
//   -> [selama DUR detik: save_answer tiap ~EVERY detik, heartbeat tiap 15 detik]
//   -> submit_exam
import http from 'k6/http'
import { check, sleep } from 'k6'
import { Counter, Trend } from 'k6/metrics'

const BASE = __ENV.BASE                       // mis. http://127.0.0.1:8000 (Kong)
const ANON = __ENV.ANON
const EXAM = __ENV.EXAM
const EXAM_TOKEN = __ENV.EXAM_TOKEN || ''
const PASS = __ENV.PASS
const HDR = __ENV.HDR || 'X-Client-IP'        // header IP klien (sama dengan yang dipasang Nginx)
const N = parseInt(__ENV.N || '200', 10)
const RAMP = parseInt(__ENV.RAMP || '60', 10) // login tersebar merata selama RAMP detik
const DUR = parseInt(__ENV.DUR || '300', 10)  // lama mengerjakan (detik)
const EVERY = parseInt(__ENV.EVERY || '20', 10) // rata-rata jeda antar jawaban (detik)

const T = {
  login: new Trend('t_login', true),
  list: new Trend('t_list_exams', true),
  start: new Trend('t_start_exam', true),
  rec: new Trend('t_record_ip', true),
  save: new Trend('t_save_answer', true),
  hb: new Trend('t_heartbeat', true),
  submit: new Trend('t_submit', true),
}
const rate429 = new Counter('rate_limited_429')
const saved = new Counter('answers_saved')

export const options = {
  scenarios: {
    exam: { executor: 'per-vu-iterations', vus: N, iterations: 1, maxDuration: `${RAMP + DUR + 300}s` },
  },
  thresholds: {
    t_login: ['p(95)<3000'],
    t_start_exam: ['p(95)<3000'],
    t_save_answer: ['p(95)<1000'],
    t_heartbeat: ['p(95)<1000'],
    t_submit: ['p(95)<5000'],
    rate_limited_429: ['count==0'],
    http_req_failed: ['rate<0.01'],
  },
}

function clientIp(vu) { return `10.99.${Math.floor((vu - 1) / 250)}.${((vu - 1) % 250) + 1}` }

function headers(vu, token) {
  const h = { 'Content-Type': 'application/json', apikey: ANON }
  h[HDR] = clientIp(vu)
  if (token) h.Authorization = `Bearer ${token}`
  return h
}

function rpc(name, body, token, trend) {
  const r = http.post(`${BASE}/rest/v1/rpc/${name}`, JSON.stringify(body), { headers: headers(__VU, token), tags: { name } })
  trend.add(r.timings.duration)
  if (r.status === 429) rate429.add(1)
  return r
}

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)] }

function makeAnswer(q) {
  const labels = (q.options || []).map(o => o.label)
  switch (q.qtype) {
    case 'PG': return pick(labels)
    case 'PGK': { const a = labels.filter(() => Math.random() < 0.5); return a.length ? a : [labels[0]] }
    case 'BENAR_SALAH': return Math.random() < 0.5 ? 'BENAR' : 'SALAH'
    case 'MENJODOHKAN': { const o = {}; labels.forEach(l => { o[l] = pick(q.rights || ['x']) }); return o }
    case 'ISIAN': return 'jawaban uji beban'
    default: return 'Ini adalah jawaban esai untuk uji beban. '.repeat(8)
  }
}

export default function () {
  const vu = __VU
  sleep(((vu - 1) / N) * RAMP)                 // peserta datang bertahap

  const email = `zzlt${String(vu).padStart(4, '0')}@mhs.cbt.local`
  const lr = http.post(`${BASE}/auth/v1/token?grant_type=password`, JSON.stringify({ email, password: PASS }),
    { headers: headers(vu), tags: { name: 'login' } })
  T.login.add(lr.timings.duration)
  if (lr.status === 429) rate429.add(1)
  if (!check(lr, { 'login 200': r => r.status === 200 })) { console.error(`VU ${vu}: login gagal (${lr.status}) ${lr.body}`); return }
  const token = lr.json('access_token')

  rpc('list_my_exams', {}, token, T.list)

  const session = `lt-${vu}-${Date.now()}`
  const sr = rpc('start_exam', { p_exam: EXAM, p_token: EXAM_TOKEN || null, p_session: session }, token, T.start)
  if (!check(sr, { 'start_exam 200': r => r.status === 200 })) { console.error(`VU ${vu}: start_exam gagal (${sr.status}) ${sr.body}`); return }
  const d = sr.json()
  const pid = d.participant.id
  const qs = d.questions || []
  if (!qs.length) { console.error(`VU ${vu}: ujian tidak memiliki soal`); return }
  rpc('record_client_ip', { p_participant: pid }, token, T.rec)

  const end = Date.now() + DUR * 1000
  let nextAnswer = Date.now() + Math.random() * EVERY * 1000
  let nextHb = Date.now() + 15000
  let qi = Math.floor(Math.random() * qs.length)
  while (Date.now() < end) {
    const now = Date.now()
    if (now >= nextAnswer) {
      const q = qs[qi % qs.length]; qi++
      const r = rpc('save_answer', { p_participant: pid, p_question: q.id, p_answer: makeAnswer(q), p_doubt: Math.random() < 0.1, p_session: session }, token, T.save)
      if (check(r, { 'save_answer ok': x => x.status === 200 || x.status === 204 })) saved.add(1)
      else console.error(`VU ${vu}: save_answer gagal (${r.status}) ${r.body}`)
      nextAnswer = now + EVERY * 1000 * (0.7 + Math.random() * 0.6)
    }
    if (now >= nextHb) {
      const h = rpc('heartbeat', { p_participant: pid, p_session: session }, token, T.hb)
      check(h, { 'heartbeat 200': x => x.status === 200 })
      nextHb = now + 15000
    }
    sleep(0.25)
  }

  const sub = rpc('submit_exam', { p_participant: pid, p_auto: false }, token, T.submit)
  check(sub, { 'submit_exam 200': r => r.status === 200 })
}
