import { useEffect, useRef, useState } from 'react'
import WaveSurfer from 'wavesurfer.js'
import { ChevronLeft, ChevronRight, File as FileIcon, Pause, Play } from 'lucide-react'
import type { FileRef, RenderedPage } from '@shared/types'
import { formatBytes, formatDuration } from '@shared/naming'
import { api } from '../api'
import { useThumbs } from './useThumbs'
import { Button, cx } from '../components/ui'

export const src = (p: string): string => api.previewUrl(p)

// ── Image ─────────────────────────────────────────────────────────────
/** Scroll to zoom, fit/100% toggle, checkerboard behind transparency. */
export function ImageView({ path, compare }: { path: string; compare?: string }): JSX.Element {
  const [zoom, setZoom] = useState<number | 'fit'>('fit')
  const [wipe, setWipe] = useState(50)
  const [split, setSplit] = useState(false)

  useEffect(() => {
    setZoom('fit')
  }, [path])

  const style =
    zoom === 'fit'
      ? { maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' as const }
      : { width: `${zoom * 100}%`, maxWidth: 'none' as const }

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-2 px-2 h-7 border-b border-line shrink-0">
        <Button variant="icon" onClick={() => setZoom(zoom === 'fit' ? 1 : 'fit')} title="Fit / 100%">
          <span className="text-xs mono">{zoom === 'fit' ? 'FIT' : '1:1'}</span>
        </Button>
        {zoom !== 'fit' && <span className="text-xs mono text-muted">{Math.round(zoom * 100)}%</span>}
        <div className="flex-1" />
        {compare && (
          <label className="flex items-center gap-1.5 text-xs text-muted">
            <input type="checkbox" checked={split} onChange={(e) => setSplit(e.target.checked)} />
            Split
          </label>
        )}
      </div>

      <div
        className="flex-1 overflow-auto checker grid place-content-center relative"
        onWheel={(e) => {
          if (!e.ctrlKey && zoom === 'fit') return
          const cur = zoom === 'fit' ? 1 : zoom
          setZoom(Math.min(8, Math.max(0.1, cur * (e.deltaY < 0 ? 1.1 : 0.9))))
        }}
      >
        {split && compare ? (
          <div className="relative select-none" onMouseDown={(e) => e.preventDefault()}>
            <img src={src(compare)} style={style} draggable={false} alt="Original" />
            <div className="absolute inset-0 overflow-hidden" style={{ width: `${wipe}%` }}>
              <img src={src(path)} style={{ ...style, maxWidth: 'none' }} draggable={false} alt="Result" />
            </div>
            <div className="absolute top-0 bottom-0 w-px bg-accent" style={{ left: `${wipe}%` }} />
            <input
              type="range"
              min={0}
              max={100}
              value={wipe}
              onChange={(e) => setWipe(Number(e.target.value))}
              className="absolute inset-x-0 bottom-2 mx-4"
              style={{ width: 'calc(100% - 2rem)' }}
            />
          </div>
        ) : (
          <img src={src(path)} style={style} draggable={false} alt="" />
        )}
      </div>
    </div>
  )
}

// ── Video ─────────────────────────────────────────────────────────────
/** Native <video> over morphix-preview:// (range requests make seeking work). */
export function VideoView({
  path,
  trim,
  onTrim
}: {
  path: string
  /** When present, the scrubber doubles as the in/out marker control. */
  trim?: { start: number; end: number; duration: number }
  onTrim?: (t: { start: number; end: number }) => void
}): JSX.Element {
  const ref = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)
  const [t, setT] = useState(0)
  const [dur, setDur] = useState(trim?.duration ?? 0)

  const step = (frames: number): void => {
    const v = ref.current
    if (!v) return
    v.pause()
    v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + frames / 30))
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const el = e.target as HTMLElement
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') return
      if (e.key === ',') step(-1)
      if (e.key === '.') step(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 min-h-0 bg-black grid place-content-center">
        <video
          ref={ref}
          src={src(path)}
          className="max-w-full max-h-full"
          onLoadedMetadata={(e) => setDur(e.currentTarget.duration)}
          onTimeUpdate={(e) => setT(e.currentTarget.currentTime)}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onClick={() => (ref.current?.paused ? ref.current.play() : ref.current?.pause())}
        />
      </div>

      <div className="shrink-0 border-t border-line p-2 space-y-2">
        <div className="flex items-center gap-2">
          <Button
            variant="icon"
            onClick={() => (ref.current?.paused ? ref.current.play() : ref.current?.pause())}
            title="Play / Pause"
          >
            {playing ? <Pause size={14} /> : <Play size={14} />}
          </Button>
          <Button variant="icon" onClick={() => step(-1)} title="Previous frame (,)">
            <ChevronLeft size={14} />
          </Button>
          <Button variant="icon" onClick={() => step(1)} title="Next frame (.)">
            <ChevronRight size={14} />
          </Button>
          <input
            type="range"
            min={0}
            max={dur || 0}
            step={0.01}
            value={t}
            onChange={(e) => {
              const v = Number(e.target.value)
              setT(v)
              if (ref.current) ref.current.currentTime = v
            }}
            className="flex-1"
          />
          <span className="mono text-xs text-muted shrink-0">
            {formatDuration(t)} / {formatDuration(dur)}
          </span>
        </div>

        {trim && onTrim && (
          <div className="flex items-center gap-2 text-xs">
            <Button onClick={() => onTrim({ start: t, end: Math.max(t, trim.end) })} title="Set in point">
              Set in
            </Button>
            <span className="mono text-muted">{formatDuration(trim.start)}</span>
            <div className="relative flex-1 h-1 bg-line">
              <div
                className="absolute h-full bg-accent"
                style={{
                  left: `${(trim.start / (dur || 1)) * 100}%`,
                  width: `${((trim.end - trim.start) / (dur || 1)) * 100}%`
                }}
              />
            </div>
            <span className="mono text-muted">{formatDuration(trim.end)}</span>
            <Button onClick={() => onTrim({ start: Math.min(t, trim.start), end: t })} title="Set out point">
              Set out
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}

// ── Audio ─────────────────────────────────────────────────────────────
export function AudioView({
  path,
  trim,
  onTrim
}: {
  path: string
  trim?: { start: number; end: number }
  onTrim?: (t: { start: number; end: number }) => void
}): JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const ws = useRef<WaveSurfer | null>(null)
  const [playing, setPlaying] = useState(false)
  const [t, setT] = useState(0)
  const [dur, setDur] = useState(0)

  useEffect(() => {
    if (!box.current) return
    const cs = getComputedStyle(document.documentElement)
    const w = WaveSurfer.create({
      container: box.current,
      url: src(path),
      height: 88,
      waveColor: cs.getPropertyValue('--text-muted').trim() || '#8c8c8c',
      progressColor: cs.getPropertyValue('--accent').trim() || '#0078d4',
      cursorColor: cs.getPropertyValue('--text-bright').trim() || '#fff',
      cursorWidth: 1,
      barWidth: 1,
      barGap: 1,
      normalize: true
    })
    ws.current = w
    w.on('ready', () => setDur(w.getDuration()))
    w.on('timeupdate', setT)
    w.on('play', () => setPlaying(true))
    w.on('pause', () => setPlaying(false))
    w.on('finish', () => setPlaying(false))
    return () => {
      w.destroy()
      ws.current = null
    }
  }, [path])

  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 min-h-0 grid place-content-stretch p-3">
        <div ref={box} className="w-full" />
      </div>
      <div className="shrink-0 border-t border-line p-2 space-y-2">
        <div className="flex items-center gap-2">
          <Button variant="icon" onClick={() => ws.current?.playPause()} title="Play / Pause">
            {playing ? <Pause size={14} /> : <Play size={14} />}
          </Button>
          <span className="mono text-xs text-muted">
            {formatDuration(t)} / {formatDuration(dur)}
          </span>
          <div className="flex-1" />
          {trim && onTrim && (
            <>
              <Button onClick={() => onTrim({ start: t, end: Math.max(t, trim.end) })}>Set in</Button>
              <span className="mono text-xs text-muted">
                {formatDuration(trim.start)} → {formatDuration(trim.end)}
              </span>
              <Button onClick={() => onTrim({ start: Math.min(t, trim.start), end: t })}>Set out</Button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

// ── DOCX / text ───────────────────────────────────────────────────────
/** mammoth → HTML in a sandboxed iframe. Fast, and needs no LibreOffice. */
export function DocView({ path }: { path: string }): JSX.Element {
  const [html, setHtml] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    setHtml(null)
    setErr(null)
    api.files
      .docxHtml(path)
      .then((h) => alive && setHtml(h))
      .catch((e) => alive && setErr(e.message))
    return () => {
      alive = false
    }
  }, [path])

  if (err) return <div className="p-4 text-sm text-err">{err}</div>
  if (html === null) return <div className="p-4 text-sm text-muted">Reading document…</div>

  // The sandboxed iframe can't see our CSS variables, so resolve the current theme's values here.
  const v = (n: string): string => getComputedStyle(document.documentElement).getPropertyValue(n).trim()
  const doc = `<!doctype html><meta charset="utf-8"><style>
    body{font:13px/1.6 -apple-system,'Segoe UI',Ubuntu,sans-serif;color:${v('--text-primary')};background:${v('--bg-base')};padding:16px;margin:0}
    img{max-width:100%}table{border-collapse:collapse}td,th{border:1px solid ${v('--border')};padding:4px 8px}
    h1,h2,h3{color:${v('--text-bright')};font-weight:600}a{color:${v('--accent')}}
  </style>${html}`

  return <iframe sandbox="" srcDoc={doc} className="w-full h-full border-0 bg-base" title="Document preview" />
}

export function TextView({ path }: { path: string }): JSX.Element {
  const [text, setText] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    setText(null)
    api.files
      .readText(path)
      .then((t) => alive && setText(t))
      .catch((e) => alive && setText(`Could not read file: ${e.message}`))
    return () => {
      alive = false
    }
  }, [path])
  return (
    <pre className="h-full overflow-auto p-3 mono text-xs whitespace-pre-wrap break-words select-text">
      {text ?? 'Reading…'}
    </pre>
  )
}

export function UnknownView({ file }: { file: FileRef }): JSX.Element {
  return (
    <div className="h-full grid place-content-center text-center gap-2">
      <FileIcon size={32} className="mx-auto text-muted" strokeWidth={1.5} />
      <div className="text-sm">{file.name}</div>
      <div className="mono text-xs text-muted">
        {formatBytes(file.size)} · {file.meta.mime}
      </div>
      <div className="text-xs text-muted">No preview for this type</div>
    </div>
  )
}

// ── PDF ───────────────────────────────────────────────────────────────
/** First page + page navigator + thumbnail strip. */
export function PdfView({ path, password }: { path: string; password?: string }): JSX.Element {
  const [page, setPage] = useState(1)
  const [main, setMain] = useState<RenderedPage | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const { pages: thumbs, total, error: thumbErr } = useThumbs(path, 80, password)

  useEffect(() => {
    setPage(1)
  }, [path])

  useEffect(() => {
    let alive = true
    api.pdf
      .render(path, page, { width: 900, password })
      .then((p) => alive && setMain(p))
      .catch((e) => alive && setErr(e.message))
    return () => {
      alive = false
    }
  }, [path, page, password])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'PageDown') {
        e.preventDefault()
        setPage((p) => (total > 0 ? Math.min(p + 1, total) : p))
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault()
        setPage((p) => Math.max(p - 1, 1))
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [total])

  if (err || thumbErr) return <div className="p-4 text-sm text-err">{err ?? thumbErr}</div>

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-center gap-2 h-7 border-b border-line shrink-0">
        <Button variant="icon" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label="Previous page">
          <ChevronLeft size={14} />
        </Button>
        <span className="mono text-xs text-muted">
          {page} / {total || '—'}
        </span>
        <Button
          variant="icon"
          disabled={page >= total}
          onClick={() => setPage((p) => p + 1)}
          aria-label="Next page"
        >
          <ChevronRight size={14} />
        </Button>
      </div>

      <div className="flex-1 min-h-0 overflow-auto flex items-center justify-center p-6 bg-panel">
        {main ? (
          <img src={main.dataUrl} alt={`Page ${page}`} className="max-w-full max-h-full object-contain bg-white shadow-md border border-line" />
        ) : (
          <span className="text-sm text-muted">Rendering…</span>
        )}
      </div>

      {thumbs.length > 1 && (
        <div className="shrink-0 border-t border-line flex gap-2 overflow-x-auto p-2">
          {thumbs.map((t) => (
            <button
              key={t.page}
              onClick={() => setPage(t.page)}
              className={cx('shrink-0 border bg-white', t.page === page ? 'border-accent' : 'border-line')}
            >
              <img src={t.dataUrl} alt={`Page ${t.page}`} className="w-[60px]" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
