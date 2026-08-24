import { useState } from 'react'
import { X, ChevronDown, FolderOpen, ExternalLink, RotateCcw, GripVertical, ArrowRight } from 'lucide-react'
import clsx from 'clsx'
import type { FileInfo } from '@shared/types'
import { conversionTargets, formatLabel } from '@shared/formats'
import { useStore } from '../../store/useStore'
import { categoryIcon, categoryTint } from '../../lib/icons'
import { humanSize } from '../../lib/format'
import { ProgressRing } from '../ProgressRing'
import { Select } from '../ui'
import { AdvancedOptions } from './AdvancedOptions'
import { basename } from '../../lib/path'

export function FileCard({
  file,
  selected,
  onSelect,
  onContextMenu,
  dragHandleProps
}: {
  file: FileInfo
  selected: boolean
  onSelect: () => void
  onContextMenu: (e: React.MouseEvent) => void
  dragHandleProps?: React.HTMLAttributes<HTMLSpanElement>
}): JSX.Element {
  const target = useStore((s) => s.targets[file.id]) ?? ''
  const options = useStore((s) => s.options[file.id]) ?? {}
  const st = useStore((s) => s.fileState[file.id]) ?? { status: 'idle', progress: 0 }
  const batchMode = useStore((s) => s.batchMode)
  const setTarget = useStore((s) => s.setTarget)
  const setOption = useStore((s) => s.setOption)
  const removeFile = useStore((s) => s.removeFile)
  const convertOne = useStore((s) => s.convertOne)
  const [expanded, setExpanded] = useState(false)

  const targets = conversionTargets(file.ext)
  const Icon = categoryIcon(file.category)
  const isImage = file.category === 'image'
  const done = st.status === 'done'
  const failed = st.status === 'failed'
  const busy = st.status === 'running' || st.status === 'queued'

  const pickFolder = async (): Promise<void> => {
    const dir = await window.morphix.openFolder()
    if (dir) setOption(file.id, { outputDir: dir })
  }

  return (
    <div
      onClick={onSelect}
      onContextMenu={onContextMenu}
      className={clsx(
        'card relative flex flex-col gap-3 p-3 transition-colors',
        selected ? 'border-[var(--accent-start)] shadow-accent-glow' : 'hover:border-[#2a2a38]'
      )}
    >
      <div className="flex items-start gap-3">
        <span {...dragHandleProps} className="mt-6 cursor-grab text-muted/50 hover:text-muted active:cursor-grabbing">
          <GripVertical size={14} />
        </span>

        <ProgressRing progress={st.progress} status={st.status} size={64}>
          {isImage ? (
            <img src={window.morphix.fileUrl(file.path)} alt="" className="h-full w-full object-cover" />
          ) : (
            <span
              className="flex h-full w-full items-center justify-center"
              style={{ color: categoryTint(file.category), background: 'var(--bg-base)' }}
            >
              <Icon size={24} />
            </span>
          )}
        </ProgressRing>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="truncate text-[13px] font-semibold text-primary" title={file.name}>
              {file.name}
            </p>
            {!busy && (
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  removeFile(file.id)
                }}
                className="shrink-0 text-muted hover:text-error"
              >
                <X size={15} />
              </button>
            )}
          </div>
          <div className="mt-1 flex items-center gap-2">
            <span className="chip bg-base" style={{ color: categoryTint(file.category) }}>
              {formatLabel(file.ext)}
            </span>
            <span className="text-[11px] text-muted">{humanSize(file.size)}</span>
            {target && (
              <span className="flex items-center gap-1 text-[11px] text-muted">
                <ArrowRight size={11} /> {formatLabel(batchMode ? useStore.getState().batchTarget : target)}
              </span>
            )}
          </div>
          {file.warning && <p className="mt-1 text-[11px] text-warning">{file.warning}</p>}
        </div>
      </div>

      {/* States */}
      {done ? (
        <div className="flex gap-1.5">
          <button onClick={() => st.outputPath && window.morphix.openPath(st.outputPath)} className="btn-ghost flex-1 px-2 py-1.5 text-[12px]">
            <ExternalLink size={13} /> Open File
          </button>
          <button onClick={() => st.outputPath && window.morphix.showInFolder(st.outputPath)} className="btn-ghost flex-1 px-2 py-1.5 text-[12px]">
            <FolderOpen size={13} /> Open Folder
          </button>
        </div>
      ) : failed ? (
        <div className="flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-[11px] text-error" title={st.error}>
            {st.error || 'Conversion failed'}
          </p>
          <button onClick={() => convertOne(file.id)} className="btn-ghost px-2 py-1.5 text-[12px]">
            <RotateCcw size={13} /> Retry
          </button>
        </div>
      ) : busy ? (
        <p className="mono text-[11px] text-muted">{st.stage || st.status}…</p>
      ) : (
        !batchMode && (
          <div className="flex flex-col gap-2">
            {targets.length ? (
              <div className="flex items-center gap-2">
                <span className="shrink-0 text-[11px] text-muted">Convert to</span>
                <Select
                  value={target}
                  onChange={(v) => setTarget(file.id, v)}
                  options={targets.map((t) => ({ value: t, label: formatLabel(t) }))}
                  className="flex-1 py-1.5"
                />
                <button
                  onClick={() => setExpanded((e) => !e)}
                  className={clsx('flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-primary', expanded && 'bg-hover text-primary')}
                  title="Advanced options"
                >
                  <ChevronDown size={15} className={clsx('transition-transform', expanded && 'rotate-180')} />
                </button>
              </div>
            ) : (
              <p className="text-[11px] text-warning">No conversions available for .{file.ext}</p>
            )}

            {expanded && (
              <div className="flex flex-col gap-3 rounded-lg border border-border bg-base p-3 animate-fade-in">
                <AdvancedOptions
                  inputCategory={file.category}
                  inputExt={file.ext}
                  target={target}
                  options={options}
                  onChange={(p) => setOption(file.id, p)}
                />
                <button onClick={pickFolder} className="flex items-center gap-2 text-[11px] text-muted hover:text-primary">
                  <FolderOpen size={12} />
                  <span className="mono truncate">{options.outputDir ? basename(options.outputDir) : 'Output: default folder'}</span>
                </button>
              </div>
            )}
          </div>
        )
      )}
    </div>
  )
}
