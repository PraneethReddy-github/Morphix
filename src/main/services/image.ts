import fsp from 'node:fs/promises'
import path from 'node:path'
import fs from 'node:fs'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { createCanvas, loadImage, ImageData, type Canvas } from '@napi-rs/canvas'
import * as UTIF from 'utif2'
import type { FileMeta } from '@shared/types'
import { mimeOf } from '@shared/formats'
import { ffmpegPath } from '../engines'

const pExecFile = promisify(execFile)

/** pngquant-bin is ESM-only; resolve its vendored binary directly instead of importing it. */
let pngquantBin: string | null | undefined
function pngquantPath(): string | null {
  if (pngquantBin !== undefined) return pngquantBin
  try {
    const dir = path.dirname(require.resolve('pngquant-bin'))
    const p = path.join(dir, 'vendor', process.platform === 'win32' ? 'pngquant.exe' : 'pngquant')
      .replace('app.asar', 'app.asar.unpacked')
    pngquantBin = fs.existsSync(p) ? p : null
  } catch {
    pngquantBin = null
  }
  return pngquantBin
}

export interface ImageOp {
  target: string
  quality?: number
  resize?: { width?: number; height?: number; percent?: number }
  crop?: { x: number; y: number; width: number; height: number }
  scale?: number
  stripMetadata?: boolean
  quantizePng?: boolean
  /** Clockwise degrees, applied after crop/resize. */
  rotate?: 0 | 90 | 180 | 270
  flipH?: boolean
  flipV?: boolean
}

const ALPHA_FORMATS = new Set(['png', 'webp', 'gif', 'ico', 'avif', 'tiff', 'tif'])
const TARGETS = new Set(['png', 'jpg', 'jpeg', 'webp', 'avif', 'tiff', 'tif', 'bmp', 'ico', 'gif'])

const ext = (f: string): string => path.extname(f).slice(1).toLowerCase()
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n))

/** skia SIGSEGVs on TIFF, so we must know before handing a buffer to loadImage. Extension lies; magic doesn't. */
function isTiff(file: string, buf: Buffer): boolean {
  if (ext(file) === 'tif' || ext(file) === 'tiff') return true
  if (buf.length < 4) return false
  const m = buf.subarray(0, 4)
  return (
    (m[0] === 0x49 && m[1] === 0x49 && m[2] === 0x2a && m[3] === 0x00) ||
    (m[0] === 0x4d && m[1] === 0x4d && m[2] === 0x00 && m[3] === 0x2a)
  )
}

function tiffToCanvas(buf: Buffer): Canvas {
  const ifds = UTIF.decode(buf)
  const ifd = ifds[0]
  if (!ifd) throw new Error('TIFF has no image directories')
  UTIF.decodeImage(buf, ifd)
  const rgba = UTIF.toRGBA8(ifd)
  const canvas = createCanvas(ifd.width, ifd.height)
  canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba), ifd.width, ifd.height), 0, 0)
  return canvas
}

/**
 * Decode anything supported into a canvas. `scale` rasterizes SVG (and scales raster input) on decode.
 *
 * EXIF orientation needs no handling here: @napi-rs/canvas (skia) already bakes all 8 orientations
 * into the pixels it hands back from loadImage, dimensions included (5-8 come back transposed).
 * Verified against synthesized orientation-1..8 JPEGs. Applying a transform here double-rotates.
 */
async function decode(input: string, scale = 1): Promise<Canvas> {
  const buf = await fsp.readFile(input)
  if (isTiff(input, buf)) return tiffToCanvas(buf)

  let img
  try {
    img = await loadImage(buf)
  } catch (e) {
    try {
      // Fallback: If skia-canvas fails (e.g., throwing "Invalid SVG image" for a valid but quirky PNG),
      // we use ffmpeg to decode it into a clean PNG buffer.
      const bin = ffmpegPath()
      const { stdout } = await pExecFile(bin, ['-v', 'error', '-i', input, '-vframes', '1', '-f', 'image2pipe', '-c:v', 'png', 'pipe:1'], { encoding: 'buffer', maxBuffer: 50 * 1024 * 1024 })
      img = await loadImage(stdout)
    } catch (fallbackErr) {
      throw new Error(`Cannot decode image: ${path.basename(input)} (Original: ${(e as Error).message} | Fallback: ${(fallbackErr as Error).message})`)
    }
  }
  const w = Math.max(1, Math.round(img.width * scale))
  const h = Math.max(1, Math.round(img.height * scale))
  const canvas = createCanvas(w, h)
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, w, h)
  return canvas
}

function rgba(canvas: Canvas): { data: Uint8ClampedArray; width: number; height: number } {
  const d = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
  return { data: d.data, width: canvas.width, height: canvas.height }
}

/** skia has no BMP encoder. 14-byte file header + 40-byte BITMAPINFOHEADER, BGRA 32bpp (no row padding), bottom-up. */
function encodeBmp(canvas: Canvas): Buffer {
  const { data, width, height } = rgba(canvas)
  const pix = Buffer.allocUnsafe(width * height * 4)
  for (let y = 0; y < height; y++) {
    const src = (height - 1 - y) * width * 4 // rows are written bottom-up
    const dst = y * width * 4
    for (let x = 0; x < width * 4; x += 4) {
      pix[dst + x] = data[src + x + 2]
      pix[dst + x + 1] = data[src + x + 1]
      pix[dst + x + 2] = data[src + x]
      pix[dst + x + 3] = data[src + x + 3]
    }
  }
  const head = Buffer.alloc(54)
  head.write('BM', 0, 'latin1')
  head.writeUInt32LE(54 + pix.length, 2)
  head.writeUInt32LE(54, 10)
  head.writeUInt32LE(40, 14)
  head.writeInt32LE(width, 18)
  head.writeInt32LE(height, 22)
  head.writeUInt16LE(1, 26)
  head.writeUInt16LE(32, 28)
  head.writeUInt32LE(pix.length, 34)
  return Buffer.concat([head, pix])
}

/** skia has no ICO encoder. ICONDIR + one ICONDIRENTRY per size + PNG frames. 256 is written as 0. */
async function encodeIcoFrames(src: Canvas, sizes: number[]): Promise<Buffer> {
  const uniq = [...new Set(sizes.map((s) => clamp(Math.round(s), 1, 256)))].sort((a, b) => a - b)
  if (!uniq.length) throw new Error('ICO needs at least one size')

  const frames: Buffer[] = []
  for (const s of uniq) {
    const c = createCanvas(s, s)
    const ctx = c.getContext('2d')
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(src, 0, 0, src.width, src.height, 0, 0, s, s)
    frames.push(await c.encode('png'))
  }

  const dir = Buffer.alloc(6 + uniq.length * 16)
  dir.writeUInt16LE(0, 0)
  dir.writeUInt16LE(1, 2) // type 1 = icon
  dir.writeUInt16LE(uniq.length, 4)
  let offset = dir.length
  uniq.forEach((s, i) => {
    const e = 6 + i * 16
    dir.writeUInt8(s === 256 ? 0 : s, e)
    dir.writeUInt8(s === 256 ? 0 : s, e + 1)
    dir.writeUInt8(0, e + 2) // palette
    dir.writeUInt8(0, e + 3) // reserved
    dir.writeUInt16LE(1, e + 4) // planes
    dir.writeUInt16LE(32, e + 6) // bitcount
    dir.writeUInt32LE(frames[i].length, e + 8)
    dir.writeUInt32LE(offset, e + 12)
    offset += frames[i].length
  })
  return Buffer.concat([dir, ...frames])
}

/** JPEG/BMP-style opaque targets: composite onto white, otherwise alpha goes black. */
function flatten(canvas: Canvas): Canvas {
  const out = createCanvas(canvas.width, canvas.height)
  const ctx = out.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, out.width, out.height)
  ctx.drawImage(canvas, 0, 0)
  return out
}

async function compressPng(buffer: Buffer, quality: number): Promise<Buffer> {
  const bin = pngquantPath()
  if (!bin) return buffer
  return new Promise((resolve, reject) => {
    // pngquant takes a min-max quality range (0-100)
    const min = Math.max(0, quality - 15)
    const proc = spawn(bin, ['--quality', `${min}-${quality}`, '-'])
    const chunks: Buffer[] = []
    let err = ''
    proc.stdout.on('data', (b) => chunks.push(b))
    proc.stderr.on('data', (b) => (err += b.toString()))
    proc.on('close', (code) => {
      // 99 means the compressed size is larger than the original, which is handled gracefully
      if (code !== 0 && code !== 99) {
        reject(new Error(`pngquant failed (${code}): ${err}`))
      } else {
        const out = Buffer.concat(chunks)
        // Ensure we don't return a larger file
        resolve(out.length > 0 && out.length < buffer.length ? out : buffer)
      }
    })
    proc.on('error', reject)
    proc.stdin.write(buffer)
    proc.stdin.end()
  })
}

async function encodeTo(canvas: Canvas, target: string, quality?: number, quantizePng = false): Promise<Buffer> {
  const t = target === 'jpg' ? 'jpeg' : target === 'tif' ? 'tiff' : target
  const q = quality === undefined ? undefined : clamp(Math.round(quality), 1, 100)
  switch (t) {
    case 'png': {
      const buf = await canvas.encode('png')
      return quantizePng && q !== undefined ? await compressPng(buf, q) : buf
    }
    case 'jpeg':
      return flatten(canvas).encode('jpeg', q ?? 82)
    case 'webp':
      return canvas.encode('webp', q ?? 82)
    case 'avif':
      // avif takes a config object, not a bare number (jpeg/webp do take a number)
      return canvas.encode('avif', { quality: q ?? 60 })
    case 'gif':
      return canvas.encode('gif')
    case 'bmp':
      return encodeBmp(canvas)
    case 'ico':
      return encodeIcoFrames(canvas, [Math.min(256, Math.max(canvas.width, canvas.height))])
    case 'tiff': {
      const { data, width, height } = rgba(canvas)
      return Buffer.from(UTIF.encodeImage(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), width, height))
    }
    default:
      throw new Error(`Unsupported image format: .${target}`)
  }
}

export async function transform(input: string, op: ImageOp): Promise<{ buffer: Buffer; width: number; height: number }> {
  const target = op.target.toLowerCase()
  if (!TARGETS.has(target)) throw new Error(`Unsupported image format: .${target}`)

  const src = await decode(input, op.scale ?? 1)

  // crop is in source pixel coords and always precedes resize
  let sx = 0
  let sy = 0
  let sw = src.width
  let sh = src.height
  if (op.crop) {
    sx = clamp(Math.round(op.crop.x), 0, src.width - 1)
    sy = clamp(Math.round(op.crop.y), 0, src.height - 1)
    sw = clamp(Math.round(op.crop.width), 1, src.width - sx)
    sh = clamp(Math.round(op.crop.height), 1, src.height - sy)
  }

  let dw = sw
  let dh = sh
  const r = op.resize
  if (r) {
    if (r.percent) {
      const p = clamp(r.percent, 1, 500) / 100
      dw = Math.round(sw * p)
      dh = Math.round(sh * p)
    } else if (r.width && r.height) {
      dw = r.width
      dh = r.height
    } else if (r.width) {
      dw = r.width
      dh = Math.round((sh * r.width) / sw)
    } else if (r.height) {
      dh = r.height
      dw = Math.round((sw * r.height) / sh)
    }
    dw = Math.max(1, Math.round(dw))
    dh = Math.max(1, Math.round(dh))
  }

  let out = src
  if (sx || sy || sw !== src.width || sh !== src.height || dw !== src.width || dh !== src.height) {
    out = createCanvas(dw, dh)
    const ctx = out.getContext('2d')
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(src, sx, sy, sw, sh, 0, 0, dw, dh)
  }

  const rot = (((op.rotate ?? 0) % 360) + 360) % 360
  if (rot || op.flipH || op.flipV) {
    const side = rot === 90 || rot === 270
    const turned = createCanvas(side ? out.height : out.width, side ? out.width : out.height)
    const ctx = turned.getContext('2d')
    ctx.translate(turned.width / 2, turned.height / 2)
    ctx.rotate((rot * Math.PI) / 180)
    ctx.scale(op.flipH ? -1 : 1, op.flipV ? -1 : 1)
    ctx.drawImage(out, -out.width / 2, -out.height / 2)
    out = turned
  }

  // stripMetadata is implicitly always true: we re-encode from raw pixels, nothing survives.
  const buffer = await encodeTo(out, target, op.quality, op.quantizePng)
  return { buffer, width: out.width, height: out.height }
}

export async function encodeIco(input: string, sizes: number[]): Promise<Buffer> {
  return encodeIcoFrames(await decode(input), sizes)
}

export async function probe(file: string): Promise<FileMeta> {
  try {
    const [st, canvas] = await Promise.all([fsp.stat(file), decode(file)])
    const e = ext(file)
    return {
      format: e.toUpperCase(),
      mime: mimeOf(e),
      width: canvas.width,
      height: canvas.height,
      hasAlpha: ALPHA_FORMATS.has(e),
      created: st.birthtimeMs,
      modified: st.mtimeMs
    }
  } catch {
    return {} // corrupt/unreadable: the caller surfaces the warning
  }
}

export async function toPngBuffer(input: string, scale = 1): Promise<Buffer> {
  return (await decode(input, scale)).encode('png')
}
