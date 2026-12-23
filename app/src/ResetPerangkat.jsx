import { useEffect, useState } from 'react'
import { supabase } from './supabase'

const ago = iso => {
  if (!iso) return '—'
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000))
  return s < 60 ? `${s} dtk lalu` : s < 3600 ? `${Math.round(s / 60)} mnt lalu` : new Date(iso).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' })
}
const KIND = { IP_DUP: 'IP kembar', IP_CHANGED: 'IP berubah', LOGIN_BLOCKED: 'Login ganda ditolak', RESET: 'Reset' }

// Menu staf: lihat status perangkat/IP mahasiswa dan reset untuk pindah perangkat / ganti IP.
export default function ResetPerangkat({ profile }) {
  const [q, setQ] = useState('')
  const [rows, setRows] = useState([])
  const [events, setEvents] = useState([])
  const [cfg, setCfg] = useState(null)
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const isAdmin = profile.role === 'ADMIN'

  const load = async () => {
    const [a, b] = await Promise.all([
      supabase.rpc('device_overview', { p_search: q }),
      supabase.rpc('device_events_recent', { p_limit: 30 }),
    ])
    if (a.error) setErr(a.error.message); else { setRows(a.data || []); setErr('') }
    if (!b.error) setEvents(b.data || [])
  }
  useEffect(() => { const t = setTimeout(load, 300); return () => clearTimeout(t) }, [q])
  useEffect(() => { const t = setInterval(load, 10000); return () => clearInterval(t) }, [q])
  useEffect(() => { supabase.from('device_settings').select('*').eq('id', 1).maybeSingle().then(({ data }) => setCfg(data)) }, [])

  const reset = async r => {
    if (!confirm(`Reset perangkat & IP untuk ${r.full_name} (${r.nim})?\nPerangkat lama akan dihentikan dan mahasiswa dapat login / melanjutkan ujian dari perangkat atau IP baru.`)) return
    const { data, error } = await supabase.rpc('staff_reset_device', { p_student: r.student_id })
    if (error) return setErr(error.message)
    setMsg(`${r.full_name}: perangkat & IP di-reset${data ? ` (${data} ujian aktif dilepas)` : ''}.`); load()
  }
  const saveCfg = async patch => {
    const next = { ...cfg, ...patch }; setCfg(next)
    const { error } = await supabase.from('device_settings').update({ login_lock: next.login_lock, stale_seconds: next.stale_seconds }).eq('id', 1)
    if (error) setErr(error.message)
  }

  return (
    <div>
      <div className="bar"><h2>Reset Perangkat &amp; IP</h2></div>
      <p className="muted">Mahasiswa hanya dapat aktif di satu perangkat, dan ujian terikat ke IP awalnya. Bila mahasiswa harus pindah perangkat atau IP-nya berganti, lakukan reset di sini (atau tombol <b>Reset IP</b> pada pemantauan ujian). Tanpa kata kunci, hanya mahasiswa yang sedang aktif yang ditampilkan.</p>
      {cfg && isAdmin && (
        <div className="card full">
          <h3>Pengaturan (admin)</h3>
          <label className="check"><input type="checkbox" checked={cfg.login_lock} onChange={e => saveCfg({ login_lock: e.target.checked })} />Batasi satu perangkat aktif per akun mahasiswa</label>
          <label>Perangkat dianggap tidak aktif setelah (detik)
            <input type="number" min="60" max="900" value={cfg.stale_seconds} onChange={e => setCfg({ ...cfg, stale_seconds: Number(e.target.value) })} onBlur={() => saveCfg({ stale_seconds: Math.max(60, Math.min(900, Number(cfg.stale_seconds) || 120)) })} /></label>
        </div>)}
      <div className="row" style={{ marginBottom: 12 }}>
        <input placeholder="Cari NIM / nama mahasiswa…" value={q} onChange={e => setQ(e.target.value)} style={{ maxWidth: 320 }} />
      </div>
      {err && <p className="error">{err}</p>}
      {msg && <p className="warn" style={{ background: '#dcfce7', color: '#166534' }}>{msg}</p>}
      <div className="scroll"><table>
        <thead><tr><th>NIM</th><th>Nama</th><th>Login</th><th>Ujian aktif</th><th>IP terikat</th><th>IP terakhir</th><th>Aktif terakhir</th><th /></tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.student_id}>
              <td>{r.nim}</td><td>{r.full_name}</td>
              <td>{r.login_active ? <span className="badge BERLANGSUNG">Aktif</span> : <span className="muted">—</span>}{r.login_ip && <small> {r.login_ip}</small>}<br /><small className="muted">{ago(r.login_seen)}</small></td>
              <td>{r.exam_title ? <>{r.exam_title} <span className={`badge ${r.attempt_status}`}>{r.attempt_status}</span></> : '—'}</td>
              <td>{r.bound_ip || '—'}</td><td>{r.last_ip || '—'}</td><td>{ago(r.last_seen)}</td>
              <td className="actions"><button className="ghost danger" onClick={() => reset(r)}>Reset</button></td>
            </tr>))}
          {!rows.length && <tr><td colSpan={8}>{q ? 'Tidak ada mahasiswa yang cocok.' : 'Tidak ada mahasiswa yang sedang aktif.'}</td></tr>}
        </tbody>
      </table></div>

      <h3 style={{ marginTop: 24 }}>Riwayat terbaru</h3>
      <div className="scroll"><table>
        <thead><tr><th>Waktu</th><th>Kejadian</th><th>NIM</th><th>Nama</th><th>Ujian</th><th>IP</th><th>Keterangan</th></tr></thead>
        <tbody>
          {events.map((e, i) => (
            <tr key={i}><td>{ago(e.created_at)}</td><td><b className={e.kind === 'RESET' ? '' : 'error'}>{KIND[e.kind] || e.kind}</b></td><td>{e.nim}</td><td>{e.full_name}</td><td>{e.exam_title || '—'}</td><td>{e.ip || '—'}</td><td>{e.detail}</td></tr>))}
          {!events.length && <tr><td colSpan={7}>Belum ada kejadian.</td></tr>}
        </tbody>
      </table></div>
    </div>
  )
}
