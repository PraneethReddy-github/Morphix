import { X, RotateCcw, FolderOpen, Ban, AlertCircle, Trash2 } from 'lucide-react'
import clsx from 'clsx'
import type { ConversionJob, JobStatus } from '@shared/types'
import { useStore } from '../store/useStore'
import { elapsed } from '../lib/format'
import { Tooltip } from './ui'

const BADGE: Record<JobStatus, string> = {
  queued: 'bg-hover text-muted',
  running: 'bg-accent-gradient text-white',
  done: 'bg-success/20 text-success',
  failed: 'bg-error/20 text-error',
  canceled: 'bg-hover text-muted'
}

function JobRow({ job }: { job: ConversionJob }): JSX.Element {
  const cancel = useStore((s) => s.cancelJob)
  const retry = useStore((s) => s.retryJob)
  return (
    <div className="card flex flex-col gap-2 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12.5px] font-medium text-primary">{job.label}</p>
          <p className="mono mt-0.5 text-[10.5px] text-muted">
            {job.status === 'running' && job.stage ? job.stage : job.status}
            {' · '}
            {elapsed(job.startedAt, job.finishedAt)}
          </p>
        </div>
        <span className={clsx('chip shrink-0 capitalize', BADGE[job.status])}>
          {job.status === 'running' ? `${job.progress}%` : job.status}
        </span>
      </div>

      {(job.status === 'running' || job.status === 'queued') && (
        <div className="h-1 overflow-hidden rounded-full bg-base">
          <div
            className="h-full rounded-full bg-accent-gradient transition-all"
            style={{ width: `${job.status === 'queued' ? 4 : job.progress}%` }}
          />
        </div>
      )}

      <div className="flex items-center gap-1">
        {job.status === 'done' && job.outputPath && (
          <>
            <button onClick={() => window.morphix.openPath(job.outputPath!)} className="btn-subtle px-2 py-1 text-[11px]">
              <FolderOpen size={12} /> Open File
            </button>
            <button onClick={() => window.morphix.showInFolder(job.outputPath!)} className="btn-subtle px-2 py-1 text-[11px]">
              Show in Folder
            </button>
          </>
        )}
        {job.status === 'failed' && (
          <>
            <button onClick={() => retry(job.id)} className="btn-subtle px-2 py-1 text-[11px]">
              <RotateCcw size={12} /> Retry
            </button>
            {job.error && (
              <Tooltip label={job.error}>
                <span className="flex items-center gap-1 text-[11px] text-error">
                  <AlertCircle size={12} /> Error
                </span>
              </Tooltip>
            )}
          </>
        )}
        {(job.status === 'running' || job.status === 'queued') && (
          <button onClick={() => cancel(job.id)} className="btn-subtle px-2 py-1 text-[11px]">
            <Ban size={12} /> Cancel
          </button>
        )}
      </div>
    </div>
  )
}

export function QueuePanel(): JSX.Element | null {
  const show = useStore((s) => s.showQueue)
  const setShow = useStore((s) => s.setShowQueue)
  const queue = useStore((s) => s.queue)
  const clearFinished = useStore((s) => s.clearFinished)
  if (!show) return null

  return (
    <div className="absolute right-0 top-0 z-40 flex h-full w-[360px] flex-col border-l border-border bg-panel shadow-panel animate-slide-in-right">
      <div className="flex items-center justify-between border-b border-border px-3.5 py-3">
        <span className="text-[13px] font-semibold text-primary">Conversion Queue</span>
        <div className="flex items-center gap-1">
          <button onClick={clearFinished} className="btn-subtle px-2 py-1 text-[11px]" title="Clear finished">
            <Trash2 size={13} /> Clear
          </button>
          <button onClick={() => setShow(false)} className="flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-primary">
            <X size={16} />
          </button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-3">
        {queue.length === 0 ? (
          <div className="mt-12 text-center text-[12px] text-muted">
            <p>The queue is empty.</p>
            <p className="mt-1">Start a conversion to see jobs here.</p>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {[...queue].reverse().map((j) => (
              <JobRow key={j.id} job={j} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
