/** Shared vocabulary between main, preload and renderer. */

export type Kind = 'pdf' | 'image' | 'video' | 'audio' | 'document' | 'sheet' | 'slides' | 'text' | 'unknown'

/** A file the user added. Probed once on add. */
export interface FileRef {
  id: string
  path: string
  name: string // basename with extension
  ext: string // lowercase, no dot
  size: number
  mtime: number
  kind: Kind
  meta: FileMeta
  /** Set when the probe found the file unreadable/corrupt. */
  warning?: string
}

/** Everything the metadata block can show. All optional — populated per kind. */
export interface FileMeta {
  format?: string
  mime?: string
  width?: number
  height?: number
  duration?: number // seconds
  pages?: number
  vcodec?: string
  acodec?: string
  bitrate?: number
  fps?: number
  sampleRate?: number
  channels?: number
  hasAlpha?: boolean
  encrypted?: boolean
  title?: string
  author?: string
  created?: number
  modified?: number
}

/** Every operation the router can dispatch. */
export type ToolId =
  | 'convert'
  | 'pdf.merge'
  | 'pdf.split'
  | 'pdf.removePages'
  | 'pdf.extractPages'
  | 'pdf.rotate'
  | 'pdf.reorder'
  | 'pdf.compress'
  | 'pdf.watermark'
  | 'pdf.pageNumbers'
  | 'pdf.protect'
  | 'pdf.unlock'
  | 'pdf.toImages'
  | 'pdf.fromImages'
  | 'pdf.edit'
  | 'image.resize'
  | 'image.crop'
  | 'image.compress'
  | 'image.convert'
  | 'image.rotate'
  | 'image.ico'
  | 'video.trim'
  | 'video.compress'
  | 'video.convert'
  | 'video.extractAudio'
  | 'video.resolution'
  | 'video.subtitles'
  | 'video.gif'
  | 'audio.convert'
  | 'audio.trim'
  | 'audio.merge'
  | 'audio.bitrate'
  | 'audio.normalize'

/**
 * One overlay in the PDF editor. Geometry is in fractions of the page AS DISPLAYED
 * (rotation applied), origin top-left — independent of render size.
 */
export type EditKind = 'text' | 'image' | 'whiteout' | 'blur' | 'redact'
export interface EditItem {
  id: string
  page: number // 1-based
  kind: EditKind
  x: number
  y: number
  w: number
  h: number
  text?: string
  /** Font size as a fraction of the displayed page height. */
  size?: number
  color?: string // #rrggbb
  font?: 'sans' | 'serif' | 'mono'
  bold?: boolean
  /** PNG/JPEG data URL for images and signatures. */
  src?: string
}

/** A run of existing text on a page, same coordinate space as EditItem. */
export interface TextRun {
  str: string
  x: number
  y: number
  w: number
  h: number
}

/** Free-form per tool; validated in the router. */
export type Options = Record<string, any>

export type Stage =
  | 'idle' // added, nothing configured yet
  | 'queued' // waiting for a worker slot
  | 'running' // preview render in flight
  | 'ready' // preview exists in temp, awaiting Save
  | 'stale' // options changed since the preview
  | 'saving'
  | 'saved'
  | 'failed'

/** One output artifact of a job (split/toImages produce several). */
export interface Artifact {
  /** Absolute path inside the temp workspace. */
  tempPath: string
  /** Filename proposed by the naming rules; user-editable in the save bar. */
  filename: string
  /** Relative subfolder under the destination, e.g. "report" for PDF→images. */
  subdir?: string
  size: number
  meta: FileMeta
  /** Where it ended up after Save. */
  savedPath?: string
}

/** Everything the preview pane needs to describe the result. */
export interface JobResult {
  artifacts: Artifact[]
  /** One-line factual diff, e.g. "12 pages → 9 pages · 2.4 MB → 1.9 MB". */
  diff: string
  /** True when sizes in the diff are estimates (video before a full encode). */
  estimated?: boolean
  /** Set by video "render preview": a 10s sample instead of the real output. */
  sample?: boolean
  /** Extra notes shown under the diff strip, e.g. honest compression labelling. */
  note?: string
  elapsedMs: number
}

export interface Job {
  id: string
  tool: ToolId
  inputs: FileRef[]
  options: Options
  stage: Stage
  progress: number // 0..1
  result?: JobResult
  error?: string
  startedAt?: number
  /** Save-bar state (per job). */
  save: SaveSpec
}

export interface SaveSpec {
  /** User-edited filename; null = follow the pattern. */
  filename: string | null
  /** User-picked destination; null = resolve from settings. */
  dir: string | null
}

export type Overwrite = 'rename' | 'ask' | 'overwrite'
export type ThemeSetting = 'dark' | 'light' | 'system'

export interface Settings {
  outputDir: string
  sameFolderAsInput: boolean
  filenamePattern: string
  overwrite: Overwrite
  concurrency: number
  minimizeToTray: boolean
  notifyOnComplete: boolean
  theme: ThemeSetting
  sidebarVisible: boolean
  previewVisible: boolean
  previewWidth: number
  libreOfficePath: string | null
  logDrawerHeight: number
  firstRunBannerDismissed: boolean
  /** Last window geometry, restored on launch. */
  window?: { x?: number; y?: number; width: number; height: number; maximized: boolean }
}

export interface EngineStatus {
  ffmpeg: { found: boolean; path?: string; version?: string }
  ffprobe: { found: boolean; path?: string }
  libreoffice: { found: boolean; path?: string; version?: string }
  ghostscript: { found: boolean; path?: string; version?: string }
  qpdf: { found: boolean; path?: string }
}

export interface LogEntry {
  t: number
  level: 'info' | 'warn' | 'error'
  jobId?: string
  msg: string
}

/** Progress pushed from main → renderer while a job runs. */
export interface ProgressEvent {
  jobId: string
  stage: Stage
  progress: number
  error?: string
  result?: JobResult
}

/** A rendered PDF page, sent over IPC as a data URL. */
export interface RenderedPage {
  page: number
  dataUrl: string
  width: number
  height: number
}

export interface CollisionAsk {
  filename: string
  dir: string
}

export interface SaveRequest {
  jobId: string
  /** Per-artifact overrides, indexed like job.result.artifacts. */
  filenames?: (string | null)[]
  dir?: string | null
  /** Answer to a previous collision prompt. */
  resolution?: 'replace' | 'keepBoth' | 'skip'
  applyToAll?: boolean
}

export type SaveOutcome =
  | { ok: true; paths: string[] }
  | { ok: false; collision: CollisionAsk }
  | { ok: false; error: string; code?: string; keepTemp?: boolean }
