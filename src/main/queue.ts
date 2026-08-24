import { BrowserWindow } from 'electron'
import { IPC } from '@shared/ipc'
import type { Job, JobResult, ProgressEvent, Stage } from '@shared/types'
import { getSettings } from './settings'
import { logError, logInfo } from './logs'
import { runJob, type RunCtx } from './services/router'
import { clearJob } from './temp'

interface Entry {
  job: Job
  ctrl: AbortController
  resolve: (r: JobResult) => void
  reject: (e: Error) => void
}

const pending: Entry[] = []
const active = new Map<string, Entry>()
/** Results survive until the job is saved or discarded — they live in the temp workspace. */
const results = new Map<string, { job: Job; result: JobResult }>()

function emit(e: ProgressEvent): void {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send(IPC.jobProgress, e)
}

function send(jobId: string, stage: Stage, progress: number, extra: Partial<ProgressEvent> = {}): void {
  emit({ jobId, stage, progress, ...extra })
}

export function enqueue(job: Job): Promise<JobResult> {
  // Re-running a job invalidates its previous result.
  results.delete(job.id)
  return new Promise<JobResult>((resolve, reject) => {
    const entry: Entry = { job, ctrl: new AbortController(), resolve, reject }
    pending.push(entry)
    send(job.id, 'queued', 0)
    pump()
  })
}

export function cancel(jobId: string): void {
  const a = active.get(jobId)
  if (a) {
    a.ctrl.abort()
    return
  }
  const i = pending.findIndex((e) => e.job.id === jobId)
  if (i >= 0) {
    const [e] = pending.splice(i, 1)
    e.reject(new Error('Cancelled'))
    send(jobId, 'failed', 0, { error: 'Cancelled' })
  }
}

export function getResult(jobId: string): { job: Job; result: JobResult } | undefined {
  return results.get(jobId)
}

export async function discard(jobId: string): Promise<void> {
  cancel(jobId)
  results.delete(jobId)
  await clearJob(jobId)
}

export function counts(): { queued: number; running: number } {
  return { queued: pending.length, running: active.size }
}

function pump(): void {
  const limit = Math.min(Math.max(getSettings().concurrency, 1), 4)
  while (active.size < limit && pending.length > 0) {
    const entry = pending.shift()!
    active.set(entry.job.id, entry)
    void execute(entry)
  }
}

async function execute(entry: Entry): Promise<void> {
  const { job, ctrl } = entry
  const started = Date.now()
  send(job.id, 'running', 0)

  const ctx: RunCtx = {
    jobId: job.id,
    signal: ctrl.signal,
    settings: getSettings(),
    onProgress: (p) => send(job.id, 'running', Math.max(0, Math.min(1, p)))
  }

  try {
    const result = await runJob(job, ctx)
    result.elapsedMs = Date.now() - started
    results.set(job.id, { job, result })
    send(job.id, 'ready', 1, { result })
    logInfo(`${job.tool} ready in ${result.elapsedMs}ms — ${result.diff}`, job.id)
    entry.resolve(result)
  } catch (e: any) {
    const msg = ctrl.signal.aborted ? 'Cancelled' : e?.message || String(e)
    // Failed jobs leave nothing behind.
    await clearJob(job.id).catch(() => {})
    send(job.id, 'failed', 0, { error: msg })
    logError(`${job.tool} failed: ${msg}`, job.id)
    entry.reject(e instanceof Error ? e : new Error(msg))
  } finally {
    active.delete(job.id)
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
