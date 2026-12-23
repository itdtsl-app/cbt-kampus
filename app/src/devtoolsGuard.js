// Deteksi Developer Tools saat ujian berlangsung.
// CATATAN: ini PENGHALANG & PENCATAT, bukan pengunci. Peserta yang ahli tetap bisa mengakalinya.
// Pencegahan kuat: Safe Exam Browser / kebijakan browser di komputer lab (lihat PANDUAN).

export const DEVTOOLS_ENABLED = true   // ubah ke false untuk mematikan seluruh deteksi
const SIZE_GAP = 200                   // selisih jendela luar-dalam (px) yang dianggap panel DevTools
const INTERVAL = 2000                  // periode pemeriksaan (ms)
const NEED_HITS = 2                    // harus terdeteksi berturut-turut (kurangi salah deteksi)
const REPEAT_MS = 60000                // bila DevTools dibiarkan terbuka, lapor ulang tiap 60 dtk

const isMobile = () => /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)

// Pintasan keyboard pembuka DevTools / lihat sumber
function isDevKey(e) {
  const k = (e.key || '').toLowerCase()
  if (e.key === 'F12') return 'F12'
  const ctrlShift = (e.ctrlKey && e.shiftKey) || (e.metaKey && e.altKey)   // Win/Linux | macOS
  if (ctrlShift && ['i', 'j', 'c', 'k'].includes(k)) return `${e.metaKey ? 'Cmd+Opt' : 'Ctrl+Shift'}+${k.toUpperCase()}`
  if ((e.ctrlKey || e.metaKey) && k === 'u') return 'Ctrl+U'
  return null
}

// Tiga sinyal: ukuran jendela, getter konsol, dan jeda `debugger`.
function sizeSignal() {
  return window.outerWidth - window.innerWidth > SIZE_GAP || window.outerHeight - window.innerHeight > SIZE_GAP
}
function consoleSignal() {
  let hit = false
  const probe = new Image()
  Object.defineProperty(probe, 'id', { get() { hit = true; return '' } })
  // eslint-disable-next-line no-console
  console.debug(probe)
  return hit
}
function debuggerSignal() {
  const t = performance.now()
  // eslint-disable-next-line no-new-func
  new Function('debugger')()
  return performance.now() - t > 150
}

/**
 * Mulai pemantauan. onViolation(detail) dipanggil saat terdeteksi.
 * Mengembalikan fungsi untuk menghentikan.
 */
export function startDevtoolsGuard(onViolation) {
  if (!DEVTOOLS_ENABLED || isMobile()) return () => {}

  const onKey = e => {
    const combo = isDevKey(e)
    if (!combo) return
    e.preventDefault(); e.stopPropagation()
    onViolation(`tombol ${combo}`)
  }
  window.addEventListener('keydown', onKey, true)

  let hits = 0, open = false, lastReport = 0
  const tick = () => {
    let sig = ''
    try { if (sizeSignal()) sig = 'ukuran-jendela' } catch { /* abaikan */ }
    try { if (!sig && consoleSignal()) sig = 'konsol' } catch { /* abaikan */ }
    try { if (!sig && debuggerSignal()) sig = 'debugger' } catch { /* abaikan */ }

    if (sig) {
      hits++
      if (hits >= NEED_HITS) {
        const now = Date.now()
        if (!open || now - lastReport > REPEAT_MS) { lastReport = now; onViolation(`terdeteksi (${sig})`) }
        open = true
      }
    } else { hits = 0; open = false }
    try { console.clear() } catch { /* abaikan */ }
  }
  const t = setInterval(tick, INTERVAL)

  return () => { window.removeEventListener('keydown', onKey, true); clearInterval(t) }
}
