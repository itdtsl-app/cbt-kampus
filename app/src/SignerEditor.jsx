import { newSigner } from './reportApi.js'

// Editor daftar penanda tangan: tambah, hapus, urutkan, ubah isi.
// Isian nama/NIP boleh memakai {dosen} {nip_dosen} {pengawas1} {nip_pengawas1} (diisi otomatis dari data ujian).
export default function SignerEditor({ signers, onChange }) {
  const upd = (i, k, v) => onChange(signers.map((s, j) => j === i ? { ...s, [k]: v } : s))
  const move = (i, d) => {
    const j = i + d; if (j < 0 || j >= signers.length) return
    const a = [...signers]; [a[i], a[j]] = [a[j], a[i]]; onChange(a)
  }
  return (
    <div className="stack">
      {signers.map((s, i) => (
        <div className="signer-edit" key={i}>
          <div className="grid2">
            <label>Kalimat di atas jabatan (opsional)<input value={s.top || ''} placeholder="Mengetahui," onChange={e => upd(i, 'top', e.target.value)} /></label>
            <label>Jabatan / peran<input value={s.role || ''} placeholder="Pengawas Ujian" onChange={e => upd(i, 'role', e.target.value)} /></label>
          </div>
          <div className="grid2">
            <label>Nama<input value={s.name || ''} placeholder="Nama lengkap & gelar" onChange={e => upd(i, 'name', e.target.value)} /></label>
            <label>NIP / NIDN<input value={s.id || ''} onChange={e => upd(i, 'id', e.target.value)} /></label>
          </div>
          <div className="row">
            <button type="button" className="ghost" onClick={() => move(i, -1)} disabled={i === 0}>↑ Naik</button>
            <button type="button" className="ghost" onClick={() => move(i, 1)} disabled={i === signers.length - 1}>↓ Turun</button>
            <button type="button" className="ghost danger" onClick={() => onChange(signers.filter((_, j) => j !== i))}>Hapus</button>
          </div>
        </div>
      ))}
      <div><button type="button" className="ghost" onClick={() => onChange([...signers, newSigner()])}>+ Tambah penanda tangan</button></div>
      <small className="muted" style={{ margin: 0 }}>Isian khusus: <code>{'{dosen}'}</code> <code>{'{nip_dosen}'}</code> (pembuat ujian), <code>{'{pengawas1}'}</code> <code>{'{nip_pengawas1}'}</code>, <code>{'{pengawas2}'}</code>… akan terisi otomatis saat dicetak.</small>
    </div>
  )
}
