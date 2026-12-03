import fsp from 'node:fs/promises'
import path from 'node:path'
import { createCanvas, Path2D, DOMMatrix, ImageData, type Canvas } from '@napi-rs/canvas'
import type { RenderedPage, TextRun } from '@shared/types'

type Pdfjs = typeof import('pdfjs-dist/legacy/build/pdf.mjs')
type RenderParams = Parameters<import('pdfjs-dist').PDFPageProxy['render']>[0]

let pdfjsPromise: Promise<Pdfjs> | null = null

/**
 * pdfjs-dist stays external to the main bundle so it can find its own worker /
 * font assets, which means it must be pulled in with a dynamic import (a CJS
 * bundle cannot `require` an ESM package). The skia globals have to exist
 * *before* the module's top-level code runs, hence the polyfill lives here.
 */
function pdfjs(): Promise<Pdfjs> {
  pdfjsPromise ??= (async () => {
    const g = globalThis as Record<string, unknown>
    g.Path2D ??= Path2D
    g.DOMMatrix ??= DOMMatrix
    g.ImageData ??= ImageData
    const mod = await import('pdfjs-dist/legacy/build/pdf.mjs')
    // v6 runs the worker in-thread here (no Worker in the main process), but it still
    // refuses to boot the fake worker unless workerSrc points at a real file.
    mod.GlobalWorkerOptions.workerSrc = path.join(pkgDir(), 'legacy', 'build', 'pdf.worker.mjs')
    return mod
  })()
  return pdfjsPromise
}

const pkgDir = (): string => path.dirname(require.resolve('pdfjs-dist/package.json'))
// Node-side pdfjs reads these as filesystem paths, not file:// URLs, and needs the trailing separator.
const assetDir = (name: string): string => path.join(pkgDir(), name) + path.sep

type Doc = import('pdfjs-dist').PDFDocumentProxy

/**
 * Opens the doc and hands it to `fn`. In pdfjs v6 `destroy()` lives on the loading
 * task, not on the document proxy — skipping it leaks a transport per preview.
 */
async function withDoc<T>(src: string | Uint8Array, password: string | undefined, fn: (doc: Doc) => Promise<T>): Promise<T> {
  const mod = await pdfjs()
  // pdfjs detaches the input ArrayBuffer, so always hand it a fresh copy the caller doesn't own.
  const data = typeof src === 'string' ? new Uint8Array(await fsp.readFile(src)) : new Uint8Array(src)
  const task = mod.getDocument({
    data,
    password,
    standardFontDataUrl: assetDir('standard_fonts'),
    cMapUrl: assetDir('cmaps'),
    cMapPacked: true,
    useWorkerFetch: false,
    disableFontFace: true
  })
  try {
    return await fn(await task.promise)
  } catch (e) {
    const err = e as { name?: string; code?: number }
    if (err?.name === 'PasswordException') {
      throw new Error(err.code === 2 ? 'Incorrect password' : 'Password required')
    }
    throw e
  } finally {
    await task.destroy()
  }
}

interface Raster {
  canvas: Canvas
  width: number
  height: number
}

async function raster(doc: Doc, page: number, fit: { width?: number; scale?: number }): Promise<Raster> {
  const p = await doc.getPage(page)
  try {
    const base = p.getViewport({ scale: 1 })
    const scale = fit.width ? fit.width / base.width : (fit.scale ?? 1)
    const vp = p.getViewport({ scale })
    const canvas = createCanvas(Math.ceil(vp.width), Math.ceil(vp.height))
    const ctx = canvas.getContext('2d')
    // PDF pages are transparent — without this JPEGs come out black.
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    // v6: `canvas` is the required render param (`canvasContext` is the legacy path). The cast is
    // unavoidable — pdfjs types it as an HTMLCanvasElement and we hand it a skia one.
    await p.render({ canvas, viewport: vp } as unknown as RenderParams).promise
    return { canvas, width: canvas.width, height: canvas.height }
  } finally {
    p.cleanup()
  }
}

const pageList = (total: number, pages?: number[]): number[] =>
  pages?.length ? pages : Array.from({ length: total }, (_, i) => i + 1)

/** Total pages. Accepts a filesystem path or in-memory bytes (a pdf-lib result). */
export async function pageCount(src: string | Uint8Array, password?: string): Promise<number> {
  return withDoc(src, password, async (doc) => doc.numPages)
}

/** Render one page. Give EITHER width (px, fit-to-width) or scale. Returns a PNG data URL. */
export async function renderPage(
  src: string | Uint8Array,
  page: number,
  opts: { width?: number; scale?: number; password?: string } = {}
): Promise<RenderedPage> {
  return withDoc(src, opts.password, async (doc) => {
    const r = await raster(doc, page, opts)
    return { page, dataUrl: r.canvas.toDataURL('image/png'), width: r.width, height: r.height }
  })
}

/** Thumbnails for the page grid. pages = 1-based; omit for all pages. width defaults to 150. */
export async function renderThumbs(
  src: string | Uint8Array,
  opts: { pages?: number[]; width?: number; password?: string; signal?: AbortSignal; onProgress?: (p: number) => void } = {}
): Promise<RenderedPage[]> {
  return withDoc(src, opts.password, async (doc) => {
    const list = pageList(doc.numPages, opts.pages)
    const out: RenderedPage[] = []
    for (let i = 0; i < list.length; i++) {
      opts.signal?.throwIfAborted()
      const r = await raster(doc, list[i], { width: opts.width ?? 150 })
      out.push({ page: list[i], dataUrl: r.canvas.toDataURL('image/png'), width: r.width, height: r.height })
      opts.onProgress?.((i + 1) / list.length)
    }
    return out
  })
}

/** PDF → image export (real files, not data URLs). */
export async function toImages(
  src: string | Uint8Array,
  opts: {
    format: 'png' | 'jpg'
    dpi: number
    pages?: number[]
    quality?: number
    password?: string
    signal?: AbortSignal
    onProgress?: (p: number) => void
  }
): Promise<{ page: number; buffer: Buffer; width: number; height: number }[]> {
  return withDoc(src, opts.password, async (doc) => {
    const list = pageList(doc.numPages, opts.pages)
    const scale = opts.dpi / 72 // 72 dpi = scale 1
    const out: { page: number; buffer: Buffer; width: number; height: number }[] = []
    for (let i = 0; i < list.length; i++) {
      opts.signal?.throwIfAborted()
      const r = await raster(doc, list[i], { scale })
      const buffer =
        opts.format === 'jpg' ? r.canvas.encodeSync('jpeg', opts.quality ?? 90) : r.canvas.encodeSync('png')
      out.push({ page: list[i], buffer, width: r.width, height: r.height })
      opts.onProgress?.((i + 1) / list.length)
    }
    return out
  })
}

/** Plain-text extraction (LibreOffice's PDF import yields drawing frames, which export to empty TXT). */
export async function extractText(src: string): Promise<string> {
  return withDoc(src, undefined, async (doc) => {
    const out: string[] = []
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i)
      const tc = await page.getTextContent()
      let line = ''
      const lines: string[] = []
      for (const it of tc.items as { str?: string; hasEOL?: boolean }[]) {
        line += it.str ?? ''
        if (it.hasEOL) {
          lines.push(line)
          line = ''
        }
      }
      if (line) lines.push(line)
      out.push(lines.join('\n'))
      page.cleanup()
    }
    return out.join('\n\f\n')
  })
}

/** Existing text runs on one page as display-space fractions (top-left origin), for click-to-edit. */
export async function textRuns(src: string, page: number): Promise<TextRun[]> {
  const mod = await pdfjs()
  return withDoc(src, undefined, async (doc) => {
    const p = await doc.getPage(page)
    try {
      const vp = p.getViewport({ scale: 1 })
      const tc = await p.getTextContent()
      const out: TextRun[] = []
      for (const it of tc.items as { str?: string; transform?: number[]; width?: number }[]) {
        if (!it.str?.trim() || !it.transform) continue
        const t = mod.Util.transform(vp.transform, it.transform)
        const fontH = Math.hypot(t[2], t[3])
        // shortcut: assumes horizontal text in display space; vertical/rotated runs get a rough box.
        const w = (it.width ?? 0) * vp.scale
        out.push({ str: it.str, x: t[4] / vp.width, y: (t[5] - fontH) / vp.height, w: w / vp.width, h: (fontH * 1.15) / vp.height })
      }
      return out
    } finally {
      p.cleanup()
    }
  })
}

/** Render and consume one page at a time so long documents don't retain every canvas. */
export async function rasterPages(
  src: string | Uint8Array,
  pages: number[],
  scale: number,
  consume: (page: number, canvas: Canvas) => Promise<void>
): Promise<void> {
  await withDoc(src, undefined, async (doc) => {
    for (const n of pages) await consume(n, (await raster(doc, n, { scale })).canvas)
  })
}
