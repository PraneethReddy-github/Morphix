import { useState } from 'react'
import { formatBytes } from '@shared/naming'
import { useStore } from '../store'
import { cx } from './ui'

/** Flat dashed border, accent on dragover. Collapses to a strip once files are in. */
export function DropZone({ accept }: { accept?: string }): JSX.Element {
  const files = useStore((s) => s.files)
  const openFiles = useStore((s) => s.openFiles)
  const [over, setOver] = useState(false)

  const total = files.reduce((s, f) => s + f.size, 0)

  if (files.length) {
    return (
      <div className="shrink-0 h-7 px-3 flex items-center gap-3 border-b border-line text-xs">
        <button className="text-accent hover:underline" onClick={() => void openFiles()}>
          Add files
        </button>
        <span className="mono text-muted">
          {files.length} file{files.length > 1 ? 's' : ''} · {formatBytes(total)}
        </span>
      </div>
    )
  }

  return (
    <button
      onClick={() => void openFiles()}
      onDragEnter={() => setOver(true)}
      onDragLeave={() => setOver(false)}
      onDrop={() => setOver(false)}
      className={cx(
        'm-3 flex-1 border border-dashed rounded grid place-content-center text-center gap-1',
        over ? 'border-accent' : 'border-line'
      )}
    >
      <div className="text-sm text-muted">Drop files or click to browse</div>
      {accept && <div className="text-xs text-muted mono">{accept}</div>}
    </button>
  )
}
