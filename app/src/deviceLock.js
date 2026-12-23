import { supabase } from './supabase'
import { uuid } from './uuid'

// Penanda perangkat/browser ini (tetap sampai data browser dihapus).
export function getDeviceId() {
  try {
    let d = localStorage.getItem('cbt-device')
    if (!d) { d = uuid(); localStorage.setItem('cbt-device', d) }
    return d
  } catch { return uuid() }   // penyimpanan diblokir: id sementara
}

// Keluar dengan melepas kunci perangkat lebih dulu (agar bisa langsung login di perangkat lain).
export async function logout() {
  try { await supabase.rpc('release_device', { p_device: getDeviceId() }) } catch { /* abaikan */ }
  await supabase.auth.signOut()
}
