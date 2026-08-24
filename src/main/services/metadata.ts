import { execFile } from 'child_process'
import { promisify } from 'util'
import { statSync } from 'fs'
import { readFile } from 'fs/promises'
import { basename, extname } from 'path'
import { PDFDocument } from 'pdf-lib'
import type { FileCategory, FileInfo, FileMeta } from '@shared/types'
import { categoryForExt, mimeForExt } from '@shared/formats'
import { getFfprobePath } from './detect'
import { imageDimensions } from './image'

const pexec = promisify(execFile)
let idSeq = 0

function newId(): string {
  return `f_${Date.now().toString(36)}_${(idSeq++).toString(36)}`
}

async function probeMedia(path: string): Promise<FileMeta> {
  const ffprobe = getFfprobePath()
  if (!ffprobe) return {}
  try {
    const { stdout } = await pexec(
      ffprobe,
      ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', path],
      { timeout: 15000, maxBuffer: 1024 * 1024 * 16 }
    )
    const data = JSON.parse(stdout)
    const streams: any[] = data.streams ?? []
    const v = streams.find((s) => s.codec_type === 'video')
    const a = streams.find((s) => s.codec_type === 'audio')
    const meta: FileMeta = {}
    if (data.format?.duration) meta.duration = parseFloat(data.format.duration)
    if (data.format?.bit_rate) meta.bitrate = parseInt(data.format.bit_rate, 10)
    if (v) {
      meta.width = v.width
      meta.height = v.height
      meta.codec = v.codec_name
      if (v.avg_frame_rate && v.avg_frame_rate !== '0/0') {
        const [n, d] = v.avg_frame_rate.split('/').map(Number)
        if (d) meta.fps = Math.round((n / d) * 100) / 100
      }
    }
    if (a) {
      meta.audioCodec = a.codec_name
      if (a.sample_rate) meta.sampleRate = parseInt(a.sample_rate, 10)
      if (a.channels) meta.channels = a.channels
      if (!v && a.bit_rate) meta.bitrate = parseInt(a.bit_rate, 10)
    }
    return meta
  } catch {
    return {}
  }
}

async function probeImage(path: string): Promise<FileMeta> {
  const d = await imageDimensions(path)
  return d ? { width: d.width, height: d.height, codec: d.format } : {}
}

async function probePdf(path: string): Promise<FileMeta> {
  try {
    const bytes = await readFile(path)
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })
    return { pageCount: doc.getPageCount(), title: doc.getTitle() ?? undefined }
  } catch {
    return {}
  }
}

export async function getMeta(path: string, category?: FileCategory): Promise<FileMeta> {
  const cat = category ?? categoryForExt(extname(path).slice(1))
  if (cat === 'image') return probeImage(path)
  if (cat === 'video' || cat === 'audio') return probeMedia(path)
  if (cat === 'pdf') return probePdf(path)
  return {}
}

export async function getFileInfo(path: string): Promise<FileInfo> {
  const name = basename(path)
  const ext = extname(path).slice(1).toLowerCase()
  const category = categoryForExt(ext)
  let size = 0
  let lastModified = Date.now()
  let created = Date.now()
  try {
    const st = statSync(path)
    size = st.size
    lastModified = st.mtimeMs
    created = st.birthtimeMs || st.ctimeMs
  } catch {
    /* file may not be stat-able */
  }

  const info: FileInfo = {
    id: newId(),
    path,
    name,
    ext,
    size,
    mime: mimeForExt(ext),
    category,
    lastModified,
    created
  }

  // Deep probe + early corruption detection for known media/pdf/image types
  try {
    const meta = await getMeta(path, category)
    info.meta = meta
    const probed = Object.keys(meta).length > 0
    if (!probed && (category === 'image' || category === 'video' || category === 'audio' || category === 'pdf')) {
      info.corrupt = true
      info.warning = 'File could not be read — it may be corrupted or unsupported.'
    }
  } catch {
    /* ignore */
  }

  if (size > 2 * 1024 * 1024 * 1024 && category === 'video') {
    info.warning = 'Very large file (>2GB). Conversion may be slow.'
  }

  return info
}

export async function getFileInfoBatch(paths: string[]): Promise<FileInfo[]> {
  return Promise.all(paths.map((p) => getFileInfo(p)))
}
