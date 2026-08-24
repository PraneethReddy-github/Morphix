import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react'
import { loadPdf, renderPageToCanvas } from '../../lib/pdf'

export function PdfPreview({ url }: { url: string }): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setPage(1)
    setPages(0)
    setError(null)
  }, [url])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    ;(async () => {
      try {
        const doc = await loadPdf(url)
        if (cancelled) return
        setPages(doc.numPages)
        const width = Math.min(280, wrapRef.current?.clientWidth ?? 280)
        if (canvasRef.current) await renderPageToCanvas(doc, page, canvasRef.current, width)
        if (!cancelled) setError(null)
      } catch (e) {
        if (!cancelled) setError((e as Error).message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [url, page])

  return (
    <div className="flex h-full flex-col items-center justify-center gap-3" ref={wrapRef}>
      <div className="relative flex max-h-full items-center justify-center overflow-auto rounded-lg border border-border bg-white">
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-base/40">
            <Loader2 size={22} className="animate-spin text-[var(--accent-start)]" />
          </div>
        )}
        {error ? (
          <div className="p-6 text-center text-[12px] text-error">{error}</div>
        ) : (
          <canvas ref={canvasRef} className="block" />
        )}
      </div>
      {pages > 0 && (
        <div className="flex items-center gap-2">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1}
            className="flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-primary disabled:opacity-30"
          >
            <ChevronLeft size={16} />
          </button>
          <span className="mono text-[11px] text-muted">
            {page} / {pages}
          </span>
          <button
            onClick={() => setPage((p) => Math.min(pages, p + 1))}
            disabled={page >= pages}
            className="flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-primary disabled:opacity-30"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      )}
    </div>
  )
}
