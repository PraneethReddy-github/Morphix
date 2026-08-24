import { spawn } from 'node:child_process'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib'
import type { PDFFont, PDFImage, PDFPage } from 'pdf-lib'
import type { FileMeta } from '@shared/types'
import { gsPath, qpdfPath } from '../engines'
import { logCommand, logInfo, logWarn } from '../logs'
import { jobDir } from '../temp'
import type { RunCtx } from './router'
import * as image from './image'

export interface WatermarkOptions {
  mode: 'text' | 'image'
  text?: string
  imagePath?: string
  fontSize?: number
  opacity?: number
  angle?: number
  color?: string
  position?: Grid9
  pages?: number[]
}

export interface PageNumberOptions {
  format?: string
  fontSize?: number
  position?: 'bottom-center' | 'bottom-left' | 'bottom-right' | 'top-center' | 'top-left' | 'top-right'
  startAt?: number
  margin?: number
  skipFirst?: boolean
  color?: string
}

type Grid9 =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'middle-left'
  | 'center'
  | 'middle-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right'

// ───────────────────────────── in-memory core ─────────────────────────────

const read = (p: string): Promise<Buffer> => fsp.readFile(p)

async function open(p: string): Promise<PDFDocument> {
  return PDFDocument.load(await read(p), { ignoreEncryption: true })
}

interface Meta {
  title?: string
  author?: string
  subject?: string
  keywords?: string
  creator?: string
  producer?: string
  created?: Date
  modified?: Date
}

const grab = (d: PDFDocument): Meta => ({
  title: d.getTitle(),
  author: d.getAuthor(),
  subject: d.getSubject(),
  keywords: d.getKeywords(),
  creator: d.getCreator(),
  producer: d.getProducer(),
  created: d.getCreationDate(),
  modified: d.getModificationDate()
})

/**
 * pdf-lib drops all document info when pages are copied into a fresh doc, and stamps its own
 * producer/creator on every save — so metadata has to be carried over (or cleared) by hand.
 */
function applyMeta(dst: PDFDocument, src: Meta | null, strip?: boolean): void {
  if (strip || !src) {
    dst.setTitle('')
    dst.setAuthor('')
    dst.setSubject('')
    dst.setKeywords([])
    dst.setCreator('')
    dst.setProducer('')
    return
  }
  if (src.title) dst.setTitle(src.title)
  if (src.author) dst.setAuthor(src.author)
  if (src.subject) dst.setSubject(src.subject)
  if (src.keywords) dst.setKeywords([src.keywords])
  if (src.creator) dst.setCreator(src.creator)
  if (src.producer) dst.setProducer(src.producer)
  if (src.created) dst.setCreationDate(src.created)
  if (src.modified) dst.setModificationDate(src.modified)
}

/** New doc holding `indices` (0-based) of `src`, in the given order, with metadata carried over. */
async function pick(src: PDFDocument, indices: number[], strip?: boolean): Promise<Uint8Array> {
  const out = await PDFDocument.create()
  const copied = await out.copyPages(src, indices)
  for (const p of copied) out.addPage(p)
  applyMeta(out, grab(src), strip)
  return out.save()
}

/** 1-based → 0-based, dropping anything out of range. */
const toIdx = (pages: number[], total: number): number[] =>
  pages.filter((n) => Number.isInteger(n) && n >= 1 && n <= total).map((n) => n - 1)

// ───────────────────────────── probe ─────────────────────────────

export async function probe(file: string): Promise<FileMeta> {
  try {
    const doc = await PDFDocument.load(await read(file), { ignoreEncryption: true })
    const created = doc.getCreationDate()
    const modified = doc.getModificationDate()
    return {
      format: 'PDF',
      mime: 'application/pdf',
      pages: doc.getPageCount(),
      encrypted: doc.isEncrypted,
      title: doc.getTitle() || undefined,
      author: doc.getAuthor() || undefined,
      created: created?.getTime(),
      modified: modified?.getTime()
    }
  } catch {
    return {} // corrupt/unreadable — the caller surfaces a warning
  }
}

// ───────────────────────────── page ops ─────────────────────────────

export async function merge(paths: string[], strip?: boolean): Promise<Uint8Array> {
  const out = await PDFDocument.create()
  let first: Meta | null = null
  for (const p of paths) {
    const src = await open(p)
    if (!first) first = grab(src)
    const copied = await out.copyPages(src, src.getPageIndices())
    for (const pg of copied) out.addPage(pg)
  }
  applyMeta(out, first, strip)
  return out.save()
}

export async function split(
  file: string,
  ranges: number[][],
  strip?: boolean
): Promise<{ pages: number[]; bytes: Uint8Array }[]> {
  const src = await open(file)
  const total = src.getPageCount()
  const out: { pages: number[]; bytes: Uint8Array }[] = []
  for (const range of ranges) {
    const idx = toIdx(range, total)
    if (!idx.length) continue
    out.push({ pages: idx.map((i) => i + 1), bytes: await pick(src, idx, strip) })
  }
  return out
}

export async function removePages(file: string, pages: number[], strip?: boolean): Promise<Uint8Array> {
  const src = await open(file)
  const drop = new Set(toIdx(pages, src.getPageCount()))
  const keep = src.getPageIndices().filter((i) => !drop.has(i))
  return pick(src, keep, strip)
}

export async function extractPages(file: string, pages: number[], strip?: boolean): Promise<Uint8Array> {
  const src = await open(file)
  return pick(src, toIdx(pages, src.getPageCount()), strip)
}

export async function reorder(file: string, order: number[], strip?: boolean): Promise<Uint8Array> {
  const src = await open(file)
  return pick(src, toIdx(order, src.getPageCount()), strip)
}

export async function rotate(
  file: string,
  rotations: Record<number, number>,
  strip?: boolean
): Promise<Uint8Array> {
  const doc = await open(file)
  const meta = grab(doc)
  const pages = doc.getPages()
  for (const [key, delta] of Object.entries(rotations)) {
    const p = pages[Number(key) - 1]
    if (!p) continue
    const next = (((p.getRotation().angle + delta) % 360) + 360) % 360
    p.setRotation(degrees(next - (next % 90))) // normalize to 0/90/180/270
  }
  applyMeta(doc, meta, strip)
  return doc.save()
}

// ───────────────────────────── drawing ─────────────────────────────

function hex(c: string | undefined, fallback: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(c ?? '') ?? /^#?([0-9a-f]{6})$/i.exec(fallback)!
  const n = parseInt(m[1], 16)
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}

/**
 * pdf-lib rotates about the draw anchor (bottom-left of the unrotated box), so place the anchor
 * such that the box's *centre* lands on the grid cell's centre.
 */
function anchor(page: PDFPage, pos: Grid9, w: number, h: number, angle: number, pad = 24) {
  const { width: W, height: H } = page.getSize()
  const a = (angle * Math.PI) / 180
  const bw = Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a))
  const bh = Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a))
  const [vert, horiz] = pos.split('-')
  const cx = horiz === 'left' ? pad + bw / 2 : horiz === 'right' ? W - pad - bw / 2 : W / 2
  const cy = vert === 'bottom' ? pad + bh / 2 : vert === 'top' ? H - pad - bh / 2 : H / 2
  // centre of the unrotated box, expressed in the rotated frame
  const dx = (w / 2) * Math.cos(a) - (h / 2) * Math.sin(a)
  const dy = (w / 2) * Math.sin(a) + (h / 2) * Math.cos(a)
  return { x: cx - dx, y: cy - dy }
}

export async function watermark(file: string, o: WatermarkOptions, jobId: string): Promise<Uint8Array> {
  const doc = await open(file)
  const meta = grab(doc)
  const pages = doc.getPages()
  const targets = o.pages?.length ? toIdx(o.pages, pages.length) : pages.map((_, i) => i)

  const opacity = o.opacity ?? 0.3
  const angle = o.angle ?? 45
  const position = o.position ?? 'center'

  let font: PDFFont | undefined
  let img: PDFImage | undefined
  if (o.mode === 'image') {
    if (!o.imagePath) throw new Error('Watermark image not set')
    img = await embed(doc, o.imagePath)
  } else {
    font = await doc.embedFont(StandardFonts.Helvetica)
  }
  logInfo(`Watermarking ${targets.length} page(s) · ${o.mode}`, jobId)

  for (const i of targets) {
    const page = pages[i]
    if (font) {
      const text = o.text ?? ''
      const size = o.fontSize ?? 48
      const w = font.widthOfTextAtSize(text, size)
      const h = font.heightAtSize(size)
      page.drawText(text, {
        ...anchor(page, position, w, h, angle),
        size,
        font,
        color: hex(o.color, '#888888'),
        opacity,
        rotate: degrees(angle)
      })
    } else if (img) {
      const scale = Math.min(1, (page.getWidth() * 0.5) / img.width)
      const w = img.width * scale
      const h = img.height * scale
      page.drawImage(img, { ...anchor(page, position, w, h, angle), width: w, height: h, opacity, rotate: degrees(angle) })
    }
  }
  applyMeta(doc, meta)
  return doc.save()
}

export async function pageNumbers(file: string, o: PageNumberOptions): Promise<Uint8Array> {
  const doc = await open(file)
  const meta = grab(doc)
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const pages = doc.getPages()
  const size = o.fontSize ?? 10
  const margin = o.margin ?? 28
  const start = o.startAt ?? 1
  const fmt = o.format || '{n}'
  const color = hex(o.color, '#000000')
  const total = pages.length

  pages.forEach((page, i) => {
    if (o.skipFirst && i === 0) return
    const text = fmt.replace(/\{n\}/g, String(start + i)).replace(/\{total\}/g, String(total))
    const w = font.widthOfTextAtSize(text, size)
    const { width: W, height: H } = page.getSize()
    const [vert, horiz] = (o.position ?? 'bottom-center').split('-')
    const x = horiz === 'left' ? margin : horiz === 'right' ? W - margin - w : (W - w) / 2
    const y = vert === 'top' ? H - margin - font.heightAtSize(size) : margin
    page.drawText(text, { x, y, size, font, color })
  })
  applyMeta(doc, meta)
  return doc.save()
}

// ───────────────────────────── images → PDF ─────────────────────────────

const PAGE_SIZES: Record<'a4' | 'letter', [number, number]> = { a4: [595.28, 841.89], letter: [612, 792] }

/** pdf-lib only embeds PNG/JPEG — anything else is transcoded to PNG first. */
async function embed(doc: PDFDocument, file: string): Promise<PDFImage> {
  const ext = path.extname(file).slice(1).toLowerCase()
  if (ext === 'jpg' || ext === 'jpeg') return doc.embedJpg(await read(file))
  if (ext === 'png') return doc.embedPng(await read(file))
  return doc.embedPng(await image.toPngBuffer(file))
}

export async function fromImages(
  paths: string[],
  o: { pageSize?: 'fit' | 'a4' | 'letter'; margin?: number; orientation?: 'auto' | 'portrait' | 'landscape' }
): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const margin = o.margin ?? 0
  const size = o.pageSize ?? 'fit'

  for (const p of paths) {
    const img = await embed(doc, p)
    if (size === 'fit') {
      const page = doc.addPage([img.width, img.height])
      page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height })
      continue
    }
    let [pw, ph] = PAGE_SIZES[size]
    const landscape =
      o.orientation === 'landscape' || (o.orientation !== 'portrait' && img.width > img.height)
    if (landscape) [pw, ph] = [ph, pw]
    const page = doc.addPage([pw, ph])
    const scale = Math.min((pw - 2 * margin) / img.width, (ph - 2 * margin) / img.height)
    const w = img.width * scale
    const h = img.height * scale
    page.drawImage(img, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h })
  }
  applyMeta(doc, null, true)
  return doc.save()
}

// ───────────────────────────── CLI plumbing ─────────────────────────────

/** Resolves with the child's combined output — Ghostscript reports fatal errors on stdout. */
function run(bin: string, args: string[], ctx: RunCtx): Promise<string> {
  logCommand(bin, args, ctx.jobId)
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args)
    let err = ''
    child.stderr.on('data', (d) => (err += d.toString()))
    child.stdout.on('data', (d) => (err += d.toString()))
    const abort = () => child.kill()
    ctx.signal.addEventListener('abort', abort, { once: true })
    child.on('error', (e) => {
      ctx.signal.removeEventListener('abort', abort)
      reject(new Error(`${path.basename(bin)} failed to start: ${e.message}`))
    })
    child.on('close', (code) => {
      ctx.signal.removeEventListener('abort', abort)
      if (ctx.signal.aborted) return reject(new Error('Cancelled'))
      if (code === 0) return resolve(err)
      reject(Object.assign(new Error(`${path.basename(bin)} exited ${code}: ${err.trim().slice(0, 400)}`), { stderr: err }))
    })
  })
}

const scratch = (ctx: RunCtx, name: string): string => path.join(jobDir(ctx.jobId), name)

// ───────────────────────────── compress ─────────────────────────────

const DPI = { screen: 72, ebook: 150, printer: 300 } as const

export async function compress(
  file: string,
  preset: 'screen' | 'ebook' | 'printer',
  ctx: RunCtx
): Promise<{ bytes: Uint8Array; note: string }> {
  const original = await read(file)
  const gs = gsPath()

  if (!gs) {
    // pdf-lib cannot recompress images — say so rather than inventing a number.
    logWarn('Ghostscript not found — PDF compression is structure-only', ctx.jobId)
    const doc = await PDFDocument.load(original, { ignoreEncryption: true })
    const bytes = await doc.save({ useObjectStreams: true })
    const note = 'Ghostscript not found — structure optimized only, images unchanged'
    return bytes.byteLength < original.byteLength ? { bytes, note } : { bytes: original, note }
  }

  const out = scratch(ctx, `compressed-${preset}.pdf`)
  await run(
    gs,
    [
      '-sDEVICE=pdfwrite',
      '-dCompatibilityLevel=1.4',
      `-dPDFSETTINGS=/${preset}`,
      '-dNOPAUSE',
      '-dQUIET',
      '-dBATCH',
      `-sOutputFile=${out}`,
      file
    ],
    ctx
  )
  ctx.onProgress(0.9)
  const bytes = await read(out)
  const note = `Ghostscript · ${preset} (${DPI[preset]} DPI)`
  if (bytes.byteLength >= original.byteLength) {
    return { bytes: original, note: `${note} — already optimal, no reduction possible` }
  }
  return { bytes, note }
}

// ───────────────────────────── protect / unlock ─────────────────────────────

const NO_ENGINE = 'Password protection requires qpdf or Ghostscript. Install one and restart.'

export async function protect(
  file: string,
  o: { userPassword?: string; ownerPassword?: string; allowPrinting?: boolean; allowCopying?: boolean },
  ctx: RunCtx
): Promise<{ bytes: Uint8Array; note: string }> {
  const user = o.userPassword ?? ''
  const owner = o.ownerPassword || user
  if (!user && !owner) throw new Error('Set a user or owner password')

  const out = scratch(ctx, 'protected.pdf')
  const qpdf = qpdfPath()
  if (qpdf) {
    const args = ['--encrypt', user, owner, '256']
    if (o.allowPrinting === false) args.push('--print=none')
    if (o.allowCopying === false) args.push('--extract=n')
    args.push('--', file, out)
    await run(qpdf, args, ctx)
    return { bytes: await read(out), note: 'qpdf · AES-256' }
  }

  const gs = gsPath()
  if (!gs) throw new Error(NO_ENGINE)
  // Ghostscript fallback: RC4-128 (R3) is the strongest pdfwrite offers.
  // Permissions are a signed bitfield; -4 = allow everything, clear bit3/bit12 for print, bit5 for copy.
  let perms = -4
  if (o.allowPrinting === false) perms &= ~(4 | 2048)
  if (o.allowCopying === false) perms &= ~16
  await run(
    gs,
    [
      '-sDEVICE=pdfwrite',
      '-dNOPAUSE',
      '-dQUIET',
      '-dBATCH',
      '-dEncryptionR=3',
      '-dKeyLength=128',
      `-dPermissions=${perms}`,
      `-sOwnerPassword=${owner}`,
      `-sUserPassword=${user}`,
      `-sOutputFile=${out}`,
      file
    ],
    ctx
  )
  return { bytes: await read(out), note: 'Ghostscript · RC4-128' }
}

const BAD_PW = /invalid password|incorrect password|password did not work|requires a password|password is (incorrect|invalid)/i

export async function unlock(file: string, password: string, ctx: RunCtx): Promise<{ bytes: Uint8Array; note: string }> {
  const out = scratch(ctx, 'unlocked.pdf')
  const qpdf = qpdfPath()
  try {
    if (qpdf) {
      await run(qpdf, [`--password=${password}`, '--decrypt', file, out], ctx)
      return { bytes: await read(out), note: 'qpdf · password removed' }
    }
    const gs = gsPath()
    if (!gs) throw new Error(NO_ENGINE)
    // gs exits 0 on a bad password and writes an empty PDF — the only signal is its output text.
    const log = await run(
      gs,
      ['-sDEVICE=pdfwrite', '-dNOPAUSE', '-dBATCH', `-sPDFPassword=${password}`, `-sOutputFile=${out}`, file],
      ctx
    )
    if (BAD_PW.test(log)) throw new Error('Incorrect password')
    return { bytes: await read(out), note: 'Ghostscript · password removed' }
  } catch (e) {
    const text = String((e as { stderr?: string })?.stderr ?? (e as Error)?.message ?? '')
    if (BAD_PW.test(text)) throw new Error('Incorrect password')
    throw e
  }
}
