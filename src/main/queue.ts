import { BrowserWindow } from 'electron'
import { IPC } from '@shared/ipc'
import type { Job, JobResult, ProgressEvent, Stage } from '@shared/types'
import { getSettings } from './settings'
import { logError, logInfo } from './logs'
import { runJob, type RunCtx } from './services/router'
import { clearJob } from './temp'

interface Entry {
  job: Job
  /** Temp subdir for this run: "<jobId>/<n>". A re-run never shares a directory with an older run. */
  runId: string
  ctrl: AbortController
  /** Replaced by a newer run of the same job: it must stay silent so it can't clobber the new state. */
  superseded?: boolean
  resolve: (r: JobResult) => void
  reject: (e: Error) => void
}

let seq = 0
const pending: Entry[] = []
const active = new Map<string, Entry>()
/** Results survive until the job is saved or discarded — they live in the temp workspace. */
const results = new Map<string, { job: Job; result: JobResult; runId: string }>()

function emit(e: ProgressEvent): void {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send(IPC.jobProgress, e)
}

function send(jobId: string, stage: Stage, progress: number, extra: Partial<ProgressEvent> = {}): void {
  emit({ jobId, stage, progress, ...extra })
}

export function enqueue(job: Job): Promise<JobResult> {
  // A new run supersedes any older run of the same job (option change, tool switch, auto-preview).
  supersede(job.id)
  return new Promise<JobResult>((resolve, reject) => {
    const entry: Entry = { job, runId: `${job.id}/${++seq}`, ctrl: new AbortController(), resolve, reject }
    pending.push(entry)
    send(job.id, 'queued', 0)
    pump()
  })
}

function supersede(jobId: string): void {
  const a = active.get(jobId)
  if (a) {
    a.superseded = true
    a.ctrl.abort()
  }
  for (let i = pending.length - 1; i >= 0; i--) {
    if (pending[i].job.id !== jobId) continue
    const [e] = pending.splice(i, 1)
    e.reject(new Error('Superseded'))
  }
  const old = results.get(jobId)
  if (old) {
    results.delete(jobId)
    void clearJob(old.runId)
  }
}

export function cancel(jobId: string): void {
  const i = pending.findIndex((e) => e.job.id === jobId)
  if (i >= 0) {
    const [e] = pending.splice(i, 1)
    e.reject(new Error('Cancelled'))
    send(jobId, 'failed', 0, { error: 'Cancelled' })
    return
  }
  active.get(jobId)?.ctrl.abort()
}

export function getResult(jobId: string): { job: Job; result: JobResult } | undefined {
  return results.get(jobId)
}

export async function discard(jobId: string): Promise<void> {
  // Only this job's existing runs: a run enqueued after the discard owns a fresh directory.
  const a = active.get(jobId)
  if (a) a.superseded = true
  supersede(jobId)
}

/** Remove a saved result's leftovers; the result itself is gone from temp once committed. */
export async function clearResult(jobId: string): Promise<void> {
  const r = results.get(jobId)
  if (r) await clearJob(r.runId)
}

export function counts(): { queued: number; running: number } {
  return { queued: pending.length, running: active.size }
}

function pump(): void {
  const limit = Math.min(Math.max(getSettings().concurrency, 1), 4)
  while (active.size < limit && pending.length > 0) {
    const index = pending.findIndex((entry) => !active.has(entry.job.id))
    if (index < 0) break
    const [entry] = pending.splice(index, 1)
    active.set(entry.job.id, entry)
    void execute(entry)
  }
}

async function execute(entry: Entry): Promise<void> {
  const { job, ctrl, runId } = entry
  const started = Date.now()
  const report = (stage: Stage, progress: number, extra?: Partial<ProgressEvent>): void => {
    if (!entry.superseded) send(job.id, stage, progress, extra)
  }
  report('running', 0)

  const ctx: RunCtx = {
    jobId: job.id,
    runId,
    signal: ctrl.signal,
    settings: getSettings(),
    onProgress: (p) => report('running', Math.max(0, Math.min(1, p)))
  }

  try {
    const result = await runJob(job, ctx)
    if (ctrl.signal.aborted) throw new Error('Cancelled')
    result.elapsedMs = Date.now() - started
    results.set(job.id, { job, result, runId })
    report('ready', 1, { result })
    logInfo(`${job.tool} ready in ${result.elapsedMs}ms — ${result.diff}`, job.id)
    entry.resolve(result)
  } catch (e: any) {
    const msg = entry.superseded ? 'Superseded' : ctrl.signal.aborted ? 'Cancelled' : e?.message || String(e)
    // Failed runs leave nothing behind — only their own directory, never a newer run's.
    await clearJob(runId).catch(() => {})
    report('failed', 0, { error: msg })
    if (ctrl.signal.aborted) logInfo(`${job.tool} ${msg.toLowerCase()}`, job.id)
    else logError(`${job.tool} failed: ${msg}`, job.id)
    entry.reject(new Error(msg))
  } finally {
    if (active.get(job.id) === entry) active.delete(job.id)
    pump()
  }
}

/** Save flow reports through the same channel so the row shows one status. */
export function markSaving(jobId: string): void {
  send(jobId, 'saving', 1)
}
export function markSaved(jobId: string): void {
  send(jobId, 'saved', 1)
}
export function markFailed(jobId: string, error: string): void {
  send(jobId, 'failed', 0, { error })
}
export function markReady(jobId: string): void {
  const r = results.get(jobId)
  send(jobId, 'ready', 1, { result: r?.result })
}
