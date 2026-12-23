import Letterhead from './Letterhead.jsx'
import { fmtLong, fmtDay } from './reportApi.js'

const KIND = { KUIS: 'KUIS', UTS: 'UJIAN TENGAH SEMESTER', UAS: 'UJIAN AKHIR SEMESTER', TRYOUT: 'TRY OUT' }
const STATUS = { BERLANGSUNG: 'Belum selesai', SELESAI: 'Selesai', WAKTU_HABIS: 'Waktu habis', TERKUNCI: 'Terkunci' }
const VIO = { TAB_SWITCH: 'pindah tab/jendela', WINDOW_BLUR: 'pindah tab/jendela', EXIT_FULLSCREEN: 'keluar layar penuh', COPY_PASTE: 'salin/tempel', MULTI_LOGIN: 'login ganda', DEVTOOLS: 'membuka Developer Tools' }
const hm = iso => iso ? new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.', ':') : '—'

// Dokumen berita acara (A4). Seluruh data sudah dihitung oleh BeritaAcara.jsx.
export default function BeritaAcaraDoc({ lh, exam, courseLabel, classesLabel, d, roster, signers, city, vio }) {
  const present = roster.filter(r => r.present)
  const absent = roster.filter(r => !r.present)
  const kind = KIND[exam.kind] || exam.kind
  const pengawas = (d.pengawas || []).filter(p => p.name?.trim())
  const cols = Math.max(1, Math.min(Number(d.sigCols) || 3, signers.length || 1))
  const dateTxt = fmtLong(d.date)
  const tz = d.tz || 'WIB'

  const notes = []
  if (d.autoViolation && vio) {
    if (vio.total === 0) notes.push('Selama ujian berlangsung tidak tercatat pelanggaran pada sistem.')
    else {
      const kinds = Object.entries(vio.byKind).map(([k, n]) => `${VIO[k] || k.toLowerCase()}: ${n}×`).join('; ')
      notes.push(`Sistem mencatat ${vio.total} pelanggaran dari ${vio.people} peserta (${kinds}).` + (vio.locked ? ` ${vio.locked} peserta berstatus terkunci.` : ''))
    }
  }

  return (
    <div className="ba-doc">
      <section className="ba-page">
        <Letterhead lh={lh} />
        <h1 className="ba-title">BERITA ACARA PELAKSANAAN {kind}</h1>
        {d.number && <div className="ba-no">Nomor: {d.number}</div>}

        <p className="ba-p">
          Pada hari ini, <b>{dateTxt || '…………'}</b>, telah dilaksanakan <b>{exam.title}</b>
          {courseLabel ? <> pada mata kuliah <b>{courseLabel}</b></> : null}
          {classesLabel ? <> untuk kelas <b>{classesLabel}</b></> : null}, dengan keterangan sebagai berikut:
        </p>

        <table className="ba-kv"><tbody>
          <tr><td>Jenis ujian</td><td>:</td><td>{kind}</td></tr>
          <tr><td>Waktu</td><td>:</td><td>{d.start || '…'} s.d. {d.end || '…'} {tz} (durasi pengerjaan {exam.duration_minutes} menit)</td></tr>
          <tr><td>Ruang / tempat</td><td>:</td><td>{d.room || '—'}</td></tr>
          <tr><td>Peserta terdaftar</td><td>:</td><td>{roster.length} orang</td></tr>
          <tr><td>Peserta hadir</td><td>:</td><td>{present.length} orang</td></tr>
          <tr><td>Peserta tidak hadir</td><td>:</td><td>{absent.length} orang</td></tr>
          <tr><td>Pengawas</td><td>:</td><td>{pengawas.length ? pengawas.map((p, i) => <div key={i}>{pengawas.length > 1 ? `${i + 1}. ` : ''}{p.name}{p.id ? ` (NIP. ${p.id})` : ''}</div>) : '—'}</td></tr>
        </tbody></table>

        {d.showAbsent && absent.length > 0 && (
          <>
            <p className="ba-p" style={{ marginBottom: 4 }}><b>Peserta yang tidak hadir:</b></p>
            <table className="ba-tbl"><thead><tr><th style={{ width: 32 }}>No</th><th style={{ width: 110 }}>NIM</th><th>Nama</th><th style={{ width: 70 }}>Kelas</th></tr></thead>
              <tbody>{absent.map((r, i) => <tr key={r.id}><td>{i + 1}</td><td>{r.nim}</td><td>{r.name}</td><td>{r.cls}</td></tr>)}</tbody></table>
          </>
        )}

        <p className="ba-p" style={{ marginBottom: 4 }}><b>Catatan selama pelaksanaan ujian:</b></p>
        <div className="ba-notes">
          {notes.map((n, i) => <p key={i}>{n}</p>)}
          {d.notes?.trim() ? d.notes.split('\n').map((t, i) => <p key={`n${i}`}>{t}</p>) : (notes.length ? null : <p>Ujian berlangsung dengan tertib dan lancar.</p>)}
        </div>

        <p className="ba-p">Demikian berita acara ini dibuat dengan sebenarnya untuk dipergunakan sebagaimana mestinya.</p>

        <div className="ba-sign">
          <div className="ba-sign-date">{city ? `${city}, ` : ''}{fmtDay(d.letterDate)}</div>
          <div className="ba-sign-grid" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
            {signers.map((s, i) => (
              <div className="ba-sign-box" key={i}>
                <div className="ba-sign-top">{s.top || '\u00A0'}</div>
                <div className="ba-sign-role">{s.role}</div>
                <div className="ba-sign-space" />
                <div className="ba-sign-name">{s.name || '(………………………)'}</div>
                {s.id && <div>NIP. {s.id}</div>}
              </div>
            ))}
          </div>
        </div>
      </section>

      {d.showAttendance && (
        <section className="ba-page ba-break">
          <Letterhead lh={lh} />
          <h2 className="ba-title" style={{ fontSize: '12pt' }}>DAFTAR HADIR PESERTA</h2>
          <div className="ba-no">{exam.title}{courseLabel ? ` — ${courseLabel}` : ''} · {dateTxt}</div>
          <table className="ba-tbl ba-att"><thead><tr>
            <th style={{ width: 28 }}>No</th><th style={{ width: 92 }}>NIM</th><th>Nama</th><th style={{ width: 44 }}>Kelas</th>
            <th style={{ width: 44 }}>Mulai</th><th style={{ width: 44 }}>Selesai</th><th style={{ width: 70 }}>Ket.</th>
            {d.signCol && <th style={{ width: 90 }}>Tanda tangan</th>}
          </tr></thead><tbody>
            {roster.map((r, i) => (
              <tr key={r.id}><td>{i + 1}</td><td>{r.nim}</td><td>{r.name}</td><td>{r.cls}</td>
                <td>{r.present ? hm(r.started) : '—'}</td><td>{r.present ? hm(r.submitted) : '—'}</td>
                <td>{r.present ? (STATUS[r.status] || r.status) : 'Tidak hadir'}</td>
                {d.signCol && <td />}</tr>))}
          </tbody></table>
        </section>
      )}
    </div>
  )
}
