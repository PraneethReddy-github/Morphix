import { useMemo } from 'react'
import { FolderOpen } from 'lucide-react'
import { formatBytes, validateFilename } from '@shared/naming'
import { useStore, useJobIds } from '../store'
import { api } from '../api'
import { Button, Input, cx } from './ui'

/**
 * Stage 4. Appears only once a result exists in the temp workspace.
 * Nothing here has touched the user's folders yet — Save is the moment it does.
 */
export function SaveBar(): JSX.Element | null {
  const jobId = useStore((s) => s.activeJobId())
  const job = useStore((s) => (jobId ? s.jobs[jobId] : undefined))
  const jobs = useStore((s) => s.jobs)
  const ids = useJobIds()
  const settings = useStore((s) => s.settings)
  const setSaveSpec = useStore((s) => s.setSaveSpec)
  const save = useStore((s) => s.save)
  const saveAll = useStore((s) => s.saveAll)
  const discard = useStore((s) => s.discard)

  const readyCount = ids.filter((id) => jobs[id]?.stage === 'ready').length
  const batchable = ids.length > 1

  const artifact = job?.result?.artifacts[0]
  const filename = job?.save.filename ?? artifact?.filename ?? ''
  const error = useMemo(() => (filename ? validateFilename(filename) : 'Filename required'), [filename])

  const dir = useMemo(() => {
    if (!job) return ''
    if (job.save.dir) return job.save.dir
    if (settings?.sameFolderAsInput && job.inputs[0]) {
      const p = job.inputs[0].path
      return p.slice(0, Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\')))
    }
    return settings?.outputDir ?? ''
  }, [job, settings])

  if (!job || job.stage !== 'ready' || !job.result) return null

  const total = job.result.artifacts.reduce((s, a) => s + a.size, 0)
  const many = job.result.artifacts.length > 1

  const pickDir = async (): Promise<void> => {
    const d = await api.files.pickFolder(dir)
    if (d) setSaveSpec(job.id, { dir: d })
  }

  return (
    <div className="shrink-0 bg-panel border-t border-line px-3 py-2 flex items-center gap-3">
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <span className="text-xs text-muted shrink-0">Save as</span>
        <div className="w-[260px] shrink-0">
          <Input
            className="mono text-sm h-[26px]"
            value={filename}
            invalid={!!error}
            spellCheck={false}
            disabled={many}
            title={many ? 'Multiple outputs — names follow the pattern' : undefined}
            onChange={(e) => setSaveSpec(job.id, { filename: e.target.value })}
          />
        </div>

        <span className="text-xs text-muted shrink-0">in</span>
        <button
          onClick={() => api.files.openPath(dir)}
          title={`${dir} — click to open`}
          className="mono text-xs text-muted hover:text-fg hover:underline truncate max-w-[280px] text-left"
        >
          {dir}
        </button>
        <Button variant="icon" onClick={pickDir} title="Change destination">
          <FolderOpen size={14} />
        </Button>

        <span className="mono text-xs text-muted shrink-0">
          {many ? `${job.result.artifacts.length} files · ` : ''}
          {job.result.estimated ? 'est. ' : ''}
          {formatBytes(total)}
        </span>
      </div>

      {error && !many && <span className="text-xs text-err shrink-0">{error}</span>}

      <div className="flex items-center gap-2 shrink-0">
        <Button onClick={() => void discard(job.id)}>Discard</Button>
        {batchable && (
          <Button onClick={() => void saveAll()} disabled={readyCount === 0}>
            Save All · {readyCount}
          </Button>
        )}
        <Button
          variant="primary"
          className={cx(!!error && !many && 'opacity-40')}
          disabled={!!error && !many}
          onClick={() => void save(job.id)}
          title="Ctrl+S"
        >
          Save
        </Button>
      </div>
    </div>
  )
}

/** Flat confirmation — used for the >2 GB full-encode warning. */
export function ConfirmModal(): JSX.Element | null {
  const c = useStore((s) => s.confirm)
  const close = useStore((s) => s.closeConfirm)
  if (!c) return null

  return (
    <div className="fixed inset-0 z-50 bg-black/40 grid place-content-center" onClick={close}>
      <div
        className="w-[440px] bg-base border border-line rounded shadow-lg"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="px-4 py-3 border-b border-line text-bright">{c.title}</div>
        <div className="px-4 py-3 text-sm text-fg">{c.body}</div>
        <div className="px-4 py-3 border-t border-line flex justify-end gap-2">
          <Button onClick={close}>Cancel</Button>
          <Button
            variant="primary"
            onClick={() => {
              close()
              c.onConfirm()
            }}
          >
            {c.confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}

/** Flat "Ask" overwrite prompt — Replace / Keep both / Skip, with apply-to-all in batch. */
export function CollisionModal(): JSX.Element | null {
  const c = useStore((s) => s.collision)
  const batch = useJobIds().length > 1
  const resolve = useStore((s) => s.resolveCollision)
  const applyAll = useStore((s) => s.collisionAll)

  if (!c) return null

  return (
    <div className="fixed inset-0 z-50 bg-black/40 grid place-content-center" onClick={() => resolve('skip', false)}>
      <div
        className="w-[440px] bg-base border border-line rounded shadow-lg"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="px-4 py-3 border-b border-line">
          <div className="text-bright">File already exists</div>
          <div className="mono text-xs text-muted mt-1 break-all">
            {c.dir}/{c.filename}
          </div>
        </div>
        <div className="px-4 py-3">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" id="applyAll" defaultChecked={!!applyAll} disabled={!batch} />
            <span className={batch ? '' : 'text-muted'}>Apply to all remaining files</span>
          </label>
        </div>
        <div className="px-4 py-3 border-t border-line flex justify-end gap-2">
          {(['skip', 'keepBoth', 'replace'] as const).map((choice) => (
            <Button
              key={choice}
              variant={choice === 'replace' ? 'primary' : 'default'}
              onClick={() => {
                const all = (document.getElementById('applyAll') as HTMLInputElement | null)?.checked ?? false
                void resolve(choice, all)
              }}
            >
              {choice === 'skip' ? 'Skip' : choice === 'keepBoth' ? 'Keep both' : 'Replace'}
            </Button>
          ))}
        </div>
      </div>
    </div>
  )
}
