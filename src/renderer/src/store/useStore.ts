import { create } from 'zustand'
import type {
  AppSettings,
  ConversionJob,
  FileInfo,
  JobOptions,
  JobProgressEvent,
  JobRequest,
  JobStatus,
  LogEntry,
  ToolStatus
} from '@shared/types'
import { conversionTargets } from '@shared/formats'
import { uid } from '../lib/ids'

export type ViewId = 'convert' | 'pdf' | 'image' | 'video' | 'audio' | 'settings'

export interface Toast {
  id: string
  kind: 'success' | 'error' | 'info' | 'warning'
  title: string
  message?: string
  actionLabel?: string
  onAction?: () => void
  duration?: number
}

export interface FileUIState {
  status: JobStatus | 'idle'
  progress: number
  jobId?: string
  outputPath?: string
  error?: string
  stage?: string
}

interface StoreState {
  // navigation
  view: ViewId
  activeTool: string | null
  setView: (v: ViewId) => void
  setActiveTool: (t: string | null) => void

  // files (universal converter pool)
  files: FileInfo[]
  targets: Record<string, string>
  options: Record<string, JobOptions>
  fileState: Record<string, FileUIState>
  selectedId: string | null
  selection: Set<string>
  previewFile: FileInfo | null
  setPreviewFile: (f: FileInfo | null) => void
  batchMode: boolean
  batchTarget: string
  batchOptions: JobOptions

  addFiles: (paths: string[]) => Promise<void>
  removeFile: (id: string, withUndo?: boolean) => void
  undoRemove: () => void
  clearFiles: () => void
  selectFile: (id: string | null) => void
  toggleSelect: (id: string, additive: boolean) => void
  selectAll: () => void
  clearSelection: () => void
  reorderFiles: (from: number, to: number) => void
  setTarget: (id: string, fmt: string) => void
  setOption: (id: string, patch: Partial<JobOptions>) => void
  setBatchMode: (on: boolean) => void
  setBatchTarget: (fmt: string) => void
  setBatchOption: (patch: Partial<JobOptions>) => void
  convertAll: () => Promise<void>
  convertOne: (id: string) => Promise<void>

  // queue + jobs
  queue: ConversionJob[]
  jobToFile: Record<string, string>
  showQueue: boolean
  setShowQueue: (b: boolean) => void
  applyJobProgress: (e: JobProgressEvent) => void
  setQueue: (jobs: ConversionJob[]) => void
  cancelJob: (jobId: string) => void
  retryJob: (jobId: string) => void
  clearFinished: () => void

  // logs
  logs: LogEntry[]
  showLogs: boolean
  setShowLogs: (b: boolean) => void
  addLog: (e: LogEntry) => void

  // toasts
  toasts: Toast[]
  pushToast: (t: Omit<Toast, 'id'>) => string
  dismissToast: (id: string) => void

  // settings & tools
  settings: AppSettings | null
  tools: ToolStatus | null
  setSettings: (s: AppSettings) => void
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>
  setTools: (t: ToolStatus) => void

  // first run + banners
  firstRunOpen: boolean
  setFirstRunOpen: (b: boolean) => void
  dismissedBanners: Set<string>
  dismissBanner: (k: string) => void

  // bootstrap
  init: () => Promise<void>
}

let lastRemoved: { file: FileInfo; index: number; target?: string; options?: JobOptions } | null = null

export const useStore = create<StoreState>((set, get) => ({
  view: 'convert',
  activeTool: null,
  setView: (v) => set({ view: v, activeTool: null }),
  setActiveTool: (t) => set({ activeTool: t }),

  files: [],
  targets: {},
  options: {},
  fileState: {},
  selectedId: null,
  selection: new Set(),
  previewFile: null,
  setPreviewFile: (f) => set({ previewFile: f }),
  batchMode: false,
  batchTarget: '',
  batchOptions: { maintainAspect: true, quality: 82 },

  addFiles: async (paths) => {
    if (!paths.length) return
    const existing = new Set(get().files.map((f) => f.path))
    const fresh = paths.filter((p) => !existing.has(p))
    if (!fresh.length) return
    const infos = await window.morphix.getFileInfoBatch(fresh)
    set((st) => {
      const targets = { ...st.targets }
      const options = { ...st.options }
      const fileState = { ...st.fileState }
      for (const info of infos) {
        const t = conversionTargets(info.ext)
        targets[info.id] = t[0] ?? ''
        options[info.id] = { maintainAspect: true, quality: 82 }
        fileState[info.id] = { status: 'idle', progress: 0 }
      }
      const files = [...st.files, ...infos]
      return {
        files,
        targets,
        options,
        fileState,
        selectedId: st.selectedId ?? files[0]?.id ?? null
      }
    })
    const warn = infos.find((i) => i.corrupt || i.warning)
    if (warn) {
      get().pushToast({
        kind: warn.corrupt ? 'error' : 'warning',
        title: warn.corrupt ? 'File may be corrupted' : 'Heads up',
        message: `${warn.name}: ${warn.warning ?? 'could not be read.'}`
      })
    }
    get().pushToast({ kind: 'info', title: `Added ${infos.length} file${infos.length > 1 ? 's' : ''}` })
  },

  removeFile: (id, withUndo = true) => {
    const st = get()
    const index = st.files.findIndex((f) => f.id === id)
    if (index < 0) return
    const file = st.files[index]
    if (withUndo) lastRemoved = { file, index, target: st.targets[id], options: st.options[id] }
    const files = st.files.filter((f) => f.id !== id)
    const { [id]: _t, ...targets } = st.targets
    const { [id]: _o, ...options } = st.options
    const { [id]: _s, ...fileState } = st.fileState
    const selection = new Set(st.selection)
    selection.delete(id)
    set({
      files,
      targets,
      options,
      fileState,
      selection,
      selectedId: st.selectedId === id ? files[0]?.id ?? null : st.selectedId
    })
    if (withUndo) {
      get().pushToast({
        kind: 'info',
        title: 'File removed',
        message: file.name,
        actionLabel: 'Undo',
        duration: 5000,
        onAction: () => get().undoRemove()
      })
    }
  },

  undoRemove: () => {
    if (!lastRemoved) return
    const { file, index, target, options } = lastRemoved
    lastRemoved = null
    set((st) => {
      const files = [...st.files]
      files.splice(Math.min(index, files.length), 0, file)
      return {
        files,
        targets: { ...st.targets, [file.id]: target ?? conversionTargets(file.ext)[0] ?? '' },
        options: { ...st.options, [file.id]: options ?? {} },
        fileState: { ...st.fileState, [file.id]: { status: 'idle', progress: 0 } }
      }
    })
  },

  clearFiles: () => set({ files: [], targets: {}, options: {}, fileState: {}, selection: new Set(), selectedId: null }),

  selectFile: (id) => set((st) => ({ selectedId: id, previewFile: st.files.find((f) => f.id === id) ?? st.previewFile })),
  toggleSelect: (id, additive) =>
    set((st) => {
      const sel = new Set(additive ? st.selection : [])
      if (sel.has(id)) sel.delete(id)
      else sel.add(id)
      return { selection: sel, selectedId: id }
    }),
  selectAll: () => set((st) => ({ selection: new Set(st.files.map((f) => f.id)) })),
  clearSelection: () => set({ selection: new Set() }),

  reorderFiles: (from, to) =>
    set((st) => {
      const files = [...st.files]
      const [moved] = files.splice(from, 1)
      files.splice(to, 0, moved)
      return { files }
    }),

  setTarget: (id, fmt) => set((st) => ({ targets: { ...st.targets, [id]: fmt } })),
  setOption: (id, patch) =>
    set((st) => ({ options: { ...st.options, [id]: { ...st.options[id], ...patch } } })),
  setBatchMode: (on) =>
    set((st) => {
      // default batch target from first file
      let batchTarget = st.batchTarget
      if (on && !batchTarget && st.files[0]) batchTarget = conversionTargets(st.files[0].ext)[0] ?? ''
      return { batchMode: on, batchTarget }
    }),
  setBatchTarget: (fmt) => set({ batchTarget: fmt }),
  setBatchOption: (patch) => set((st) => ({ batchOptions: { ...st.batchOptions, ...patch } })),

  convertAll: async () => {
    const st = get()
    if (!st.files.length) return
    const huge = st.files.filter((f) => f.category === 'video' && f.size > 2 * 1024 * 1024 * 1024)
    if (huge.length) {
      const ok = await window.morphix.confirm(
        `${huge.length} video file${huge.length > 1 ? 's are' : ' is'} larger than 2 GB.`,
        'Converting very large videos can take a long time and use significant disk space. Continue?'
      )
      if (!ok) return
    }
    const reqs: JobRequest[] = []
    const jobToFile = { ...st.jobToFile }
    const fileState = { ...st.fileState }
    for (const f of st.files) {
      const fmt = st.batchMode ? st.batchTarget : st.targets[f.id]
      if (!fmt) continue
      const opts = st.batchMode ? st.batchOptions : st.options[f.id] ?? {}
      const jobId = uid('job')
      reqs.push({ id: jobId, operation: 'convert', inputs: [f.path], targetFormat: fmt, options: { ...opts } })
      jobToFile[jobId] = f.id
      fileState[f.id] = { status: 'queued', progress: 0, jobId }
    }
    if (!reqs.length) {
      get().pushToast({ kind: 'warning', title: 'Nothing to convert', message: 'Pick an output format first.' })
      return
    }
    set({ jobToFile, fileState, showQueue: true })
    await window.morphix.enqueue(reqs)
  },

  convertOne: async (id) => {
    const st = get()
    const f = st.files.find((x) => x.id === id)
    if (!f) return
    const fmt = st.batchMode ? st.batchTarget : st.targets[id]
    if (!fmt) return
    if (f.category === 'video' && f.size > 2 * 1024 * 1024 * 1024) {
      const ok = await window.morphix.confirm(
        `"${f.name}" is larger than 2 GB.`,
        'Converting very large videos can take a long time and use significant disk space. Continue?'
      )
      if (!ok) return
    }
    const opts = st.batchMode ? st.batchOptions : st.options[id] ?? {}
    const jobId = uid('job')
    set({
      jobToFile: { ...st.jobToFile, [jobId]: id },
      fileState: { ...st.fileState, [id]: { status: 'queued', progress: 0, jobId } },
      showQueue: true
    })
    await window.morphix.enqueue([{ id: jobId, operation: 'convert', inputs: [f.path], targetFormat: fmt, options: { ...opts } }])
  },

  // ── queue ────────────────────────────────────────────────────────────────
  queue: [],
  jobToFile: {},
  showQueue: false,
  setShowQueue: (b) => set({ showQueue: b }),
  setQueue: (jobs) => set({ queue: jobs }),
  applyJobProgress: (e) => {
    const st = get()
    const fileId = st.jobToFile[e.jobId]
    if (fileId) {
      set({
        fileState: {
          ...st.fileState,
          [fileId]: { status: e.status, progress: e.progress, jobId: e.jobId, outputPath: e.outputPath, error: e.error, stage: e.stage }
        }
      })
    }
    if (e.status === 'done') {
      const job = st.queue.find((j) => j.id === e.jobId)
      get().pushToast({
        kind: 'success',
        title: 'Conversion complete',
        message: job?.label,
        actionLabel: 'Open',
        onAction: () => e.outputPath && window.morphix.showInFolder(e.outputPath)
      })
    } else if (e.status === 'failed') {
      const job = st.queue.find((j) => j.id === e.jobId)
      get().pushToast({ kind: 'error', title: 'Conversion failed', message: e.error || job?.label })
    }
  },
  cancelJob: (jobId) => window.morphix.cancel(jobId),
  retryJob: (jobId) => {
    window.morphix.retry(jobId)
  },
  clearFinished: () => window.morphix.clearQueue(),

  // ── logs ─────────────────────────────────────────────────────────────────
  logs: [],
  showLogs: false,
  setShowLogs: (b) => set({ showLogs: b }),
  addLog: (e) => set((st) => ({ logs: [...st.logs.slice(-400), e] })),

  // ── toasts ───────────────────────────────────────────────────────────────
  toasts: [],
  pushToast: (t) => {
    const id = uid('toast')
    const toast: Toast = { id, duration: 4000, ...t }
    set((st) => ({ toasts: [...st.toasts, toast] }))
    if (toast.duration && toast.duration > 0) {
      setTimeout(() => get().dismissToast(id), toast.duration)
    }
    return id
  },
  dismissToast: (id) => set((st) => ({ toasts: st.toasts.filter((x) => x.id !== id) })),

  // ── settings & tools ───────────────────────────────────────────────────────
  settings: null,
  tools: null,
  setSettings: (s) => set({ settings: s }),
  updateSettings: async (patch) => {
    const s = await window.morphix.setSettings(patch)
    set({ settings: s })
  },
  setTools: (t) => set({ tools: t }),

  // ── first run + banners ─────────────────────────────────────────────────────
  firstRunOpen: false,
  setFirstRunOpen: (b) => set({ firstRunOpen: b }),
  dismissedBanners: new Set(),
  dismissBanner: (k) => set((st) => ({ dismissedBanners: new Set(st.dismissedBanners).add(k) })),

  // ── bootstrap ──────────────────────────────────────────────────────────────
  init: async () => {
    const [settings, tools] = await Promise.all([window.morphix.getSettings(), window.morphix.detectTools(false)])
    set({ settings, tools, firstRunOpen: !settings.firstRunComplete })
    document.documentElement.classList.toggle('light', settings.theme === 'light')
    document.documentElement.classList.toggle('dark', settings.theme !== 'light')
  }
}))
