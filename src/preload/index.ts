import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { IPC } from '@shared/ipc'
import type {
  EngineStatus,
  FileRef,
  Job,
  JobResult,
  LogEntry,
  ProgressEvent,
  RenderedPage,
  TextRun,
  SaveOutcome,
  SaveRequest,
  Settings
} from '@shared/types'

const api = {
  window: {
    minimize: (): Promise<void> => ipcRenderer.invoke(IPC.windowMinimize),
    maximize: (): Promise<void> => ipcRenderer.invoke(IPC.windowMaximize),
    close: (): Promise<void> => ipcRenderer.invoke(IPC.windowClose),
    isMaximized: (): Promise<boolean> => ipcRenderer.invoke(IPC.windowIsMaximized),
    onMaximizedChange: (cb: (m: boolean) => void): (() => void) => on(IPC.windowMaximizedChanged, cb)
  },

  files: {
    open: (): Promise<FileRef[]> => ipcRenderer.invoke(IPC.openFiles),
    pickFolder: (current?: string): Promise<string | null> => ipcRenderer.invoke(IPC.pickFolder, current),
    probe: (paths: string[]): Promise<FileRef[]> => ipcRenderer.invoke(IPC.probe, paths),
    reveal: (p: string): Promise<void> => ipcRenderer.invoke(IPC.reveal, p),
    openPath: (p: string): Promise<string> => ipcRenderer.invoke(IPC.openPath, p),
    readText: (p: string): Promise<string> => ipcRenderer.invoke(IPC.readText, p),
    docxHtml: (p: string): Promise<string> => ipcRenderer.invoke(IPC.docxHtml, p),
    /** Electron ≥32: the only supported way to get a dropped file's real path. */
    pathForFile: (f: File): string => webUtils.getPathForFile(f),
    allow: (paths: string[]): Promise<void> => ipcRenderer.invoke('protocol:allow', paths),
    /** Files handed to Morphix by the OS: "Open with", a second launch, macOS open-file. */
    takePending: (): Promise<string[]> => ipcRenderer.invoke(IPC.takePending),
    onOpenRequest: (cb: (paths: string[]) => void): (() => void) => on(IPC.openRequest, cb)
  },

  pdf: {
    render: (
      src: string,
      page: number,
      opts?: { width?: number; scale?: number; password?: string }
    ): Promise<RenderedPage> => ipcRenderer.invoke(IPC.pdfRender, src, page, opts),
    thumbs: (src: string, opts?: { pages?: number[]; width?: number; password?: string }): Promise<RenderedPage[]> =>
      ipcRenderer.invoke(IPC.pdfThumbs, src, opts),
    /** Existing text runs on one page, for the editor's "Edit text" mode. */
    count: (src: string, password?: string): Promise<number> => ipcRenderer.invoke(IPC.pdfCount, src, password),
    text: (src: string, page: number): Promise<TextRun[]> => ipcRenderer.invoke(IPC.pdfText, src, page)
  },

  jobs: {
    run: (job: Job): Promise<JobResult> => ipcRenderer.invoke(IPC.jobRun, job),
    cancel: (id: string): Promise<void> => ipcRenderer.invoke(IPC.jobCancel, id),
    save: (req: SaveRequest): Promise<SaveOutcome> => ipcRenderer.invoke(IPC.jobSave, req),
    discard: (id: string): Promise<void> => ipcRenderer.invoke(IPC.jobDiscard, id),
    onProgress: (cb: (e: ProgressEvent) => void): (() => void) => on(IPC.jobProgress, cb)
  },

  settings: {
    get: (): Promise<Settings> => ipcRenderer.invoke(IPC.settingsGet),
    set: (patch: Partial<Settings>): Promise<Settings> => ipcRenderer.invoke(IPC.settingsSet, patch)
  },

  engines: {
    get: (): Promise<EngineStatus> => ipcRenderer.invoke(IPC.engines),
    locate: (which: 'libreoffice'): Promise<EngineStatus> => ipcRenderer.invoke(IPC.enginesLocate, which)
  },

  logs: {
    get: (): Promise<LogEntry[]> => ipcRenderer.invoke(IPC.logs),
    clear: (): Promise<void> => ipcRenderer.invoke(IPC.logsClear),
    onAppend: (cb: (e: LogEntry) => void): (() => void) => on(IPC.logAppend, cb)
  },

  app: {
    info: (): Promise<{ version: string; platform: string; documents: string }> => ipcRenderer.invoke(IPC.appInfo)
  },

  /** True only under MORPHIX_E2E=1 — gates the renderer's test-only store handle. */
  e2e: process.env['MORPHIX_E2E'] === '1',

  /** Build a morphix-preview:// URL for a temp result or an allowed original. */
  previewUrl: (filePath: string): string => `morphix-preview://local/${encodeURIComponent(filePath)}`
}

function on<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_e: unknown, payload: T): void => cb(payload)
  ipcRenderer.on(channel, listener as any)
  return () => ipcRenderer.removeListener(channel, listener as any)
}

contextBridge.exposeInMainWorld('morphix', api)

export type MorphixApi = typeof api
