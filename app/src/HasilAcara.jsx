import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from './supabase'
import HasilAcaraDoc from './HasilAcaraDoc.jsx'
import SignerEditor from './SignerEditor.jsx'
import ReportSettings from './ReportSettings.jsx'
import { loadSettings, loadReport, saveReport, fetchAll, fillSigner, toDateInput, HASIL_SIGNERS } from './reportApi.js'

// Berita Acara Hasil Ujian: ringkasan nilai + daftar nilai peserta, dengan kop & tanda tangan yang dapat diatur.
export default function HasilAcara({ exam, profile, onBack }) {
  const [ready, setReady] = useState(false)
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [settings, setSettings] = useState(null)
  const [saved, setSaved] = useState(null)
  const [h, setH] = useState(null)
  const [raw, setRaw] = useState([])
  const [meta, setMeta] = useState({ course: '', dosen: null })
  const [preview, setPreview] = useState(false)
  const [cfg, setCfg] = useState(false)
  const isAdmin = profile.role === 'ADMIN'

  useEffect(() => { (async () => {
    try {
      const [st, sv] = await Promise.all([loadSettings(), loadReport(exam.id)])
      setSettings(st); setSaved(sv || {})
      const [{ data: course }, { data: dosen }, { data: ec }, rpc, parts] = await Promise.all([
        supabase.from('courses').select('code, name').eq('id', exam.course_id).maybeSingle(),
        supabase.from('profiles').select('full_name, nim_nip').eq('id', exam.creator_id).maybeSingle(),
        supabase.from('exam_classes').select('class_id, classes(name)').eq('exam_id', exam.id),
        supabase.rpc('exam_results', { p_exam: exam.id }),
        fetchAll(() => supabase.from('exam_participants').select('id, student_id').eq('exam_id', exam.id).order('id')),
      ])
      if (rpc.error) throw rpc.error
      setMeta({ course: course ? `${course.name} (${course.code})` : (exam.courses?.name || ''), dosen: dosen ? { name: dosen.full_name, id: dosen.nim_nip || '' } : null })

      // Kelas tiap peserta
      const classIds = (ec || []).map(x => x.class_id)
      const className = Object.fromEntries((ec || []).map(x => [x.class_id, x.classes?.name || '']))
      const cs = classIds.length ? await fetchAll(() => supabase.from('class_students').select('class_id, student_id').in('class_id', classIds).order('student_id')) : []
      const clsOf = new Map(cs.map(r => [r.student_id, className[r.class_id]]))
      const stu = new Map(parts.map(p => [p.id, p.student_id]))
      setRaw((rpc.data || []).map(r => ({ ...r, sid: stu.get(r.participant_id), cls: clsOf.get(stu.get(r.participant_id)) || '' })))

      setH({
        number: '', kkm: Number(exam.passing_grade ?? 60), letterDate: toDateInput(new Date().toISOString()),
        sort: 'peringkat', showBSK: true, notes: '', signers: null, sigCols: 2,
        ...(sv?.hasil || {}),
      })
      setReady(true)
    } catch (e) { setErr(e.message || String(e)) }
  })() }, [])

  const set = (k, v) => setH(x => ({ ...x, [k]: v }))
  const baseSigners = useMemo(() => {
    const own = (settings?.signers || []).filter(s => !/\{(nip_)?pengawas/.test(`${s.name}${s.id}${s.role}`))
    return own.length ? own : HASIL_SIGNERS
  }, [settings])
  const signersRaw = h?.signers || baseSigners
  const signers = useMemo(() => h ? signersRaw.map(s => fillSigner(s, { dosen: meta.dosen, pengawas: [] })) : [], [h, signersRaw, meta.dosen])

  // Hitung peringkat, ketuntasan, ringkasan. Satu baris per mahasiswa (nilai terbaik).
  const { rows, st, notes } = useMemo(() => {
    if (!h) return { rows: [], st: {}, notes: [] }
    const graded = raw.filter(r => r.final_grade !== null && r.final_grade !== undefined)
    const best = new Map()
    for (const r of graded) { const k = r.sid || r.participant_id; const o = best.get(k); if (!o || Number(r.final_grade) > Number(o.final_grade)) best.set(k, r) }
    let list = [...best.values()].map(r => ({ ...r, pass: Number(r.final_grade) >= Number(h.kkm) }))
    list.sort((a, b) => Number(b.final_grade) - Number(a.final_grade) || a.full_name.localeCompare(b.full_name))
    let prev = null, rank = 0
    list.forEach((r, i) => { if (prev === null || Number(r.final_grade) !== prev) rank = i + 1; prev = Number(r.final_grade); r.rank = rank })
    if (h.sort === 'nim') list.sort((a, b) => (a.nim || '').localeCompare(b.nim || '', 'id', { numeric: true }))
    if (h.sort === 'nama') list.sort((a, b) => a.full_name.localeCompare(b.full_name))
    const g = list.map(r => Number(r.final_grade))
    const pass = list.filter(r => r.pass).length
    const stt = {
      total: list.length, avg: g.length ? g.reduce((a, b) => a + b, 0) / g.length : null,
      hi: g.length ? Math.max(...g) : null, lo: g.length ? Math.min(...g) : null,
      pass, fail: list.length - pass, pct: list.length ? Math.round(pass / list.length * 100) : 0,
      max: graded.length ? Number(graded[0].total_max) : null,
    }
    const n = []
    const pending = raw.reduce((t, r) => t + (r.pending_essays || 0), 0)
    if (pending > 0) n.push(`Terdapat ${pending} jawaban esai yang belum dinilai; nilai dapat berubah setelah penilaian selesai.`)
    const unfinished = raw.filter(r => r.final_grade === null || r.final_grade === undefined).length
    if (unfinished > 0) n.push(`${unfinished} peserta belum selesai/belum memiliki nilai dan tidak dicantumkan.`)
    if (raw.length > graded.length || new Set(graded.map(r => r.sid)).size < graded.length) n.push('Peserta dengan lebih dari satu percobaan dicantumkan dengan nilai terbaik.')
    return { rows: list, st: stt, notes: n }
  }, [raw, h])

  const save = async () => {
    setErr(''); setMsg('')
    try { await saveReport(exam.id, { ...(await loadReport(exam.id) || {}), hasil: h }); setMsg('Tersimpan.') } catch (e) { setErr(e.message) }
  }
  const openPreview = async () => { await save(); setPreview(true) }

  if (!ready) return <div><div className="bar"><div><button className="ghost" onClick={onBack}>← Kembali</button><h2>Berita Acara Hasil: {exam.title}</h2></div></div>{err ? <p className="error">{err}</p> : <p className="muted">Memuat data…</p>}</div>

  return (
    <div>
      <div className="bar">
        <div><button className="ghost" onClick={onBack}>← Kembali</button><h2>Berita Acara Hasil: {exam.title}</h2></div>
        <div className="row">
          {isAdmin && <button className="ghost" onClick={() => setCfg(true)}>Atur kop surat & tanda tangan bawaan</button>}
          <button className="ghost" onClick={save}>Simpan</button>
          <button onClick={openPreview}>Pratinjau & Cetak</button>
        </div>
      </div>
      {err && <p className="error">{err}</p>}
      {msg && <p className="warn" style={{ background: '#dcfce7', color: '#166534', margin: '0 0 12px' }}>{msg}</p>}
      <p className="muted">Peserta selesai &amp; bernilai: <b>{st.total}</b> · rata-rata: <b>{st.avg === null ? '—' : st.avg.toFixed(2)}</b> · tuntas: <b>{st.pass}</b> ({st.pct}%). {!isAdmin && 'Kop surat diatur oleh admin.'}</p>
      {notes.map((n, i) => <p key={i} className="warn" style={{ margin: '0 0 8px' }}>{n}</p>)}

      <div className="card full">
        <h3>Pengaturan laporan</h3>
        <div className="grid3">
          <label>Nomor berita acara (opsional)<input value={h.number} onChange={e => set('number', e.target.value)} /></label>
          <label>KKM / nilai tuntas<input type="number" min="0" max="100" value={h.kkm} onChange={e => set('kkm', e.target.value)} /></label>
          <label>Tanggal surat<input type="date" value={h.letterDate} onChange={e => set('letterDate', e.target.value)} /></label>
        </div>
        <div className="grid2">
          <label>Urutan daftar<select value={h.sort} onChange={e => set('sort', e.target.value)}>
            <option value="peringkat">Peringkat (nilai tertinggi)</option><option value="nim">NIM</option><option value="nama">Nama</option></select></label>
          <label className="check" style={{ alignSelf: 'end' }}><input type="checkbox" checked={!!h.showBSK} onChange={e => set('showBSK', e.target.checked)} />Tampilkan kolom Benar / Salah / Kosong</label>
        </div>
        <label>Catatan tambahan (opsional)<textarea rows={3} value={h.notes} onChange={e => set('notes', e.target.value)} /></label>
      </div>

      <div className="card full">
        <h3>Penanda tangan</h3>
        <p className="muted" style={{ margin: 0 }}>{h.signers ? 'Memakai pengaturan khusus untuk laporan ini.' : 'Memakai penanda tangan bawaan (diatur admin; baris pengawas dilewati).'}</p>
        <label>Jumlah kolom tanda tangan per baris
          <select value={h.sigCols} onChange={e => set('sigCols', Number(e.target.value))}>{[1, 2, 3, 4].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
        <SignerEditor signers={signersRaw} onChange={v => set('signers', v)} />
        {h.signers && <div><button type="button" className="ghost" onClick={() => set('signers', null)}>Kembalikan ke penanda tangan bawaan</button></div>}
      </div>

      {cfg && <ReportSettings onClose={() => setCfg(false)} onSaved={s => setSettings(s)} />}
      {preview && createPortal(
        <div className="print-overlay">
          <div className="print-toolbar no-print">
            <div><b>Pratinjau berita acara hasil ujian</b><div className="muted" style={{ margin: 0, fontSize: 12 }}>Di jendela cetak, pilih kertas A4 dan matikan “Header and footer”.</div></div>
            <div className="row"><button onClick={() => window.print()}>Cetak / Simpan PDF</button><button className="ghost" onClick={() => setPreview(false)}>Tutup</button></div>
          </div>
          <HasilAcaraDoc lh={settings.letterhead} exam={exam} courseLabel={meta.course} h={h} rows={rows} st={st} signers={signers} city={settings.city} notes={notes} />
        </div>, document.body)}
    </div>
  )
}
