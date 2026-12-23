// Fungsi murni (tanpa dependensi) untuk membaca & memvalidasi soal hasil impor.
const TYPE_ALIAS = {
  PG: 'PG', PGK: 'PGK', BENAR_SALAH: 'BENAR_SALAH', BS: 'BENAR_SALAH', 'BENAR/SALAH': 'BENAR_SALAH',
  MENJODOHKAN: 'MENJODOHKAN', JODOH: 'MENJODOHKAN', ISIAN: 'ISIAN', ESAI: 'ESAI', URAIAN: 'ESAI',
}
const OPT_KEYS = ['opsi_a', 'opsi_b', 'opsi_c', 'opsi_d', 'opsi_e', 'opsi_f']

// Baris Excel -> bentuk mentah. imgs = { q: gambar soal, A: gambar opsi A, ... } (opsional)
// Sel kolom gambar / gambar_a.. boleh berisi alamat URL (http/https) sebagai pengganti gambar tertanam.
const urlImg = v => /^https?:\/\/\S+$/i.test(String(v ?? '').trim()) ? { url: String(v).trim() } : null
export function rawFromExcelRow(row, imgs = {}) {
  const r = {}
  Object.keys(row).forEach(k => { r[String(k).trim().toLowerCase()] = row[k] })
  const options = OPT_KEYS.map((k, i) => {
    const L = 'ABCDEF'[i]
    return { label: L, text: String(r[k] ?? '').trim(), image: imgs[L] || urlImg(r['gambar_' + L.toLowerCase()]) }
  }).filter(o => o.text || o.image)
  return {
    tipe: r.tipe, soal: r.soal, kunci: r.kunci, bobot: r.bobot, kesulitan: r.kesulitan, pembahasan: r.pembahasan,
    image: imgs.q || urlImg(r.gambar), options,
  }
}

// Teks Word -> daftar bentuk mentah.
// Gambar ditandai ⟦IMG:n⟧ (disisipkan importer). Gambar milik elemen terakhir yang ditulis:
// SOAL -> gambar soal, opsi A-F -> gambar opsi, PEMBAHASAN -> diabaikan.
// Blok soal dipisah baris '---' atau otomatis saat muncul TIPE: baru.
const IMG_RE = /⟦IMG:(\d+)⟧/g
const KEY_RE = /^\s*(TIPE|SOAL|KUNCI|BOBOT|KESULITAN|PEMBAHASAN|PASANGAN)\s*:\s*(.*)$/i
export function parseWordText(text) {
  const out = []
  let raw = null, cur = null
  const flush = () => { if (raw && raw.tipe !== undefined) out.push(raw); raw = null; cur = null }
  const begin = () => { raw = { options: [], qimgs: [], warnings: [] }; cur = null }
  for (const orig of String(text).replace(/\r/g, '').split('\n')) {
    const toks = [...orig.matchAll(IMG_RE)].map(m => Number(m[1]))
    const line = orig.replace(IMG_RE, '')
    if (!toks.length && /^\s*-{3,}\s*$/.test(line)) { flush(); continue }
    const m = line.match(KEY_RE)
    if (m) {
      const key = m[1].toUpperCase(), val = m[2].trim()
      if (key === 'TIPE' && raw && raw.tipe !== undefined) flush()
      if (!raw) begin()
      if (key === 'PASANGAN') { raw.options.push({ label: String(raw.options.length + 1), text: val, imgs: [] }); cur = 'OPT' }
      else { raw[key.toLowerCase()] = val; cur = key }
    } else if (raw) {
      const o = line.match(/^\s*([A-Fa-f])[.)]\s+(.*)$/) || (toks.length ? line.match(/^\s*([A-Fa-f])[.)]\s*()$/) : null)
      if (o && cur !== null) { raw.options.push({ label: o[1].toUpperCase(), text: o[2].trim(), imgs: [] }); cur = 'OPT' }
      else if (line.trim() && (cur === 'SOAL' || cur === 'PEMBAHASAN')) raw[cur.toLowerCase()] += '\n' + line.trim()
      else if (line.trim() && cur === 'OPT' && raw.options.length) raw.options[raw.options.length - 1].text += ' ' + line.trim()
    }
    if (toks.length && raw) {
      if (cur === 'SOAL') raw.qimgs.push(...toks)
      else if (cur === 'OPT' && raw.options.length) raw.options[raw.options.length - 1].imgs.push(...toks)
      else raw.warnings.push('Gambar di luar SOAL/opsi diabaikan (letakkan gambar tepat di bawah SOAL atau pada baris opsi)')
    }
  }
  flush()
  return out
}

// Dokumen HTML hasil mammoth (gambar sudah ber-src "cbtimg:n") -> teks baris demi baris dengan penanda gambar.
export function docToText(doc) {
  doc.querySelectorAll('img').forEach(img => {
    const m = /^cbtimg:(\d+)/.exec(img.getAttribute('src') || '')
    img.replaceWith(doc.createTextNode(m ? `⟦IMG:${m[1]}⟧` : ''))
  })
  doc.querySelectorAll('br').forEach(br => br.replaceWith(doc.createTextNode('\n')))
  const sel = 'p,li,h1,h2,h3,h4,h5,h6'
  const lines = []
  doc.querySelectorAll(sel).forEach(el => { if (!el.querySelector(sel)) lines.push(...el.textContent.split('\n')) })
  return lines.join('\n')
}

const num = (v, d) => {
  const s = String(v ?? '').trim().replace(',', '.')
  const n = Number(s)
  return s !== '' && Number.isFinite(n) ? n : d
}

// Bentuk mentah -> { q, errors }
export function normalizeQuestion(raw) {
  const errors = [], warnings = [...(raw.warnings || [])]
  const qtype = TYPE_ALIAS[String(raw.tipe ?? '').trim().toUpperCase().replace(/\s+/g, '_')]
  const body = String(raw.soal ?? '').trim()
  if (!qtype) errors.push('Tipe tidak dikenal')
  if (!body) errors.push('Teks soal kosong')

  let weight = num(raw.bobot, 1); if (weight <= 0) weight = 1
  let difficulty = Math.round(num(raw.kesulitan, 2)); if (![1, 2, 3].includes(difficulty)) difficulty = 2
  const q = { qtype, body, weight, difficulty, scoring_mode: 'PARTIAL', options: [], key: null,
              discussion: String(raw.pembahasan ?? '').trim() || null, image_url: null, imageFile: null }
  const useImg = (im, target, where) => {
    if (!im) return
    if (im.error) return errors.push(`Gambar ${where}: ${im.error}`)
    if (im.url) target.image_url = im.url; else target.imageFile = im
  }
  useImg(raw.image, q, 'soal')
  const kunci = String(raw.kunci ?? '').trim()
  const opts = raw.options || []

  if (qtype === 'PG' || qtype === 'PGK') {
    q.options = opts.map(o => { const x = { label: o.label, body: o.text, pair_text: null, image_url: null, imageFile: null }; useImg(o.image, x, `opsi ${o.label}`); return x })
    q.options.forEach(o => { if (!o.body && !o.image_url && !o.imageFile) errors.push(`Opsi ${o.label} kosong`) })
    const labels = q.options.map(o => o.label)
    if (q.options.length < 2) errors.push('Minimal 2 opsi')
    if (qtype === 'PG') {
      const k = kunci.toUpperCase()
      if (!labels.includes(k)) errors.push('Kunci harus satu huruf yang ada di opsi')
      else q.key = k
    } else {
      const ks = kunci.toUpperCase().split(/[\s,;]+/).filter(Boolean)
      if (!ks.length || ks.some(k => !labels.includes(k))) errors.push('Kunci PGK harus huruf-huruf yang ada di opsi (contoh A,C)')
      else q.key = ks
    }
  } else if (qtype === 'BENAR_SALAH') {
    const k = kunci.toUpperCase()
    if (['BENAR', 'B', 'TRUE', 'T'].includes(k)) q.key = 'BENAR'
    else if (['SALAH', 'S', 'FALSE', 'F'].includes(k)) q.key = 'SALAH'
    else errors.push('Kunci harus BENAR atau SALAH')
  } else if (qtype === 'MENJODOHKAN') {
    const pairs = opts.map(o => o.text.split('|').map(s => s.trim())).filter(p => p.length === 2 && p[0] && p[1])
    if (pairs.length < 2) errors.push('Minimal 2 pasangan "kiri | kanan"')
    q.options = pairs.map((p, i) => ({ label: String(i + 1), body: p[0], pair_text: p[1] }))
    q.key = Object.fromEntries(q.options.map(o => [o.label, o.pair_text]))
  } else if (qtype === 'ISIAN') {
    const ks = kunci.split(';').map(s => s.trim()).filter(Boolean)
    if (!ks.length) errors.push('Kunci isian kosong')
    else q.key = ks
  }
  if ((qtype !== 'PG' && qtype !== 'PGK') && opts.some(o => o.image)) warnings.push('Gambar opsi hanya dipakai pada soal PG/PGK; diabaikan')
  return { q, errors, warnings }
}
