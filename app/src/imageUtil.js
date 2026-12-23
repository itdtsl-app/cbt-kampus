import { supabase } from './supabase'
import { uuid } from './uuid'

// Gambar soal: PNG/JPG/WEBP/GIF, maks 2 MB (batas bucket). Gambar besar diperkecil otomatis di browser.
const OK = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
const MAX_BYTES = 1.8 * 1024 * 1024
const MAX_DIM = 1600
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }
export const extToType = e => ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' }[String(e).toLowerCase().replace('.', '')] || '')

const decode = blob => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(blob), img = new Image()
  img.onload = () => { URL.revokeObjectURL(url); resolve(img) }
  img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('gambar tidak dapat dibaca')) }
  img.src = url
})
const toBlob = (canvas, type, q) => new Promise(r => canvas.toBlob(r, type, q))

// Mengembalikan { blob, type, ext, preview }. Melempar Error berpesan Indonesia bila tidak bisa dipakai.
export async function prepareImage(blob, type) {
  type = type || blob.type
  const supported = OK.includes(type)
  if (supported && type === 'image/gif') {
    if (blob.size > 2 * 1024 * 1024) throw new Error('GIF lebih dari 2 MB, ganti ke PNG/JPG')
    return { blob, type, ext: 'gif', preview: URL.createObjectURL(blob) }
  }
  let img
  try { img = await decode(blob.type === type ? blob : new Blob([blob], { type: type || 'application/octet-stream' })) }
  catch { throw new Error(supported ? 'gambar rusak/tidak dapat dibaca' : `format gambar ${type || 'tidak dikenal'} tidak didukung (mis. EMF/WMF). Tempel ulang sebagai PNG/JPG`) }
  const k = Math.min(1, MAX_DIM / Math.max(img.width, img.height))
  if (supported && k === 1 && blob.size <= MAX_BYTES) return { blob, type, ext: EXT[type], preview: URL.createObjectURL(blob) }
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k))
  const ctx = c.getContext('2d')
  ctx.drawImage(img, 0, 0, c.width, c.height)
  let out = await toBlob(c, 'image/png')
  if (out.size > MAX_BYTES) {           // foto besar: simpan sebagai JPEG berlatar putih
    ctx.globalCompositeOperation = 'destination-over'; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height)
    out = await toBlob(c, 'image/jpeg', 0.85)
    if (out.size > 2 * 1024 * 1024) throw new Error('gambar terlalu besar walau sudah diperkecil')
    return { blob: out, type: 'image/jpeg', ext: 'jpg', preview: URL.createObjectURL(out) }
  }
  return { blob: out, type: 'image/png', ext: 'png', preview: URL.createObjectURL(out) }
}

// Unggah ke bucket question-images, kembalikan URL publik.
export async function uploadQuestionImage(img) {
  const path = `${uuid()}.${img.ext}`
  const { error } = await supabase.storage.from('question-images').upload(path, img.blob, { contentType: img.type, cacheControl: '31536000' })
  if (error) throw new Error('Gagal mengunggah gambar: ' + error.message)
  return supabase.storage.from('question-images').getPublicUrl(path).data.publicUrl
}
