/** Filename templating + Windows-safe validation. Pure — used by main and renderer. */

const ILLEGAL = /[<>:"/\\|?*\x00-\x1f]/g
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i

export const PATTERN_PRESETS = [
  { pattern: '{name}_morphix.{ext}', label: 'Default' },
  { pattern: '{name}.{ext}', label: 'Clean' },
  { pattern: '{name}_{tool}.{ext}', label: 'Tool suffix' },
  { pattern: '{name}_{date}.{ext}', label: 'Dated' }
]

export function basename(name: string): string {
  const i = name.lastIndexOf('.')
  return i > 0 ? name.slice(0, i) : name
}

export function extname(name: string): string {
  const i = name.lastIndexOf('.')
  return i > 0 ? name.slice(i + 1).toLowerCase() : ''
}

export interface TokenValues {
  name: string
  ext: string
  tool?: string
  at?: Date
}

export function renderPattern(pattern: string, v: TokenValues): string {
  const d = v.at ?? new Date()
  const p2 = (n: number) => String(n).padStart(2, '0')
  const date = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
  const time = `${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`
  const out = pattern
    .replace(/\{name\}/g, v.name)
    .replace(/\{ext\}/g, v.ext.toLowerCase())
    .replace(/\{tool\}/g, v.tool ?? 'morphix')
    .replace(/\{date\}/g, date)
    .replace(/\{time\}/g, time)
  return sanitize(out)
}

/** Strip characters that are illegal on Windows, keep the file portable. */
export function sanitize(filename: string): string {
  let out = filename.replace(ILLEGAL, '_')
  out = out.replace(/[. ]+$/g, '') // no trailing dots or spaces
  const stem = basename(out)
  if (RESERVED.test(stem)) out = `_${out}`
  return out || 'output'
}

/** Returns an error string, or null when the name is usable. */
export function validateFilename(filename: string): string | null {
  if (!filename.trim()) return 'Filename required'
  if (ILLEGAL.test(filename)) return 'Illegal characters: < > : " / \\ | ? *'
  if (/[. ]$/.test(filename)) return 'Cannot end with a dot or space'
  if (RESERVED.test(basename(filename))) return `"${basename(filename)}" is a reserved name on Windows`
  if (filename.length > 255) return 'Name too long'
  return null
}

/** report_morphix.pdf → report_morphix (1).pdf → report_morphix (2).pdf */
export function bumpName(filename: string, n: number): string {
  const stem = basename(filename)
  const ext = extname(filename)
  return ext ? `${stem} (${n}).${ext}` : `${stem} (${n})`
}

export function formatBytes(bytes: number): string {
  if (!isFinite(bytes) || bytes < 0) return '—'
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let v = bytes / 1024
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${units[i]}`
}

export function formatDuration(sec: number): string {
  if (!isFinite(sec) || sec < 0) return '—'
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = Math.floor(sec % 60)
  const p2 = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${p2(m)}:${p2(s)}` : `${p2(m)}:${p2(s)}`
}

export function formatElapsed(ms: number): string {
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`
}

/** "−87%" / "+4%" — signed, for compression diffs. */
export function percentDelta(before: number, after: number): string {
  if (!before) return ''
  const d = Math.round(((after - before) / before) * 100)
  return d <= 0 ? `−${Math.abs(d)}%` : `+${d}%`
}

/** Zero-pad page numbers to the width of the page count: 12 pages → p01. */
export function padPage(n: number, total: number): string {
  return String(n).padStart(String(total).length, '0')
}

/** "1-3,5,7-9" → [1,2,3,5,7,8,9] (1-based, clamped to `max`). */
export function parseRanges(spec: string, max: number): number[] {
  const out = new Set<number>()
  for (const part of spec.split(',')) {
    const t = part.trim()
    if (!t) continue
    const m = /^(\d+)\s*-\s*(\d+)$/.exec(t)
    if (m) {
      const a = Math.max(1, parseInt(m[1], 10))
      const b = Math.min(max, parseInt(m[2], 10))
      for (let i = a; i <= b; i++) out.add(i)
    } else if (/^\d+$/.test(t)) {
      const n = parseInt(t, 10)
      if (n >= 1 && n <= max) out.add(n)
    }
  }
  return [...out].sort((a, b) => a - b)
}

/** [1,2,3,5,7,8] → "1-3,5,7-8" */
export function formatRanges(pages: number[]): string {
  const s = [...pages].sort((a, b) => a - b)
  const parts: string[] = []
  let i = 0
  while (i < s.length) {
    let j = i
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++
    parts.push(i === j ? `${s[i]}` : `${s[i]}-${s[j]}`)
    i = j + 1
  }
  return parts.join(',')
}
