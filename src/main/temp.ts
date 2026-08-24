import { app } from 'electron'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { logInfo, logWarn } from './logs'

/** app temp / morphix / <session-uuid> / <job-uuid> / <filename> */
const SESSION = crypto.randomUUID()

export function root(): string {
  return path.join(app.getPath('temp'), 'morphix')
}

export function sessionDir(): string {
  return path.join(root(), SESSION)
}

export function jobDir(jobId: string): string {
  const d = path.join(sessionDir(), jobId)
  fs.mkdirSync(d, { recursive: true })
  return d
}

export function jobPath(jobId: string, filename: string): string {
  return path.join(jobDir(jobId), filename)
}

export async function clearJob(jobId: string): Promise<void> {
  await fsp.rm(path.join(sessionDir(), jobId), { recursive: true, force: true }).catch(() => {})
}

export function clearSessionSync(): void {
  try {
    fs.rmSync(sessionDir(), { recursive: true, force: true })
  } catch {
    /* best effort on quit */
  }
}

/** Leftovers from a crash/force-quit: drop morphix temp dirs older than 24h. */
export async function sweep(): Promise<void> {
  const r = root()
  let entries: string[]
  try {
    entries = await fsp.readdir(r)
  } catch {
    return
  }
  const cutoff = Date.now() - 24 * 3600 * 1000
  for (const e of entries) {
    if (e === SESSION) continue
    const p = path.join(r, e)
    try {
      const st = await fsp.stat(p)
      if (st.mtimeMs < cutoff) {
        await fsp.rm(p, { recursive: true, force: true })
        logInfo(`Swept stale temp workspace ${e}`)
      }
    } catch {
      /* ignore */
    }
  }
}

export class DiskFullError extends Error {
  code = 'ENOSPC'
}

export class CollisionError extends Error {
  constructor(public dest: string) {
    super(`File exists: ${dest}`)
  }
}

/**
 * Move a finished temp artifact to its destination.
 * rename() on the same volume, copy+verify+unlink across volumes — the destination
 * never sees a partial file.
 */
export async function commit(
  tempPath: string,
  destDir: string,
  filename: string,
  overwrite: 'rename' | 'ask' | 'overwrite'
): Promise<string> {
  await fsp.mkdir(destDir, { recursive: true })
  let dest = path.join(destDir, filename)

  if (await exists(dest)) {
    if (overwrite === 'ask') throw new CollisionError(dest)
    if (overwrite === 'rename') dest = await nextFreeName(destDir, filename)
    // 'overwrite' falls through and replaces.
  }

  try {
    await fsp.rename(tempPath, dest)
  } catch (e: any) {
    if (e?.code !== 'EXDEV') throw wrap(e)
    // Cross-volume: copy to a sibling temp name, verify size, swap in, drop the source.
    const staging = `${dest}.morphix-part`
    try {
      await fsp.copyFile(tempPath, staging)
      const [a, b] = await Promise.all([fsp.stat(tempPath), fsp.stat(staging)])
      if (a.size !== b.size) throw new Error('Copy verification failed (size mismatch)')
      await fsp.rename(staging, dest)
      await fsp.unlink(tempPath).catch(() => {})
    } catch (err: any) {
      await fsp.rm(staging, { force: true }).catch(() => {})
      throw wrap(err)
    }
  }
  return dest
}

function wrap(e: any): Error {
  if (e?.code === 'ENOSPC') {
    const d = new DiskFullError('Not enough space on the destination. The result is still in the temp workspace.')
    return d
  }
  return e instanceof Error ? e : new Error(String(e))
}

/** report.pdf → "report (1).pdf" → "report (2).pdf" (Explorer/Files convention). */
export async function nextFreeName(dir: string, filename: string): Promise<string> {
  const ext = path.extname(filename)
  const stem = path.basename(filename, ext)
  for (let i = 1; i < 10000; i++) {
    const candidate = path.join(dir, `${stem} (${i})${ext}`)
    if (!(await exists(candidate))) return candidate
  }
  throw new Error('Could not find a free filename')
}

export async function exists(p: string): Promise<boolean> {
  try {
    await fsp.access(p)
    return true
  } catch {
    return false
  }
}

export function initTemp(): void {
  fs.mkdirSync(sessionDir(), { recursive: true })
  sweep().catch((e) => logWarn(`Temp sweep failed: ${e.message}`))
}
