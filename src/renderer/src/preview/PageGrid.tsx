import { useCallback, useEffect, useId, useRef, useState, useMemo } from 'react'
import { RotateCw } from 'lucide-react'
import type { RenderedPage } from '@shared/types'
import { useThumbs } from './useThumbs'
import { cx } from '../components/ui'
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
  DragStartEvent,
  DragOverlay
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  rectSortingStrategy,
  useSortable
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
const POINTER_OPTIONS = {
  activationConstraint: {
    distance: 5
  }
}

const KEYBOARD_OPTIONS = {
  coordinateGetter: sortableKeyboardCoordinates
}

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
  rotations?: Record<number, number>
  order?: number[]
  onReorder?: (order: number[]) => void
  size?: number
  readOnly?: boolean
}): JSX.Element {
  const { pages, loading, error } = useThumbs(src, size * 2, password)
  const [activeId, setActiveId] = useState<string | null>(null)
  // Local order state prevents SortableContext items from changing during a drag
  // (which causes @dnd-kit to remeasure containers against stale DOM nodes → crash).
  const [localOrder, setLocalOrder] = useState<string[] | null>(null)
  const anchor = useRef<number | null>(null)
  const dndId = useId()

  const sensors = useSensors(
    useSensor(PointerSensor, POINTER_OPTIONS),
    useSensor(KeyboardSensor, KEYBOARD_OPTIONS)
  )

  // Build a page-number lookup so we can map order → display efficiently.
  const pageMap = useMemo(() => {
    const m = new Map<number, RenderedPage>()
    for (const p of pages) m.set(p.page, p)
    return m
  }, [pages])

  // Every hook must run before the early returns below (rules of hooks).
  const handleDragCancel = useCallback(() => {
    setActiveId(null)
    setLocalOrder(null)
  }, [])

  const activePage = useMemo(() => {
    if (activeId == null) return null
    return pageMap.get(Number(activeId)) ?? null
  }, [activeId, pageMap])

  if (loading) return <div className="p-4 text-sm text-muted">Rendering pages…</div>
  if (error) return <div className="p-4 text-sm text-err">{error}</div>

  // Derive the display list from the external order prop.
  const externalItems: string[] = order?.length
    ? order.filter((n) => pageMap.has(n)).map(String)
    : pages.map((p) => String(p.page))

  // While dragging, use our local (already-moved) order so that SortableContext
  // items stay stable across re-renders triggered by setActiveId.
  const items = localOrder ?? externalItems
  const display = items.map((id) => pageMap.get(Number(id))!).filter(Boolean)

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

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(String(event.active.id))
    // Snapshot current items so they stay stable for the duration of the drag.
    setLocalOrder(items)
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    // Clear drag state first — this lets SortableContext settle before we
    // push the new order up to the parent (which triggers a store update).
    setActiveId(null)

    if (!over || active.id === over.id || !onReorder) {
      setLocalOrder(null)
      return
    }

    const currentItems = localOrder ?? items
    const oldIndex = currentItems.indexOf(String(active.id))
    const newIndex = currentItems.indexOf(String(over.id))

    if (oldIndex !== -1 && newIndex !== -1) {
      const newOrderItems = arrayMove(currentItems, oldIndex, newIndex)
      // Update local state first so the component is consistent…
      setLocalOrder(newOrderItems)
      // …then notify the parent.
      onReorder(newOrderItems.map((id) => Number(id)))
    }
    // Release local order on next tick so the parent's order prop takes over.
    // Using a microtask ensures the parent re-render with the new order is
    // already queued before we clear our local override.
    queueMicrotask(() => setLocalOrder(null))
  }

  const activeIdx = activeId != null ? items.indexOf(activeId) : -1

  return (
    <DndContext
      id={dndId}
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <div
        className="grid gap-3 p-3"
        style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${size}px, 1fr))` }}
      >
        <SortableContext items={items} strategy={rectSortingStrategy}>
          {display.map((p, idx) => (
            <SortablePage
              key={p.page}
              id={String(p.page)}
              page={p}
              idx={idx}
              isSel={selected?.includes(p.page)}
              rot={rotations?.[p.page] ?? 0}
              readOnly={!onReorder || readOnly}
              onClick={(e) => click(p.page, e)}
            />
          ))}
        </SortableContext>
      </div>

      <DragOverlay dropAnimation={null}>
        {activePage ? (
          <PageCard
            p={activePage}
            idx={activeIdx >= 0 ? activeIdx : 0}
            isSel={selected?.includes(activePage.page)}
            rot={rotations?.[activePage.page] ?? 0}
            isOverlay
          />
        ) : null}
      </DragOverlay>
    </DndContext>
  )
}

function SortablePage({
  id,
  page,
  idx,
  isSel,
  rot,
  readOnly,
  onClick
}: {
  id: string
  page: RenderedPage
  idx: number
  isSel?: boolean
  rot: number
  readOnly?: boolean
  onClick: (e: React.MouseEvent) => void
}): JSX.Element {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled: readOnly
  })

  const style = {
    transform: transform ? CSS.Transform.toString(transform) : undefined,
    transition,
    opacity: isDragging ? 0.4 : 1,
    zIndex: isDragging ? 10 : 1
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onClick={onClick}
      className={cx('flex flex-col items-center', !readOnly && 'cursor-pointer')}
    >
      <PageCard p={page} idx={idx} isSel={isSel} rot={rot} />
    </div>
  )
}

function PageCard({
  p,
  idx,
  isSel,
  rot,
  isOverlay
}: {
  p: RenderedPage
  idx: number
  isSel?: boolean
  rot: number
  isOverlay?: boolean
}): JSX.Element {
  return (
    <>
      <div
        className={cx(
          'border bg-white flex items-center justify-center overflow-hidden w-full',
          isSel ? 'border-accent' : 'border-line',
          isOverlay && 'shadow-2xl ring-2 ring-accent scale-105'
        )}
        style={{ aspectRatio: `${p.width} / ${p.height}` }}
      >
        <img
          src={p.dataUrl}
          alt={`Page ${p.page}`}
          draggable={false}
          className="max-w-full max-h-full object-contain pointer-events-none"
          style={rot ? { transform: `rotate(${rot}deg)` } : undefined}
        />
      </div>
      <div className="mt-1 flex items-center gap-1 text-xs text-muted mono">
        {isSel && <span className="w-1.5 h-1.5 bg-accent rounded-full" />}
        {idx + 1}
        {rot ? <RotateCw size={10} className="text-accent" /> : null}
      </div>
    </>
  )
}
