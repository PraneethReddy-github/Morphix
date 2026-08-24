import { useEffect, useState } from 'react'
import { FolderOpen, FileQuestion, Eye } from 'lucide-react'
import type { FileInfo, FileMeta } from '@shared/types'
import { useStore } from '../store/useStore'
import { categoryIcon, categoryTint } from '../lib/icons'
import { formatLabel, NATIVE_AUDIO, NATIVE_VIDEO } from '@shared/formats'
import { humanSize, humanDuration, humanBitrate, humanDate } from '../lib/format'
import { PdfPreview } from './preview/PdfPreview'
import { ImagePreview } from './preview/ImagePreview'
import { AudioPreview } from './preview/AudioPreview'
import { Spinner } from './ui'

function MetaRow({ label, value }: { label: string; value?: string | number }): JSX.Element | null {
  if (value === undefined || value === null || value === '') return null
  return (
    <div className="flex items-start justify-between gap-3 py-1.5">
      <span className="shrink-0 text-[11px] text-muted">{label}</span>
      <span className="mono text-right text-[11px] text-primary break-all">{value}</span>
    </div>
  )
}

function TextPreview({ url }: { url: string }): JSX.Element {
  const [text, setText] = useState('Loading…')
  useEffect(() => {
    let alive = true
    fetch(url)
      .then((r) => r.text())
      .then((t) => alive && setText(t.slice(0, 20000)))
      .catch(() => alive && setText('Unable to load text preview.'))
    return () => {
      alive = false
    }
  }, [url])
  return (
    <pre className="mono h-full w-full overflow-auto rounded-lg border border-border bg-base p-3 text-[11px] leading-relaxed text-primary whitespace-pre-wrap">
      {text}
    </pre>
  )
}

function DocHtmlPreview({ file }: { file: FileInfo }): JSX.Element {
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable'>('loading')
  const [htmlUrl, setHtmlUrl] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    setState('loading')
    window.morphix
      .docPreviewHtml(file.path)
      .then((p) => {
        if (!alive) return
        if (p) {
          setHtmlUrl(window.morphix.fileUrl(p))
          setState('ready')
        } else setState('unavailable')
      })
      .catch(() => alive && setState('unavailable'))
    return () => {
      alive = false
    }
  }, [file.path])

  if (state === 'loading') {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-muted">
        <Spinner size={20} />
        <p className="text-[12px]">Rendering document preview…</p>
      </div>
    )
  }
  if (state === 'ready' && htmlUrl) {
    return <iframe title="doc-preview" src={htmlUrl} sandbox="" className="h-full w-full rounded-lg border border-border bg-white" />
  }
  return <BinaryFallback file={file} note="Install LibreOffice to preview documents inline." />
}

function BinaryFallback({ file, note }: { file: FileInfo; note?: string }): JSX.Element {
  const Icon = categoryIcon(file.category)
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
      <span
        className="flex h-16 w-16 items-center justify-center rounded-2xl border border-border"
        style={{ color: categoryTint(file.category), background: 'var(--bg-card)' }}
      >
        <Icon size={30} />
      </span>
      <p className="text-[12px] text-muted">{note ?? 'No inline preview for this type.'}</p>
      <button onClick={() => window.morphix.openPath(file.path)} className="btn-ghost px-3 py-1.5 text-[12px]">
        <Eye size={13} /> Open in default app
      </button>
    </div>
  )
}

function PreviewBody({ file }: { file: FileInfo }): JSX.Element {
  const url = window.morphix.fileUrl(file.path)
  const ext = file.ext

  if (file.category === 'pdf') return <PdfPreview url={url} />
  if (file.category === 'image') return <ImagePreview url={url} />
  if (file.category === 'video' && NATIVE_VIDEO.has(ext)) {
    return (
      <video src={url} controls className="max-h-full w-full rounded-lg border border-border bg-black" />
    )
  }
  if (file.category === 'audio' && (NATIVE_AUDIO.has(ext) || true)) return <AudioPreview url={url} />
  if (ext === 'txt' || ext === 'md' || ext === 'csv' || ext === 'tsv') return <TextPreview url={url} />
  if (ext === 'html' || ext === 'htm') {
    return <iframe title="preview" src={url} sandbox="" className="h-full w-full rounded-lg border border-border bg-white" />
  }
  // Word-processing documents: render to HTML via LibreOffice
  if (['doc', 'docx', 'odt', 'rtf'].includes(ext)) return <DocHtmlPreview file={file} />

  // Unknown / other office binary fallback
  return <BinaryFallback file={file} />
}

export function PreviewPane(): JSX.Element {
  const previewFile = useStore((s) => s.previewFile)
  const selectedId = useStore((s) => s.selectedId)
  const files = useStore((s) => s.files)
  const file = previewFile ?? files.find((f) => f.id === selectedId) ?? null

  const [meta, setMeta] = useState<FileMeta | undefined>(file?.meta)
  useEffect(() => {
    setMeta(file?.meta)
    if (file && !file.meta) {
      window.morphix.getMeta(file.path).then(setMeta).catch(() => undefined)
    }
  }, [file?.path])

  return (
    <aside className="flex w-[320px] shrink-0 flex-col border-l border-border bg-panel">
      <div className="flex items-center gap-2 border-b border-border px-4 py-2.5">
        <Eye size={14} className="text-muted" />
        <span className="text-[12px] font-semibold text-primary">Preview</span>
      </div>

      {!file ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center text-muted">
          <FileQuestion size={40} strokeWidth={1.4} />
          <p className="text-[12.5px]">Select a file to preview it here.</p>
        </div>
      ) : (
        <>
          <div className="min-h-0 flex-1 overflow-hidden p-4">
            <PreviewBody file={file} />
          </div>

          <div className="max-h-[44%] overflow-y-auto border-t border-border px-4 py-3">
            <p className="truncate text-[13px] font-semibold text-primary" title={file.name}>
              {file.name}
            </p>
            <div className="mt-2 divide-y divide-border/60">
              <MetaRow label="Format" value={formatLabel(file.ext)} />
              <MetaRow label="Size" value={humanSize(file.size)} />
              {meta?.width && <MetaRow label="Dimensions" value={`${meta.width} × ${meta.height}`} />}
              {meta?.duration !== undefined && <MetaRow label="Duration" value={humanDuration(meta.duration)} />}
              {meta?.fps && <MetaRow label="Frame rate" value={`${meta.fps} fps`} />}
              {meta?.bitrate && <MetaRow label="Bitrate" value={humanBitrate(meta.bitrate)} />}
              {meta?.codec && <MetaRow label="Codec" value={meta.codec} />}
              {meta?.audioCodec && <MetaRow label="Audio" value={meta.audioCodec} />}
              {meta?.sampleRate && <MetaRow label="Sample rate" value={`${(meta.sampleRate / 1000).toFixed(1)} kHz`} />}
              {meta?.channels && <MetaRow label="Channels" value={meta.channels} />}
              {meta?.pageCount && <MetaRow label="Pages" value={meta.pageCount} />}
              <MetaRow label="Modified" value={humanDate(file.lastModified)} />
              <MetaRow label="Created" value={humanDate(file.created)} />
            </div>
            <div className="mt-3 flex gap-1.5">
              <button onClick={() => window.morphix.showInFolder(file.path)} className="btn-subtle flex-1 px-2 py-1.5 text-[11px]">
                <FolderOpen size={12} /> Show in Folder
              </button>
            </div>
          </div>
        </>
      )}
    </aside>
  )
}
