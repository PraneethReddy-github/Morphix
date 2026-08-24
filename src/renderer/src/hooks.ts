import { useCallback, useEffect, useRef, useState } from 'react'

interface DragOpts {
  value: number
  min: number
  max: number
  /** Drag left/up increases the value (panels anchored to the right/bottom). */
  invert?: boolean
  onChange: (v: number) => void
}

function useDrag(axis: 'x' | 'y', { value, min, max, invert, onChange }: DragOpts) {
  const [dragging, setDragging] = useState(false)
  const start = useRef({ pos: 0, value: 0 })
  const latest = useRef(value)
  latest.current = value

  const onMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault()
      start.current = { pos: axis === 'x' ? e.clientX : e.clientY, value: latest.current }
      setDragging(true)
    },
    [axis]
  )

  useEffect(() => {
    if (!dragging) return
    const move = (e: MouseEvent): void => {
      const pos = axis === 'x' ? e.clientX : e.clientY
      const d = (pos - start.current.pos) * (invert ? -1 : 1)
      onChange(Math.round(Math.max(min, Math.min(max, start.current.value + d))))
    }
    const up = (): void => setDragging(false)
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
    document.body.style.cursor = axis === 'x' ? 'col-resize' : 'row-resize'
    return () => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
      document.body.style.cursor = ''
    }
  }, [dragging, axis, invert, min, max, onChange])

  return { dragging, onMouseDown }
}

export const useHDrag = (o: DragOpts): ReturnType<typeof useDrag> => useDrag('x', o)
export const useVDrag = (o: DragOpts): ReturnType<typeof useDrag> => useDrag('y', o)

/** Global shortcuts. Ignored while the user is typing. */
export function useShortcuts(map: Record<string, (e: KeyboardEvent) => void>): void {
  const ref = useRef(map)
  ref.current = map
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement
      const typing = t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable
      const combo = [
        e.ctrlKey || e.metaKey ? 'ctrl' : '',
        e.altKey ? 'alt' : '',
        e.shiftKey ? 'shift' : '',
        e.key.toLowerCase()
      ]
        .filter(Boolean)
        .join('+')
      const fn = ref.current[combo]
      if (!fn) return
      // Plain keys (Delete, ",", ".") must not fire mid-typing.
      if (typing && !(e.ctrlKey || e.metaKey)) return
      e.preventDefault()
      fn(e)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
