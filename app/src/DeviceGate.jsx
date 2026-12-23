import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { getDeviceId, logout } from './deviceLock.js'

// Satu akun mahasiswa hanya boleh aktif di satu perangkat. Membungkus aplikasi mahasiswa.
export default function DeviceGate({ profile, children }) {
  const [state, setState] = useState({ phase: 'checking' })   // checking | ok | blocked | kicked
  const device = getDeviceId()

  const claim = async () => {
    setState({ phase: 'checking' })
    const { data, error } = await supabase.rpc('claim_device', { p_device: device })
    if (error) return setState({ phase: 'ok' })                // fungsi belum terpasang/gangguan: jangan mengunci
    setState(data?.ok ? { phase: 'ok' } : { phase: 'blocked', ip: data?.other_ip })
  }
  useEffect(() => { claim() }, [])

  useEffect(() => {
    if (state.phase !== 'ok') return
    const t = setInterval(async () => {
      const { data, error } = await supabase.rpc('ping_device', { p_device: device })
      if (!error && data === false) setState({ phase: 'kicked' })
    }, 30000)
    return () => clearInterval(t)
  }, [state.phase])

  if (state.phase === 'checking') return <div className="center">Memeriksa perangkat…</div>
  if (state.phase === 'ok') return children
  return (
    <div className="center"><div className="card">
      <h2>{state.phase === 'blocked' ? 'Akun sedang dipakai di perangkat lain' : 'Sesi perangkat ini dihentikan'}</h2>
      <p>{state.phase === 'blocked'
        ? <>Akun <b>{profile.full_name}</b> sedang aktif di perangkat lain{state.ip ? <> (IP {state.ip})</> : null}. Keluar dari perangkat tersebut, lalu coba lagi. Jika perangkat itu sudah mati atau hilang, tunggu ±2 menit atau minta pengawas melakukan <b>reset perangkat</b>.</>
        : 'Akun Anda dibuka di perangkat lain atau di-reset oleh pengawas, sehingga sesi di perangkat ini dihentikan.'}</p>
      <div className="row">
        {state.phase === 'blocked' && <button onClick={claim}>Coba lagi</button>}
        <button className="ghost" onClick={logout}>Keluar</button>
      </div>
    </div></div>
  )
}
