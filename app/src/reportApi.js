import { supabase } from './supabase'
import { BRAND } from './branding.js'

// ---------- Bawaan ----------
export const DEFAULT_LETTERHEAD = {
  logoLeft: '', logoRight: '',
  lines: [
    { text: BRAND.institution.toUpperCase(), size: 15, bold: true },
    { text: 'Alamat lengkap instansi', size: 10, bold: false },
    { text: 'Telepon / e-mail / situs web', size: 10, bold: false },
  ],
  rule: true,          // garis ganda di bawah kop
}
export const DEFAULT_SIGNERS = [
  { top: 'Mengetahui,', role: 'Ketua Departemen', name: '', id: '' },
  { top: '', role: 'Pengawas Ujian', name: '{pengawas1}', id: '{nip_pengawas1}' },
  { top: '', role: 'Dosen Pengampu', name: '{dosen}', id: '{nip_dosen}' },
]

export const HASIL_SIGNERS = [
  { top: 'Mengetahui,', role: 'Ketua Departemen', name: '', id: '' },
  { top: '', role: 'Dosen Pengampu', name: '{dosen}', id: '{nip_dosen}' },
]

export const newSigner = () => ({ top: '', role: '', name: '', id: '' })

// ---------- Pengaturan global ----------
export async function loadSettings() {
  const { data, error } = await supabase.from('report_settings').select('*').eq('id', 1).maybeSingle()
  if (error) throw error
  const lh = { ...DEFAULT_LETTERHEAD, ...(data?.letterhead || {}) }
  if (!Array.isArray(lh.lines) || !lh.lines.length) lh.lines = DEFAULT_LETTERHEAD.lines
  const signers = Array.isArray(data?.signers) && data.signers.length ? data.signers : DEFAULT_SIGNERS
  return { letterhead: lh, signers, city: data?.city || '' }
}
export async function saveSettings({ letterhead, signers, city }) {
  const { error } = await supabase.from('report_settings').upsert({ id: 1, letterhead, signers, city })
  if (error) throw error
}

// ---------- Berita acara per ujian ----------
export async function loadReport(examId) {
  const { data, error } = await supabase.from('exam_reports').select('data').eq('exam_id', examId).maybeSingle()
  if (error) throw error
  return data?.data || null
}
export async function saveReport(examId, d) {
  const { error } = await supabase.from('exam_reports').upsert({ exam_id: examId, data: d })
  if (error) throw error
}

// ---------- Ambil semua baris (melewati batas 1000 baris PostgREST) ----------
export async function fetchAll(build) {
  const out = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build().range(from, from + 999)
    if (error) throw error
    out.push(...data)
    if (data.length < 1000) break
  }
  return out
}

// ---------- Logo: kecilkan di browser agar ringan disimpan ----------
export function fileToLogo(file, max = 260) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type)) return reject(new Error('Berkas harus berupa gambar (PNG/JPG).'))
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(url)
      resolve(c.toDataURL('image/png'))
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Gambar tidak dapat dibaca.')) }
    img.src = url
  })
}

// ---------- Format & isian otomatis ----------
export const fmtLong = d => d ? new Date(d).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : ''
export const fmtDay = d => d ? new Date(d).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : ''
export const pad = n => String(n).padStart(2, '0')
export const toDateInput = iso => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
export const toTimeInput = iso => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}` }

// {dosen} {nip_dosen} {pengawas1} {nip_pengawas1} ... diganti dengan data ujian
export function fillSigner(s, ctx) {
  const sub = t => String(t || '').replace(/\{(nip_)?(dosen|pengawas)(\d*)\}/g, (_, nip, who, n) => {
    if (who === 'dosen') return (nip ? ctx.dosen?.id : ctx.dosen?.name) || ''
    const p = ctx.pengawas?.[(Number(n) || 1) - 1]
    return (nip ? p?.id : p?.name) || ''
  })
  return { top: sub(s.top), role: sub(s.role), name: sub(s.name), id: sub(s.id) }
}
