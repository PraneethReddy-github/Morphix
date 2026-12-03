import { useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import {
  ChevronLeft,
  ChevronRight,
  Droplets,
  Eraser,
  ImagePlus,
  MousePointer2,
  PenLine,
  Square,
  TextCursorInput,
  Trash2,
  Type,
  Undo2
} from 'lucide-react'
import type { EditItem, EditKind, FileRef, RenderedPage, TextRun } from '@shared/types'
import { api } from '../api'
import { useOptions, useStore } from '../store'
import { Button, Check, Field, Select, Slider, cx } from '../components/ui'

type Mode = 'select' | 'edittext' | 'text' | 'whiteout' | 'blur' | 'redact'

interface Editor {
  mode: Mode
  page: number
  sel: string | null
  editing: string | null
  /** Page size in PDF points (as displayed), so the panel can speak in pt. */
  pageW: number
  pageH: number
  style: { sizePt: number; color: string; font: 'sans' | 'serif' | 'mono'; bold: boolean }
  /** Undo stack of previous `items` arrays. */
  history: EditItem[][]
  set: (p: Partial<Omit<Editor, 'set'>>) => void
}

export const useEditor = create<Editor>((set) => ({
  mode: 'select',
  page: 1,
  sel: null,
  editing: null,
  pageW: 612,
  pageH: 792,
  style: { sizePt: 12, color: '#000000', font: 'sans', bold: false },
  history: [],
  set: (p) => set(p)
}))

const EMPTY: EditItem[] = []
const uid = (): string => crypto.randomUUID()
const clamp01 = (n: number): number => Math.min(1, Math.max(0, n))

const FAMILY = {
  sans: 'Helvetica, Arial, sans-serif',
  serif: '"Times New Roman", Times, serif',
  mono: '"Courier New", Courier, monospace'
}

/** Items + a committing setter that records undo history. */
function useItems(jobId: string): [EditItem[], (next: EditItem[]) => void] {
  const items = (useOptions(jobId).items as EditItem[] | undefined) ?? EMPTY
  const setOptions = useStore((s) => s.setOptions)
  const commit = (next: EditItem[]): void => {
    const { history, set } = useEditor.getState()
    set({ history: [...history.slice(-49), items] })
    setOptions(jobId, { items: next })
  }
  return [items, commit]
}

function undo(jobId: string): void {
  const { history, set } = useEditor.getState()
  const prev = history[history.length - 1]
  if (!prev) return
  set({ history: history.slice(0, -1), sel: null, editing: null })
  useStore.getState().setOptions(jobId, { items: prev })
}

type Drag =
  | { type: 'create'; kind: EditKind; x0: number; y0: number; x1: number; y1: number }
  | { type: 'move'; id: string; fx: number; fy: number; draft: EditItem; orig: EditItem }
  | { type: 'resize'; id: string; fx: number; fy: number; draft: EditItem; orig: EditItem }

// ───────────────────────────── center: the page canvas ─────────────────────────────

export function PdfEditor({ file, jobId }: { file: FileRef; jobId: string }): JSX.Element {
  const [items, commit] = useItems(jobId)
  const { mode, page, sel, editing, style, pageH, set } = useEditor()
  const total = file.meta.pages ?? 1

  const [img, setImg] = useState<RenderedPage | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [runs, setRuns] = useState<TextRun[]>([])
  const [drag, setDrag] = useState<Drag | null>(null)
  const [ph, setPh] = useState(0)
  const box = useRef<HTMLDivElement>(null)

  // New file → start at page 1 with nothing selected.
  useEffect(() => {
    set({ page: 1, sel: null, editing: null, history: [] })
  }, [file.path, set])

  useEffect(() => {
    let alive = true
    setErr(null)
    // scale 2 → the pixel size is 2× the page size in points, which the panel needs for "pt".
    api.pdf
      .render(file.path, page, { scale: 2 })
      .then((r) => {
        if (!alive) return
        setImg(r)
        set({ pageW: r.width / 2, pageH: r.height / 2 })
      })
      .catch((e) => alive && setErr(e.message))
    return () => {
      alive = false
    }
  }, [file.path, page, set])

  useEffect(() => {
    if (mode !== 'edittext') return
    let alive = true
    api.pdf
      .text(file.path, page)
      .then((r) => alive && setRuns(r))
      .catch(() => alive && setRuns([]))
    return () => {
      alive = false
    }
  }, [mode, file.path, page])

  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setPh(el.clientHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [img])

  // Delete removes the selected overlay — and must not fall through to "remove file".
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable) return
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel) {
        e.preventDefault()
        e.stopPropagation()
        commit(items.filter((i) => i.id !== sel))
        set({ sel: null })
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        e.stopPropagation()
        undo(jobId)
      } else if (e.key === 'Escape') {
        set({ sel: null, mode: 'select' })
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })

  const frac = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = box.current!.getBoundingClientRect()
    return [clamp01((e.clientX - r.left) / r.width), clamp01((e.clientY - r.top) / r.height)]
  }

  // Window-level tracking so a drag that leaves the page still ends cleanly. The ref is the source
  // of truth (commits happen outside React updaters); the state only drives rendering.
  const dragRef = useRef<Drag | null>(null)
  const startDrag = (d: Drag | null): void => {
    dragRef.current = d
    setDrag(d)
  }
  useEffect(() => {
    if (!drag) return
    const move = (e: PointerEvent): void => {
      const d = dragRef.current
      if (!d) return
      const [fx, fy] = frac(e)
      if (d.type === 'create') return startDrag({ ...d, x1: fx, y1: fy })
      const dx = fx - d.fx
      const dy = fy - d.fy
      if (d.type === 'move') {
        return startDrag({ ...d, draft: { ...d.orig, x: clamp01(d.orig.x + dx), y: clamp01(d.orig.y + dy) } })
      }
      const w = Math.max(0.01, d.orig.w + dx)
      // Images keep their aspect ratio; boxes resize freely.
      const h = d.orig.kind === 'image' ? (w * d.orig.h) / d.orig.w : Math.max(0.005, d.orig.h + dy)
      startDrag({ ...d, draft: { ...d.orig, w, h } })
    }
    const up = (): void => {
      const d = dragRef.current
      startDrag(null)
      if (d?.type === 'create') {
        const x = Math.min(d.x0, d.x1)
        const y = Math.min(d.y0, d.y1)
        const w = Math.abs(d.x1 - d.x0)
        const h = Math.abs(d.y1 - d.y0)
        if (w > 0.005 && h > 0.003) {
          const it: EditItem = { id: uid(), page, kind: d.kind, x, y, w, h }
          commit([...items, it])
          set({ sel: it.id })
        }
      } else if (d && (d.draft.x !== d.orig.x || d.draft.y !== d.orig.y || d.draft.w !== d.orig.w || d.draft.h !== d.orig.h)) {
        commit(items.map((i) => (i.id === d.id ? d.draft : i)))
      }
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
  })

  const newText = (x: number, y: number, text: string, sizeFrac: number, extra: Partial<EditItem> = {}): EditItem => ({
    id: uid(),
    page,
    kind: 'text',
    x,
    y,
    w: 0,
    h: sizeFrac * 1.2,
    text,
    size: sizeFrac,
    color: style.color,
    font: style.font,
    bold: style.bold,
    ...extra
  })

  const onBackgroundDown = (e: React.PointerEvent): void => {
    if (e.button !== 0) return
    const [fx, fy] = frac(e)
    if (mode === 'whiteout' || mode === 'blur' || mode === 'redact') {
      startDrag({ type: 'create', kind: mode, x0: fx, y0: fy, x1: fx, y1: fy })
      return
    }
    if (mode === 'text') {
      const it = newText(fx, fy, '', style.sizePt / pageH)
      commit([...items, it])
      set({ sel: it.id, editing: it.id })
      return
    }
    set({ sel: null, editing: null })
  }

  const onItemDown = (e: React.PointerEvent, it: EditItem, kind: 'move' | 'resize'): void => {
    if (e.button !== 0 || editing === it.id) return
    e.stopPropagation()
    const [fx, fy] = frac(e)
    set({ sel: it.id, editing: null })
    startDrag({ type: kind, id: it.id, fx, fy, draft: it, orig: it })
  }

  /** Edit-text mode: cover the original run and drop an editable copy exactly over it. */
  const editRun = (r: TextRun): void => {
    const size = r.h / 1.15
    const cover: EditItem = { id: uid(), page, kind: 'whiteout', x: r.x - size * 0.1, y: r.y - size * 0.05, w: r.w + size * 0.2, h: size * 1.35 }
    const text = newText(r.x, r.y + size * 0.05, r.str, size, { color: '#000000' })
    commit([...items, cover, text])
    set({ sel: text.id, editing: text.id, mode: 'select' })
  }

  const commitText = (id: string, text: string): void => {
    set({ editing: null })
    const it = items.find((i) => i.id === id)
    if (!it) return
    if (!text.trim()) commit(items.filter((i) => i.id !== id))
    else if (text !== it.text) commit(items.map((i) => (i.id === id ? { ...i, text } : i)))
  }

  if (err) return <div className="p-4 text-sm text-err">{err}</div>

  const shown = items
    .filter((i) => i.page === page)
    .map((i) => (drag && drag.type !== 'create' && drag.id === i.id ? drag.draft : i))
  const interactive = mode === 'select' || mode === 'text' || mode === 'edittext'

  return (
    <div className="h-full flex flex-col min-h-0">
      <div className="shrink-0 h-8 px-2 flex items-center gap-2 border-b border-line text-xs">
        <Button variant="icon" aria-label="Previous page" disabled={page <= 1} onClick={() => set({ page: page - 1, sel: null })}>
          <ChevronLeft size={14} />
        </Button>
        <span className="mono text-muted">
          {page} / {total}
        </span>
        <Button variant="icon" aria-label="Next page" disabled={page >= total} onClick={() => set({ page: page + 1, sel: null })}>
          <ChevronRight size={14} />
        </Button>
        <span className="text-muted truncate">{HINTS[mode]}</span>
        <div className="flex-1" />
        <span className="mono text-muted">{items.length} edit{items.length === 1 ? '' : 's'}</span>
      </div>

      <div className="flex-1 min-h-0 overflow-auto bg-base p-4">
        {!img ? (
          <div className="text-sm text-muted">Rendering page…</div>
        ) : (
          <div
            ref={box}
            className={cx('relative mx-auto bg-white shadow-lg select-none touch-none', mode !== 'select' && 'cursor-crosshair')}
            style={{ width: '100%', maxWidth: img.width / 1.6, aspectRatio: `${img.width} / ${img.height}` }}
            onPointerDown={onBackgroundDown}
          >
            <img src={img.dataUrl} alt={`Page ${page}`} draggable={false} className="absolute inset-0 w-full h-full pointer-events-none" />

            {mode === 'edittext' &&
              runs.map((r, i) => (
                <div
                  key={i}
                  title="Click to edit this text"
                  className="absolute cursor-text hover:outline hover:outline-1 hover:outline-accent hover:bg-[rgba(0,120,212,0.12)]"
                  style={pos(r)}
                  onPointerDown={(e) => {
                    e.stopPropagation()
                    editRun(r)
                  }}
                />
              ))}

            {shown.map((it) => (
              <Overlay
                key={it.id}
                it={it}
                ph={ph}
                selected={sel === it.id}
                editing={editing === it.id}
                interactive={interactive}
                onDown={(e, k) => onItemDown(e, it, k)}
                onEdit={() => it.kind === 'text' && set({ sel: it.id, editing: it.id })}
                onCommitText={(t) => commitText(it.id, t)}
              />
            ))}

            {drag?.type === 'create' && (
              <div
                className={cx('absolute border border-accent', COVER_CLASS[drag.kind as 'whiteout' | 'blur' | 'redact'])}
                style={pos({
                  x: Math.min(drag.x0, drag.x1),
                  y: Math.min(drag.y0, drag.y1),
                  w: Math.abs(drag.x1 - drag.x0),
                  h: Math.abs(drag.y1 - drag.y0)
                })}
              />
            )}
          </div>
        )}
      </div>
    </div>
  )
}

const HINTS: Record<Mode, string> = {
  select: 'Drag to move · corner to resize · Del to remove · Ctrl+Z to undo',
  edittext: 'Click any line of existing text to replace it',
  text: 'Click on the page to type',
  whiteout: 'Drag a box to white it out',
  blur: 'Drag a box to blur it',
  redact: 'Drag a box to black it out'
}

const COVER_CLASS = {
  whiteout: 'bg-white',
  redact: 'bg-black',
  blur: 'backdrop-blur-md bg-white/10'
}

const pos = (r: { x: number; y: number; w: number; h: number }): React.CSSProperties => ({
  left: `${r.x * 100}%`,
  top: `${r.y * 100}%`,
  width: `${r.w * 100}%`,
  height: `${r.h * 100}%`
})

function Overlay({
  it,
  ph,
  selected,
  editing,
  interactive,
  onDown,
  onEdit,
  onCommitText
}: {
  it: EditItem
  ph: number
  selected: boolean
  editing: boolean
  interactive: boolean
  onDown: (e: React.PointerEvent, kind: 'move' | 'resize') => void
  onEdit: () => void
  onCommitText: (t: string) => void
}): JSX.Element {
  const ring = selected ? 'outline outline-1 outline-accent' : ''
  const events = interactive ? '' : 'pointer-events-none'

  if (it.kind === 'text') {
    const fontStyle: React.CSSProperties = {
      left: `${it.x * 100}%`,
      top: `${it.y * 100}%`,
      fontSize: (it.size ?? 0.02) * ph,
      lineHeight: 1.2,
      color: it.color ?? '#000',
      fontFamily: FAMILY[it.font ?? 'sans'],
      fontWeight: it.bold ? 700 : 400,
      whiteSpace: 'pre'
    }
    if (editing) return <EditableText style={fontStyle} initial={it.text ?? ''} onDone={onCommitText} />
    return (
      <div
        className={cx('absolute cursor-move min-w-[4px]', ring, events)}
        style={fontStyle}
        onPointerDown={(e) => onDown(e, 'move')}
        onDoubleClick={onEdit}
      >
        {it.text}
      </div>
    )
  }

  return (
    <div
      className={cx('absolute cursor-move', it.kind !== 'image' && COVER_CLASS[it.kind], ring, events)}
      style={pos(it)}
      onPointerDown={(e) => onDown(e, 'move')}
    >
      {it.kind === 'image' && it.src && (
        <img src={it.src} alt="" draggable={false} className="w-full h-full pointer-events-none" />
      )}
      {selected && (
        <div
          className="absolute -right-1 -bottom-1 w-2.5 h-2.5 bg-accent cursor-nwse-resize"
          onPointerDown={(e) => onDown(e, 'resize')}
        />
      )}
    </div>
  )
}

/** In-place text entry. Enter = new line, Esc or click away = done. */
function EditableText({
  style,
  initial,
  onDone
}: {
  style: React.CSSProperties
  initial: string
  onDone: (t: string) => void
}): JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.innerText = initial
    // Next frame: the mousedown that created this box would otherwise steal focus right back.
    const raf = requestAnimationFrame(() => {
      el.focus()
      const range = document.createRange()
      range.selectNodeContents(el)
      const s = window.getSelection()
      s?.removeAllRanges()
      s?.addRange(range)
    })
    return () => cancelAnimationFrame(raf)
  }, [initial])
  return (
    <div
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      className="absolute outline outline-1 outline-accent bg-white/60 min-w-[1em] cursor-text"
      style={style}
      onPointerDown={(e) => e.stopPropagation()}
      onBlur={(e) => onDone(e.currentTarget.innerText.replace(/\n$/, ''))}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape') e.currentTarget.blur()
      }}
    />
  )
}

// ───────────────────────────── right: the tool panel ─────────────────────────────

const MODES: { id: Mode; label: string; icon: typeof Type }[] = [
  { id: 'select', label: 'Select', icon: MousePointer2 },
  { id: 'edittext', label: 'Edit text', icon: TextCursorInput },
  { id: 'text', label: 'Add text', icon: Type },
  { id: 'whiteout', label: 'Whiteout', icon: Eraser },
  { id: 'blur', label: 'Blur', icon: Droplets },
  { id: 'redact', label: 'Redact', icon: Square }
]

export function EditorPanel({ jobId }: { jobId: string }): JSX.Element {
  const [items, commit] = useItems(jobId)
  const o = useOptions(jobId)
  const setOptions = useStore((s) => s.setOptions)
  const { mode, sel, page, pageW, pageH, style, history, set } = useEditor()
  const [sign, setSign] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const item = items.find((i) => i.id === sel)

  const update = (patch: Partial<EditItem>): void => {
    if (item) commit(items.map((i) => (i.id === item.id ? { ...i, ...patch } : i)))
  }

  /** Drop an image centred on the current page at a sensible width. */
  const place = (src: string, iw: number, ih: number, widthFrac: number): void => {
    const w = widthFrac
    const h = (w * pageW * ih) / iw / pageH
    const it: EditItem = { id: crypto.randomUUID(), page, kind: 'image', x: (1 - w) / 2, y: clamp01((1 - h) / 2), w, h, src }
    commit([...items, it])
    set({ sel: it.id, mode: 'select' })
  }

  const pickImage = async (f: File): Promise<void> => {
    const url = await new Promise<string>((res, rej) => {
      const r = new FileReader()
      r.onload = () => res(String(r.result))
      r.onerror = () => rej(r.error)
      r.readAsDataURL(f)
    })
    const im = new Image()
    im.src = url
    await im.decode()
    // pdf-lib embeds PNG/JPEG only: keep JPEGs as-is, re-encode everything else (WebP, GIF, SVG…) to PNG.
    let src = url
    const max = 2000
    const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight))
    if (!/^data:image\/jpe?g/i.test(url) || k < 1) {
      const c = document.createElement('canvas')
      c.width = Math.round(im.naturalWidth * k)
      c.height = Math.round(im.naturalHeight * k)
      c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height)
      src = /^data:image\/jpe?g/i.test(url) ? c.toDataURL('image/jpeg', 0.9) : c.toDataURL('image/png')
    }
    place(src, im.naturalWidth, im.naturalHeight, 0.4)
  }

  return (
    <div className="space-y-3">
      <div className="text-xs uppercase tracking-wide text-muted">Edit PDF</div>

      <div className="grid grid-cols-2 gap-1">
        {MODES.map((m) => (
          <Button
            key={m.id}
            className={cx('justify-start gap-2 text-xs', mode === m.id && 'border-accent text-accent')}
            onClick={() => set({ mode: m.id, editing: null })}
          >
            <m.icon size={13} /> {m.label}
          </Button>
        ))}
        <Button className="justify-start gap-2 text-xs" onClick={() => fileInput.current?.click()}>
          <ImagePlus size={13} /> Image
        </Button>
        <Button className="justify-start gap-2 text-xs" onClick={() => setSign(true)}>
          <PenLine size={13} /> Signature
        </Button>
      </div>
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void pickImage(f)
        }}
      />

      {(mode === 'text' || item?.kind === 'text') && (
        <TextStyle
          value={
            item?.kind === 'text'
              ? {
                  sizePt: Math.round((item.size ?? 0.02) * pageH),
                  color: item.color ?? '#000000',
                  font: item.font ?? 'sans',
                  bold: !!item.bold
                }
              : style
          }
          onChange={(s) => {
            set({ style: s })
            if (item?.kind === 'text')
              update({ size: s.sizePt / pageH, h: (s.sizePt / pageH) * 1.2, color: s.color, font: s.font, bold: s.bold })
          }}
        />
      )}

      {item && (
        <Button variant="danger" className="w-full gap-2 text-xs" onClick={() => (commit(items.filter((i) => i.id !== item.id)), set({ sel: null }))}>
          <Trash2 size={13} /> Delete selected {item.kind === 'image' ? 'image' : item.kind}
        </Button>
      )}

      <div className="flex gap-1">
        <Button className="flex-1 gap-2 text-xs" disabled={!history.length} onClick={() => undo(jobId)}>
          <Undo2 size={13} /> Undo
        </Button>
        <Button className="flex-1 text-xs" disabled={!items.length} onClick={() => (commit([]), set({ sel: null }))}>
          Clear all
        </Button>
      </div>

      <Check
        checked={!!o.flatten}
        onChange={(v) => setOptions(jobId, { flatten: v })}
        label="Flatten whited-out pages"
      />
      <p className="text-xs text-muted">
        Redact exports a new image-based PDF with metadata stripped. Blur flattens the affected pages.
        For sensitive text, use Redact. Edited text uses standard PDF fonts (Latin characters).
      </p>

      {sign && (
        <SignaturePad
          onCancel={() => setSign(false)}
          onDone={(src, w, h) => {
            setSign(false)
            place(src, w, h, 0.25)
          }}
        />
      )}
    </div>
  )
}

function TextStyle({
  value,
  onChange
}: {
  value: Editor['style']
  onChange: (s: Editor['style']) => void
}): JSX.Element {
  return (
    <div className="space-y-2 border-t border-line pt-3">
      <Slider label="Size" min={6} max={96} value={value.sizePt} unit=" pt" onChange={(v) => onChange({ ...value, sizePt: v })} />
      <div className="flex gap-2 items-end">
        <Field label="Font" className="flex-1">
          <Select value={value.font} onChange={(e) => onChange({ ...value, font: e.target.value as Editor['style']['font'] })}>
            <option value="sans">Helvetica</option>
            <option value="serif">Times</option>
            <option value="mono">Courier</option>
          </Select>
        </Field>
        <Field label="Color">
          <input
            type="color"
            className="h-7 w-10 bg-transparent border border-line cursor-pointer"
            value={value.color}
            onChange={(e) => onChange({ ...value, color: e.target.value })}
          />
        </Field>
      </div>
      <Check checked={value.bold} onChange={(v) => onChange({ ...value, bold: v })} label="Bold" />
    </div>
  )
}

/** Draw with mouse/pen; the result is cropped to the ink and returned as a transparent PNG. */
function SignaturePad({
  onCancel,
  onDone
}: {
  onCancel: () => void
  onDone: (src: string, w: number, h: number) => void
}): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null)
  const last = useRef<[number, number] | null>(null)
  const [inked, setInked] = useState(false)

  const at = (e: React.PointerEvent): [number, number] => {
    const c = ref.current!
    const r = c.getBoundingClientRect()
    return [((e.clientX - r.left) * c.width) / r.width, ((e.clientY - r.top) * c.height) / r.height]
  }

  const done = (): void => {
    const c = ref.current!
    const ctx = c.getContext('2d')!
    const { data } = ctx.getImageData(0, 0, c.width, c.height)
    let [x0, y0, x1, y1] = [c.width, c.height, 0, 0]
    for (let y = 0; y < c.height; y++)
      for (let x = 0; x < c.width; x++)
        if (data[(y * c.width + x) * 4 + 3] > 0) {
          if (x < x0) x0 = x
          if (x > x1) x1 = x
          if (y < y0) y0 = y
          if (y > y1) y1 = y
        }
    if (x1 <= x0 || y1 <= y0) return
    const pad = 6
    const w = x1 - x0 + pad * 2
    const h = y1 - y0 + pad * 2
    const out = document.createElement('canvas')
    out.width = w
    out.height = h
    out.getContext('2d')!.drawImage(c, x0 - pad, y0 - pad, w, h, 0, 0, w, h)
    onDone(out.toDataURL('image/png'), w, h)
  }

  return (
    <div className="fixed inset-0 z-40 bg-black/50 grid place-items-center" onPointerDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="bg-panel border border-line p-4 w-[560px] max-w-[95vw] space-y-3">
        <div className="text-sm">Draw your signature</div>
        <canvas
          ref={ref}
          width={1040}
          height={360}
          className="w-full bg-white cursor-crosshair touch-none"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            last.current = at(e)
          }}
          onPointerMove={(e) => {
            if (!last.current) return
            const ctx = ref.current!.getContext('2d')!
            const p = at(e)
            ctx.strokeStyle = '#0b1a5c'
            ctx.lineWidth = 5
            ctx.lineCap = 'round'
            ctx.lineJoin = 'round'
            ctx.beginPath()
            ctx.moveTo(...last.current)
            ctx.lineTo(...p)
            ctx.stroke()
            last.current = p
            setInked(true)
          }}
          onPointerUp={() => (last.current = null)}
        />
        <div className="flex gap-2">
          <Button
            onClick={() => {
              const c = ref.current!
              c.getContext('2d')!.clearRect(0, 0, c.width, c.height)
              setInked(false)
            }}
          >
            Clear
          </Button>
          <div className="flex-1" />
          <Button onClick={onCancel}>Cancel</Button>
          <Button variant="primary" disabled={!inked} onClick={done}>
            Add signature
          </Button>
        </div>
      </div>
    </div>
  )
}
