import { useState, type ReactNode } from 'react'
import { ArrowLeft, Plus, X, GripVertical, FileUp, Play } from 'lucide-react'
import clsx from 'clsx'
import type { FileInfo } from '@shared/types'
import { categoryForExt } from '@shared/formats'
import { useStore } from '../../store/useStore'
import { categoryIcon, categoryTint } from '../../lib/icons'
import { humanSize } from '../../lib/format'
import type { ToolDef } from '../../lib/nav'
import { Button } from '../ui'

// ── Tool grid (shown when no tool is selected) ──────────────────────────────
export function ToolGrid({ title, desc, tools }: { title: string; desc: string; tools: ToolDef[] }): JSX.Element {
  const setActiveTool = useStore((s) => s.setActiveTool)
  return (
    <div className="p-6">
      <h1 className="text-xl font-bold tracking-tight text-primary">{title}</h1>
      <p className="mb-5 mt-0.5 text-[12.5px] text-muted">{desc}</p>
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}>
        {tools.map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTool(t.id)}
            className="card group flex flex-col gap-2 p-4 text-left transition-all hover:-translate-y-0.5 hover:border-[var(--accent-start)] hover:shadow-accent-glow"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-base text-[var(--accent-start)] transition-colors group-hover:bg-accent-gradient group-hover:text-white">
              <t.icon size={18} />
            </span>
            <span className="text-[13.5px] font-semibold text-primary">{t.label}</span>
            <span className="text-[11.5px] leading-snug text-muted">{t.desc}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

// ── Tool workspace shell ────────────────────────────────────────────────────
export function ToolShell({
  title,
  desc,
  children,
  footer
}: {
  title: string
  desc?: string
  children: ReactNode
  footer?: ReactNode
}): JSX.Element {
  const setActiveTool = useStore((s) => s.setActiveTool)
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-border px-6 py-3.5">
        <button onClick={() => setActiveTool(null)} className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-primary">
          <ArrowLeft size={17} />
        </button>
        <div>
          <h2 className="text-[15px] font-semibold text-primary">{title}</h2>
          {desc && <p className="text-[11.5px] text-muted">{desc}</p>}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-6">{children}</div>
      {footer && <div className="flex items-center justify-end gap-2 border-t border-border bg-panel px-6 py-3">{footer}</div>}
    </div>
  )
}

// ── File selection hook ──────────────────────────────────────────────────────
export function useToolFiles(opts: { multiple?: boolean; accept?: (f: FileInfo) => boolean } = {}): {
  files: FileInfo[]
  add: () => Promise<void>
  remove: (id: string) => void
  clear: () => void
  reorder: (from: number, to: number) => void
  set: (f: FileInfo[]) => void
} {
  const [files, setFiles] = useState<FileInfo[]>([])
  const setPreviewFile = useStore((s) => s.setPreviewFile)
  const pushToast = useStore((s) => s.pushToast)

  const add = async (): Promise<void> => {
    const paths = await window.morphix.openFiles()
    if (!paths.length) return
    let infos = await window.morphix.getFileInfoBatch(paths)
    if (opts.accept) {
      const before = infos.length
      infos = infos.filter(opts.accept)
      if (infos.length < before) pushToast({ kind: 'warning', title: 'Some files were skipped', message: 'They are not supported by this tool.' })
    }
    if (!infos.length) return
    setFiles((prev) => {
      const next = opts.multiple ? dedupe([...prev, ...infos]) : infos.slice(-1)
      return next
    })
    setPreviewFile(infos[infos.length - 1])
  }

  return {
    files,
    add,
    remove: (id) => setFiles((p) => p.filter((f) => f.id !== id)),
    clear: () => setFiles([]),
    reorder: (from, to) =>
      setFiles((p) => {
        const a = [...p]
        const [m] = a.splice(from, 1)
        a.splice(to, 0, m)
        return a
      }),
    set: setFiles
  }
}

function dedupe(files: FileInfo[]): FileInfo[] {
  const seen = new Set<string>()
  return files.filter((f) => (seen.has(f.path) ? false : (seen.add(f.path), true)))
}

// ── File picker UI ───────────────────────────────────────────────────────────
export function FilePicker({
  files,
  onAdd,
  onRemove,
  onReorder,
  multiple,
  hint
}: {
  files: FileInfo[]
  onAdd: () => void
  onRemove?: (id: string) => void
  onReorder?: (from: number, to: number) => void
  multiple?: boolean
  hint?: string
}): JSX.Element {
  const setPreviewFile = useStore((s) => s.setPreviewFile)
  const [drag, setDrag] = useState<number | null>(null)

  if (!files.length) {
    return (
      <button
        onClick={onAdd}
        className="no-drag flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border py-10 text-muted transition-colors hover:border-[var(--accent-start)] hover:text-primary"
      >
        <FileUp size={28} strokeWidth={1.6} />
        <span className="text-[13px] font-medium">{multiple ? 'Select files' : 'Select a file'}</span>
        {hint && <span className="text-[11px]">{hint}</span>}
      </button>
    )
  }

  return (
    <div className="flex flex-col gap-2">
      {files.map((f, i) => {
        const Icon = categoryIcon(f.category)
        return (
          <div
            key={f.id}
            draggable={!!onReorder}
            onDragStart={() => setDrag(i)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (onReorder && drag !== null && drag !== i) onReorder(drag, i)
              setDrag(null)
            }}
            onClick={() => setPreviewFile(f)}
            className={clsx('card flex items-center gap-3 p-2.5', drag === i && 'opacity-50')}
          >
            {onReorder && <GripVertical size={14} className="cursor-grab text-muted/50" />}
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-base" style={{ color: categoryTint(f.category) }}>
              <Icon size={16} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12.5px] font-medium text-primary">{f.name}</p>
              <p className="text-[11px] text-muted">{humanSize(f.size)}{f.meta?.pageCount ? ` · ${f.meta.pageCount} pages` : ''}</p>
            </div>
            {onRemove && (
              <button onClick={(e) => { e.stopPropagation(); onRemove(f.id) }} className="text-muted hover:text-error">
                <X size={15} />
              </button>
            )}
          </div>
        )
      })}
      <button onClick={onAdd} className="no-drag flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-border py-2 text-[12px] text-muted hover:border-[var(--accent-start)] hover:text-primary">
        <Plus size={14} /> {multiple ? 'Add more' : 'Replace file'}
      </button>
    </div>
  )
}

// ── Run bar ──────────────────────────────────────────────────────────────────
export function RunButton({ disabled, label = 'Run', onClick }: { disabled?: boolean; label?: string; onClick: () => void }): JSX.Element {
  return (
    <Button variant="accent" className="px-6 py-2.5" disabled={disabled} onClick={onClick}>
      <Play size={15} /> {label}
    </Button>
  )
}

export const acceptCategory =
  (...cats: string[]) =>
  (f: FileInfo): boolean =>
    cats.includes(f.category)

export const acceptExt =
  (...exts: string[]) =>
  (f: FileInfo): boolean =>
    exts.includes(f.ext)

export { categoryForExt }
