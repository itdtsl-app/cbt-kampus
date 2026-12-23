// Kop surat: logo kiri/kanan + beberapa baris teks + garis ganda. Dipakai di pratinjau & cetak.
export default function Letterhead({ lh }) {
  const lines = (lh.lines || []).filter(l => l.text?.trim())
  return (
    <header className={`kop ${lh.rule ? 'rule' : ''}`}>
      <div className="kop-logo">{lh.logoLeft && <img src={lh.logoLeft} alt="" />}</div>
      <div className="kop-text">
        {lines.map((l, i) => <div key={i} style={{ fontSize: `${l.size || 11}pt`, fontWeight: l.bold ? 700 : 400 }}>{l.text}</div>)}
      </div>
      <div className="kop-logo">{lh.logoRight && <img src={lh.logoRight} alt="" />}</div>
    </header>
  )
}
