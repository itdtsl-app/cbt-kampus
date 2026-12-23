import Letterhead from './Letterhead.jsx'
import { fmtDay } from './reportApi.js'

const KIND = { KUIS: 'KUIS', UTS: 'UJIAN TENGAH SEMESTER', UAS: 'UJIAN AKHIR SEMESTER', TRYOUT: 'TRY OUT' }
const num = (v, dp = 2) => v === null || v === undefined || v === '' ? '—' : Number(v).toFixed(dp)

// Dokumen Berita Acara Hasil Ujian (A4). rows sudah terurut & beranking; st = ringkasan.
export default function HasilAcaraDoc({ lh, exam, courseLabel, h, rows, st, signers, city, notes }) {
  const cols = Math.max(1, Math.min(Number(h.sigCols) || 2, signers.length || 1))
  return (
    <div className="ba-doc">
      <section className="ba-page">
        <Letterhead lh={lh} />
        <h1 className="ba-title">BERITA ACARA HASIL {KIND[exam.kind] || exam.kind}</h1>
        {h.number && <div className="ba-no">Nomor: {h.number}</div>}

        <div className="hs-info">
          <span>UJIAN: <b>{exam.title}</b></span>
          {courseLabel && <span>MATA KULIAH: <b>{courseLabel}</b></span>}
          <span>KKM: <b>{h.kkm}</b></span>
          {st.max !== null && <span>SKOR MAKS: <b>{num(st.max, 0)}</b></span>}
        </div>

        <div className="hs-stats">
          <div><b>{st.total}</b><small>Total peserta selesai</small></div>
          <div><b>{num(st.avg)}</b><small>Rata-rata nilai</small></div>
          <div><b>{num(st.hi)} / {num(st.lo)}</b><small>Nilai tertinggi / terendah</small></div>
          <div><b>{st.pct}%</b><small>Tuntas: {st.pass} · Belum: {st.fail}</small></div>
        </div>

        <table className="ba-tbl hs-tbl"><thead><tr>
          <th style={{ width: 34 }}>Rank</th><th style={{ width: 80 }}>NIM</th><th>Nama</th><th style={{ width: 40 }}>Kelas</th>
          {h.showBSK && <><th style={{ width: 30 }}>Benar</th><th style={{ width: 30 }}>Salah</th><th style={{ width: 34 }}>Kosong</th></>}
          <th style={{ width: 52 }}>Skor</th><th style={{ width: 44 }}>Nilai</th><th style={{ width: 30 }}>Huruf</th><th style={{ width: 62 }}>Ketuntasan</th>
        </tr></thead><tbody>
          {rows.map(r => (
            <tr key={r.participant_id}>
              <td>{r.rank}</td><td>{r.nim}</td><td className="l">{r.full_name}</td><td>{r.cls}</td>
              {h.showBSK && <><td>{r.correct_count ?? '—'}</td><td>{r.wrong_count ?? '—'}</td><td>{r.blank_count ?? '—'}</td></>}
              <td>{num(r.total_score, 0)}/{num(r.total_max, 0)}</td><td><b>{num(r.final_grade)}</b></td><td>{r.letter_grade || '—'}</td>
              <td><b>{r.pass ? 'TUNTAS' : 'BELUM TUNTAS'}</b></td>
            </tr>))}
          {!rows.length && <tr><td colSpan={h.showBSK ? 11 : 8}>Belum ada peserta yang selesai dan dinilai.</td></tr>}
        </tbody></table>

        {(notes.length > 0 || h.notes?.trim()) && (
          <div className="ba-notes"><p><b>Catatan:</b></p>
            {notes.map((n, i) => <p key={i}>{n}</p>)}
            {h.notes?.trim() && h.notes.split('\n').map((t, i) => <p key={`n${i}`}>{t}</p>)}
          </div>)}

        <p className="ba-p">Demikian berita acara hasil ujian ini dibuat dengan sebenarnya untuk dipergunakan sebagaimana mestinya.</p>

        <div className="ba-sign">
          <div className="ba-sign-date">{city ? `${city}, ` : ''}{fmtDay(h.letterDate)}</div>
          <div className="ba-sign-grid" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
            {signers.map((s, i) => (
              <div className="ba-sign-box" key={i}>
                <div className="ba-sign-top">{s.top || '\u00A0'}</div>
                <div className="ba-sign-role">{s.role}</div>
                <div className="ba-sign-space" />
                <div className="ba-sign-name">{s.name || '(………………………)'}</div>
                {s.id && <div>NIP. {s.id}</div>}
              </div>))}
          </div>
        </div>
      </section>
    </div>
  )
}
