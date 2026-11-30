import Icon from './Icon.jsx'

const num = v => (v === null || v === undefined ? 0 : Number(v))
const fdt = iso => new Date(iso).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const SUB = {
  ADMIN: 'Ringkasan data master, bank soal, dan aktivitas pelaksanaan ujian departemen.',
  DOSEN: 'Ringkasan kelas, bank soal, dan pelaksanaan ujian yang Anda kelola.',
  PROKTOR: 'Ringkasan aktivitas pelaksanaan ujian yang sedang dan akan berlangsung.',
}
const examState = e => {
  const now = Date.now(), s = Date.parse(e.start_at), en = Date.parse(e.end_at)
  if (e.status === 'DRAFT') return ['Draft', '']
  if (e.status === 'SELESAI' || now > en) return ['Selesai', 'SELESAI']
  if (now < s) return ['Terjadwal', 'wait']
  return ['Berlangsung', 'AKTIF']
}

function Empty() {
  return <div className="dx-empty"><Icon name="chart" size={16} /> Terisi setelah ada mahasiswa yang menyelesaikan ujian.</div>
}

export default function DashboardView({ profile, data, error, go }) {
  const role = profile.role
  const d = data || {}
  const res = d.results || {}
  const n = num(res.n)
  const pct = n ? Math.round((num(res.passed) / n) * 100) : 0
  const C = 2 * Math.PI * 50
  const cards = role === 'ADMIN' ? [
    ['Total Mahasiswa Terdaftar', d.students, 'users', 'blue', 'students'], ['Total Dosen Pengelola', d.lecturers, 'usercheck', 'blue', 'lecturers'],
    ['Bank Soal Tersedia', d.banks, 'folder', 'blue', 'banks'], ['Total Butir Soal', d.questions, 'database', 'blue', 'banks'],
    ['Ujian Sedang Aktif', d.active_exams, 'activity', 'green', 'exams']]
  : role === 'DOSEN' ? [
    ['Mahasiswa di Kelas Saya', d.students, 'users', 'blue', 'myclasses'], ['Kelas yang Saya Ampu', d.classes, 'building', 'blue', 'myclasses'],
    ['Bank Soal Saya', d.banks, 'folder', 'blue', 'banks'], ['Total Butir Soal', d.questions, 'database', 'blue', 'banks'],
    ['Ujian Sedang Aktif', d.active_exams, 'activity', 'green', 'exams']]
  : [
    ['Ujian Sedang Aktif', d.active_exams, 'activity', 'green', 'monitoring'], ['Peserta Sedang Mengerjakan', d.in_progress, 'users', 'blue', 'monitoring'],
    ['Hasil Ujian Masuk', res.n, 'award', 'blue', 'reports'], ['Pelanggaran 24 Jam', d.violations_24h, 'alert', 'amber', 'monitoring'],
    ['Total Mahasiswa Terdaftar', d.students, 'users', 'blue', null]]

  const dist = d.distribution || []
  const maxDist = Math.max(1, ...dist.map(x => num(x.n)))
  const perClass = d.per_class || []
  const recent = d.recent || []
  const top5 = d.top5 || []
  const exams = d.exams || []
  const listGo = role === 'PROKTOR' ? 'monitoring' : 'exams'

  return (
    <div className="dx">
      <div className="dx-head">
        <div><h2>Dashboard Eksekutif CBT</h2><p>{SUB[role]}</p></div>
        {role !== 'PROKTOR' && (
          <div className="dx-btns">
            <button className="btn-navy" onClick={() => go('banks')}><Icon name="upload" size={16} /> Impor Soal Word</button>
            <button className="btn-green" onClick={() => go('exams')}><Icon name="plus" size={16} /> Buat Jadwal Ujian</button>
          </div>)}
      </div>

      {error && <p className="error">{error}</p>}

      <section className="dx-cards">
        {cards.map(([label, value, icon, tone, to]) => (
          <button key={label} className="dx-card" onClick={() => to && go(to)} style={{ cursor: to ? 'pointer' : 'default' }}>
            <span className={`dx-ic ${tone}`}><Icon name={icon} size={24} /></span>
            <div><b>{data ? num(value) : '…'}</b><small>{label}</small></div>
          </button>))}
      </section>

      <section className="dx-panel">
        <div className="dx-gauge">
          <svg width="118" height="118" viewBox="0 0 118 118">
            <circle cx="59" cy="59" r="50" fill="none" stroke="rgba(255,255,255,.16)" strokeWidth="9" />
            <circle cx="59" cy="59" r="50" fill="none" stroke="#22c55e" strokeWidth="9" strokeLinecap="round"
              strokeDasharray={`${(C * pct) / 100} ${C}`} transform="rotate(-90 59 59)" />
            <circle cx="59" cy="9" r="4" fill="#f59e0b" />
          </svg>
          <div><div><b>{pct}%</b><small>Kelulusan</small></div></div>
        </div>
        <div className="dx-metrics">
          <div className="dx-metric"><b>{n ? num(res.avg).toFixed(1) : '0.0'}</b><small>Rata-rata Nilai</small></div>
          <div className="dx-metric"><b>{n ? num(res.max) : 0}</b><small>Nilai Tertinggi</small></div>
          <div className="dx-metric"><b>{n ? num(res.min) : 0}</b><small>Nilai Terendah</small></div>
          <div className="dx-metric"><b>{n}</b><small>Hasil Ujian Masuk</small></div>
          <div className="dx-metric"><b>{num(d.online)}</b><small>Mahasiswa Online (dari {num(d.in_progress)})</small></div>
        </div>
      </section>

      <section className="dx-grid4">
        <div className="dx-box">
          <h3><Icon name="chart" size={18} /> Distribusi Nilai</h3>
          {n ? (
            <div className="dx-bars">
              {dist.map(x => (
                <div className="dx-bar" key={x.label}>
                  <small>{num(x.n)}</small>
                  <span className="fill" style={{ height: `${(num(x.n) / maxDist) * 100}px` }} />
                  <small className="lbl">{x.label}</small>
                </div>))}
            </div>) : <Empty />}
        </div>

        <div className="dx-box">
          <h3><Icon name="users" size={18} /> Rata-rata Nilai per Kelas</h3>
          {perClass.length ? perClass.map(c => (
            <div className="dx-hrow" key={c.name}>
              <div className="dx-hlabel"><span title={c.name}>{c.name}</span><b>{num(c.avg).toFixed(1)}</b></div>
              <div className="dx-track"><span style={{ width: `${Math.min(100, num(c.avg))}%` }} /></div>
            </div>)) : <Empty />}
        </div>

        <div className="dx-box">
          <h3><Icon name="file" size={18} /> Capaian Ujian Terbaru</h3>
          {recent.length ? recent.map((r, i) => {
            const p = num(r.invited) ? Math.min(100, Math.round((num(r.finished) / num(r.invited)) * 100)) : 0
            return (
              <div className="dx-hrow" key={i}>
                <div className="dx-hlabel"><span title={r.title}>{r.title}</span><b>{num(r.finished)}/{num(r.invited)}</b></div>
                <div className="dx-track amber"><span style={{ width: `${p}%` }} /></div>
                <small className="muted">{p}% selesai{r.avg !== null && r.avg !== undefined ? ` · rata-rata ${num(r.avg).toFixed(1)}` : ''}</small>
              </div>)
          }) : <Empty />}
        </div>

        <div className="dx-box">
          <h3><Icon name="award" size={18} /> 5 Nilai Tertinggi</h3>
          {top5.length ? top5.map((t, i) => (
            <div className="dx-rank" key={i}>
              <span className={`dx-pos p${i + 1}`}>{i + 1}</span>
              <div><b>{t.name}</b><small>{t.exam}</small></div>
              <em>{num(t.grade)}</em>
            </div>)) : <Empty />}
        </div>
      </section>

      <section className="dx-box dx-table">
        <div className="bar" style={{ marginBottom: 10 }}>
          <h3 style={{ margin: 0 }}><Icon name="calendar" size={18} /> Daftar Ujian Terbaru</h3>
          <button className="ghost bordered" onClick={() => go(listGo)}>Lihat Semua Ujian</button>
        </div>
        <div className="scroll"><table>
          <thead><tr><th>Nama Ujian</th><th>Mata Kuliah</th><th>Tanggal & Jam</th><th>Durasi</th><th>Jumlah Soal</th><th>Token</th><th>Status</th><th>Peserta Selesai</th></tr></thead>
          <tbody>
            {exams.map(e => {
              const [label, cls] = examState(e)
              return (
                <tr key={e.id}>
                  <td><b>{e.title}</b></td><td>{e.course}</td><td>{fdt(e.start_at)}</td><td>{e.duration} mnt</td><td>{num(e.questions)}</td>
                  <td>{e.token ? <code>{e.token}</code> : '—'}</td>
                  <td><span className={`badge ${cls}`}>{label}</span></td>
                  <td>{num(e.finished)}/{num(e.participants)}</td>
                </tr>)
            })}
            {!exams.length && <tr><td colSpan={8} style={{ textAlign: 'center' }}>{data ? 'Belum ada jadwal ujian yang dibuat.' : 'Memuat…'}</td></tr>}
          </tbody>
        </table></div>
      </section>

      {role === 'ADMIN' && data && num(d.classes) === 0 && (
        <section className="card panel" style={{ marginTop: 16, width: '100%' }}>
          <h3>Langkah awal pemasangan</h3>
          <ol className="steps">
            <li>Buat <b>Fakultas, Program Studi, dan Tahun Akademik</b> di menu Data Master.</li>
            <li>Tambahkan <b>Mata Kuliah</b>, lalu buat <b>Kelas</b>.</li>
            <li><b>Impor mahasiswa</b> ke kelas, dan <b>tugaskan dosen</b> di menu Kelas & Mahasiswa.</li>
            <li>Dosen membuat <b>Bank Soal</b> lalu <b>menjadwalkan ujian</b>.</li>
          </ol>
        </section>)}
    </div>
  )
}
