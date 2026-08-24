import { dialog } from 'electron'
import { existsSync, mkdirSync } from 'fs'
import { basename, dirname, extname, join } from 'path'
import type { AppSettings } from '@shared/types'

export function stripExt(file: string): string {
  const b = basename(file)
  const e = extname(b)
  return e ? b.slice(0, -e.length) : b
}

export function ensureDir(dir: string): string {
  mkdirSync(dir, { recursive: true })
  return dir
}

/** Directory where outputs for a given input should land. */
export function outputDirFor(inputPath: string, settings: AppSettings): string {
  if (settings.sameAsInput || !settings.outputDir) return dirname(inputPath)
  return settings.outputDir
}

/** Build the default output filename from the naming rules. */
export function buildFileName(inputPath: string, targetExt: string, settings: AppSettings): string {
  const stem = stripExt(inputPath)
  const prefix = settings.filenamePrefix ?? ''
  const suffix = settings.filenameSuffix ?? ''
  const ext = targetExt.replace(/^\./, '')
  return `${prefix}${stem}${suffix}.${ext}`
}

function uniquePath(p: string): string {
  if (!existsSync(p)) return p
  const dir = dirname(p)
  const ext = extname(p)
  const stem = basename(p, ext)
  let i = 1
  let candidate = join(dir, `${stem}_${i}${ext}`)
  while (existsSync(candidate)) {
    i += 1
    candidate = join(dir, `${stem}_${i}${ext}`)
  }
  return candidate
}

/**
 * Resolve a concrete, writable output path honouring the overwrite policy.
 * Returns null if the user chose to skip on conflict.
 */
export async function resolveOutputPath(
  inputPath: string,
  targetExt: string,
  settings: AppSettings,
  opts: { dir?: string; name?: string } = {}
): Promise<string | null> {
  const dir = ensureDir(opts.dir ?? outputDirFor(inputPath, settings))
  const name = opts.name ?? buildFileName(inputPath, targetExt, settings)
  const full = join(dir, name)

  if (!existsSync(full)) return full

  switch (settings.overwrite) {
    case 'overwrite':
      return full
    case 'rename':
      return uniquePath(full)
    case 'ask':
    default: {
      const { response } = await dialog.showMessageBox({
        type: 'question',
        buttons: ['Overwrite', 'Keep Both', 'Skip'],
        defaultId: 1,
        cancelId: 2,
        title: 'File already exists',
        message: `"${name}" already exists in the output folder.`,
        detail: 'Choose how Morphix should handle the existing file.'
      })
      if (response === 0) return full
      if (response === 1) return uniquePath(full)
      return null
    }
  }
}

/** A dedicated sub-directory for operations that emit many files (split, pdf→images). */
export function outputSubDir(inputPath: string, settings: AppSettings, label: string): string {
  const base = outputDirFor(inputPath, settings)
  const stem = stripExt(inputPath)
  return ensureDir(uniqueDir(join(base, `${stem}_${label}`)))
}

/** Sub-directory rooted at an explicit base dir + stem (used when the input is a temp file). */
export function outputSubDirAt(baseDir: string, stem: string, label: string): string {
  return ensureDir(uniqueDir(join(baseDir, `${stem}_${label}`)))
}

function uniqueDir(p: string): string {
  if (!existsSync(p)) return p
  let i = 1
  let candidate = `${p}_${i}`
  while (existsSync(candidate)) {
    i += 1
    candidate = `${p}_${i}`
  }
  return candidate
}
