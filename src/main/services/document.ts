import { spawn } from 'child_process'
import { mkdtemp, readdir, rename, copyFile, unlink, mkdir } from 'fs/promises'
import { tmpdir } from 'os'
import { join, basename, extname } from 'path'
import { pathToFileURL } from 'url'
import { JobContext, JobError } from './router-types'
import { getLibreOfficePath } from './detect'
import { stripExt } from './naming'

// LibreOffice export filters per target extension (filter names are space-separated, passed as one argv token)
const FILTER: Record<string, string> = {
  pdf: 'pdf',
  docx: 'docx:MS Word 2007 XML',
  doc: 'doc:MS Word 97',
  odt: 'odt:writer8',
  txt: 'txt:Text',
  rtf: 'rtf:Rich Text Format',
  html: 'html:XHTML Writer File',
  xlsx: 'xlsx:Calc MS Excel 2007 XML',
  xls: 'xls:MS Excel 97',
  csv: 'csv:Text - txt - csv (StarCalc)',
  ods: 'ods:calc8',
  pptx: 'pptx:Impress MS PowerPoint 2007 XML',
  ppt: 'ppt:MS PowerPoint 97',
  odp: 'odp:impress8'
}

let profileSeq = 0

async function move(src: string, dst: string): Promise<void> {
  try {
    await rename(src, dst)
  } catch {
    await copyFile(src, dst)
    await unlink(src).catch(() => undefined)
  }
}

/**
 * Convert an office document to `targetExt` using a headless LibreOffice instance.
 * A unique UserInstallation profile is used so multiple conversions can run in parallel.
 */
export async function convertDocument(
  input: string,
  outputPath: string,
  targetExt: string,
  ctx: JobContext
): Promise<string> {
  const soffice = getLibreOfficePath()
  if (!soffice) {
    throw new JobError(
      'LibreOffice is required for document conversion but was not found. Install LibreOffice or set its path in Settings.'
    )
  }
  const filter = FILTER[targetExt] ?? targetExt
  const outDir = await mkdtemp(join(tmpdir(), 'morphix-lo-'))
  const profileDir = join(tmpdir(), `morphix-lo-profile-${process.pid}-${profileSeq++}`)
  await mkdir(profileDir, { recursive: true })

  const args = [
    '--headless',
    '--norestore',
    '--nologo',
    '--nofirststartwizard',
    `-env:UserInstallation=${pathToFileURL(profileDir).href}`,
    '--convert-to',
    filter,
    '--outdir',
    outDir,
    input
  ]

  ctx.log('info', `libreoffice --convert-to ${filter}`)
  ctx.onProgress(10, 'Launching LibreOffice')

  await new Promise<void>((resolve, reject) => {
    const child = spawn(soffice, args, { windowsHide: true })
    let stderr = ''
    let ramp = 12
    const timer = setInterval(() => {
      ramp = Math.min(88, ramp + 6)
      ctx.onProgress(ramp, 'Converting')
    }, 600)
    const watchdog = setTimeout(() => {
      child.kill('SIGKILL')
      reject(new JobError('LibreOffice conversion timed out.'))
    }, 180000)

    ctx.registerKill(() => {
      clearInterval(timer)
      clearTimeout(watchdog)
      child.kill('SIGKILL')
    })
    child.stderr?.on('data', (d) => (stderr += d.toString()))
    child.on('error', (err) => {
      clearInterval(timer)
      clearTimeout(watchdog)
      reject(new JobError(err.message))
    })
    child.on('close', (code) => {
      clearInterval(timer)
      clearTimeout(watchdog)
      if (code === 0) resolve()
      else reject(new JobError(stderr.split('\n').filter(Boolean).slice(-3).join(' ') || `LibreOffice exited with code ${code}`))
    })
  })

  // LibreOffice writes <stem>.<ext> into outDir. Locate and move it to the resolved output path.
  const produced = await readdir(outDir)
  const stem = stripExt(input)
  let made =
    produced.find((f) => stripExt(f) === stem && extname(f).slice(1).toLowerCase() === targetExt) ??
    produced.find((f) => extname(f).slice(1).toLowerCase() === targetExt) ??
    produced[0]
  if (!made) throw new JobError('LibreOffice did not produce an output file.')
  ctx.onProgress(94, 'Finalising')
  await move(join(outDir, made), outputPath)
  ctx.onProgress(100, 'Done')
  return outputPath
}

/** Convert any office doc to a temporary PDF (used for presentation→images path). */
export async function convertToTempPdf(input: string, ctx: JobContext): Promise<string> {
  const outDir = await mkdtemp(join(tmpdir(), 'morphix-lo-'))
  const tmp = join(outDir, `${stripExt(input)}.pdf`)
  await convertDocument(input, tmp, 'pdf', ctx)
  return tmp
}

/** Minimal context for one-off conversions outside the job queue (e.g. previews). */
function silentCtx(): JobContext {
  return {
    onProgress: () => undefined,
    log: () => undefined,
    settings: {} as JobContext['settings'],
    tools: {} as JobContext['tools'],
    signal: new AbortController().signal,
    targetFormat: 'html',
    registerKill: () => undefined
  }
}

/** Render a document to a temporary HTML file via LibreOffice (used by the preview pane). */
export async function convertToPreviewHtml(input: string): Promise<string | null> {
  if (!getLibreOfficePath()) return null
  try {
    const outDir = await mkdtemp(join(tmpdir(), 'morphix-prev-'))
    const tmp = join(outDir, `${stripExt(input)}.html`)
    await convertDocument(input, tmp, 'html', silentCtx())
    return tmp
  } catch {
    return null
  }
}

export function isOfficeConvertible(targetExt: string): boolean {
  return targetExt in FILTER || targetExt === 'pdf'
}

void basename
