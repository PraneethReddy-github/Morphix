import { useEffect, useRef, useState } from 'react'
import { Check, RotateCw } from 'lucide-react'
import clsx from 'clsx'
import { loadPdf, renderPageToCanvas } from '../../lib/pdf'

function PdfThumb({ url, page, rotation = 0, width = 132 }: { url: string; page: number; rotation?: number; width?: number }): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let cancelled = false
    loadPdf(url)
      .then((doc) => {
        if (!cancelled && ref.current) return renderPageToCanvas(doc, page, ref.current, width, rotation)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [url, page, rotation, width])
  return <canvas ref={ref} className="block rounded bg-white" />
}

export function PdfPageGrid({
  url,
  mode,
  selected,
  onToggle,
  rotations,
  onRotate
}: {
  url: string
  mode: 'select' | 'rotate'
  selected?: Set<number>
  onToggle?: (page: number) => void
  rotations?: Record<number, number>
  onRotate?: (page: number) => void
}): JSX.Element {
  const [pages, setPages] = useState(0)
  useEffect(() => {
    let cancelled = false
    loadPdf(url)
      .then((doc) => !cancelled && setPages(doc.numPages))
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [url])

  if (!pages) return <div className="py-8 text-center text-[12px] text-muted">Loading pages…</div>

  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(132px, 1fr))' }}>
      {Array.from({ length: pages }, (_, i) => i + 1).map((page) => {
        const isSel = selected?.has(page)
        const rot = rotations?.[page] ?? 0
        const affected = mode === 'rotate' ? rot !== 0 : isSel
        return (
          <div
            key={page}
            onClick={() => (mode === 'select' ? onToggle?.(page) : onRotate?.(page))}
            className={clsx(
              'group relative cursor-pointer overflow-hidden rounded-lg border-2 p-2 transition-all',
              affected ? 'border-[var(--accent-start)] shadow-accent-glow' : 'border-border hover:border-[#33333f]'
            )}
          >
            <div className="flex items-center justify-center">
              <PdfThumb url={url} page={page} rotation={mode === 'rotate' ? rot : 0} />
            </div>
            <div className="mt-1.5 flex items-center justify-between">
              <span className="mono text-[10px] text-muted">Page {page}</span>
              {mode === 'select' ? (
                <span
                  className={clsx(
                    'flex h-4 w-4 items-center justify-center rounded border',
                    isSel ? 'border-transparent bg-accent-gradient text-white' : 'border-border'
                  )}
                >
                  {isSel && <Check size={11} strokeWidth={3} />}
                </span>
              ) : (
                <span className="flex items-center gap-1 text-[10px] text-muted">
                  <RotateCw size={11} /> {rot}°
                </span>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
