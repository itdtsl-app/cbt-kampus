import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import DashboardView from './DashboardView.jsx'

// Memuat data dashboard staf dari server (cakupan otomatis sesuai peran) dan menyegarkan tiap 30 detik.
export default function Dashboard({ profile, go }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    const load = () => supabase.rpc('staff_dashboard').then(({ data, error }) => {
      if (!alive) return
      if (error) setError(/staff_dashboard/.test(error.message) ? 'Fungsi dashboard belum terpasang. Jalankan skrip SQL cbt_kampus_dashboard.sql di Supabase.' : error.message)
      else { setError(''); setData(data) }
    })
    load()
    const t = setInterval(load, 30000)
    return () => { alive = false; clearInterval(t) }
  }, [])

  return <DashboardView profile={profile} data={data} error={error} go={go} />
}
