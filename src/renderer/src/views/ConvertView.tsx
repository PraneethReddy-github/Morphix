import { useMemo, useState } from 'react'
import { Sparkles, Trash2, Eye, FolderOpen, Repeat, Layers } from 'lucide-react'
import type { FileInfo } from '@shared/types'
import { conversionTargets, formatLabel } from '@shared/formats'
import { useStore } from '../store/useStore'
import { DropZone } from '../components/convert/DropZone'
import { FileCard } from '../components/convert/FileCard'
import { AdvancedOptions } from '../components/convert/AdvancedOptions'
import { ContextMenu, type MenuItem } from '../components/ContextMenu'
import { Button, Toggle, Select, Collapse } from '../components/ui'

export function ConvertView(): JSX.Element {
  const files = useStore((s) => s.files)
  const selectedId = useStore((s) => s.selectedId)
  const fileState = useStore((s) => s.fileState)
  const batchMode = useStore((s) => s.batchMode)
  const batchTarget = useStore((s) => s.batchTarget)
  const batchOptions = useStore((s) => s.batchOptions)
  const setBatchMode = useStore((s) => s.setBatchMode)
  const setBatchTarget = useStore((s) => s.setBatchTarget)
  const setBatchOption = useStore((s) => s.setBatchOption)
  const selectFile = useStore((s) => s.selectFile)
  const convertAll = useStore((s) => s.convertAll)
  const clearFiles = useStore((s) => s.clearFiles)
  const removeFile = useStore((s) => s.removeFile)
  const convertOne = useStore((s) => s.convertOne)
  const reorderFiles = useStore((s) => s.reorderFiles)

  const [menu, setMenu] = useState<{ x: number; y: number; file: FileInfo } | null>(null)
  const [dragIndex, setDragIndex] = useState<number | null>(null)

  // intersection of conversion targets across all files (for batch mode)
  const batchTargets = useMemo(() => {
    if (!files.length) return []
    let set = new Set(conversionTargets(files[0].ext))
    for (const f of files.slice(1)) {
      const t = new Set(conversionTargets(f.ext))
      set = new Set([...set].filter((x) => t.has(x)))
    }
    return [...set]
  }, [files])

  const busyCount = Object.values(fileState).filter((s) => s.status === 'running' || s.status === 'queued').length

  const onContext = (e: React.MouseEvent, file: FileInfo): void => {
    e.preventDefault()
    e.stopPropagation()
    setMenu({ x: e.clientX, y: e.clientY, file })
  }

  const menuItems = (file: FileInfo): MenuItem[] => [
    { label: 'Preview', icon: Eye, onClick: () => selectFile(file.id) },
    { label: 'Convert individually', icon: Repeat, onClick: () => convertOne(file.id) },
    { label: 'Open in file manager', icon: FolderOpen, onClick: () => window.morphix.showInFolder(file.path) },
    { label: 'Remove', icon: Trash2, danger: true, onClick: () => removeFile(file.id), separator: false }
  ]

  if (!files.length) {
    return (
      <div className="flex h-full flex-col p-6">
        <Header
          batchMode={batchMode}
          setBatchMode={setBatchMode}
          onConvert={convertAll}
          onClear={clearFiles}
          count={0}
          busy={0}
        />
        <div className="flex flex-1 items-center justify-center">
          <div className="w-full max-w-2xl">
            <DropZone hero />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col p-6">
      <Header
        batchMode={batchMode}
        setBatchMode={setBatchMode}
        onConvert={convertAll}
        onClear={clearFiles}
        count={files.length}
        busy={busyCount}
      />

      {batchMode && (
        <div className="card mb-4 flex flex-col gap-3 p-4 animate-fade-in">
          <div className="flex items-center gap-3">
            <Layers size={16} className="text-[var(--accent-start)]" />
            <span className="text-[13px] font-medium text-primary">Batch mode</span>
            <span className="text-[12px] text-muted">All files convert to the same format & settings.</span>
            <div className="ml-auto flex items-center gap-2">
              <span className="text-[12px] text-muted">Convert all to</span>
              {batchTargets.length ? (
                <Select
                  value={batchTarget && batchTargets.includes(batchTarget) ? batchTarget : batchTargets[0]}
                  onChange={setBatchTarget}
                  options={batchTargets.map((t) => ({ value: t, label: formatLabel(t) }))}
                  className="w-36 py-1.5"
                />
              ) : (
                <span className="text-[12px] text-warning">No format works for all files</span>
              )}
            </div>
          </div>
          {batchTargets.length > 0 && (
            <Collapse title="Advanced batch options">
              <AdvancedOptions
                inputCategory={files[0].category}
                inputExt={files[0].ext}
                target={batchTarget || batchTargets[0]}
                options={batchOptions}
                onChange={setBatchOption}
              />
            </Collapse>
          )}
        </div>
      )}

      <DropZone />

      <div
        className="mt-4 grid gap-3"
        style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))' }}
      >
        {files.map((file, index) => (
          <div
            key={file.id}
            draggable
            onDragStart={() => setDragIndex(index)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (dragIndex !== null && dragIndex !== index) reorderFiles(dragIndex, index)
              setDragIndex(null)
            }}
            className={dragIndex === index ? 'opacity-50' : ''}
          >
            <FileCard
              file={file}
              selected={selectedId === file.id}
              onSelect={() => selectFile(file.id)}
              onContextMenu={(e) => onContext(e, file)}
            />
          </div>
        ))}
      </div>

      {menu && <ContextMenu x={menu.x} y={menu.y} items={menuItems(menu.file)} onClose={() => setMenu(null)} />}
    </div>
  )
}

function Header({
  batchMode,
  setBatchMode,
  onConvert,
  onClear,
  count,
  busy
}: {
  batchMode: boolean
  setBatchMode: (b: boolean) => void
  onConvert: () => void
  onClear: () => void
  count: number
  busy: number
}): JSX.Element {
  return (
    <div className="mb-5 flex items-center justify-between">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-primary">Universal Converter</h1>
        <p className="mt-0.5 text-[12.5px] text-muted">
          {count > 0 ? `${count} file${count > 1 ? 's' : ''} ready${busy ? ` · ${busy} in progress` : ''}` : 'Drop anything — Morphix figures out the rest.'}
        </p>
      </div>
      <div className="flex items-center gap-3">
        {count > 0 && (
          <>
            <Toggle checked={batchMode} onChange={setBatchMode} label="Batch" />
            <button onClick={onClear} className="btn-subtle px-2.5 py-2 text-[12px]">
              <Trash2 size={14} /> Clear
            </button>
          </>
        )}
        <Button variant="accent" onClick={onConvert} disabled={count === 0} className="px-5 py-2.5">
          <Sparkles size={15} />
          {count > 1 || batchMode ? 'Convert All' : 'Convert'}
        </Button>
      </div>
    </div>
  )
}
