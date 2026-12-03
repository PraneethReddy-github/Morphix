import type { Kind, ToolId } from './types'

export const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'webp', 'avif', 'tiff', 'tif', 'bmp', 'gif', 'svg', 'ico']
export const VIDEO_EXTS = ['mp4', 'mkv', 'avi', 'mov', 'webm', 'm4v', 'wmv', 'flv', 'mpeg', 'mpg']
export const AUDIO_EXTS = ['mp3', 'wav', 'flac', 'aac', 'ogg', 'opus', 'm4a', 'wma']
export const DOC_EXTS = ['docx', 'doc', 'odt', 'rtf']
export const SHEET_EXTS = ['xlsx', 'xls', 'ods', 'csv']
export const SLIDE_EXTS = ['pptx', 'ppt', 'odp']
export const TEXT_EXTS = ['txt', 'md', 'log', 'json', 'xml', 'html', 'htm']

export function kindOf(ext: string): Kind {
  const e = ext.toLowerCase().replace(/^\./, '')
  if (e === 'pdf') return 'pdf'
  if (IMAGE_EXTS.includes(e)) return 'image'
  if (VIDEO_EXTS.includes(e)) return 'video'
  if (AUDIO_EXTS.includes(e)) return 'audio'
  if (DOC_EXTS.includes(e)) return 'document'
  if (SHEET_EXTS.includes(e)) return 'sheet'
  if (SLIDE_EXTS.includes(e)) return 'slides'
  if (TEXT_EXTS.includes(e)) return 'text'
  return 'unknown'
}

/** "Convert to" targets, keyed by source extension. Mirrors the spec's matrix. */
export const CONVERT_TARGETS: Record<string, string[]> = {
  pdf: ['docx', 'odt', 'txt', 'png', 'jpg'],

  docx: ['pdf', 'txt', 'rtf', 'html', 'odt'],
  doc: ['pdf', 'txt', 'rtf', 'html', 'docx', 'odt'],
  odt: ['pdf', 'txt', 'rtf', 'html', 'docx'],
  rtf: ['pdf', 'txt', 'html', 'docx', 'odt'],

  pptx: ['pdf', 'png', 'odp'],
  ppt: ['pdf', 'png', 'pptx', 'odp'],
  odp: ['pdf', 'png', 'pptx'],

  xlsx: ['pdf', 'csv', 'ods', 'html'],
  xls: ['pdf', 'csv', 'xlsx', 'ods', 'html'],
  ods: ['pdf', 'csv', 'xlsx', 'html'],
  csv: ['pdf', 'xlsx', 'ods', 'html'],

  mp4: ['mp4', 'mkv', 'mov', 'webm', 'gif', 'mp3', 'wav', 'aac', 'flac'],
  mkv: ['mp4', 'mkv', 'mov', 'webm', 'gif', 'mp3', 'wav', 'aac', 'flac'],
  avi: ['mp4', 'mkv', 'mov', 'webm', 'gif', 'mp3', 'wav', 'aac', 'flac'],
  mov: ['mp4', 'mkv', 'mov', 'webm', 'gif', 'mp3', 'wav', 'aac', 'flac'],
  webm: ['mp4', 'mkv', 'mov', 'webm', 'gif', 'mp3', 'wav', 'aac', 'flac'],
  m4v: ['mp4', 'mkv', 'mov', 'webm', 'gif', 'mp3', 'wav', 'aac', 'flac'],
  wmv: ['mp4', 'mkv', 'mov', 'webm', 'gif', 'mp3', 'wav', 'aac', 'flac'],
  flv: ['mp4', 'mkv', 'mov', 'webm', 'gif', 'mp3', 'wav', 'aac', 'flac'],
  mpeg: ['mp4', 'mkv', 'mov', 'webm', 'gif', 'mp3', 'wav', 'aac', 'flac'],
  mpg: ['mp4', 'mkv', 'mov', 'webm', 'gif', 'mp3', 'wav', 'aac', 'flac'],

  mp3: ['mp3', 'wav', 'flac', 'aac', 'ogg', 'opus'],
  wav: ['mp3', 'wav', 'flac', 'aac', 'ogg', 'opus'],
  flac: ['mp3', 'wav', 'flac', 'aac', 'ogg', 'opus'],
  aac: ['mp3', 'wav', 'flac', 'aac', 'ogg', 'opus'],
  ogg: ['mp3', 'wav', 'flac', 'aac', 'ogg', 'opus'],
  opus: ['mp3', 'wav', 'flac', 'aac', 'ogg', 'opus'],
  m4a: ['mp3', 'wav', 'flac', 'aac', 'ogg', 'opus'],
  wma: ['mp3', 'wav', 'flac', 'aac', 'ogg', 'opus'],

  png: ['png', 'jpg', 'webp', 'avif', 'tiff', 'bmp', 'ico', 'gif'],
  jpg: ['png', 'jpg', 'webp', 'avif', 'tiff', 'bmp', 'ico', 'gif'],
  jpeg: ['png', 'jpg', 'webp', 'avif', 'tiff', 'bmp', 'ico', 'gif'],
  webp: ['png', 'jpg', 'webp', 'avif', 'tiff', 'bmp', 'ico', 'gif'],
  avif: ['png', 'jpg', 'webp', 'avif', 'tiff', 'bmp', 'ico', 'gif'],
  tiff: ['png', 'jpg', 'webp', 'avif', 'tiff', 'bmp', 'ico', 'gif'],
  tif: ['png', 'jpg', 'webp', 'avif', 'tiff', 'bmp', 'ico', 'gif'],
  bmp: ['png', 'jpg', 'webp', 'avif', 'tiff', 'bmp', 'ico', 'gif'],
  gif: ['png', 'jpg', 'webp', 'avif', 'tiff', 'bmp', 'ico'],
  ico: ['png', 'jpg', 'webp', 'avif', 'tiff', 'bmp', 'gif'],
  svg: ['png', 'jpg', 'webp', 'avif', 'tiff', 'bmp', 'ico'],

  txt: ['pdf', 'html', 'docx', 'odt', 'rtf'],
  md: ['pdf', 'html', 'docx', 'odt', 'txt'],
  html: ['pdf', 'txt', 'docx', 'odt'],
  htm: ['pdf', 'txt', 'docx', 'odt']
}

export function targetsFor(ext: string): string[] {
  return CONVERT_TARGETS[ext.toLowerCase()] ?? []
}

/** Which engine a source→target conversion needs (used for the "engine missing" greying). */
export function engineFor(srcExt: string, target: string): 'image' | 'pdf' | 'ffmpeg' | 'libreoffice' {
  const k = kindOf(srcExt)
  const tk = kindOf(target)
  if (k === 'image' && tk === 'image') return 'image'
  if (k === 'pdf' && (tk === 'image' || target === 'txt')) return 'pdf'
  if (k === 'image' && tk === 'pdf') return 'pdf'
  if (k === 'video' || k === 'audio') return 'ffmpeg'
  return 'libreoffice'
}

export const VIDEO_CODEC_FOR: Record<string, string[]> = {
  mp4: ['-c:v', 'libx264', '-c:a', 'aac'],
  mkv: ['-c:v', 'libx264', '-c:a', 'aac'],
  mov: ['-c:v', 'libx264', '-c:a', 'aac'],
  webm: ['-c:v', 'libvpx-vp9', '-c:a', 'libopus']
}

export const AUDIO_CODEC_FOR: Record<string, string[]> = {
  mp3: ['-c:a', 'libmp3lame'],
  wav: ['-c:a', 'pcm_s16le'],
  flac: ['-c:a', 'flac'],
  aac: ['-c:a', 'aac'],
  m4a: ['-c:a', 'aac'],
  ogg: ['-c:a', 'libvorbis'],
  opus: ['-c:a', 'libopus']
}

export const RESOLUTION_PRESETS = [
  { label: 'Original', height: 0 },
  { label: '2160p', height: 2160 },
  { label: '1080p', height: 1080 },
  { label: '720p', height: 720 },
  { label: '480p', height: 480 }
]

export const CRF_PRESETS = [
  { label: 'Low', crf: 28 },
  { label: 'Medium', crf: 23 },
  { label: 'High', crf: 18 }
]

/**
 * What a tool can actually chew on. Files can be dropped anywhere in the window, so an
 * incompatible one gets flagged instead of being fed to an engine that will choke on it.
 */
export function toolAccepts(tool: ToolId, kind: Kind): boolean {
  if (tool === 'convert') return kind !== 'unknown'
  if (tool === 'pdf.fromImages') return kind === 'image'
  if (tool.startsWith('pdf.')) return kind === 'pdf'
  if (tool.startsWith('image.')) return kind === 'image'
  if (tool === 'video.extractAudio') return kind === 'video'
  if (tool.startsWith('video.')) return kind === 'video'
  if (tool.startsWith('audio.')) return kind === 'audio'
  return true
}

export function whyRejected(tool: ToolId, kind: Kind): string {
  const want =
    tool === 'pdf.fromImages' || tool.startsWith('image.')
      ? 'an image'
      : tool.startsWith('pdf.')
        ? 'a PDF'
        : tool.startsWith('video.')
          ? 'a video'
          : tool.startsWith('audio.')
            ? 'an audio file'
            : 'a supported file'
  return `This tool needs ${want} — got ${kind === 'unknown' ? 'an unsupported type' : `${kind}`}`
}

export function mimeOf(ext: string): string {
  const e = ext.toLowerCase()
  const map: Record<string, string> = {
    pdf: 'application/pdf',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    avif: 'image/avif',
    tiff: 'image/tiff',
    tif: 'image/tiff',
    bmp: 'image/bmp',
    gif: 'image/gif',
    svg: 'image/svg+xml',
    ico: 'image/x-icon',
    mp4: 'video/mp4',
    mkv: 'video/x-matroska',
    webm: 'video/webm',
    mov: 'video/quicktime',
    avi: 'video/x-msvideo',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    flac: 'audio/flac',
    aac: 'audio/aac',
    ogg: 'audio/ogg',
    opus: 'audio/opus',
    m4a: 'audio/mp4',
    txt: 'text/plain',
    csv: 'text/csv',
    html: 'text/html',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  }
  return map[e] ?? 'application/octet-stream'
}
