import { create } from 'zustand'
import { useShallow } from 'zustand/react/shallow'
import type {
  EngineStatus,
  FileRef,
  Job,
  JobResult,
  LogEntry,
  Options,
  Settings,
  Stage,
  ToolId
} from '@shared/types'
import { kindOf, targetsFor, toolAccepts, whyRejected } from '@shared/formats'
import { formatBytes, renderPattern } from '@shared/naming'
import { api } from './api'

export type Section = 'convert' | 'pdf' | 'image' | 'video' | 'audio' | 'settings'

/** Tools that consume ALL inputs at once and produce one job. */
export const GROUP_TOOLS = new Set<ToolId>(['pdf.merge', 'pdf.fromImages', 'audio.merge'])

/** Cheap enough to run automatically on every option change (spec: PDF + image are live). */
export const AUTO_TOOLS = new Set<ToolId>([
  'pdf.merge',
  'pdf.split',
  'pdf.removePages',
  'pdf.extractPages',
  'pdf.rotate',
  'pdf.watermark',
  'pdf.pageNumbers',
  'pdf.fromImages',
  'image.resize',
  'image.crop',
  'image.compress',
  'image.convert',
  'image.rotate',
  'image.ico'
])

const debounceFor = (tool: ToolId): number => (tool.startsWith('image.') ? 300 : 400)

export const GROUP_ID = 'group'

export interface Toast {
  id: string
  msg: string
  action?: { label: string; run: () => void }
}

interface State {
  section: Section
  tool: ToolId
  files: FileRef[]
  selected: string | null // file id under inspection
  batch: boolean
  /** Keyed by job id: a file id, or GROUP_ID for group tools. */
  options: Record<string, Options>
  jobs: Record<string, Job>
  /** Which preview tab the pane is showing. */
  tab: 'original' | 'result'

  settings: Settings | null
  engines: EngineStatus | null
  logs: LogEntry[]
  logOpen: boolean
  toasts: Toast[]
  appInfo: { version: string; platform: string; documents: string } | null
  bannerDismissed: boolean
  /** Pending "Ask" overwrite prompt. */
  collision: { jobId: string; filename: string; dir: string } | null
  /** "Apply to all" from a previous collision answer, for the rest of this batch. */
  collisionAll: 'replace' | 'keepBoth' | 'skip' | null
  /** Generic flat confirmation dialog (e.g. the >2 GB encode warning). */
  confirm: { title: string; body: string; confirmLabel: string; onConfirm: () => void } | null
  /** Jobs whose warning the user already accepted. */
  confirmed: Set<string>
  closeConfirm: () => void

  init: () => Promise<void>
  setSection: (s: Section) => void
  setTool: (t: ToolId) => void
  addFiles: (files: FileRef[]) => void
  addPaths: (paths: string[]) => Promise<void>
  openFiles: () => Promise<void>
  removeFile: (id: string) => void
  reorderFiles: (from: number, to: number) => void
  select: (id: string | null) => void
  setBatch: (b: boolean) => void
  setTab: (t: 'original' | 'result') => void

  /** Stage 2 → the ONLY way options change. Marks the result stale and re-previews when cheap. */
  setOptions: (jobId: string, patch: Options) => void
  optionsOf: (jobId: string) => Options
  /** Stage 3. */
  preview: (jobId?: string) => Promise<void>
  previewAll: () => Promise<void>
  /** Stage 4. */
  save: (jobId: string) => Promise<void>
  saveAll: () => Promise<void>
  resolveCollision: (choice: 'replace' | 'keepBoth' | 'skip', applyToAll: boolean) => Promise<void>
  setSaveSpec: (jobId: string, patch: Partial<Job['save']>) => void
  discard: (jobId: string) => Promise<void>
  cancel: (jobId: string) => void
  retry: (jobId: string) => Promise<void>

  jobIds: () => string[]
  jobFor: (jobId: string) => Job | undefined
  activeJobId: () => string | null

  setSettings: (patch: Partial<Settings>) => Promise<void>
  locateLibreOffice: () => Promise<void>
  toggleLogs: () => void
  clearLogs: () => void
  toast: (msg: string, action?: Toast['action']) => void
  dropToast: (id: string) => void
  dismissBanner: () => void
  selectAllPages: () => void
}

const timers = new Map<string, ReturnType<typeof setTimeout>>()

/** Sensible starting options so a file is previewable the moment it lands. */
function defaultOptions(tool: ToolId, files: FileRef[], settings: Settings | null): Options {
  const f = files[0]
  const o: Options = { pattern: settings?.filenamePattern ?? '{name}_morphix.{ext}' }

  if (tool === 'convert' && f) {
    const targets = targetsFor(f.ext)
    // Converting to the format it already is would be a no-op; start with the first real change.
    o.target = targets.find((t) => t !== f.ext && !(t === 'jpg' && f.ext === 'jpeg')) ?? targets[0]
    if (f.kind === 'image' || f.kind === 'video' || f.kind === 'audio') o.quality = 80
    if (f.kind === 'pdf') o.dpi = 150
  }
  if (tool.startsWith('image.')) {
    o.target = f && kindOf(f.ext) === 'image' && f.ext !== 'svg' ? (f.ext === 'jpeg' ? 'jpg' : f.ext) : 'png'
    o.quality = 80
    if (tool === 'image.resize' && f?.meta.width) o.resize = { width: f.meta.width, height: f.meta.height }
    if (tool === 'image.rotate') Object.assign(o, { rotate: 90, flipH: false, flipV: false })
    if (tool === 'image.ico') o.sizes = [16, 32, 48, 64, 128, 256]
  }
  if (tool === 'pdf.compress') o.preset = 'ebook'
  if (tool === 'pdf.edit') Object.assign(o, { items: [], flatten: false })
  if (tool === 'pdf.toImages') Object.assign(o, { target: 'png', dpi: 150 })
  if (tool === 'pdf.watermark')
    Object.assign(o, { mode: 'text', text: 'DRAFT', fontSize: 48, opacity: 0.3, angle: 45, position: 'center' })
  if (tool === 'pdf.pageNumbers')
    Object.assign(o, { format: '{n}', fontSize: 10, position: 'bottom-center', startAt: 1, margin: 28 })
  if (tool === 'pdf.split') o.mode = 'every'
  if (tool === 'video.compress') Object.assign(o, { crf: 23, preset: 'medium', resolutionHeight: 0 })
  if (tool === 'video.gif') Object.assign(o, { fps: 12, width: 480 })
  if (tool === 'video.trim' || tool === 'audio.trim')
    Object.assign(o, { start: 0, end: Math.round((f?.meta.duration ?? 0) * 100) / 100 })
  if (tool === 'video.extractAudio') o.target = 'mp3'
  if (tool === 'audio.bitrate') o.bitrate = 192
  if (tool === 'audio.convert') o.target = 'mp3'
  if (tool === 'video.convert') o.target = 'mp4'
  if (tool === 'video.resolution') Object.assign(o, { resolutionHeight: 1080 })
  if (tool === 'video.subtitles') o.mode = 'soft'
  return o
}

function blankJob(id: string, tool: ToolId, inputs: FileRef[], options: Options): Job {
  return {
    id,
    tool,
    inputs,
    options,
    stage: 'idle',
    progress: 0,
    save: { filename: null, dir: null }
  }
}

export const useStore = create<State>((set, get) => ({
  section: 'pdf',
  tool: 'pdf.compress',
  files: [],
  selected: null,
  batch: false,
  options: {},
  jobs: {},
  tab: 'original',
  settings: null,
  engines: null,
  logs: [],
  logOpen: false,
  toasts: [],
  appInfo: null,
  bannerDismissed: false,
  collision: null,
  collisionAll: null,
  confirm: null,
  confirmed: new Set<string>(),

  closeConfirm() {
    set({ confirm: null })
  },

  async init() {
    const [settings, engines, logs, appInfo] = await Promise.all([
      api.settings.get(),
      api.engines.get(),
      api.logs.get(),
      api.app.info()
    ])
    set({ settings, engines, logs, appInfo, bannerDismissed: settings.firstRunBannerDismissed })

    api.logs.onAppend((e) => set((s) => ({ logs: [...s.logs.slice(-1999), e] })))

    // "Open with Morphix", a second launch, or files passed on the command line.
    api.files.onOpenRequest((paths) => void get().addPaths(paths))
    void api.files.takePending().then((paths) => get().addPaths(paths))

    api.jobs.onProgress((e) => {
      set((s) => {
        const job = s.jobs[e.jobId]
        if (!job) return s
        // The user moved on (options changed, discarded): late events from the old run don't apply.
        if (job.stage === 'stale' || job.stage === 'idle') return s
        const next: Job = {
          ...job,
          stage: e.stage as Stage,
          progress: e.progress,
          error: e.error || undefined,
          result: e.result ?? job.result
        }
        return { jobs: { ...s.jobs, [e.jobId]: next } }
      })
      // A finished preview is what the user came to see.
      if (e.stage === 'ready') set({ tab: 'result' })
    })
  },

  setSection(section) {
    const first: Record<Section, ToolId> = {
      convert: 'convert',
      pdf: 'pdf.compress',
      image: 'image.resize',
      video: 'video.trim',
      audio: 'audio.convert',
      settings: 'convert'
    }
    set({ section })
    if (section !== 'settings') get().setTool(first[section])
  },

  setTool(tool) {
    if (tool === get().tool) return
    // Switching tools invalidates every pending result — nothing was written, so just drop them.
    for (const id of Object.keys(get().jobs)) void api.jobs.discard(id)
    for (const t of timers.values()) clearTimeout(t)
    timers.clear()
    set({ tool, jobs: {}, options: {}, tab: 'original' })
    seedJobs(set, get)
  },

  addFiles(incoming) {
    const existing = new Set(get().files.map((f) => f.path))
    const newFiles = incoming.filter((f) => !existing.has(f.path))
    if (!newFiles.length) return
    const wasEmpty = get().files.length === 0
    const files = [...get().files, ...newFiles]
    void api.files.allow(files.map((f) => f.path))

    let { section, tool } = get()
    if (wasEmpty) {
      const allPdfs = newFiles.every(f => f.kind === 'pdf')
      const allImages = newFiles.every(f => f.kind === 'image')
      const allVideos = newFiles.every(f => f.kind === 'video')
      const allAudio = newFiles.every(f => f.kind === 'audio')
      const currentAccepts = newFiles.every(f => toolAccepts(tool, f.kind))

      if (section === 'convert' || !currentAccepts) {
        if (allPdfs) {
          section = 'pdf'
          tool = 'pdf.compress'
        } else if (allImages) {
          section = 'image'
          tool = 'image.convert'
        } else if (allVideos) {
          section = 'video'
          tool = 'video.convert'
        } else if (allAudio) {
          section = 'audio'
          tool = 'audio.convert'
        } else {
          section = 'pdf'
          tool = 'convert'
        }
      }
    }

    set({ section, tool, files, selected: get().selected ?? files[0]?.id ?? null })
    seedJobs(set, get)
  },

  async addPaths(paths) {
    if (!paths.length) return
    const files = await api.files.probe(paths)
    get().addFiles(files)
    const missed = paths.length - files.length
    if (missed > 0) get().toast(`Couldn't read ${missed} item${missed > 1 ? 's' : ''} — see Logs`)
  },

  async openFiles() {
    const files = await api.files.open()
    if (files.length) get().addFiles(files)
  },

  removeFile(id) {
    const { files, selected } = get()
    const file = files.find((f) => f.id === id)
    if (!file) return
    const idx = files.indexOf(file)
    const next = files.filter((f) => f.id !== id)
    void api.jobs.discard(id)
    const jobs = { ...get().jobs }
    delete jobs[id]
    set({
      files: next,
      jobs,
      selected: selected === id ? (next[Math.min(idx, next.length - 1)]?.id ?? null) : selected
    })
    seedJobs(set, get)

    // 5s undo, exactly one toast per removal.
    get().toast(`Removed ${file.name}`, {
      label: 'Undo',
      run: () => {
        const files = [...get().files]
        files.splice(Math.min(idx, files.length), 0, file)
        set({ files })
        seedJobs(set, get)
      }
    })
  },

  reorderFiles(from, to) {
    const files = [...get().files]
    const [moved] = files.splice(from, 1)
    files.splice(to, 0, moved)
    set({ files })
    // Order is an input to merge/concat, so the pending result is stale.
    markStale(set, get, GROUP_ID)
    scheduleAuto(set, get, GROUP_ID)
  },

  select(selected) {
    set({ selected })
    const job = selected ? get().jobs[selected] : undefined
    set({ tab: job?.stage === 'ready' ? 'result' : 'original' })
  },

  setBatch(batch) {
    set({ batch })
  },

  setTab(tab) {
    set({ tab })
  },

  optionsOf(jobId) {
    return get().options[jobId] ?? {}
  },

  setOptions(jobId, patch) {
    const { batch, tool } = get()
    const ids = batch && !GROUP_TOOLS.has(tool) ? get().jobIds() : [jobId]
    const options = { ...get().options }
    for (const id of ids) options[id] = { ...(options[id] ?? {}), ...patch }
    set({ options })

    for (const id of ids) {
      // Stage 3 invariant: a stale result must never be shown as current.
      markStale(set, get, id)
      scheduleAuto(set, get, id)
    }
  },

  jobIds() {
    const { tool, files } = get()
    if (!files.length) return []
    return GROUP_TOOLS.has(tool) ? [GROUP_ID] : files.map((f) => f.id)
  },

  jobFor(jobId) {
    return get().jobs[jobId]
  },

  activeJobId() {
    const { tool, selected } = get()
    if (!get().files.length) return null
    return GROUP_TOOLS.has(tool) ? GROUP_ID : selected
  },

  async preview(jobId) {
    const id = jobId ?? get().activeJobId()
    if (!id) return
    const job = get().jobs[id]
    if (!job || !job.inputs.length) return
    // Never hand a file to an engine that cannot read it.
    if (job.inputs.some((f) => !toolAccepts(job.tool, f.kind))) return

    // A full encode of a huge video costs real time — ask first.
    const opts = get().optionsOf(id)
    const huge = job.inputs.find((f) => f.kind === 'video' && f.size > 2 * 1024 ** 3)
    if (huge && !opts.sampleOnly && !get().confirmed.has(id)) {
      set({
        confirm: {
          title: 'Large video',
          body: `${huge.name} is ${formatBytes(huge.size)}. A full encode can take a long time. Render a 10-second sample first to check the settings, or continue.`,
          confirmLabel: 'Encode anyway',
          onConfirm: () => {
            set((s) => ({ confirmed: new Set(s.confirmed).add(id) }))
            void get().preview(id)
          }
        }
      })
      return
    }

    clearTimer(id)

    const running: Job = { ...job, options: get().optionsOf(id), stage: 'running', progress: 0, error: undefined }
    set((s) => ({ jobs: { ...s.jobs, [id]: running } }))
    const run = (runSeq.get(id) ?? 0) + 1
    runSeq.set(id, run)
    // Only the newest run of a job may write its outcome; a superseded one is silently dropped.
    const current = (): boolean => runSeq.get(id) === run && !!get().jobs[id] && get().jobs[id].stage !== 'stale'

    try {
      const result: JobResult = await api.jobs.run(running)
      if (!current()) return
      set((s) => ({
        jobs: { ...s.jobs, [id]: { ...s.jobs[id], stage: 'ready', progress: 1, result, error: undefined } }
      }))
    } catch (e: any) {
      if (!current()) return
      const msg = String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
      set((s) => ({
        jobs: { ...s.jobs, [id]: { ...s.jobs[id], stage: 'failed', progress: 0, error: msg } }
      }))
    }
  },

  async previewAll() {
    await Promise.all(get().jobIds().map((id) => get().preview(id)))
  },

  setSaveSpec(jobId, patch) {
    set((s) => ({ jobs: { ...s.jobs, [jobId]: { ...s.jobs[jobId], save: { ...s.jobs[jobId].save, ...patch } } } }))
  },

  async save(jobId) {
    const job = get().jobs[jobId]
    if (!job?.result) return

    const filenames = job.result.artifacts.map((a, i) => (i === 0 && job.save.filename ? job.save.filename : a.filename))
    const outcome = await api.jobs.save({
      jobId,
      filenames,
      dir: job.save.dir,
      resolution: get().collisionAll ?? undefined
    })

    if (outcome.ok) {
      if (!outcome.paths.length) return // the user chose Skip
      const first = outcome.paths[0]
      get().toast(outcome.paths.length === 1 ? `Saved ${fileName(first)}` : `Saved ${outcome.paths.length} files`, {
        label: 'Show',
        run: () => void api.files.reveal(first)
      })
      return
    }

    if ('collision' in outcome) {
      // Stage 4 pauses here until the user answers; the temp result stays alive.
      set({ collision: { jobId, ...outcome.collision } })
      return
    }
    get().toast(outcome.error)
  },

  async resolveCollision(choice, applyToAll) {
    const c = get().collision
    if (!c) return
    set({ collision: null, collisionAll: applyToAll ? choice : null })

    const job = get().jobs[c.jobId]
    const filenames = job.result?.artifacts.map((a, i) => (i === 0 && job.save.filename ? job.save.filename : a.filename))
    const outcome = await api.jobs.save({ jobId: c.jobId, filenames, dir: job.save.dir, resolution: choice })

    if (outcome.ok && outcome.paths.length) {
      get().toast(`Saved ${fileName(outcome.paths[0])}`, {
        label: 'Show',
        run: () => void api.files.reveal(outcome.paths[0])
      })
    } else if (!outcome.ok && 'error' in outcome) {
      get().toast(outcome.error)
    }
  },

  async saveAll() {
    // Files whose preview failed are excluded from Save All — and the user is told how many.
    const ids = get().jobIds()
    const ready = ids.filter((id) => get().jobs[id]?.stage === 'ready')
    const skipped = ids.length - ready.length
    set({ collisionAll: null })
    for (const id of ready) await get().save(id)
    if (skipped > 0) get().toast(`${skipped} file${skipped > 1 ? 's' : ''} skipped — no valid preview`)
    set({ collisionAll: null })
  },

  async discard(jobId) {
    await api.jobs.discard(jobId)
    set((s) => ({
      jobs: {
        ...s.jobs,
        [jobId]: { ...s.jobs[jobId], stage: 'idle', progress: 0, result: undefined, error: undefined }
      },
      tab: 'original'
    }))
  },

  cancel(jobId) {
    void api.jobs.cancel(jobId)
  },

  async retry(jobId) {
    await get().preview(jobId)
  },

  async setSettings(patch) {
    const settings = await api.settings.set(patch)
    set({ settings })
    if (patch.filenamePattern) {
      const options = { ...get().options }
      for (const id of Object.keys(options)) options[id] = { ...options[id], pattern: patch.filenamePattern }
      set({ options })
    }
  },

  async locateLibreOffice() {
    const engines = await api.engines.locate('libreoffice')
    set({ engines })
  },

  toggleLogs() {
    set({ logOpen: !get().logOpen })
  },

  clearLogs() {
    void api.logs.clear()
    set({ logs: [] })
  },

  toast(msg, action) {
    const id = crypto.randomUUID()
    set((s) => ({ toasts: [...s.toasts, { id, msg, action }] }))
    setTimeout(() => get().dropToast(id), 5000)
  },

  dropToast(id) {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))
  },

  selectAllPages() {
    const id = get().activeJobId()
    const file = get().files.find((f) => f.id === get().selected) ?? get().files[0]
    if (!id || !file?.meta.pages) return
    get().setOptions(id, { pages: Array.from({ length: file.meta.pages }, (_, i) => i + 1) })
  },

  dismissBanner() {
    set({ bannerDismissed: true })
    void get().setSettings({ firstRunBannerDismissed: true })
  }
}))

const runSeq = new Map<string, number>()

/** Last path segment, any OS separator (shared `basename` strips the extension instead). */
const fileName = (p: string): string => p.split(/[\\/]/).pop() ?? p

/** Create/refresh the Job objects for the current tool + file set. */
function seedJobs(set: any, get: () => State): void {
  const { tool, files, jobs, options, settings } = get()
  const nextJobs: Record<string, Job> = {}
  const nextOptions: Record<string, Options> = {}

  if (!files.length) {
    set({ jobs: {}, options: {} })
    return
  }

  if (GROUP_TOOLS.has(tool)) {
    const o = options[GROUP_ID] ?? defaultOptions(tool, files, settings)
    nextOptions[GROUP_ID] = o
    nextJobs[GROUP_ID] = { ...(jobs[GROUP_ID] ?? blankJob(GROUP_ID, tool, files, o)), inputs: files, options: o }
    // Inputs changed → any existing result is stale.
    if (nextJobs[GROUP_ID].stage === 'ready') nextJobs[GROUP_ID] = { ...nextJobs[GROUP_ID], stage: 'stale' }
  } else {
    for (const f of files) {
      const o = options[f.id] ?? defaultOptions(tool, [f], settings)
      nextOptions[f.id] = o
      nextJobs[f.id] = jobs[f.id] ?? blankJob(f.id, tool, [f], o)
      nextJobs[f.id] = { ...nextJobs[f.id], inputs: [f], options: o }
    }
  }

  set({ jobs: nextJobs, options: nextOptions })

  // Cheap tools show their result immediately — no button to press.
  for (const id of Object.keys(nextJobs)) scheduleAuto(set, get, id)
}

function markStale(set: any, get: () => State, jobId: string): void {
  const job = get().jobs[jobId]
  if (!job) return
  if (job.stage === 'ready' || job.stage === 'running') {
    if (job.stage === 'running') api.jobs.cancel(jobId)
    set((s: State) => ({ jobs: { ...s.jobs, [jobId]: { ...s.jobs[jobId], stage: 'stale', progress: 0 } } }))
  }
}

function clearTimer(jobId: string): void {
  const t = timers.get(jobId)
  if (t) {
    clearTimeout(t)
    timers.delete(jobId)
  }
}

/** Debounced auto-preview for the cheap tools. */
function scheduleAuto(set: any, get: () => State, jobId: string): void {
  const { tool } = get()
  if (!AUTO_TOOLS.has(tool)) return
  const job = get().jobs[jobId]
  if (!job?.inputs.length) return
  clearTimer(jobId)
  timers.set(
    jobId,
    setTimeout(() => {
      timers.delete(jobId)
      void get().preview(jobId)
    }, debounceFor(tool))
  )
}

/** Live example under the filename-pattern field in Settings. */
export function patternExample(pattern: string): string {
  return renderPattern(pattern, { name: 'report', ext: 'pdf', tool: 'compressed' })
}

/**
 * Zustand compares snapshots by identity, so a selector must never mint a fresh
 * array/object per call — that re-renders forever. These are the stable accessors.
 */
export const NO_OPTIONS: Options = Object.freeze({}) as Options

export const useOptions = (jobId: string): Options => useStore((s) => s.options[jobId] ?? NO_OPTIONS)

export const useJobIds = (): string[] =>
  useStore(
    useShallow((s) => {
      if (!s.files.length) return []
      return GROUP_TOOLS.has(s.tool) ? [GROUP_ID] : s.files.map((f) => f.id)
    })
  )

export const useJobList = (): Job[] => useStore(useShallow((s) => Object.values(s.jobs)))

/** null when the active tool can handle this file; otherwise why it can't. */
export const useIncompatible = (file: FileRef): string | null =>
  useStore((s) => (toolAccepts(s.tool, file.kind) ? null : whyRejected(s.tool, file.kind)))
