import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import type { EngineStatus } from '@shared/types'
import { getSettings, setSettings } from './settings'
import { logInfo, logWarn } from './logs'

const run = promisify(execFile)

/** Bundled binaries live in app.asar.unpacked once packaged. */
function unpacked(p: string): string {
  return p.replace('app.asar', 'app.asar.unpacked')
}

function bundled(mod: string): string | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const m = require(mod)
    const p = unpacked(typeof m === 'string' ? m : m.path ?? m.default)
    return fs.existsSync(p) ? p : null
  } catch {
    return null
  }
}

let cache: EngineStatus | null = null

export function ffmpegPath(): string {
  if (!cache?.ffmpeg.path) throw new Error('ffmpeg not found')
  return cache.ffmpeg.path
}

export function ffprobePath(): string {
  if (!cache?.ffprobe.path) throw new Error('ffprobe not found')
  return cache.ffprobe.path
}

export function sofficePath(): string | null {
  return cache?.libreoffice.path ?? null
}

export function gsPath(): string | null {
  return cache?.ghostscript.path ?? null
}

export function qpdfPath(): string | null {
  return cache?.qpdf.path ?? null
}

export function engines(): EngineStatus {
  return cache ?? blank()
}

function blank(): EngineStatus {
  return {
    ffmpeg: { found: false },
    ffprobe: { found: false },
    libreoffice: { found: false },
    ghostscript: { found: false },
    qpdf: { found: false }
  }
}

async function which(bin: string): Promise<string | null> {
  const cmd = process.platform === 'win32' ? 'where' : 'which'
  try {
    const { stdout } = await run(cmd, [bin])
    const first = stdout.split(/\r?\n/).find((l) => l.trim())
    return first?.trim() || null
  } catch {
    return null
  }
}

async function version(bin: string, args: string[], re: RegExp): Promise<string | undefined> {
  try {
    const { stdout, stderr } = await run(bin, args, { timeout: 8000 })
    const m = re.exec(`${stdout}\n${stderr}`)
    return m?.[1]
  } catch {
    return undefined
  }
}

const WIN_LO_PATHS = [
  'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
  'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe'
]

async function findLibreOffice(): Promise<{ found: boolean; path?: string; version?: string }> {
  const manual = getSettings().libreOfficePath
  if (manual && fs.existsSync(manual)) {
    return { found: true, path: manual, version: await version(manual, ['--version'], /LibreOffice ([\d.]+)/) }
  }

  let p: string | null = null
  if (process.platform === 'win32') {
    // Registry first, then the standard Program Files locations.
    try {
      const { stdout } = await run('reg', ['query', 'HKLM\\SOFTWARE\\LibreOffice\\LibreOffice', '/s', '/v', 'Path'])
      const m = /Path\s+REG_SZ\s+(.+)/i.exec(stdout)
      if (m) {
        const cand = path.join(m[1].trim(), 'soffice.exe')
        if (fs.existsSync(cand)) p = cand
      }
    } catch {
      /* not in the registry */
    }
    if (!p) p = WIN_LO_PATHS.find((c) => fs.existsSync(c)) ?? null
  } else {
    p = (await which('soffice')) ?? (await which('libreoffice'))
  }
  if (!p) return { found: false }
  return { found: true, path: p, version: await version(p, ['--version'], /LibreOffice ([\d.]+)/) }
}

export async function detectEngines(): Promise<EngineStatus> {
  const s = blank()

  const ff = bundled('ffmpeg-static') ?? (await which('ffmpeg'))
  if (ff) {
    s.ffmpeg = { found: true, path: ff, version: await version(ff, ['-version'], /ffmpeg version (\S+)/) }
  }

  const fp = bundled('ffprobe-static') ?? (await which('ffprobe'))
  if (fp) s.ffprobe = { found: true, path: fp }

  s.libreoffice = await findLibreOffice()

  const gs = await which(process.platform === 'win32' ? 'gswin64c' : 'gs')
  if (gs) s.ghostscript = { found: true, path: gs, version: await version(gs, ['--version'], /([\d.]+)/) }

  const qp = await which('qpdf')
  if (qp) s.qpdf = { found: true, path: qp }

  cache = s
  logInfo(
    `Engines — ffmpeg: ${s.ffmpeg.found ? s.ffmpeg.version ?? 'ok' : 'missing'} · ` +
      `LibreOffice: ${s.libreoffice.found ? s.libreoffice.version ?? 'ok' : 'missing'} · ` +
      `Ghostscript: ${s.ghostscript.found ? s.ghostscript.version ?? 'ok' : 'missing'} · ` +
      `qpdf: ${s.qpdf.found ? 'ok' : 'missing'}`
  )
  if (!s.ffmpeg.found) logWarn('ffmpeg not found — video and audio tools are disabled')
  return s
}

/** Manual override from Settings → "Locate…". */
export async function locateLibreOffice(p: string): Promise<EngineStatus> {
  setSettings({ libreOfficePath: p })
  return detectEngines()
}

/** LibreOffice needs a private profile so parallel conversions don't collide. */
export function loProfileDir(jobId: string): string {
  return path.join(os.tmpdir(), `morphix-lo-${jobId.replace(/[\\/]/g, '-')}`)
}

export function loProfileArg(jobId: string): string {
  const dir = loProfileDir(jobId)
  const url = process.platform === 'win32' ? `file:///${dir.replace(/\\/g, '/')}` : `file://${dir}`
  return `-env:UserInstallation=${url}`
}
