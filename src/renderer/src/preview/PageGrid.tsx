import { useEffect, useRef, useState } from 'react'
import { RotateCw } from 'lucide-react'
import type { RenderedPage } from '@shared/types'
import { api } from '../api'
import { cx } from '../components/ui'

/**
 * The one page grid. Tools use it to pick pages; the Result tab uses it to show the
 * resulting document. Same component both sides, so before/after are directly comparable.
 */
export function PageGrid({
  src,
  password,
  selected,
  onSelect,
  rotations,
  order,
  onReorder,
  size = 132,
  readOnly
}: {
  src: string
  password?: string
  selected?: number[]
  onSelect?: (pages: number[]) => void
  /** pageNo → degrees, rendered as a live CSS rotation on the thumbnail. */
  rotations?: Record<number, number>
  /** Explicit display order (1-based page numbers). */
  order?: number[]
  onReorder?: (order: number[]) => void
  size?: number
  readOnly?: boolean
}): JSX.Element {
  const [pages, setPages] = useState<RenderedPage[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [drag, setDrag] = useState<number | null>(null)
  const anchor = useRef<number | null>(null)

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError(null)
    api.pdf
      .thumbs(src, { width: size * 2, password })
      .then((p) => alive && (setPages(p), setLoading(false)))
      .catch((e) => alive && (setError(e.message), setLoading(false)))
    return () => {
      alive = false
    }
  }, [src, password, size])

  if (loading) return <div className="p-4 text-sm text-muted">Rendering pages…</div>
  if (error) return <div className="p-4 text-sm text-err">{error}</div>

  const display = order?.length ? order.map((n) => pages[n - 1]).filter(Boolean) : pages

  const click = (page: number, e: React.MouseEvent): void => {
    if (!onSelect || readOnly) return
    const cur = selected ?? []
    if (e.shiftKey && anchor.current) {
      const [a, b] = [anchor.current, page].sort((x, y) => x - y)
      const range = Array.from({ length: b - a + 1 }, (_, i) => a + i)
      onSelect([...new Set([...cur, ...range])])
      return
    }
    anchor.current = page
    onSelect(cur.includes(page) ? cur.filter((p) => p !== page) : [...cur, page])
  }

  return (
    <div
      className="grid gap-3 p-3"
      style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${size}px, 1fr))` }}
      onDragOver={(e) => e.preventDefault()}
    >
      {display.map((p, idx) => {
        const isSel = selected?.includes(p.page)
        const rot = rotations?.[p.page] ?? 0
        return (
          <div
            key={p.page}
            draggable={!!onReorder && !readOnly}
            onDragStart={() => setDrag(idx)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (drag === null || !onReorder) return
              const cur = order?.length ? [...order] : pages.map((x) => x.page)
              const [m] = cur.splice(drag, 1)
              cur.splice(idx, 0, m)
              onReorder(cur)
              setDrag(null)
            }}
            className={cx('flex flex-col items-center', onSelect && !readOnly && 'cursor-pointer')}
            onClick={(e) => click(p.page, e)}
          >
            <div
              className={cx(
                'border bg-white flex items-center justify-center overflow-hidden w-full',
                isSel ? 'border-accent' : 'border-line',
                drag === idx && 'opacity-40'
              )}
              style={{ aspectRatio: `${p.width} / ${p.height}` }}
            >
              <img
                src={p.dataUrl}
                alt={`Page ${p.page}`}
                draggable={false}
                className="max-w-full max-h-full object-contain"
                style={rot ? { transform: `rotate(${rot}deg)` } : undefined}
              />
            </div>
            <div className="mt-1 flex items-center gap-1 text-xs text-muted mono">
              {isSel && <span className="w-1.5 h-1.5 bg-accent rounded-full" />}
              {idx + 1}
              {rot ? <RotateCw size={10} className="text-accent" /> : null}
            </div>
          </div>
        )
      })}
    </div>
  )
}
