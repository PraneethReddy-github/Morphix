import { BrowserWindow } from 'electron'
import { IPC } from '@shared/ipc'
import type { LogEntry } from '@shared/types'

const buffer: LogEntry[] = []
const MAX = 2000

export function log(level: LogEntry['level'], msg: string, jobId?: string): void {
  const entry: LogEntry = { t: Date.now(), level, msg, jobId }
  buffer.push(entry)
  if (buffer.length > MAX) buffer.shift()
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send(IPC.logAppend, entry)
}

export const logInfo = (m: string, j?: string): void => log('info', m, j)
export const logWarn = (m: string, j?: string): void => log('warn', m, j)
export const logError = (m: string, j?: string): void => log('error', m, j)

/** Every spawned command line lands in the drawer — invaluable for bug reports. */
export function logCommand(bin: string, args: string[], jobId?: string): void {
  const quoted = args.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ')
  log('info', `$ ${bin} ${quoted}`, jobId)
}

export function getLogs(): LogEntry[] {
  return buffer
}

export function clearLogs(): void {
  buffer.length = 0
}
