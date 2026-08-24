import type { AppSettings, LogLevel, ToolStatus } from '@shared/types'

export interface JobContext {
  onProgress: (progress: number, stage?: string) => void
  log: (level: LogLevel, message: string) => void
  settings: AppSettings
  tools: ToolStatus
  signal: AbortSignal
  /** Target output extension (no dot) for the job. */
  targetFormat: string
  /** Services that spawn a child process register a killer so the queue can cancel. */
  registerKill: (fn: () => void) => void
}

export class JobError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'JobError'
  }
}

export function assertNotAborted(ctx: JobContext): void {
  if (ctx.signal.aborted) throw new JobError('Job was canceled')
}
