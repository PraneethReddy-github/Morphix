import { execFile } from 'child_process'
import { existsSync } from 'fs'
import { promisify } from 'util'
import { platform } from 'os'
import type { ToolInfo, ToolStatus } from '@shared/types'
import { settings } from './settings'
import { logger } from './logger'

const pexec = promisify(execFile)

/** Remap an asar-packed path to its asar.unpacked counterpart so binaries can be spawned. */
export function unpacked(p: string | null | undefined): string | null {
  if (!p) return null
  return p.replace('app.asar', 'app.asar.unpacked')
}

let bundledFfmpeg: string | null = null
let bundledFfprobe: string | null = null
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  bundledFfmpeg = unpacked(require('ffmpeg-static') as string)
} catch {
  bundledFfmpeg = null
}
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const fp = require('@ffprobe-installer/ffprobe') as { path: string }
  bundledFfprobe = unpacked(fp.path)
} catch {
  bundledFfprobe = null
}

async function version(bin: string, args: string[]): Promise<string | null> {
  try {
    const { stdout, stderr } = await pexec(bin, args, { timeout: 8000 })
    const out = (stdout || stderr || '').split('\n')[0].trim()
    return out || null
  } catch {
    return null
  }
}

async function which(cmd: string): Promise<string | null> {
  try {
    const finder = platform() === 'win32' ? 'where' : 'which'
    const { stdout } = await pexec(finder, [cmd], { timeout: 6000 })
    const first = stdout.split('\n').map((s) => s.trim()).filter(Boolean)[0]
    return first && existsSync(first) ? first : null
  } catch {
    return null
  }
}

const WIN_SOFFICE = [
  'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
  'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe'
]
const MAC_SOFFICE = ['/Applications/LibreOffice.app/Contents/MacOS/soffice']
const LINUX_SOFFICE = ['/usr/bin/soffice', '/usr/bin/libreoffice', '/usr/local/bin/soffice', '/snap/bin/libreoffice']

async function detectFfmpeg(): Promise<ToolInfo> {
  const cfg = settings.get().ffmpegPath
  // 1. user override
  if (cfg && existsSync(cfg)) {
    const v = await version(cfg, ['-version'])
    if (v) return { found: true, path: cfg, version: v, bundled: false }
  }
  // 2. bundled (ffmpeg-static)
  if (bundledFfmpeg && existsSync(bundledFfmpeg)) {
    const v = await version(bundledFfmpeg, ['-version'])
    if (v) return { found: true, path: bundledFfmpeg, version: v, bundled: true }
  }
  // 3. system
  const sys = await which('ffmpeg')
  if (sys) {
    const v = await version(sys, ['-version'])
    if (v) return { found: true, path: sys, version: v, bundled: false }
  }
  return { found: false, path: null, version: null }
}

async function detectLibreOffice(): Promise<ToolInfo> {
  const cfg = settings.get().libreOfficePath
  const candidates: string[] = []
  if (cfg) candidates.push(cfg)
  const os = platform()
  if (os === 'win32') candidates.push(...WIN_SOFFICE)
  else if (os === 'darwin') candidates.push(...MAC_SOFFICE)
  else candidates.push(...LINUX_SOFFICE)

  for (const c of candidates) {
    if (existsSync(c)) {
      const v = await version(c, ['--version'])
      return { found: true, path: c, version: v ?? 'LibreOffice (version unknown)' }
    }
  }
  // PATH lookup
  for (const name of ['soffice', 'libreoffice']) {
    const p = await which(name)
    if (p) {
      const v = await version(p, ['--version'])
      return { found: true, path: p, version: v ?? 'LibreOffice (version unknown)' }
    }
  }
  return { found: false, path: null, version: null }
}

let cache: ToolStatus | null = null

export async function detectTools(force = false): Promise<ToolStatus> {
  if (cache && !force) return cache
  const [ffmpeg, libreoffice] = await Promise.all([detectFfmpeg(), detectLibreOffice()])
  cache = { ffmpeg, libreoffice }
  logger.info(
    `Tools: ffmpeg ${ffmpeg.found ? `OK (${ffmpeg.bundled ? 'bundled' : ffmpeg.path})` : 'NOT FOUND'} · LibreOffice ${
      libreoffice.found ? `OK (${libreoffice.path})` : 'NOT FOUND'
    }`
  )
  return cache
}

export function getFfmpegPath(): string | null {
  return cache?.ffmpeg.path ?? bundledFfmpeg
}
export function getFfprobePath(): string | null {
  return bundledFfprobe
}
export function getLibreOfficePath(): string | null {
  return cache?.libreoffice.path ?? null
}
export function invalidateToolCache(): void {
  cache = null
}
