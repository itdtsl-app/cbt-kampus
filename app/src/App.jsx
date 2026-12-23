import { useEffect, useState } from 'react'
import { supabase, configMissing } from './supabase'
import { MENU, GROUPS } from './pages.jsx'
import Sidebar from './Sidebar.jsx'
import Topbar from './Topbar.jsx'
import StudentApp from './StudentHome.jsx'
import DeviceGate from './DeviceGate.jsx'
import { logout } from './deviceLock.js'
import { LoginScreen, NewPassword } from './Login.jsx'
import Logo from './Logo.jsx'
import ChangePassword from './ChangePassword.jsx'
import { BRAND } from './branding.js'

const ROLE_LABEL = { ADMIN: 'Administrator', DOSEN: 'Dosen', MAHASISWA: 'Mahasiswa', PROKTOR: 'Proktor' }
function Shell({ profile }) {
  const items = MENU.filter(m => m.roles.includes(profile.role))
  const groups = GROUPS.map(g => [g, items.filter(m => m.group === g).sort((x, y) => x.order - y.order)]).filter(([, l]) => l.length)
  const [page, setPage] = useState(items[0].id)
  const [open, setOpen] = useState(false)
  const [pw, setPw] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const [term, setTerm] = useState('')
  const current = items.find(m => m.id === page)
  const go = id => { setPage(id); setOpen(false) }

  useEffect(() => {
    supabase.from('academic_terms').select('year_label, semester').eq('is_active', true).limit(1)
      .then(({ data }) => { const t = data?.[0]; setTerm(t ? `TP ${t.year_label} - ${t.semester}` : '') })
  }, [])

  return (
    <div className="app">
      <Sidebar groups={groups} page={page} onGo={go} profile={profile} roleLabel={ROLE_LABEL[profile.role]}
        institution={BRAND.institution} term={term} logo={<Logo size={48} />} open={open}
        onLogout={logout} />
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      {pw && <ChangePassword onClose={() => setPw(false)} />}
      <div className="main">
        <Topbar institution={BRAND.institution} term={term} name={profile.full_name}
          onMenu={() => setOpen(true)} onPassword={() => setPw(true)} onRefresh={() => setRefresh(refresh + 1)} />
        <div className="content" key={`${page}-${refresh}`}>{current.el(profile, go)}</div>
      </div>
    </div>
  )
}

function Message({ profile, text }) {
  return (
    <div className="center"><div className="card"><h2>Halo, {profile.full_name}</h2><p>{text}</p>
      <button onClick={logout}>Keluar</button></div></div>
  )
}

function ConfigError() {
  return (
    <div className="center"><div className="card" style={{ width: 'min(560px, 100%)' }}>
      <h2>Konfigurasi belum lengkap</h2>
      <p>Alamat dan kunci Supabase tidak terbaca saat aplikasi dibangun.</p>
      <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 6 }}>
        <li>Di GitHub: <b>Settings → Secrets and variables → Actions → Repository secrets</b>.</li>
        <li>Pastikan ada <b>VITE_SUPABASE_URL</b> dan <b>VITE_SUPABASE_ANON_KEY</b> (nama persis, huruf besar).</li>
        <li>Lalu jalankan ulang deploy: tab <b>Actions → Run workflow</b>.</li>
      </ul>
    </div></div>
  )
}

export default function App() {
  if (configMissing) return <ConfigError />
  const [session, setSession] = useState(undefined)
  const [profile, setProfile] = useState(null)
  const [recovery, setRecovery] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
      setSession(s)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session) return setProfile(null)
    supabase.from('profiles').select('*').eq('id', session.user.id).single().then(({ data }) => setProfile(data))
  }, [session])

  if (session === undefined) return <div className="center">Memuat…</div>
  if (!session) return <LoginScreen />
  if (recovery) return <NewPassword onDone={() => setRecovery(false)} />
  if (!profile) return <div className="center">Memuat profil…</div>
  if (!profile.is_active) return <Message profile={profile} text="Akun Anda dinonaktifkan. Hubungi admin." />
  if (profile.role === 'MAHASISWA') return <DeviceGate profile={profile}><StudentApp profile={profile} /></DeviceGate>
  return <Shell profile={profile} />
}
