import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from './supabase'
import BeritaAcaraDoc from './BeritaAcaraDoc.jsx'
import SignerEditor from './SignerEditor.jsx'
import ReportSettings from './ReportSettings.jsx'
import { loadSettings, loadReport, saveReport, fetchAll, fillSigner, toDateInput, toTimeInput, DEFAULT_SIGNERS } from './reportApi.js'

const todayInput = () => toDateInput(new Date().toISOString())

export default function BeritaAcara({ exam, profile, onBack }) {
  const [ready, setReady] = useState(false)
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [settings, setSettings] = useState(null)
  const [d, setD] = useState(null)
  const [roster, setRoster] = useState([])
  const [vio, setVio] = useState(null)
  const [meta, setMeta] = useState({ course: '', classes: '', dosen: null })
  const [preview, setPreview] = useState(false)
  const [cfg, setCfg] = useState(false)
  const isAdmin = profile.role === 'ADMIN'

  const loadAll = async () => {
    try {
      const [st, saved] = await Promise.all([loadSettings(), loadReport(exam.id)])
      setSettings(st)

      // Kelas & mata kuliah & dosen pembuat ujian
      const [{ data: ec }, { data: course }, { data: dosen }] = await Promise.all([
        supabase.from('exam_classes').select('class_id, classes(name)').eq('exam_id', exam.id),
        supabase.from('courses').select('code, name').eq('id', exam.course_id).maybeSingle(),
        supabase.from('profiles').select('full_name, nim_nip').eq('id', exam.creator_id).maybeSingle(),
      ])
      const classIds = (ec || []).map(x => x.class_id)
      const className = Object.fromEntries((ec || []).map(x => [x.class_id, x.classes?.name || '']))
      setMeta({
        course: course ? `${course.name} (${course.code})` : (exam.courses?.name || ''),
        classes: (ec || []).map(x => x.classes?.name).filter(Boolean).join(', '),
        dosen: dosen ? { name: dosen.full_name, id: dosen.nim_nip || '' } : null,
      })

      // Peserta terdaftar (dari kelas) + yang benar-benar mengerjakan
      const reg = classIds.length ? await fetchAll(() => supabase.from('class_students')
        .select('class_id, student_id, profiles(full_name, nim_nip)').in('class_id', classIds).order('student_id')) : []
      const parts = await fetchAll(() => supabase.from('exam_participants')
        .select('id, student_id, started_at, submitted_at, status, violation_count, attempt_no, profiles(full_name, nim_nip)')
        .eq('exam_id', exam.id).order('started_at', { ascending: false }))
      const byStudent = new Map()
      for (const p of parts) if (!byStudent.has(p.student_id)) byStudent.set(p.student_id, p)   // percobaan terbaru
      const map = new Map()
      for (const r of reg) map.set(r.student_id, { id: r.student_id, nim: r.profiles?.nim_nip || '', name: r.profiles?.full_name || '', cls: className[r.class_id] || '' })
      for (const [sid, p] of byStudent) if (!map.has(sid)) map.set(sid, { id: sid, nim: p.profiles?.nim_nip || '', name: p.profiles?.full_name || '', cls: '' })
      const rows = [...map.values()].map(r => {
        const p = byStudent.get(r.id)
        return { ...r, present: !!p, started: p?.started_at, submitted: p?.submitted_at, status: p?.status, vcount: p?.violation_count || 0 }
      }).sort((a, b) => (a.nim || '').localeCompare(b.nim || '', 'id', { numeric: true }) || a.name.localeCompare(b.name))
      setRoster(rows)

      // Ringkasan pelanggaran
      const vs = await fetchAll(() => supabase.from('violations').select('id, kind, exam_participants!inner(exam_id)').eq('exam_participants.exam_id', exam.id).order('id'))
      const byKind = {}; vs.forEach(v => { byKind[v.kind] = (byKind[v.kind] || 0) + 1 })
      setVio({ total: vs.length, byKind, people: rows.filter(r => r.vcount > 0).length, locked: rows.filter(r => r.status === 'TERKUNCI').length })

      // Isian formulir: bawaan dari data ujian, ditimpa data tersimpan
      const defaults = {
        number: '', date: toDateInput(exam.start_at), start: toTimeInput(exam.start_at), end: toTimeInput(exam.end_at), tz: 'WIB',
        room: '', pengawas: [{ name: profile.role === 'PROKTOR' ? profile.full_name : '', id: profile.role === 'PROKTOR' ? (profile.nim_nip || '') : '' }],
        notes: '', autoViolation: true, showAbsent: true, showAttendance: true, signCol: true,
        signers: null, sigCols: 3, letterDate: todayInput(),
      }
      setD({ ...defaults, ...(saved || {}) })
      setReady(true)
    } catch (e) { setErr(e.message || String(e)) }
  }
  useEffect(() => { loadAll() }, [])

  const set = (k, v) => setD(x => ({ ...x, [k]: v }))
  const signersRaw = d?.signers || settings?.signers || DEFAULT_SIGNERS
  const signers = useMemo(() => d ? signersRaw.map(s => fillSigner(s, { dosen: meta.dosen, pengawas: d.pengawas })) : [], [d, signersRaw, meta.dosen])

  const save = async () => {
    setErr(''); setMsg('')
    try { await saveReport(exam.id, d); setMsg('Berita acara tersimpan.') } catch (e) { setErr(e.message) }
  }
  const openPreview = async () => { await save(); setPreview(true) }

  if (!ready) return <div><div className="bar"><div><button className="ghost" onClick={onBack}>← Kembali</button><h2>Berita Acara: {exam.title}</h2></div></div>{err ? <p className="error">{err}</p> : <p className="muted">Memuat data…</p>}</div>

  const present = roster.filter(r => r.present).length
  const setPeng = (i, k, v) => set('pengawas', d.pengawas.map((p, j) => j === i ? { ...p, [k]: v } : p))
  const chk = (k, label) => <label className="check"><input type="checkbox" checked={!!d[k]} onChange={e => set(k, e.target.checked)} />{label}</label>

  return (
    <div>
      <div className="bar">
        <div><button className="ghost" onClick={onBack}>← Kembali</button><h2>Berita Acara: {exam.title}</h2></div>
        <div className="row">
          {isAdmin && <button className="ghost" onClick={() => setCfg(true)}>Atur kop surat & tanda tangan bawaan</button>}
          <button className="ghost" onClick={save}>Simpan</button>
          <button onClick={openPreview}>Pratinjau & Cetak</button>
        </div>
      </div>
      {err && <p className="error">{err}</p>}
      {msg && <p className="warn" style={{ background: '#dcfce7', color: '#166534', margin: '0 0 12px' }}>{msg}</p>}
      <p className="muted">Terdaftar <b>{roster.length}</b> · hadir <b>{present}</b> · tidak hadir <b>{roster.length - present}</b> (dihitung otomatis dari sistem). {!isAdmin && 'Kop surat diatur oleh admin.'}</p>

      <div className="card full">
        <h3>Data pelaksanaan</h3>
        <div className="grid2">
          <label>Nomor berita acara (opsional)<input value={d.number} onChange={e => set('number', e.target.value)} placeholder="mis. 012/BA-UTS/XII/2026" /></label>
          <label>Ruang / tempat<input value={d.room} onChange={e => set('room', e.target.value)} placeholder="mis. Lab Komputer 2" /></label>
        </div>
        <div className="grid3">
          <label>Tanggal pelaksanaan<input type="date" value={d.date} onChange={e => set('date', e.target.value)} /></label>
          <label>Mulai<input type="time" value={d.start} onChange={e => set('start', e.target.value)} /></label>
          <label>Selesai<input type="time" value={d.end} onChange={e => set('end', e.target.value)} /></label>
        </div>
        <div className="grid2">
          <label>Zona waktu<select value={d.tz} onChange={e => set('tz', e.target.value)}><option>WIB</option><option>WITA</option><option>WIT</option></select></label>
          <label>Tanggal surat (di atas tanda tangan)<input type="date" value={d.letterDate} onChange={e => set('letterDate', e.target.value)} /></label>
        </div>
      </div>

      <div className="card full">
        <h3>Pengawas ujian</h3>
        {d.pengawas.map((p, i) => (
          <div className="grid2" key={i}>
            <label>Nama pengawas {i + 1}<input value={p.name} onChange={e => setPeng(i, 'name', e.target.value)} /></label>
            <label>NIP / NIDN<div className="row"><input style={{ flex: 1 }} value={p.id} onChange={e => setPeng(i, 'id', e.target.value)} />
              {d.pengawas.length > 1 && <button type="button" className="ghost danger" onClick={() => set('pengawas', d.pengawas.filter((_, j) => j !== i))}>Hapus</button>}</div></label>
          </div>
        ))}
        <div><button type="button" className="ghost" onClick={() => set('pengawas', [...d.pengawas, { name: '', id: '' }])}>+ Tambah pengawas</button></div>
      </div>

      <div className="card full">
        <h3>Isi berita acara</h3>
        <label>Catatan kejadian selama ujian (opsional, satu baris = satu paragraf)
          <textarea rows={4} value={d.notes} onChange={e => set('notes', e.target.value)} placeholder="Kosongkan jika tidak ada. Contoh: Listrik padam 5 menit pada pukul 09.10, waktu peserta ditambah 5 menit." /></label>
        <div className="stack">
          {chk('autoViolation', 'Sertakan ringkasan pelanggaran dari sistem')}
          {chk('showAbsent', 'Cantumkan daftar peserta yang tidak hadir')}
          {chk('showAttendance', 'Lampirkan daftar hadir peserta (halaman terpisah)')}
          {d.showAttendance && chk('signCol', 'Beri kolom tanda tangan kosong pada daftar hadir')}
        </div>
      </div>

      <div className="card full">
        <h3>Penanda tangan</h3>
        <p className="muted" style={{ margin: 0 }}>{d.signers ? 'Memakai pengaturan khusus untuk berita acara ini.' : 'Memakai penanda tangan bawaan (diatur admin). Ubah di bawah untuk mengkhususkan berita acara ini.'}</p>
        <label>Jumlah kolom tanda tangan per baris
          <select value={d.sigCols} onChange={e => set('sigCols', Number(e.target.value))}>{[1, 2, 3, 4].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
        <SignerEditor signers={signersRaw} onChange={v => set('signers', v)} />
        {d.signers && <div><button type="button" className="ghost" onClick={() => set('signers', null)}>Kembalikan ke penanda tangan bawaan</button></div>}
      </div>

      {cfg && <ReportSettings onClose={() => setCfg(false)} onSaved={s => setSettings(s)} />}
      {preview && createPortal(
        <div className="print-overlay">
          <div className="print-toolbar no-print">
            <div><b>Pratinjau berita acara</b><div className="muted" style={{ margin: 0, fontSize: 12 }}>Di jendela cetak, pilih kertas A4 dan matikan “Header and footer” agar bersih.</div></div>
            <div className="row"><button onClick={() => window.print()}>Cetak / Simpan PDF</button><button className="ghost" onClick={() => setPreview(false)}>Tutup</button></div>
          </div>
          <BeritaAcaraDoc lh={settings.letterhead} exam={exam} courseLabel={meta.course} classesLabel={meta.classes} d={d}
            roster={roster} signers={signers} city={settings.city} vio={vio} />
        </div>, document.body)}
    </div>
  )
}
