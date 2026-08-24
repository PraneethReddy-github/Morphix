import fsp from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import type { FileRef } from '@shared/types'
import { kindOf, mimeOf } from '@shared/formats'
import * as image from './image'
import * as pdf from './pdf'
import * as media from './media'
import * as docs from './docs'

/**
 * Probe on add, so a corrupt file is flagged before the user wastes time configuring it.
 * Per-kind probes never throw — an empty FileMeta means "couldn't read it".
 */
export async function probeFile(file: string): Promise<FileRef> {
  const st = await fsp.stat(file)
  const name = path.basename(file)
  const ext = path.extname(file).slice(1).toLowerCase()
  const kind = kindOf(ext)

  const ref: FileRef = {
    id: crypto.randomUUID(),
    path: file,
    name,
    ext,
    size: st.size,
    mtime: st.mtimeMs,
    kind,
    meta: { format: ext.toUpperCase(), mime: mimeOf(ext), modified: st.mtimeMs, created: st.birthtimeMs || undefined }
  }

  let meta = {}
  switch (kind) {
    case 'image':
      meta = await image.probe(file)
      if (!(meta as any).width) ref.warning = 'Could not decode this image — it may be corrupt'
      break
    case 'pdf':
      meta = await pdf.probe(file)
      if (!(meta as any).pages) ref.warning = 'Could not read this PDF — it may be corrupt or encrypted'
      break
    case 'video':
    case 'audio':
      meta = await media.probe(file)
      if (!(meta as any).duration) ref.warning = 'Could not read this media file — it may be corrupt'
      break
    default:
      meta = await docs.probe(file)
  }

  ref.meta = { ...ref.meta, ...meta }
  if (st.size === 0) ref.warning = 'File is empty'
  return ref
}
