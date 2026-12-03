import { useEffect, useRef, useState } from 'react'
import { Link2, Unlink2 } from 'lucide-react'
import type { FileRef } from '@shared/types'
import { useStore, useOptions } from '../store'
import { DropZone } from '../components/DropZone'
import { FileList } from '../components/FileList'
import { ActionBar } from '../components/ActionBar'
import { Button, Check, Field, Group, Input, Select, Slider, Empty, cx } from '../components/ui'
import { src } from '../preview/viewers'

const TARGETS = ['png', 'jpg', 'webp', 'avif', 'tiff', 'bmp', 'ico', 'gif']

export function ImageToolsView(): JSX.Element {
  const tool = useStore((s) => s.tool)
  const files = useStore((s) => s.files)
  const selected = useStore((s) => s.selected)
  const batch = useStore((s) => s.batch)
  const setBatch = useStore((s) => s.setBatch)

  const file = files.find((f) => f.id === selected) ?? files[0]

  return (
    <div className="flex flex-col h-full min-h-0">
      <DropZone accept="PNG · JPG · WEBP · AVIF · TIFF · BMP · GIF · SVG · ICO" />

      {files.length > 0 && file && (
        <>
          <div className="shrink-0 px-3 h-7 flex items-center border-b border-line">
            <Check checked={batch} onChange={setBatch} label="Batch — apply these settings to every image" />
          </div>

          <div className="shrink-0 max-h-[160px] overflow-auto border-b border-line">
            <FileList />
          </div>

          <div className="flex-1 min-h-0 flex flex-col">
            <div className="shrink-0 p-3 border-b border-line overflow-y-auto max-h-[300px]">
              <Options file={file} />
            </div>

            <div className="flex-1 min-h-0 relative">
              {tool === 'image.crop' ? (
                <CropEditor file={file} />
              ) : (
                <Empty>The preview updates automatically as you change the settings.</Empty>
              )}
            </div>
          </div>

          <ActionBar label="Apply" />
        </>
      )}
    </div>
  )
}

function Options({ file }: { file: FileRef }): JSX.Element {
  const tool = useStore((s) => s.tool)
  const o = useOptions(file.id)
  const setOptions = useStore((s) => s.setOptions)
  const set = (patch: Record<string, unknown>): void => setOptions(file.id, patch)
  const [linked, setLinked] = useState(true)

  const ow = file.meta.width ?? 0
  const oh = file.meta.height ?? 0
  const aspect = ow && oh ? ow / oh : 1
  const lossy = ['jpg', 'webp', 'avif', 'png'].includes(o.target ?? '')

  const resize = o.resize ?? { width: ow, height: oh }

  switch (tool) {
    case 'image.resize':
      return (
        <>
          <Group title="Resize">
            <div className="flex items-end gap-2">
              <Field label="Width" className="flex-1">
                <Input
                  type="number"
                  min={1}
                  className="mono"
                  value={resize.width ?? ''}
                  onChange={(e) => {
                    const width = Number(e.target.value)
                    set({ resize: { width, height: linked ? Math.round(width / aspect) : resize.height } })
                  }}
                />
              </Field>
              <button
                className="btn btn-icon mb-0.5"
                title={linked ? 'Aspect locked' : 'Aspect unlocked'}
                onClick={() => setLinked(!linked)}
              >
                {linked ? <Link2 size={14} className="text-accent" /> : <Unlink2 size={14} />}
              </button>
              <Field label="Height" className="flex-1">
                <Input
                  type="number"
                  min={1}
                  className="mono"
                  value={resize.height ?? ''}
                  onChange={(e) => {
                    const height = Number(e.target.value)
                    set({ resize: { height, width: linked ? Math.round(height * aspect) : resize.width } })
                  }}
                />
              </Field>
            </div>

            <Slider
              label="Scale"
              min={5}
              max={400}
              value={ow ? Math.round(((resize.width ?? ow) / ow) * 100) : 100}
              unit="%"
              onChange={(p) => set({ resize: { width: Math.round((ow * p) / 100), height: Math.round((oh * p) / 100) } })}
            />
            <p className="text-xs text-muted mono">
              {ow} × {oh} → {resize.width ?? ow} × {resize.height ?? oh}
            </p>
          </Group>
          <Format o={o} set={set} lossy={lossy} />
        </>
      )

    case 'image.crop':
      return (
        <>
          <Group title="Crop">
            {o.crop ? (
              <div className="grid grid-cols-2 gap-2">
                {(['x', 'y', 'width', 'height'] as const).map((k) => (
                  <Field key={k} label={k[0].toUpperCase() + k.slice(1)}>
                    <Input
                      type="number"
                      className="mono"
                      value={o.crop[k]}
                      onChange={(e) => set({ crop: { ...o.crop, [k]: Number(e.target.value) } })}
                    />
                  </Field>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted">Drag on the image to select the crop area.</p>
            )}
            {o.crop && <Button onClick={() => set({ crop: undefined })}>Reset</Button>}
          </Group>
          <Format o={o} set={set} lossy={lossy} />
        </>
      )

    case 'image.compress':
      return (
        <>
          <Group title="Compress">
            {lossy ? (
              <Slider label="Quality" min={1} max={100} value={o.quality ?? 80} unit="%" onChange={(v) => set({ quality: v })} />
            ) : (
              <p className="text-xs text-muted">This format is lossless. To reduce file size, change the output format below to WEBP or JPG.</p>
            )}
          </Group>
          <Format o={o} set={set} lossy={false} />
        </>
      )

    case 'image.convert':
      return <Format o={o} set={set} lossy={lossy} standalone />

    case 'image.rotate': {
      const r: number = o.rotate ?? 0
      return (
        <>
          <Group title="Rotate / Flip">
            <div className="grid grid-cols-4 gap-1">
              {[0, 90, 180, 270].map((d) => (
                <Button key={d} className={cx('text-xs', r === d && 'border-accent text-accent')} onClick={() => set({ rotate: d })}>
                  {d === 0 ? 'None' : `${d}°`}
                </Button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-1">
              <Button className="text-xs" onClick={() => set({ rotate: (r + 270) % 360 })}>↺ Left</Button>
              <Button className="text-xs" onClick={() => set({ rotate: (r + 90) % 360 })}>↻ Right</Button>
            </div>
            <Check checked={!!o.flipH} onChange={(v) => set({ flipH: v })} label="Flip horizontal (mirror)" />
            <Check checked={!!o.flipV} onChange={(v) => set({ flipV: v })} label="Flip vertical" />
          </Group>
          <Format o={o} set={set} lossy={lossy} />
        </>
      )
    }

    case 'image.ico': {
      const sizes: number[] = o.sizes ?? []
      return (
        <Group title="ICO generator">
          <p className="text-xs text-muted">Embedded sizes:</p>
          {[16, 32, 48, 64, 128, 256].map((s) => (
            <Check
              key={s}
              checked={sizes.includes(s)}
              label={`${s} × ${s}`}
              onChange={(v) =>
                set({ sizes: v ? [...sizes, s].sort((a, b) => a - b) : sizes.filter((x) => x !== s) })
              }
            />
          ))}
        </Group>
      )
    }

    default:
      return <Empty>Select a tool.</Empty>
  }
}

function Format({
  o,
  set,
  lossy,
  standalone
}: {
  o: Record<string, any>
  set: (p: Record<string, unknown>) => void
  lossy: boolean
  standalone?: boolean
}): JSX.Element {
  return (
    <Group title={standalone ? 'Convert' : 'Output'}>
      <Field label="Format">
        <Select value={o.target ?? 'png'} onChange={(e) => set({ target: e.target.value })}>
          {TARGETS.map((t) => (
            <option key={t} value={t}>
              {t.toUpperCase()}
            </option>
          ))}
        </Select>
      </Field>
      {lossy && (
        <Slider label="Quality" min={1} max={100} value={o.quality ?? 80} unit="%" onChange={(v) => set({ quality: v })} />
      )}
      <Check checked={!!o.stripMetadata} onChange={(v) => set({ stripMetadata: v })} label="Strip metadata" />
    </Group>
  )
}

/** Drag a box on the image; handles resize it. Coordinates are in SOURCE pixels. */
function CropEditor({ file }: { file: FileRef }): JSX.Element {
  const o = useOptions(file.id)
  const setOptions = useStore((s) => s.setOptions)
  const box = useRef<HTMLDivElement>(null)
  const img = useRef<HTMLImageElement>(null)
  const [rect, setRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const [scale, setScale] = useState(1)

  const ow = file.meta.width ?? 0
  const oh = file.meta.height ?? 0

  // Keep the displayed box in sync with the numeric fields.
  useEffect(() => {
    if (!o.crop) return setRect(null)
    setRect({ x: o.crop.x * scale, y: o.crop.y * scale, w: o.crop.width * scale, h: o.crop.height * scale })
  }, [o.crop, scale])

  const measure = (): void => {
    if (!img.current || !ow) return
    setScale(img.current.clientWidth / ow)
  }

  const commit = (r: { x: number; y: number; w: number; h: number }): void => {
    if (!scale) return
    setOptions(file.id, {
      crop: {
        x: Math.max(0, Math.round(r.x / scale)),
        y: Math.max(0, Math.round(r.y / scale)),
        width: Math.min(ow, Math.round(r.w / scale)),
        height: Math.min(oh, Math.round(r.h / scale))
      }
    })
  }

  const startDraw = (e: React.MouseEvent): void => {
    if (!box.current) return
    const b = box.current.getBoundingClientRect()
    const sx = e.clientX - b.left
    const sy = e.clientY - b.top

    const move = (ev: MouseEvent): void => {
      const x = Math.min(sx, ev.clientX - b.left)
      const y = Math.min(sy, ev.clientY - b.top)
      const w = Math.abs(ev.clientX - b.left - sx)
      const h = Math.abs(ev.clientY - b.top - sy)
      setRect({ x, y, w, h })
    }
    const up = (): void => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
      setRect((r) => {
        if (r && r.w > 4 && r.h > 4) commit(r)
        return r
      })
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }

  const dragHandle = (corner: 'nw' | 'ne' | 'sw' | 'se') => (e: React.MouseEvent) => {
    e.stopPropagation()
    if (!rect) return
    const start = { ...rect, mx: e.clientX, my: e.clientY }
    const move = (ev: MouseEvent): void => {
      const dx = ev.clientX - start.mx
      const dy = ev.clientY - start.my
      let { x, y, w, h } = start
      if (corner.includes('w')) {
        x = start.x + dx
        w = start.w - dx
      } else w = start.w + dx
      if (corner.includes('n')) {
        y = start.y + dy
        h = start.h - dy
      } else h = start.h + dy
      if (w > 8 && h > 8) setRect({ x, y, w, h })
    }
    const up = (): void => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
      setRect((r) => (r && commit(r), r))
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }

  return (
    <div className="h-full grid place-content-center p-4 overflow-auto">
      <div ref={box} className="relative checker inline-block select-none" onMouseDown={startDraw}>
        <img
          ref={img}
          src={src(file.path)}
          onLoad={measure}
          draggable={false}
          alt=""
          className="max-w-full max-h-[60vh] block"
        />

        {rect && (
          <>
            {/* Everything outside the crop is dimmed — you see exactly what you keep. */}
            <div className="absolute inset-0 bg-black/50" style={{ clipPath: clipOutside(rect) }} />
            <div className="absolute border border-accent" style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}>
              {(['nw', 'ne', 'sw', 'se'] as const).map((c) => (
                <span
                  key={c}
                  onMouseDown={dragHandle(c)}
                  className={cx(
                    'absolute w-2 h-2 bg-accent',
                    c === 'nw' && '-left-1 -top-1 cursor-nwse-resize',
                    c === 'ne' && '-right-1 -top-1 cursor-nesw-resize',
                    c === 'sw' && '-left-1 -bottom-1 cursor-nesw-resize',
                    c === 'se' && '-right-1 -bottom-1 cursor-nwse-resize'
                  )}
                />
              ))}
            </div>
          </>
        )}
      </div>
      <div className="mt-2 text-xs text-muted mono text-center">
        {o.crop ? `${o.crop.width} × ${o.crop.height} at ${o.crop.x}, ${o.crop.y}` : 'Drag to select a crop area'}
      </div>
    </div>
  )
}

function clipOutside(r: { x: number; y: number; w: number; h: number }): string {
  const { x, y, w, h } = r
  return `polygon(0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${x}px ${y}px, ${x}px ${y + h}px, ${x + w}px ${y + h}px, ${x + w}px ${y}px, ${x}px ${y}px)`
}
