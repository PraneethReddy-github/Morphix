import { spawn } from 'node:child_process'
import fsp from 'node:fs/promises'
import path from 'node:path'
import type { FileMeta } from '@shared/types'
import { loProfileArg, loProfileDir, sofficePath } from '../engines'
import { logCommand, logWarn } from './../logs'
import type { RunCtx } from './router'

/** LibreOffice's --convert-to filter name for targets that need an explicit one. */
const FILTERS: Record<string, string> = {
  txt: 'txt:Text (encoded):UTF8',
  html: 'html:HTML (StarWriter)',
  csv: 'csv:Text - txt - csv (StarCalc):44,34,76,1',
  pdf: 'pdf'
}

const SHEETS = new Set(['xlsx', 'xls', 'ods', 'csv'])

function filterFor(target: string, srcExt: string): string {
  if (target === 'txt' && SHEETS.has(srcExt)) return 'csv'
  if (target === 'html' && SHEETS.has(srcExt)) return 'html:HTML (StarCalc)'
  if (target === 'png') return 'png'
  return FILTERS[target] ?? target
}

/**
 * Convert with the headless CLI into `outDir`. Returns the produced file's path.
 * Each job gets a private user profile so parallel conversions don't collide on the
 * shared LibreOffice profile lock.
 */
export async function convert(input: string, target: string, outDir: string, ctx: RunCtx): Promise<string> {
  const soffice = sofficePath()
  if (!soffice) {
    throw new Error('LibreOffice not found. Install it, or set the path in Settings → Engines.')
  }

  const srcExt = path.extname(input).slice(1).toLowerCase()
  const args = [
    '--headless',
    '--norestore',
    '--invisible',
    '--nolockcheck',
    loProfileArg(ctx.runId),
    // A PDF has no import filter by default ("no export filter … aborting") — it must be
    // opened as a Writer document explicitly before it can be exported to DOCX/ODT/TXT/…
    ...(srcExt === 'pdf' ? ['--infilter=writer_pdf_import'] : []),
    // HTML opens in Writer/Web, which has no DOCX/ODT export; load it as a normal Writer doc.
    ...(srcExt === 'html' || srcExt === 'htm' ? ['--infilter=HTML (StarWriter)'] : []),
    '--convert-to',
    filterFor(target, srcExt),
    '--outdir',
    outDir,
    input
  ]

  logCommand(soffice, args, ctx.jobId)
  let stderr: string
  try {
    stderr = await run(soffice, args, ctx)
  } finally {
    // Each run gets a fresh ~0.3 MB profile; without this they pile up in tmp forever.
    await fsp.rm(loProfileDir(ctx.runId), { recursive: true, force: true }).catch(() => {})
  }

  // LibreOffice names the output <input-stem>.<target> and ignores the filter suffix.
  const produced = path.join(outDir, `${path.basename(input, path.extname(input))}.${target}`)
  try {
    await fsp.access(produced)
  } catch {
    throw new Error(`LibreOffice produced no output${stderr ? ` — ${stderr.slice(-300)}` : ''}`)
  }
  return produced
}

function run(bin: string, args: string[], ctx: RunCtx): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { windowsHide: true })
    let err = ''
    // LibreOffice gives no progress; move the bar so the UI doesn't look hung.
    let p = 0.05
    const tick = setInterval(() => {
      p = Math.min(p + 0.05, 0.9)
      ctx.onProgress(p)
    }, 400)

    const onAbort = (): void => {
      child.kill('SIGTERM')
      setTimeout(() => child.kill('SIGKILL'), 2000)
    }
    ctx.signal.addEventListener('abort', onAbort, { once: true })

    child.stderr.on('data', (d) => (err += d.toString()))
    child.on('error', (e) => {
      clearInterval(tick)
      ctx.signal.removeEventListener('abort', onAbort)
      reject(new Error(`Could not start LibreOffice: ${e.message}`))
    })
    child.on('close', (code) => {
      clearInterval(tick)
      ctx.signal.removeEventListener('abort', onAbort)
      if (ctx.signal.aborted) return reject(new Error('Cancelled'))
      if (code !== 0) return reject(new Error(`LibreOffice exited ${code}${err ? ` — ${err.slice(-300)}` : ''}`))
      ctx.onProgress(1)
      resolve(err)
    })
  })
}

/** Fast in-app DOCX preview — no LibreOffice needed. Rendered in a sandboxed iframe. */
export async function docxToHtml(file: string): Promise<string> {
  const mammoth = await import('mammoth')
  const { value, messages } = await mammoth.convertToHtml({ path: file })
  for (const m of messages) if (m.type === 'error') logWarn(`mammoth: ${m.message}`)
  return value
}

export async function probe(file: string): Promise<FileMeta> {
  try {
    const st = await fsp.stat(file)
    return {
      format: path.extname(file).slice(1).toUpperCase(),
      created: st.birthtimeMs || undefined,
      modified: st.mtimeMs
    }
  } catch {
    return {}
  }
}
