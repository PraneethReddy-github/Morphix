import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import os from 'node:os'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib'
import type { PDFFont, PDFImage, PDFPage } from 'pdf-lib'
import type { EditItem, FileMeta } from '@shared/types'
import { createCanvas, type Canvas } from '@napi-rs/canvas'
import { rasterPages } from './pdfrender'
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

const pExecFile = promisify(execFile)

/** Decrypted copies of owner-password-only PDFs, keyed by path+mtime+size so an edited file is re-read. */
const decrypted = new Map<string, Buffer>()
const DECRYPT_CACHE_MAX = 8

const read = (p: string): Promise<Buffer> => fsp.readFile(p)

async function getUnencryptedBuffer(p: string): Promise<Buffer> {
  const st = await fsp.stat(p)
  const key = `${p}|${st.mtimeMs}|${st.size}`
  const hit = decrypted.get(key)
  if (hit) return hit

  const buf = await read(p)
  const remember = (b: Buffer): Buffer => {
    if (decrypted.size >= DECRYPT_CACHE_MAX) decrypted.delete(decrypted.keys().next().value!)
    decrypted.set(key, b)
    return b
  }
  const doc = await PDFDocument.load(buf, { ignoreEncryption: true })
  if (!doc.isEncrypted) return buf

  // Owner-password-only PDFs open without a password: strip the encryption so pdf-lib can edit them.
  const qpdf = qpdfPath()
  const gs = gsPath()
  const tmp = path.join(os.tmpdir(), `morphix-dec-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.pdf`)
  try {
    if (qpdf) {
      await pExecFile(qpdf, ['--password=', '--decrypt', p, tmp])
    } else if (gs) {
      const { stdout, stderr } = await pExecFile(gs, [
        '-q', '-dNOPAUSE', '-dBATCH', '-dSAFER', '-sPDFPassword=', '-sDEVICE=pdfwrite', `-sOutputFile=${tmp}`, p
      ])
      const out = stdout + stderr
      if (/invalidpassword|requires a password|Error/.test(out)) throw new Error('User password required')
    } else {
      return buf
    }
    const decBuf = await read(tmp)
    const testDoc = await PDFDocument.load(decBuf, { ignoreEncryption: true })
    if (testDoc.isEncrypted) throw new Error('Still encrypted')
    return remember(decBuf)
  } catch {
    // Needs a user password (or no engine could decrypt): callers fall back to the raw bytes.
    return buf
  } finally {
    await fsp.unlink(tmp).catch(() => {})
  }
}

async function open(p: string): Promise<PDFDocument> {
  const buf = await getUnencryptedBuffer(p)
  const doc = await PDFDocument.load(buf, { ignoreEncryption: true })
  // pdf-lib can't decrypt: editing would copy still-encrypted streams into an unreadable file.
  if (doc.isEncrypted) throw new Error(`${path.basename(p)} is password-protected — remove the password with Unlock first`)
  return doc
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

const grab = (d: PDFDocument): Meta => {
  const meta: Meta = {
    title: d.getTitle(),
    author: d.getAuthor(),
    subject: d.getSubject(),
    keywords: d.getKeywords(),
    creator: d.getCreator(),
    producer: d.getProducer(),
  }
  try { meta.created = d.getCreationDate() } catch {}
  try { meta.modified = d.getModificationDate() } catch {}
  return meta
}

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
    const buf = await getUnencryptedBuffer(file)
    const doc = await PDFDocument.load(buf, { ignoreEncryption: true })
    let created, modified
    try { created = doc.getCreationDate() } catch {}
    try { modified = doc.getModificationDate() } catch {}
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

const scratch = (ctx: RunCtx, name: string): string => path.join(jobDir(ctx.runId), name)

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

// ───────────────────────────── editor ─────────────────────────────

/** Raster resolution for flattened pages: 2 = 144 dpi. */
const FLATTEN_SCALE = 2

const FONTS = {
  sans: [StandardFonts.Helvetica, StandardFonts.HelveticaBold],
  serif: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold],
  mono: [StandardFonts.Courier, StandardFonts.CourierBold]
} as const

/** Maps display-space fractions (rotation applied, top-left origin) to PDF user space. */
function displayFrame(page: PDFPage): { W: number; H: number; rot: number; at: (fx: number, fy: number) => [number, number] } {
  const box = page.getCropBox()
  const rot = (((page.getRotation().angle % 360) + 360) % 360) as 0 | 90 | 180 | 270
  const { x: x0, y: y0, width: w, height: h } = box
  const at = (fx: number, fy: number): [number, number] => {
    switch (rot) {
      case 90:
        return [x0 + fy * w, y0 + fx * h]
      case 180:
        return [x0 + (1 - fx) * w, y0 + fy * h]
      case 270:
        return [x0 + (1 - fy) * w, y0 + (1 - fx) * h]
      default:
        return [x0 + fx * w, y0 + (1 - fy) * h]
    }
  }
  const sideways = rot === 90 || rot === 270
  return { W: sideways ? h : w, H: sideways ? w : h, rot, at }
}

/** Pixelate-then-smooth for visual blur. Use Redact for sensitive information. */
function blurRegion(canvas: Canvas, x: number, y: number, w: number, h: number): void {
  if (w < 1 || h < 1) return
  const ctx = canvas.getContext('2d')
  const k = Math.max(4, Math.round(Math.min(w, h) / 6))
  const small = createCanvas(Math.max(1, Math.round(w / k)), Math.max(1, Math.round(h / k)))
  const sctx = small.getContext('2d')
  sctx.imageSmoothingEnabled = true
  sctx.drawImage(canvas, x, y, w, h, 0, 0, small.width, small.height)
  ctx.save()
  ctx.imageSmoothingEnabled = true
  ctx.drawImage(small, 0, 0, small.width, small.height, x, y, w, h)
  ctx.restore()
}

async function embedDataUrl(doc: PDFDocument, src: string): Promise<PDFImage> {
  const m = /^data:image\/(png|jpe?g);base64,(.+)$/i.exec(src)
  if (!m) throw new Error('Unsupported image in edit — use PNG or JPEG')
  const bytes = Buffer.from(m[2], 'base64')
  return m[1].toLowerCase() === 'png' ? doc.embedPng(bytes) : doc.embedJpg(bytes)
}

const COVER = new Set(['whiteout', 'blur', 'redact'])

/**
 * Apply editor overlays. A redacted export rebuilds the entire PDF from rendered pages so
 * shared resources, annotations and hidden objects cannot carry original page data into it.
 */
export async function edit(
  file: string,
  items: EditItem[],
  o: { flatten?: boolean; stripMetadata?: boolean } = {}
): Promise<{ bytes: Uint8Array; flattened: number[] }> {
  const source = await open(file)
  const meta = grab(source)
  const total = source.getPageCount()
  const valid = items.filter((i) => Number.isInteger(i.page) && i.page >= 1 && i.page <= total)
  const redacting = valid.some((i) => i.kind === 'redact')
  const doc = redacting ? await PDFDocument.create() : source

  const flatten = redacting
    ? Array.from({ length: total }, (_, i) => i + 1)
    : [...new Set(valid.filter((i) => i.kind === 'blur' || (o.flatten && COVER.has(i.kind))).map((i) => i.page))]
        .sort((a, b) => a - b)

  if (flatten.length) {
    await rasterPages(file, flatten, FLATTEN_SCALE, async (n, canvas) => {
      const ctx = canvas.getContext('2d')
      const [cw, ch] = [canvas.width, canvas.height]
      for (const it of valid) {
        if (it.page !== n || !COVER.has(it.kind)) continue
        const [x, y, w, h] = [it.x * cw, it.y * ch, it.w * cw, it.h * ch]
        if (it.kind === 'blur') blurRegion(canvas, Math.round(x), Math.round(y), Math.round(w), Math.round(h))
        else {
          ctx.fillStyle = it.kind === 'redact' ? '#000000' : '#ffffff'
          ctx.fillRect(x, y, w, h)
        }
      }
      const img = await doc.embedJpg(canvas.encodeSync('jpeg', 90))
      const original = source.getPage(n - 1)
      const { W, H } = displayFrame(original)
      const fresh = redacting ? doc.addPage([W, H]) : doc.insertPage(n - 1, [W, H])
      fresh.drawImage(img, { x: 0, y: 0, width: W, height: H })
      if (!redacting) {
        doc.removePage(n) // the original now sits right after the fresh page
        doc.context.assign(original.ref, fresh.node)
      }
    })
  }

  const fonts = new Map<string, PDFFont>()
  const fontFor = async (it: EditItem): Promise<PDFFont> => {
    const key = `${it.font ?? 'sans'}${it.bold ? 'b' : ''}`
    if (!fonts.has(key)) fonts.set(key, await doc.embedFont(FONTS[it.font ?? 'sans'][it.bold ? 1 : 0]))
    return fonts.get(key)!
  }

  // Covers first, then content on top: "white out, then type over it" is the common edit.
  const ordered = [...valid.filter((i) => COVER.has(i.kind)), ...valid.filter((i) => !COVER.has(i.kind))]
  for (const it of ordered) {
    if (COVER.has(it.kind) && flatten.includes(it.page)) continue // already burned in
    const page = doc.getPage(it.page - 1)
    const f = displayFrame(page)

    if (it.kind === 'whiteout') {
      const a = f.at(it.x, it.y)
      const b = f.at(it.x + it.w, it.y + it.h)
      page.drawRectangle({
        x: Math.min(a[0], b[0]),
        y: Math.min(a[1], b[1]),
        width: Math.abs(b[0] - a[0]),
        height: Math.abs(b[1] - a[1]),
        color: rgb(1, 1, 1)
      })
    } else if (it.kind === 'image' && it.src) {
      const img = await embedDataUrl(doc, it.src)
      const [x, y] = f.at(it.x, it.y + it.h) // display bottom-left
      page.drawImage(img, { x, y, width: it.w * f.W, height: it.h * f.H, rotate: degrees(f.rot) })
    } else if (it.kind === 'text' && it.text) {
      const font = await fontFor(it)
      const size = (it.size ?? 0.02) * f.H
      const lines = it.text.split(/\r?\n/)
      for (let i = 0; i < lines.length; i++) {
        if (!lines[i]) continue
        try {
          font.encodeText(lines[i])
        } catch {
          // shortcut: standard 14 fonts are WinAnsi only; embed a TTF via @pdf-lib/fontkit when non-Latin text is needed.
          throw new Error(`"${lines[i].slice(0, 30)}" has characters the built-in PDF fonts can't encode (Latin text only)`)
        }
        // 0.95em ≈ the first baseline of a 1.2 line-height CSS box, which is how the editor shows it.
        const fy = it.y + (size * (0.95 + i * 1.2)) / f.H
        const [x, y] = f.at(it.x, fy)
        page.drawText(lines[i], { x, y, size, font, color: hex(it.color, '#000000'), rotate: degrees(f.rot) })
      }
    }
  }

  if (flatten.length && !redacting) {
    const indices = Array.from({ length: total }, (_, i) => i)
    return { bytes: await pick(doc, indices, o.stripMetadata), flattened: flatten }
  }
  applyMeta(doc, meta, redacting || o.stripMetadata)
  return { bytes: await doc.save(), flattened: flatten }
}
