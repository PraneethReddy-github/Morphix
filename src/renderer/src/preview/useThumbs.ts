import { useEffect, useState } from 'react'
import type { RenderedPage } from '@shared/types'
import { api } from '../api'

const BATCH = 8

/**
 * Page thumbnails, streamed in small batches so a 300-page PDF shows its first pages at once
 * instead of blocking until every page is rendered.
 */
export function useThumbs(
  src: string,
  width: number,
  password?: string
): { pages: RenderedPage[]; total: number; loading: boolean; error: string | null } {
  const [pages, setPages] = useState<RenderedPage[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    setPages([])
    setTotal(0)
    setLoading(true)
    setError(null)
    ;(async () => {
      const n = await api.pdf.count(src, password)
      if (!alive) return
      setTotal(n)
      for (let start = 1; start <= n && alive; start += BATCH) {
        const list = Array.from({ length: Math.min(BATCH, n - start + 1) }, (_, i) => start + i)
        const batch = await api.pdf.thumbs(src, { pages: list, width, password })
        if (!alive) return
        setPages((p) => [...p, ...batch])
        if (start === 1) setLoading(false)
      }
      if (alive) setLoading(false)
    })().catch((e) => {
      if (!alive) return
      setError(String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
      setLoading(false)
    })
    return () => {
      alive = false
    }
  }, [src, width, password])

  return { pages, total, loading, error }
}
