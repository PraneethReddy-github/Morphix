import { AlertTriangle, Info } from 'lucide-react'
import type { Artifact, FileMeta, FileRef } from '@shared/types'
import { kindOf } from '@shared/formats'
import { extname, formatBytes, formatDuration } from '@shared/naming'
import { useStore } from '../store'
import { Button, cx } from '../components/ui'
import { AudioView, DocView, ImageView, PdfView, TextView, UnknownView, VideoView } from './viewers'
import { PageGrid } from './PageGrid'
import { PdfEditor } from './PdfEditor'

/**
 * The pane the whole product is built around: Original ↔ Result, with a factual
 * diff strip. The Result tab NEVER shows a stale render — it greys out instead.
 */
export function PreviewPane(): JSX.Element {
  const files = useStore((s) => s.files)
  const selected = useStore((s) => s.selected)
  const jobId = useStore((s) => s.activeJobId())
  const job = useStore((s) => (jobId ? s.jobs[jobId] : undefined))
  const tool = useStore((s) => s.tool)
  const tab = useStore((s) => s.tab)
  const setTab = useStore((s) => s.setTab)
  const preview = useStore((s) => s.preview)

  const file = files.find((f) => f.id === selected) ?? files[0]
  const result = job?.result
  const stale = job?.stage === 'stale'
  const hasResult = job?.stage === 'ready' && !!result

  if (!file) {
    return (
      <div className="h-full grid place-content-center text-sm text-muted px-6 text-center">
        Add a file to see it here.
      </div>
    )
  }

  const showing: 'original' | 'result' = tab === 'result' && hasResult ? 'result' : 'original'
  const artifact = result?.artifacts[0]

  return (
    <div className="h-full flex flex-col min-h-0">
      {/* Two flat tabs. One click flips between them. */}
      <div className="flex items-stretch border-b border-line shrink-0">
        <button className="tab" data-active={showing === 'original'} onClick={() => setTab('original')}>
          Original
        </button>
        <button
          className="tab"
          data-active={showing === 'result'}
          disabled={!hasResult && !stale}
          onClick={() => hasResult && setTab('result')}
        >
          Result
        </button>
      </div>

      {/* One-line factual diff. */}
      {(result || stale) && (
        <div className="shrink-0 px-3 py-1.5 border-b border-line">
          {stale ? (
            <div className="flex items-center gap-2 text-xs text-warn">
              <AlertTriangle size={12} />
              <span>Options changed — preview again</span>
              <div className="flex-1" />
              <Button className="h-5 text-xs px-2" onClick={() => void preview(jobId!)}>
                Preview
              </Button>
            </div>
          ) : (
            <div className="text-xs mono text-muted truncate" title={result!.diff}>
              {result!.estimated && <span className="text-warn">est. </span>}
              {result!.diff}
              {result!.sample && <span className="text-warn"> · 10s sample</span>}
            </div>
          )}
          {result?.note && !stale && <div className="text-xs text-muted mt-0.5 truncate">{result.note}</div>}
        </div>
      )}

      <div className={cx('flex-1 min-h-0', stale && showing === 'result' && 'opacity-40 pointer-events-none')}>
        {showing === 'result' && artifact ? (
          <ResultView artifact={artifact} original={file} tool={tool} count={result!.artifacts.length} />
        ) : (
          <OriginalView file={file} tool={tool} jobId={jobId} />
        )}
      </div>

      <MetaBlock
        meta={showing === 'result' && artifact ? { ...artifact.meta } : file.meta}
        name={showing === 'result' && artifact ? artifact.filename : file.name}
        size={showing === 'result' && artifact ? artifact.size : file.size}
      />
    </div>
  )
}

function OriginalView({ file, tool, jobId }: { file: FileRef; tool: string; jobId: string | null }): JSX.Element {
  switch (file.kind) {
    case 'image':
      return <ImageView path={file.path} />
    case 'pdf':
      // A locked document can't be rendered — say so instead of failing.
      return file.meta.encrypted ? (
        <div className="h-full grid place-content-center text-center gap-1 px-6">
          <div className="text-sm">Password-protected</div>
          <div className="text-xs text-muted">Use PDF Tools → Unlock to open it.</div>
        </div>
      ) : tool === 'pdf.edit' && jobId ? (
        <PdfEditor file={file} jobId={jobId} />
      ) : (
        <PdfView path={file.path} />
      )
    case 'video':
      return <VideoView path={file.path} />
    case 'audio':
      return <AudioView path={file.path} />
    case 'document':
      return file.ext === 'docx' ? <DocView path={file.path} /> : <UnknownView file={file} />
    case 'text':
    case 'sheet':
      return file.ext === 'csv' || file.kind === 'text' ? <TextView path={file.path} /> : <UnknownView file={file} />
    default:
      return <UnknownView file={file} />
  }
}

function ResultView({
  artifact,
  original,
  tool,
  count
}: {
  artifact: Artifact
  original: FileRef
  tool: string
  count: number
}): JSX.Element {
  const ext = extname(artifact.filename)
  const kind = kindOf(ext)

  // PDF tools: show the RESULTING document's page grid, with its new page numbers.
  // (Encrypted output can't be re-rendered without the password — fall through to the summary.)
  if (kind === 'pdf' && tool.startsWith('pdf.') && !artifact.meta.encrypted) {
    return (
      <div className="h-full overflow-auto">
        {count > 1 && (
          <div className="px-3 py-1.5 text-xs text-muted border-b border-line">
            {count} files · showing the first
          </div>
        )}
        <PageGrid src={artifact.tempPath} readOnly size={110} />
      </div>
    )
  }

  switch (kind) {
    case 'image':
      return (
        <div className="h-full flex flex-col">
          {count > 1 && (
            <div className="px-3 py-1.5 text-xs text-muted border-b border-line shrink-0">
              {count} images · showing the first
            </div>
          )}
          <div className="flex-1 min-h-0">
            <ImageView path={artifact.tempPath} compare={original.kind === 'image' ? original.path : undefined} />
          </div>
        </div>
      )
    case 'pdf':
      return artifact.meta.encrypted ? (
        <div className="h-full grid place-content-center text-center gap-1 px-6">
          <div className="text-sm">Password-protected</div>
          <div className="text-xs text-muted">The protected PDF is ready to save. It opens only with the password.</div>
        </div>
      ) : (
        <PdfView path={artifact.tempPath} />
      )
    case 'video':
      return <VideoView path={artifact.tempPath} />
    case 'audio':
      return <AudioView path={artifact.tempPath} />
    case 'text':
      return <TextView path={artifact.tempPath} />
    default:
      return (
        <div className="h-full grid place-content-center text-center gap-1">
          <div className="text-sm">{artifact.filename}</div>
          <div className="mono text-xs text-muted">{formatBytes(artifact.size)}</div>
        </div>
      )
  }
}

import { useState } from 'react'

/** Label/value rows under every preview. Muted label, primary value, mono numbers. */
function MetaBlock({ meta, name, size }: { meta: FileMeta; name: string; size: number }): JSX.Element {
  const [open, setOpen] = useState(false)

  const rows: [string, string][] = [
    ['Format', meta.format ?? '—']
  ]
  if (meta.width) rows.push(['Dimensions', `${meta.width} × ${meta.height}`])
  if (meta.duration) rows.push(['Duration', formatDuration(meta.duration)])
  if (meta.pages) rows.push(['Pages', String(meta.pages)])
  if (meta.vcodec) rows.push(['Video', `${meta.vcodec}${meta.fps ? ` · ${meta.fps} fps` : ''}`])
  if (meta.acodec)
    rows.push(['Audio', `${meta.acodec}${meta.sampleRate ? ` · ${(meta.sampleRate / 1000).toFixed(1)} kHz` : ''}`])
  if (meta.bitrate) rows.push(['Bitrate', `${Math.round(meta.bitrate / 1000)} kbps`])
  if (meta.encrypted) rows.push(['Protected', 'Yes'])
  if (meta.title) rows.push(['Title', meta.title])
  if (meta.author) rows.push(['Author', meta.author])
  if (meta.created) rows.push(['Created', new Date(meta.created).toLocaleString()])
  if (meta.modified) rows.push(['Modified', new Date(meta.modified).toLocaleString()])

  return (
    <div className="shrink-0 border-t border-line flex flex-col bg-panel">
      {/* Always visible header */}
      <div
        className="flex items-center px-3 h-8 cursor-pointer hover:bg-hover select-none"
        onClick={() => setOpen(!open)}
      >
        <span className="text-xs truncate flex-1">{name}</span>
        <span className="mono text-xs text-muted pr-3 shrink-0">{formatBytes(size)}</span>
        <Button variant="icon" className={cx("transition-colors", open ? "text-accent" : "text-muted")}>
          <Info size={14} />
        </Button>
      </div>

      {/* Expanded properties */}
      {open && rows.length > 0 && (
        <div className="max-h-[180px] overflow-y-auto pb-2">
          <table className="w-full text-xs">
            <tbody>
              {rows.map(([k, v]) => (
                <tr key={k} className="align-top">
                  <td className="text-muted py-0.5 pl-3 pr-2 w-[84px] whitespace-nowrap">{k}</td>
                  <td className="py-0.5 pr-3 mono break-all select-text">{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
