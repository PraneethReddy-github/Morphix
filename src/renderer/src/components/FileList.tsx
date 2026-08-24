import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  Check,
  FileText,
  Film,
  GripVertical,
  Image as ImageIcon,
  Music,
  File as FileIcon,
  X
} from 'lucide-react'
import type { FileRef, Job, Kind } from '@shared/types'
import { toolAccepts, whyRejected } from '@shared/formats'
import { formatBytes, formatElapsed } from '@shared/naming'
import { useStore } from '../store'
import { api } from '../api'
import { Button, cx } from './ui'

const ICONS: Record<Kind, typeof FileIcon> = {
  pdf: FileText,
  image: ImageIcon,
  video: Film,
  audio: Music,
  document: FileText,
  sheet: FileText,
  slides: FileText,
  text: FileText,
  unknown: FileIcon
}

/** VS Code list rows — 28px, flat, no cards. Progress is a 2px bar under the row. */
export function FileList({
  reorderable,
  children
}: {
  reorderable?: boolean
  /** Per-row trailing control, e.g. the Convert view's format dropdown. */
  children?: (file: FileRef, job: Job | undefined) => React.ReactNode
}): JSX.Element {
  const files = useStore((s) => s.files)
  const tool = useStore((s) => s.tool)
  const jobs = useStore((s) => s.jobs)
  const selected = useStore((s) => s.selected)
  const select = useStore((s) => s.select)
  const remove = useStore((s) => s.removeFile)
  const reorder = useStore((s) => s.reorderFiles)
  const retry = useStore((s) => s.retry)
  const jobIdFor = useStore((s) => s.activeJobId)
  const [drag, setDrag] = useState<number | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; file: FileRef } | null>(null)

  useEffect(() => {
    if (!menu) return
    const close = (): void => setMenu(null)
    window.addEventListener('click', close)
    window.addEventListener('contextmenu', close)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('contextmenu', close)
    }
  }, [menu])

  return (
    <div className="flex-1 min-h-0 overflow-y-auto">
      {files.map((f, i) => {
        const job = jobs[f.id] ?? (jobIdFor() ? jobs[jobIdFor()!] : undefined)
        const own = jobs[f.id]
        const Icon = ICONS[f.kind]
        const reject = toolAccepts(tool, f.kind) ? null : whyRejected(tool, f.kind)
        return (
          <div key={f.id} className={reject ? 'opacity-45' : undefined} title={reject ?? undefined}>
            <div
              className="row"
              data-selected={selected === f.id}
              draggable={reorderable}
              onDragStart={() => setDrag(i)}
              onDragOver={(e) => reorderable && e.preventDefault()}
              onDrop={() => {
                if (drag !== null && drag !== i) reorder(drag, i)
                setDrag(null)
              }}
              onClick={() => select(f.id)}
              onContextMenu={(e) => {
                e.preventDefault()
                select(f.id)
                setMenu({ x: e.clientX, y: e.clientY, file: f })
              }}
            >
              {reorderable && <GripVertical size={13} className="text-muted shrink-0 cursor-grab" />}
              <Icon size={14} className="text-muted shrink-0" />

              <span className="truncate flex-1 min-w-0" title={f.path}>
                {f.name}
              </span>

              {(f.warning || reject) && (
                <span title={reject ?? f.warning}>
                  <AlertTriangle size={13} className="text-warn shrink-0" />
                </span>
              )}

              <span className="mono text-xs text-muted shrink-0 w-[62px] text-right">{formatBytes(f.size)}</span>
              <span className="badge shrink-0">{f.ext}</span>

              {children?.(f, own)}

              <Status job={own ?? (job && job.inputs.length > 1 ? job : undefined)} onRetry={() => void retry(f.id)} />

              <Button
                variant="icon"
                className="shrink-0"
                aria-label="Remove"
                onClick={(e) => {
                  e.stopPropagation()
                  remove(f.id)
                }}
              >
                <X size={13} />
              </Button>
            </div>

            {own?.stage === 'running' && (
              <div className="bar">
                <i style={{ width: `${Math.round(own.progress * 100)}%` }} />
              </div>
            )}
          </div>
        )
      })}

      {menu && <ContextMenu {...menu} onClose={() => setMenu(null)} />}
    </div>
  )
}

/** Flat status badge + mono percentage, exactly like a VS Code task. */
function Status({ job, onRetry }: { job?: Job; onRetry: () => void }): JSX.Element {
  if (!job) return <span className="w-[104px] shrink-0" />

  const box = 'w-[104px] shrink-0 text-xs text-right mono'

  switch (job.stage) {
    case 'queued':
      return <span className={cx(box, 'text-muted')}>Queued</span>
    case 'running':
      return <span className={cx(box, 'text-fg')}>{Math.round(job.progress * 100)}%</span>
    case 'stale':
      return <span className={cx(box, 'text-warn')}>Stale</span>
    case 'saving':
      return <span className={cx(box, 'text-fg')}>Saving…</span>
    case 'ready':
      return (
        <span className={cx(box, 'text-muted flex items-center justify-end gap-1')}>
          <Check size={12} className="text-ok" />
          {job.result ? formatElapsed(job.result.elapsedMs) : 'Ready'}
        </span>
      )
    case 'saved':
      return (
        <span className={cx(box, 'text-ok flex items-center justify-end gap-1')}>
          <Check size={12} />
          Saved
        </span>
      )
    case 'failed':
      return (
        <span className={cx(box, 'flex items-center justify-end gap-1')}>
          <span className="text-err truncate" title={job.error}>
            Failed
          </span>
          <button
            className="text-accent hover:underline"
            onClick={(e) => {
              e.stopPropagation()
              onRetry()
            }}
          >
            Retry
          </button>
        </span>
      )
    default:
      return <span className={box} />
  }
}

function ContextMenu({
  x,
  y,
  file,
  onClose
}: {
  x: number
  y: number
  file: FileRef
  onClose: () => void
}): JSX.Element {
  const remove = useStore((s) => s.removeFile)
  const preview = useStore((s) => s.preview)
  const select = useStore((s) => s.select)

  const items: [string, () => void][] = [
    ['Preview', () => void preview(file.id)],
    ['Convert individually', () => (select(file.id), void preview(file.id))],
    ['Open source location', () => void api.files.reveal(file.path)],
    ['Remove', () => remove(file.id)]
  ]

  return (
    <div
      className="fixed z-50 min-w-[180px] bg-card border border-line rounded shadow-lg py-1"
      style={{ left: x, top: y }}
      onClick={(e) => e.stopPropagation()}
    >
      {items.map(([label, run]) => (
        <button
          key={label}
          className="w-full text-left px-3 h-6 text-sm hover:bg-hover"
          onClick={() => {
            run()
            onClose()
          }}
        >
          {label}
        </button>
      ))}
    </div>
  )
}
