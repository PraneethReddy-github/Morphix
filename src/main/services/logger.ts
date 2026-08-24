import { EventEmitter } from 'events'
import type { LogEntry, LogLevel } from '@shared/types'

class Logger extends EventEmitter {
  private buffer: LogEntry[] = []
  private seq = 0

  log(level: LogLevel, message: string, jobId?: string): LogEntry {
    const entry: LogEntry = {
      id: `log_${Date.now()}_${this.seq++}`,
      ts: Date.now(),
      level,
      message,
      jobId
    }
    this.buffer.push(entry)
    if (this.buffer.length > 1000) this.buffer.shift()
    // mirror to stdout for dev
    const tag = level.toUpperCase().padEnd(7)
    // eslint-disable-next-line no-console
    console.log(`[${tag}] ${message}`)
    this.emit('entry', entry)
    return entry
  }

  info(m: string, jobId?: string): LogEntry {
    return this.log('info', m, jobId)
  }
  warn(m: string, jobId?: string): LogEntry {
    return this.log('warn', m, jobId)
  }
  error(m: string, jobId?: string): LogEntry {
    return this.log('error', m, jobId)
  }
  success(m: string, jobId?: string): LogEntry {
    return this.log('success', m, jobId)
  }

  recent(): LogEntry[] {
    return this.buffer.slice(-200)
  }
}

export const logger = new Logger()
