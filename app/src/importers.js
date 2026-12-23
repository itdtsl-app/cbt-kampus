import ExcelJS from 'exceljs'
import mammoth from 'mammoth/mammoth.browser.js'
import { rawFromExcelRow, parseWordText, docToText, normalizeQuestion } from './questionParse.js'
import { prepareImage, extToType } from './imageUtil.js'

const check = raws => raws.map((raw, i) => ({ no: i + 1, ...normalizeQuestion(raw) }))

// Siapkan satu gambar (kecilkan/validasi); kegagalan dikembalikan sebagai { error } agar tampil di pratinjau.
const prep = async (bytes, type) => {
  try { return await prepareImage(new Blob([bytes], { type }), type) } catch (e) { return { error: e.message } }
}

const cellText = v => {
  if (v == null) return ''
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  if (typeof v === 'object') {
    if (v.richText) return v.richText.map(t => t.text).join('')
    if (v.result !== undefined) return String(v.result ?? '')
    if (v.text !== undefined) return String(v.text)
    return ''
  }
  return String(v)
}

// Baca satu lembar Excel (.xlsx) menjadi daftar objek {namaKolom: teks}
async function readSheet(file, preferredName) {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await file.arrayBuffer())
  const ws = wb.getWorksheet(preferredName) || wb.worksheets[0]
  const header = []
  ws.getRow(1).eachCell({ includeEmpty: true }, (c, i) => { header[i] = cellText(c.value).trim() })
  const rows = []
  ws.eachRow((row, n) => {
    if (n === 1) return
    const obj = {}
    header.forEach((h, i) => { if (h) obj[h] = cellText(row.getCell(i).value).trim() })
    rows.push(obj)
  })
  return rows
}

// Excel terkadang menyimpan gambar "di dalam sel" (Place in Cell) dengan cara yang tidak terbaca; deteksi untuk peringatan.
const hasInCellPictures = buf => new TextDecoder('latin1').decode(new Uint8Array(buf)).includes('xl/richData/')

// Kunci gambar berdasarkan judul kolom: soal/gambar -> 'q'; opsi_a/gambar_a -> 'A'
const imgKey = h => {
  h = String(h || '').trim().toLowerCase()
  if (h === 'soal' || h === 'gambar') return 'q'
  const m = /^(?:opsi|gambar)_([a-f])$/.exec(h)
  return m ? m[1].toUpperCase() : null
}

export async function readExcelQuestions(file) {
  const buf = await file.arrayBuffer()
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buf)
  const ws = wb.getWorksheet('Soal') || wb.worksheets[0]
  const header = []
  ws.getRow(1).eachCell({ includeEmpty: true }, (c, i) => { header[i] = cellText(c.value).trim() })

  // Gambar tertanam: dipetakan ke baris & kolom sudut kiri atasnya
  const byRow = {}
  let found = 0
  for (const im of ws.getImages()) {
    const media = wb.getImage(im.imageId)
    const row = Math.floor(im.range.tl.nativeRow) + 1, col = Math.floor(im.range.tl.nativeCol) + 1
    const key = imgKey(header[col])
    if (!media || row < 2 || !key) continue
    found++
    byRow[row] = byRow[row] || {}
    if (byRow[row][key]) continue                       // satu gambar per sel (yang pertama)
    byRow[row][key] = await prep(media.buffer, extToType(media.extension))
  }

  const raws = []
  ws.eachRow((row, n) => {
    if (n === 1) return
    const obj = {}
    header.forEach((h, i) => { if (h) obj[h] = cellText(row.getCell(i).value).trim() })
    const raw = rawFromExcelRow(obj, byRow[n] || {})
    if (String(raw.soal).trim() || String(raw.tipe).trim()) raws.push(raw)
  })
  let notice = ''
  if (!found && hasInCellPictures(buf)) notice = 'Terdeteksi gambar yang diletakkan DI DALAM sel (Place in Cell), yang tidak dapat dibaca. Hapus gambar tersebut lalu sisipkan ulang dengan Insert → Pictures → Place over Cells (Letakkan di atas sel).'
  return { items: check(raws), notice, images: found }
}

export async function readWordQuestions(file) {
  const images = []
  const convertImage = mammoth.images.imgElement(async image => {
    const bytes = image.readAsArrayBuffer ? await image.readAsArrayBuffer() : await image.read()
    images.push({ bytes, type: image.contentType })
    return { src: `cbtimg:${images.length - 1}` }
  })
  const { value: html } = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() }, { convertImage })
  const raws = parseWordText(docToText(new DOMParser().parseFromString(html, 'text/html')))

  const cache = new Map()
  const get = async i => {
    if (!cache.has(i)) cache.set(i, await prep(images[i].bytes, images[i].type))
    return cache.get(i)
  }
  for (const raw of raws) {
    if (raw.qimgs.length) { raw.image = await get(raw.qimgs[0]); if (raw.qimgs.length > 1) raw.warnings.push(`${raw.qimgs.length} gambar pada SOAL: hanya gambar pertama dipakai`) }
    for (const o of raw.options) if (o.imgs.length) o.image = await get(o.imgs[0])
  }
  return { items: check(raws), notice: '', images: images.length }
}

export async function readStudentRows(file) {
  const rows = await readSheet(file, 'Mahasiswa')
  return rows.map((row, i) => {
    const r = {}
    Object.keys(row).forEach(k => { r[k.trim().toLowerCase()] = row[k] })
    return { no: i + 1, nim: r.nim || '', nama: r.nama || '', email: r.email || '' }
  }).filter(r => r.nim || r.nama || r.email)
}

export async function downloadExcel(rows, filename, sheetName = 'Data') {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet(sheetName)
  const cols = rows.length ? Object.keys(rows[0]) : []
  ws.columns = cols.map(c => ({ header: c, key: c, width: 26 }))
  ws.addRows(rows)
  ws.getRow(1).font = { bold: true }
  const buf = await wb.xlsx.writeBuffer()
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click()
  URL.revokeObjectURL(url)
}
