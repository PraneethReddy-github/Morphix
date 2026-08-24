import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

export type PdfDoc = pdfjs.PDFDocumentProxy

const cache = new Map<string, Promise<PdfDoc>>()

export function loadPdf(url: string): Promise<PdfDoc> {
  let p = cache.get(url)
  if (!p) {
    p = pdfjs.getDocument({ url, isEvalSupported: false }).promise
    cache.set(url, p)
    // keep cache small
    if (cache.size > 6) {
      const first = cache.keys().next().value
      if (first && first !== url) cache.delete(first)
    }
  }
  return p
}

export function evictPdf(url: string): void {
  cache.delete(url)
}

// Two renders can race on the same <canvas> when the target page changes before the
// previous render finishes (e.g. clicking "next" quickly) — whichever pdf.js render
// task completes last wins, so the canvas can end up showing a stale or torn page.
// Tracking + cancelling the in-flight task per canvas keeps only the latest request live.
const renderTasks = new WeakMap<HTMLCanvasElement, ReturnType<pdfjs.PDFPageProxy['render']>>()

export async function renderPageToCanvas(
  doc: PdfDoc,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  targetWidth: number,
  rotation = 0
): Promise<{ width: number; height: number }> {
  const page = await doc.getPage(pageNumber)
  const base = page.getViewport({ scale: 1, rotation })
  const scale = targetWidth / base.width
  const viewport = page.getViewport({ scale, rotation })
  const ctx = canvas.getContext('2d')!

  renderTasks.get(canvas)?.cancel()

  const dpr = Math.min(2, window.devicePixelRatio || 1)
  canvas.width = Math.ceil(viewport.width * dpr)
  canvas.height = Math.ceil(viewport.height * dpr)
  canvas.style.width = `${Math.ceil(viewport.width)}px`
  canvas.style.height = `${Math.ceil(viewport.height)}px`
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

  const task = page.render({ canvasContext: ctx, viewport })
  renderTasks.set(canvas, task)
  try {
    await task.promise
  } catch (e) {
    if ((e as { name?: string }).name !== 'RenderingCancelledException') throw e
  } finally {
    if (renderTasks.get(canvas) === task) renderTasks.delete(canvas)
  }
  return { width: viewport.width, height: viewport.height }
}
