import fsp from 'node:fs/promises'
import path from 'node:path'
import type { Artifact, FileRef, Job, JobResult, Settings } from '@shared/types'
import { kindOf, mimeOf } from '@shared/formats'
import {
  basename,
  formatBytes,
  formatDuration,
  formatRanges,
  padPage,
  percentDelta,
  renderPattern,
  sanitize
} from '@shared/naming'
import { jobDir, jobPath } from '../temp'
import * as image from './image'
import * as pdf from './pdf'
import * as render from './pdfrender'
import * as media from './media'
import * as docs from './docs'

export interface RunCtx {
  jobId: string
  /** Temp subdirectory owned by this run (jobDir(runId)). */
  runId: string
  signal: AbortSignal
  settings: Settings
  onProgress: (p: number) => void
}

/** Default output filename from the user's pattern. */
function outName(job: Job, input: FileRef, ext: string, tool?: string): string {
  return renderPattern(job.options.pattern || '{name}_morphix.{ext}', {
    name: basename(input.name),
    ext,
    tool
  })
}

/** Every artifact knows its own format — the metadata block reads it straight off. */
function baseMeta(filename: string, size: number): Artifact['meta'] {
  const ext = path.extname(filename).slice(1).toLowerCase()
  return { format: ext.toUpperCase(), mime: mimeOf(ext), modified: Date.now(), ...(size ? {} : {}) }
}

async function write(jobId: string, filename: string, bytes: Uint8Array | Buffer, subdir?: string): Promise<Artifact> {
  const dir = subdir ? path.join(jobDir(jobId), subdir) : jobDir(jobId)
  await fsp.mkdir(dir, { recursive: true })
  const p = path.join(dir, filename)
  await fsp.writeFile(p, bytes)
  return { tempPath: p, filename, subdir, size: bytes.byteLength, meta: baseMeta(filename, bytes.byteLength) }
}

async function statArtifact(tempPath: string, filename: string, subdir?: string): Promise<Artifact> {
  const st = await fsp.stat(tempPath)
  return { tempPath, filename, subdir, size: st.size, meta: baseMeta(filename, st.size) }
}

const sizeDiff = (a: number, b: number): string => `${formatBytes(a)} → ${formatBytes(b)}`

export async function runJob(job: Job, ctx: RunCtx): Promise<JobResult> {
  const [first] = job.inputs
  const o = job.options

  switch (job.tool) {
    // ───────────────────────────── convert ─────────────────────────────
    case 'convert':
      return convert(job, ctx)

    // ───────────────────────────── pdf ─────────────────────────────
    case 'pdf.merge': {
      const bytes = await pdf.merge(job.inputs.map((f) => f.path), o.stripMetadata)
      const pages = await render.pageCount(bytes)
      const art = await write(ctx.runId, outName(job, first, 'pdf', 'merged'), bytes)
      const inSize = job.inputs.reduce((s, f) => s + f.size, 0)
      const inPages = job.inputs.reduce((s, f) => s + (f.meta.pages ?? 0), 0)
      return {
        artifacts: [{ ...art, meta: { ...art.meta, pages } }],
        diff: `${job.inputs.length} files · ${inPages} pages → ${pages} pages · ${sizeDiff(inSize, art.size)}`,
        elapsedMs: 0
      }
    }

    case 'pdf.split': {
      const total = first.meta.pages ?? (await render.pageCount(first.path))
      const ranges: number[][] = o.ranges?.length ? o.ranges : everyPage(total)
      const parts = await pdf.split(first.path, ranges, o.stripMetadata)
      const stem = basename(first.name)
      const artifacts: Artifact[] = []
      for (const part of parts) {
        const label =
          part.pages.length === 1
            ? `p${padPage(part.pages[0], total)}`
            : `p${part.pages[0]}-${part.pages[part.pages.length - 1]}`
        const a = await write(ctx.runId, sanitize(`${stem}_${label}.pdf`), part.bytes)
        artifacts.push({ ...a, meta: { ...a.meta, pages: part.pages.length } })
      }
      const out = artifacts.reduce((s, a) => s + a.size, 0)
      return {
        artifacts,
        diff: `${total} pages → ${artifacts.length} files · ${sizeDiff(first.size, out)}`,
        elapsedMs: 0
      }
    }

    case 'pdf.removePages': {
      const total = first.meta.pages ?? 0
      const bytes = await pdf.removePages(first.path, o.pages ?? [], o.stripMetadata)
      const pages = await render.pageCount(bytes)
      const art = await write(ctx.runId, outName(job, first, 'pdf'), bytes)
      return {
        artifacts: [{ ...art, meta: { ...art.meta, pages } }],
        diff: `${total} pages → ${pages} pages · ${sizeDiff(first.size, art.size)}`,
        elapsedMs: 0
      }
    }

    case 'pdf.extractPages': {
      const pages: number[] = o.pages ?? []
      const bytes = await pdf.extractPages(first.path, pages, o.stripMetadata)
      const art = await write(
        ctx.runId,
        sanitize(`${basename(first.name)}_p${formatRanges(pages).replace(/,/g, ',')}.pdf`),
        bytes
      )
      return {
        artifacts: [{ ...art, meta: { ...art.meta, pages: pages.length } }],
        diff: `${first.meta.pages ?? '?'} pages → ${pages.length} pages · ${sizeDiff(first.size, art.size)}`,
        elapsedMs: 0
      }
    }

    case 'pdf.rotate': {
      const bytes = await pdf.rotate(first.path, o.rotations ?? {}, o.stripMetadata)
      const art = await write(ctx.runId, outName(job, first, 'pdf', 'rotated'), bytes)
      const n = Object.keys(o.rotations ?? {}).length
      return {
        artifacts: [{ ...art, meta: { ...art.meta, pages: first.meta.pages } }],
        diff: `${n} of ${first.meta.pages ?? '?'} pages rotated · ${sizeDiff(first.size, art.size)}`,
        elapsedMs: 0
      }
    }

    case 'pdf.reorder': {
      const bytes = await pdf.reorder(first.path, o.order ?? [], o.stripMetadata)
      const art = await write(ctx.runId, outName(job, first, 'pdf', 'reordered'), bytes)
      return {
        artifacts: [{ ...art, meta: { ...art.meta, pages: (o.order ?? []).length } }],
        diff: `${first.meta.pages ?? '?'} pages reordered · ${sizeDiff(first.size, art.size)}`,
        elapsedMs: 0
      }
    }

    case 'pdf.compress': {
      const r = await pdf.compress(first.path, o.preset ?? 'ebook', ctx)
      const art = await write(ctx.runId, outName(job, first, 'pdf', 'compressed'), r.bytes)
      return {
        artifacts: [{ ...art, meta: { ...art.meta, pages: first.meta.pages } }],
        diff: `${sizeDiff(first.size, art.size)} (${percentDelta(first.size, art.size)})`,
        note: r.note,
        elapsedMs: 0
      }
    }

    case 'pdf.edit': {
      const items = Array.isArray(o.items) ? o.items : []
      if (!items.length) throw new Error('Nothing to apply — add text, images or boxes first')
      const r = await pdf.edit(first.path, items, { flatten: o.flatten, stripMetadata: o.stripMetadata })
      const art = await write(ctx.runId, outName(job, first, 'pdf', 'edited'), r.bytes)
      const pages = new Set(items.map((i: { page: number }) => i.page)).size
      return {
        artifacts: [{ ...art, meta: { ...art.meta, pages: first.meta.pages } }],
        diff: `${items.length} edit${items.length > 1 ? 's' : ''} on ${pages} page${pages > 1 ? 's' : ''} · ${sizeDiff(first.size, art.size)}`,
        note: r.flattened.length
          ? `${r.flattened.length} page${r.flattened.length === 1 ? '' : 's'} exported as images`
          : undefined,
        elapsedMs: 0
      }
    }

    case 'pdf.watermark': {
      const bytes = await pdf.watermark(first.path, { mode: 'text', ...o }, ctx.jobId)
      const art = await write(ctx.runId, outName(job, first, 'pdf', 'watermarked'), bytes)
      return {
        artifacts: [{ ...art, meta: { ...art.meta, pages: first.meta.pages } }],
        diff: `${first.meta.pages ?? '?'} pages watermarked · ${sizeDiff(first.size, art.size)}`,
        elapsedMs: 0
      }
    }

    case 'pdf.pageNumbers': {
      const bytes = await pdf.pageNumbers(first.path, o)
      const art = await write(ctx.runId, outName(job, first, 'pdf', 'numbered'), bytes)
      return {
        artifacts: [{ ...art, meta: { ...art.meta, pages: first.meta.pages } }],
        diff: `${first.meta.pages ?? '?'} pages numbered · ${sizeDiff(first.size, art.size)}`,
        elapsedMs: 0
      }
    }

    case 'pdf.protect': {
      const r = await pdf.protect(first.path, o, ctx)
      const art = await write(ctx.runId, outName(job, first, 'pdf', 'protected'), r.bytes)
      return {
        artifacts: [{ ...art, meta: { ...art.meta, pages: first.meta.pages, encrypted: true } }],
        diff: `${first.meta.pages ?? '?'} pages · encrypted · ${sizeDiff(first.size, art.size)}`,
        note: r.note,
        elapsedMs: 0
      }
    }

    case 'pdf.unlock': {
      const r = await pdf.unlock(first.path, o.password ?? '', ctx)
      const art = await write(ctx.runId, outName(job, first, 'pdf', 'unlocked'), r.bytes)
      return {
        artifacts: [{ ...art, meta: { ...art.meta, pages: first.meta.pages, encrypted: false } }],
        diff: `Password removed · ${sizeDiff(first.size, art.size)}`,
        note: r.note,
        elapsedMs: 0
      }
    }

    case 'pdf.toImages':
      return pdfToImages(job, ctx)

    case 'pdf.fromImages': {
      const bytes = await pdf.fromImages(job.inputs.map((f) => f.path), o)
      const art = await write(ctx.runId, outName(job, first, 'pdf'), bytes)
      const inSize = job.inputs.reduce((s, f) => s + f.size, 0)
      return {
        artifacts: [{ ...art, meta: { ...art.meta, pages: job.inputs.length } }],
        diff: `${job.inputs.length} images → PDF · ${job.inputs.length} pages · ${sizeDiff(inSize, art.size)}`,
        elapsedMs: 0
      }
    }

    // ───────────────────────────── image ─────────────────────────────
    case 'image.resize':
    case 'image.crop':
    case 'image.compress':
    case 'image.convert':
    case 'image.rotate':
      return imageOp(job, ctx)

    case 'image.ico': {
      const sizes: number[] = o.sizes?.length ? o.sizes : [16, 32, 48, 64, 128, 256]
      const buf = await image.encodeIco(first.path, sizes)
      const art = await write(ctx.runId, outName(job, first, 'ico'), buf)
      return {
        artifacts: [{ ...art, meta: { ...art.meta, format: 'ICO' } }],
        diff: `${first.meta.width}×${first.meta.height} → ICO · ${sizes.join('/')} px · ${sizeDiff(first.size, art.size)}`,
        elapsedMs: 0
      }
    }

    // ───────────────────────────── video / audio ─────────────────────────────
    default:
      return media.runMediaJob(job, ctx, {
        outName: (ext, tool) => outName(job, first, ext, tool),
        statArtifact
      })
  }
}

function everyPage(total: number): number[][] {
  return Array.from({ length: total }, (_, i) => [i + 1])
}

// ───────────────────────────── convert dispatch ─────────────────────────────

async function convert(job: Job, ctx: RunCtx): Promise<JobResult> {
  const first = job.inputs[0]
  const target: string = job.options.target
  const srcKind = first.kind
  const dstKind = kindOf(target)

  if (srcKind === 'image' && dstKind === 'image') return imageOp(job, ctx)
  if (srcKind === 'pdf' && dstKind === 'image') return pdfToImages(job, ctx)
  if (srcKind === 'image' && target === 'pdf') {
    const bytes = await pdf.fromImages([first.path], job.options)
    const art = await write(ctx.runId, outName(job, first, 'pdf'), bytes)
    return {
      artifacts: [{ ...art, meta: { ...art.meta, pages: 1 } }],
      diff: `${first.ext.toUpperCase()} → PDF · 1 page · ${sizeDiff(first.size, art.size)}`,
      elapsedMs: 0
    }
  }
  if (srcKind === 'video' || srcKind === 'audio') {
    return media.runMediaJob(job, ctx, {
      outName: (ext, tool) => outName(job, first, ext, tool),
      statArtifact
    })
  }
  // Slides/documents → images: LibreOffice's CLI only ever writes the FIRST slide, so go
  // via PDF and rasterize every page with pdfjs. That's what "PNG per slide" means.
  if (dstKind === 'image') return docToImages(job, ctx)

  if (first.ext === 'pdf' && job.options.target === 'txt') return pdfToText(job, ctx)

  // Everything else is a document conversion.
  return docConvert(job, ctx)
}

async function pdfToText(job: Job, ctx: RunCtx): Promise<JobResult> {
  const first = job.inputs[0]
  const text = await render.extractText(first.path)
  if (!text.trim()) throw new Error('This PDF has no text layer (scanned pages need OCR)')
  const art = await write(ctx.runId, outName(job, first, 'txt'), Buffer.from(text, 'utf8'))
  return { artifacts: [art], diff: `PDF → TXT · ${sizeDiff(first.size, art.size)}`, elapsedMs: 0 }
}

async function docToImages(job: Job, ctx: RunCtx): Promise<JobResult> {
  const first = job.inputs[0]
  const o = job.options
  const format: 'png' | 'jpg' = o.target === 'jpg' || o.target === 'jpeg' ? 'jpg' : 'png'
  const dpi: number = o.dpi ?? 150
  const stem = basename(first.name)

  const pdfPath = await docs.convert(first.path, 'pdf', jobDir(ctx.runId), ctx)
  ctx.onProgress(0.5)

  const imgs = await render.toImages(pdfPath, {
    format,
    dpi,
    quality: o.quality,
    onProgress: (p) => ctx.onProgress(0.5 + p * 0.5),
    signal: ctx.signal
  })
  await fsp.rm(pdfPath, { force: true }).catch(() => {})

  const artifacts: Artifact[] = []
  for (const img of imgs) {
    const a = await write(ctx.runId, `${stem}_p${padPage(img.page, imgs.length)}.${format}`, img.buffer, stem)
    artifacts.push({ ...a, meta: { ...a.meta, width: img.width, height: img.height } })
  }
  const out = artifacts.reduce((s, a) => s + a.size, 0)
  return {
    artifacts,
    diff: `${first.ext.toUpperCase()} → ${format.toUpperCase()} · ${artifacts.length} images · ${dpi} DPI · ${sizeDiff(first.size, out)}`,
    note: `Saved into a "${stem}" subfolder`,
    elapsedMs: 0
  }
}

async function imageOp(job: Job, ctx: RunCtx): Promise<JobResult> {
  const first = job.inputs[0]
  const o = job.options
  const target: string = (o.target || first.ext).toLowerCase()
  const r = await image.transform(first.path, {
    target,
    quality: o.quality,
    // Palette quantization is lossy: only when the user explicitly asked to compress.
    quantizePng: job.tool === 'image.compress',
    resize: o.resize,
    crop: o.crop,
    scale: o.scale,
    rotate: job.tool === 'image.rotate' ? o.rotate : undefined,
    flipH: job.tool === 'image.rotate' ? o.flipH : undefined,
    flipV: job.tool === 'image.rotate' ? o.flipV : undefined,
    stripMetadata: o.stripMetadata
  })
  ctx.onProgress(0.9)
  const art = await write(ctx.runId, outName(job, first, target, toolToken(job.tool)), r.buffer)
  const dims =
    first.meta.width && (first.meta.width !== r.width || first.meta.height !== r.height)
      ? `${first.meta.width}×${first.meta.height} → ${r.width}×${r.height} · `
      : `${r.width}×${r.height} · `
  const fmt =
    first.ext.toUpperCase() !== target.toUpperCase() ? `${first.ext.toUpperCase()} → ${target.toUpperCase()} · ` : ''
  return {
    artifacts: [{ ...art, meta: { ...art.meta, width: r.width, height: r.height, format: target.toUpperCase() } }],
    diff: `${dims}${fmt}${sizeDiff(first.size, art.size)}`,
    elapsedMs: 0
  }
}

function toolToken(tool: string): string | undefined {
  const m: Record<string, string> = {
    'image.resize': 'resized',
    'image.crop': 'cropped',
    'image.compress': 'compressed',
    'image.convert': 'converted',
    'image.rotate': 'rotated'
  }
  return m[tool]
}

/** PDF → images lands in a subfolder named after the source — never 40 loose files. */
async function pdfToImages(job: Job, ctx: RunCtx): Promise<JobResult> {
  const first = job.inputs[0]
  const o = job.options
  const format: 'png' | 'jpg' = (o.target === 'jpg' || o.target === 'jpeg' ? 'jpg' : 'png') as 'png' | 'jpg'
  const dpi: number = o.dpi ?? 150
  const stem = basename(first.name)
  const pages: number[] | undefined = o.pages?.length ? o.pages : undefined

  const imgs = await render.toImages(first.path, {
    format,
    dpi,
    pages,
    quality: o.quality,
    onProgress: ctx.onProgress,
    signal: ctx.signal
  })
  const total = first.meta.pages ?? imgs.length
  const artifacts: Artifact[] = []
  for (const img of imgs) {
    const a = await write(ctx.runId, `${stem}_p${padPage(img.page, total)}.${format}`, img.buffer, stem)
    artifacts.push({ ...a, meta: { ...a.meta, width: img.width, height: img.height } })
  }
  const out = artifacts.reduce((s, a) => s + a.size, 0)
  return {
    artifacts,
    diff: `PDF → ${format.toUpperCase()} · ${artifacts.length} images · ${dpi} DPI · ${sizeDiff(first.size, out)}`,
    note: `Saved into a "${stem}" subfolder`,
    elapsedMs: 0
  }
}

async function docConvert(job: Job, ctx: RunCtx): Promise<JobResult> {
  const first = job.inputs[0]
  const target: string = job.options.target
  const outPath = await docs.convert(first.path, target, jobDir(ctx.runId), ctx)
  const desired = outName(job, first, target)
  const finalPath = path.join(jobDir(ctx.runId), desired)
  if (outPath !== finalPath) await fsp.rename(outPath, finalPath)

  const art = await statArtifact(finalPath, desired)
  let pages: number | undefined
  if (target === 'pdf') pages = await render.pageCount(finalPath).catch(() => undefined)
  return {
    artifacts: [{ ...art, meta: { ...art.meta, pages, format: target.toUpperCase() } }],
    diff:
      `${first.ext.toUpperCase()} → ${target.toUpperCase()} · ` +
      (pages ? `${pages} pages · ` : '') +
      sizeDiff(first.size, art.size),
    elapsedMs: 0
  }
}

export const helpers = { sizeDiff, formatDuration }
