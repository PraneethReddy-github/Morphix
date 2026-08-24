import { useEffect, useRef, useState } from 'react'
import { Eraser, KeyRound, Sparkles } from 'lucide-react'
import type { JobOptions } from '@shared/types'
import { conversionTargets, formatLabel } from '@shared/formats'
import { useStore } from '../store/useStore'
import { IMAGE_TOOLS } from '../lib/nav'
import { runTool } from '../lib/runTool'
import { ToolGrid, ToolShell, FilePicker, RunButton, useToolFiles, acceptCategory } from '../components/tools/ToolKit'
import { Field, Select, Slider, Segmented, NumberInput, Toggle, Button } from '../components/ui'
import { humanSize } from '../lib/format'

const ICO_SIZES = [16, 32, 48, 64, 128, 256]
const imgTargets = (ext: string): { value: string; label: string }[] =>
  conversionTargets(ext).filter((t) => !['mp4', 'webm'].includes(t)).map((t) => ({ value: t, label: formatLabel(t) }))

function ResizeTool(): JSX.Element {
  const { files, add, remove } = useToolFiles({ accept: acceptCategory('image') })
  const [mode, setMode] = useState<'px' | 'pct'>('px')
  const [w, setW] = useState(1280)
  const [h, setH] = useState(720)
  const [pct, setPct] = useState(50)
  const [keep, setKeep] = useState(true)
  const f = files[0]
  const opts: JobOptions = mode === 'pct' ? { percent: pct, maintainAspect: keep } : { width: w || undefined, height: h || undefined, maintainAspect: keep }
  return (
    <ToolShell title="Resize Image" desc="Resize by pixels or percentage." footer={<RunButton label="Resize" disabled={!f} onClick={() => runTool('image.resize', [f.path], f.ext, opts, `Resize ${f.name}`)} />}>
      <div className="flex max-w-xl flex-col gap-4">
        <FilePicker files={files} onAdd={add} onRemove={remove} />
        {f && (
          <>
            <Segmented value={mode} onChange={setMode} options={[{ value: 'px', label: 'Pixels' }, { value: 'pct', label: 'Percent' }]} />
            {mode === 'px' ? (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Width (px)"><NumberInput value={w} min={1} onChange={setW} /></Field>
                <Field label="Height (px)"><NumberInput value={h} min={1} onChange={setH} /></Field>
              </div>
            ) : (
              <Field label={`Scale · ${pct}%`}><Slider value={pct} min={5} max={400} onChange={setPct} /></Field>
            )}
            <Toggle checked={keep} onChange={setKeep} label="Maintain aspect ratio" />
          </>
        )}
      </div>
    </ToolShell>
  )
}

function CropTool(): JSX.Element {
  const { files, add, remove } = useToolFiles({ accept: acceptCategory('image') })
  const f = files[0]
  const imgRef = useRef<HTMLImageElement>(null)
  const [disp, setDisp] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const dragging = useRef<{ sx: number; sy: number } | null>(null)

  useEffect(() => setDisp(null), [f?.path])

  const toLocal = (e: React.MouseEvent): { x: number; y: number } => {
    const r = imgRef.current!.getBoundingClientRect()
    return { x: Math.max(0, Math.min(e.clientX - r.left, r.width)), y: Math.max(0, Math.min(e.clientY - r.top, r.height)) }
  }
  const onDown = (e: React.MouseEvent): void => {
    const p = toLocal(e)
    dragging.current = { sx: p.x, sy: p.y }
    setDisp({ x: p.x, y: p.y, w: 0, h: 0 })
  }
  const onMove = (e: React.MouseEvent): void => {
    if (!dragging.current) return
    const p = toLocal(e)
    const { sx, sy } = dragging.current
    setDisp({ x: Math.min(sx, p.x), y: Math.min(sy, p.y), w: Math.abs(p.x - sx), h: Math.abs(p.y - sy) })
  }
  const onUp = (): void => {
    dragging.current = null
  }
  const run = (): void => {
    if (!f || !disp || disp.w < 4 || disp.h < 4) return
    const img = imgRef.current!
    const sx = img.naturalWidth / img.clientWidth
    const sy = img.naturalHeight / img.clientHeight
    runTool('image.crop', [f.path], f.ext, { crop: { left: disp.x * sx, top: disp.y * sy, width: disp.w * sx, height: disp.h * sy } }, `Crop ${f.name}`)
  }
  return (
    <ToolShell title="Crop Image" desc="Drag on the image to select the crop area." footer={<RunButton label="Crop" disabled={!f || !disp} onClick={run} />}>
      {!f ? (
        <FilePicker files={files} onAdd={add} onRemove={remove} />
      ) : (
        <div className="flex flex-col items-center gap-3">
          <div className="checker relative inline-block select-none rounded-lg border border-border" onMouseDown={onDown} onMouseMove={onMove} onMouseUp={onUp} onMouseLeave={onUp}>
            <img ref={imgRef} src={window.morphix.fileUrl(f.path)} alt="" draggable={false} className="max-h-[58vh] max-w-full" />
            {disp && (
              <div className="pointer-events-none absolute border-2 border-[var(--accent-start)] bg-[rgba(232,130,60,0.18)]" style={{ left: disp.x, top: disp.y, width: disp.w, height: disp.h }} />
            )}
          </div>
          {disp && <span className="mono text-[11px] text-muted">{Math.round(disp.w)} × {Math.round(disp.h)} (display px)</span>}
        </div>
      )}
    </ToolShell>
  )
}

function CompressTool(): JSX.Element {
  const { files, add, remove } = useToolFiles({ accept: acceptCategory('image') })
  const [quality, setQuality] = useState(75)
  const [estimate, setEstimate] = useState<number | null>(null)
  const f = files[0]
  useEffect(() => {
    if (!f) return
    let cancelled = false
    const t = setTimeout(() => {
      const img = new Image()
      img.onload = () => {
        const c = document.createElement('canvas')
        c.width = img.naturalWidth
        c.height = img.naturalHeight
        c.getContext('2d')?.drawImage(img, 0, 0)
        const type = f.ext === 'png' ? 'image/png' : f.ext === 'webp' ? 'image/webp' : 'image/jpeg'
        c.toBlob((b) => !cancelled && setEstimate(b?.size ?? null), type, quality / 100)
      }
      img.src = window.morphix.fileUrl(f.path)
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [f?.path, quality])
  return (
    <ToolShell title="Compress Image" desc="Trade quality for size — estimate updates live." footer={<RunButton label="Compress" disabled={!f} onClick={() => runTool('image.compress', [f.path], f.ext, { quality }, `Compress ${f.name}`)} />}>
      <div className="flex max-w-xl flex-col gap-4">
        <FilePicker files={files} onAdd={add} onRemove={remove} />
        {f && (
          <>
            <Field label={`Quality · ${quality}`}><Slider value={quality} min={1} max={100} onChange={setQuality} /></Field>
            <div className="flex items-center gap-4 text-[12px]">
              <span className="text-muted">Original: <span className="mono text-primary">{humanSize(f.size)}</span></span>
              <span className="text-muted">Estimated: <span className="mono text-[var(--accent-start)]">{estimate ? humanSize(estimate) : '…'}</span></span>
            </div>
          </>
        )}
      </div>
    </ToolShell>
  )
}

function ConvertTool(): JSX.Element {
  const { files, add, remove } = useToolFiles({ accept: acceptCategory('image') })
  const f = files[0]
  const targets = f ? imgTargets(f.ext) : []
  const [target, setTarget] = useState('')
  const [quality, setQuality] = useState(82)
  useEffect(() => {
    if (targets.length && !targets.find((t) => t.value === target)) setTarget(targets[0].value)
  }, [f?.path])
  return (
    <ToolShell title="Convert Image Format" desc="Convert to any image format." footer={<RunButton label="Convert" disabled={!f || !target} onClick={() => runTool('convert', [f.path], target, { quality }, `${f.name} → ${formatLabel(target)}`)} />}>
      <div className="flex max-w-xl flex-col gap-4">
        <FilePicker files={files} onAdd={add} onRemove={remove} />
        {f && (
          <>
            <Field label="Convert to"><Select value={target} onChange={setTarget} options={targets} /></Field>
            {['jpg', 'jpeg', 'webp', 'avif'].includes(target) && <Field label={`Quality · ${quality}`}><Slider value={quality} min={1} max={100} onChange={setQuality} /></Field>}
          </>
        )}
      </div>
    </ToolShell>
  )
}

function BatchTool(): JSX.Element {
  const { files, add, remove } = useToolFiles({ multiple: true, accept: acceptCategory('image') })
  const [target, setTarget] = useState('png')
  const [quality, setQuality] = useState(82)
  const [resize, setResize] = useState(false)
  const [width, setWidth] = useState(1280)
  const run = (): void => {
    const opts: JobOptions = { quality, ...(resize ? { width, maintainAspect: true } : {}) }
    files.forEach((f) => void runTool('convert', [f.path], target, opts, `${f.name} → ${formatLabel(target)}`))
  }
  return (
    <ToolShell title="Batch Process" desc="Apply the same settings to many images." footer={<RunButton label={`Process ${files.length || ''} images`} disabled={!files.length} onClick={run} />}>
      <div className="flex flex-col gap-4">
        <FilePicker files={files} onAdd={add} onRemove={remove} multiple />
        <div className="grid max-w-xl grid-cols-2 gap-3">
          <Field label="Output format">
            <Select value={target} onChange={setTarget} options={['png', 'jpg', 'webp', 'avif', 'tiff', 'bmp'].map((t) => ({ value: t, label: formatLabel(t) }))} />
          </Field>
          <Field label={`Quality · ${quality}`}><Slider value={quality} min={1} max={100} onChange={setQuality} /></Field>
        </div>
        <Toggle checked={resize} onChange={setResize} label="Also resize to width" />
        {resize && <Field label="Width (px)" className="max-w-[200px]"><NumberInput value={width} min={1} onChange={setWidth} /></Field>}
      </div>
    </ToolShell>
  )
}

function IcoTool(): JSX.Element {
  const { files, add, remove } = useToolFiles({ accept: acceptCategory('image') })
  const [sizes, setSizes] = useState<number[]>([16, 32, 48, 64, 128, 256])
  const f = files[0]
  const toggle = (s: number): void => setSizes((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s].sort((a, b) => a - b)))
  return (
    <ToolShell title="Convert to ICO" desc="Generate a multi-resolution Windows icon." footer={<RunButton label="Create ICO" disabled={!f || !sizes.length} onClick={() => runTool('image.toIco', [f.path], 'ico', { icoSizes: sizes }, `${f.name} → ICO`)} />}>
      <div className="flex max-w-xl flex-col gap-4">
        <FilePicker files={files} onAdd={add} onRemove={remove} />
        <Field label="Embedded sizes">
          <div className="flex flex-wrap gap-2">
            {ICO_SIZES.map((s) => (
              <button key={s} onClick={() => toggle(s)} className={`mono rounded-lg border px-3 py-1.5 text-[12px] ${sizes.includes(s) ? 'border-[var(--accent-start)] bg-[rgba(232,130,60,0.12)] text-primary' : 'border-border text-muted'}`}>
                {s}px
              </button>
            ))}
          </div>
        </Field>
      </div>
    </ToolShell>
  )
}

function RemoveBgTool(): JSX.Element {
  const { files, add, remove } = useToolFiles({ accept: acceptCategory('image') })
  const [key, setKey] = useState('')
  const pushToast = useStore((s) => s.pushToast)
  return (
    <ToolShell title="Remove Background" desc="AI background removal via an external service.">
      <div className="flex max-w-xl flex-col gap-4">
        <div className="card flex items-start gap-3 border-warning/30 bg-warning/10 p-4">
          <Sparkles size={18} className="mt-0.5 text-warning" />
          <div>
            <p className="text-[13px] font-medium text-primary">Requires an API key</p>
            <p className="mt-0.5 text-[12px] text-muted">Background removal calls an external API (e.g. remove.bg). Add your key below to enable it. This is a placeholder integration point.</p>
          </div>
        </div>
        <FilePicker files={files} onAdd={add} onRemove={remove} />
        <Field label="API key">
          <div className="flex items-center gap-2">
            <KeyRound size={15} className="text-muted" />
            <input className="input" type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="Paste your remove.bg API key" />
          </div>
        </Field>
        <Button variant="accent" className="self-start px-5 py-2.5" disabled onClick={() => pushToast({ kind: 'info', title: 'Not configured', message: 'Add an API integration to enable this.' })}>
          <Eraser size={15} /> Remove Background
        </Button>
      </div>
    </ToolShell>
  )
}

export function ImageToolsView(): JSX.Element {
  const activeTool = useStore((s) => s.activeTool)
  switch (activeTool) {
    case 'resize':
      return <ResizeTool />
    case 'crop':
      return <CropTool />
    case 'compress':
      return <CompressTool />
    case 'convert':
      return <ConvertTool />
    case 'batch':
      return <BatchTool />
    case 'ico':
      return <IcoTool />
    case 'removeBg':
      return <RemoveBgTool />
    default:
      return <ToolGrid title="Image Tools" desc="Resize, crop, compress, convert and batch-process images." tools={IMAGE_TOOLS} />
  }
}
