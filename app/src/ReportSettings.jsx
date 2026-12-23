import { useEffect, useState } from 'react'
import { loadSettings, saveSettings, fileToLogo } from './reportApi.js'
import SignerEditor from './SignerEditor.jsx'
import Letterhead from './Letterhead.jsx'

// Pengaturan GLOBAL (khusus admin): kop surat, kota, penanda tangan bawaan.
export default function ReportSettings({ onClose, onSaved }) {
  const [s, setS] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { loadSettings().then(setS).catch(e => setErr(e.message)) }, [])
  if (!s) return <div className="modal"><div className="card wide">{err ? <p className="error">{err}</p> : 'Memuat…'}</div></div>

  const lh = s.letterhead
  const setLh = patch => setS({ ...s, letterhead: { ...lh, ...patch } })
  const setLine = (i, patch) => setLh({ lines: lh.lines.map((l, j) => j === i ? { ...l, ...patch } : l) })
  const pickLogo = async (key, file) => {
    setErr('')
    try { if (file) setLh({ [key]: await fileToLogo(file) }) } catch (e) { setErr(e.message) }
  }
  const save = async () => {
    setBusy(true); setErr('')
    try { await saveSettings(s); onSaved?.(s); onClose() } catch (e) { setErr(e.message) }
    setBusy(false)
  }

  return (
    <div className="modal" onClick={onClose}>
      <div className="card wide" onClick={e => e.stopPropagation()}>
        <h3>Kop surat & penanda tangan bawaan</h3>
        <p className="muted" style={{ margin: 0 }}>Berlaku untuk semua berita acara. Penanda tangan dapat dikhususkan lagi per berita acara.</p>

        <b>Pratinjau kop</b>
        <div className="kop-preview"><Letterhead lh={lh} /></div>

        <div className="grid2">
          {[['logoLeft', 'Logo kiri'], ['logoRight', 'Logo kanan (opsional)']].map(([k, label]) => (
            <div className="stack" key={k}>
              <b>{label}</b>
              {lh[k] && <img src={lh[k]} alt="" style={{ maxHeight: 64, maxWidth: 120, objectFit: 'contain' }} />}
              <input type="file" accept="image/*" onChange={e => pickLogo(k, e.target.files?.[0])} />
              {lh[k] && <div><button type="button" className="ghost danger" onClick={() => setLh({ [k]: '' })}>Hapus logo</button></div>}
            </div>
          ))}
        </div>

        <b>Baris teks kop</b>
        {lh.lines.map((l, i) => (
          <div className="kop-line" key={i}>
            <input value={l.text} placeholder="Teks baris kop" onChange={e => setLine(i, { text: e.target.value })} />
            <input type="number" min="8" max="24" value={l.size} title="Ukuran huruf (pt)" onChange={e => setLine(i, { size: Number(e.target.value) })} />
            <label className="check"><input type="checkbox" checked={!!l.bold} onChange={e => setLine(i, { bold: e.target.checked })} />Tebal</label>
            <button type="button" className="ghost danger" onClick={() => setLh({ lines: lh.lines.filter((_, j) => j !== i) })}>Hapus</button>
          </div>
        ))}
        <div><button type="button" className="ghost" onClick={() => setLh({ lines: [...lh.lines, { text: '', size: 11, bold: false }] })}>+ Tambah baris</button></div>
        <label className="check"><input type="checkbox" checked={!!lh.rule} onChange={e => setLh({ rule: e.target.checked })} />Garis ganda di bawah kop</label>

        <label>Kota (untuk “Kota, tanggal” di atas tanda tangan)<input value={s.city} onChange={e => setS({ ...s, city: e.target.value })} placeholder="mis. Yogyakarta" /></label>

        <b>Penanda tangan bawaan</b>
        <SignerEditor signers={s.signers} onChange={v => setS({ ...s, signers: v })} />

        {err && <p className="error">{err}</p>}
        <div className="row end"><button type="button" className="ghost" onClick={onClose}>Batal</button><button onClick={save} disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan'}</button></div>
      </div>
    </div>
  )
}
