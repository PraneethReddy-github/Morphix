import { useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import type { FileRef } from '@shared/types'
import { RESOLUTION_PRESETS, engineFor, targetsFor } from '@shared/formats'
import { parseRanges } from '@shared/naming'
import { useStore, useOptions } from '../store'
import { DropZone } from '../components/DropZone'
import { FileList } from '../components/FileList'
import { ActionBar } from '../components/ActionBar'
import { Check, Select, Slider, cx } from '../components/ui'

export function ConvertView(): JSX.Element {
  const files = useStore((s) => s.files)
  const batch = useStore((s) => s.batch)
  const setBatch = useStore((s) => s.setBatch)
  const options = useStore((s) => s.options)
  const setOptions = useStore((s) => s.setOptions)
  const engines = useStore((s) => s.engines)
  const selected = useStore((s) => s.selected)
  const [expanded, setExpanded] = useState<string | null>(null)

  /** A file is convertible only if the engine its conversion needs is present. */
  const blocked = (f: FileRef): string | null => {
    const target = options[f.id]?.target
    if (!target) return null
    const engine = engineFor(f.ext, target)
    if (engine === 'ffmpeg' && !engines?.ffmpeg.found) return 'ffmpeg not found'
    if (engine === 'libreoffice' && !engines?.libreoffice.found) return 'LibreOffice not found — install it to convert documents'
    return null
  }

  return (
    <div className="flex flex-col h-full min-h-0">
      <DropZone accept="Documents · Images · Video · Audio · PDF" />

      {files.length > 0 && (
        <>
          <div className="shrink-0 px-3 h-7 flex items-center border-b border-line">
            <Check
              checked={batch}
              onChange={setBatch}
              label="Batch — apply one format and settings to every compatible file"
            />
          </div>

          <FileList>
            {(f) => {
              const targets = targetsFor(f.ext)
              const why = blocked(f)
              return (
                <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                  <span className="text-xs text-muted">→</span>
                  <div className={cx('w-[92px]', why && 'opacity-50')} title={why ?? undefined}>
                    <Select
                      className="h-[22px] text-xs"
                      value={options[f.id]?.target ?? ''}
                      disabled={!targets.length}
                      onChange={(e) => setOptions(f.id, { target: e.target.value })}
                    >
                      {targets.length === 0 && <option value="">n/a</option>}
                      {targets.map((t) => (
                        <option key={t} value={t}>
                          {t.toUpperCase()}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <button
                    className="btn btn-icon"
                    title="Advanced options"
                    onClick={() => setExpanded(expanded === f.id ? null : f.id)}
                  >
                    {expanded === f.id ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  </button>
                </div>
              )
            }}
          </FileList>

          {expanded && files.some((f) => f.id === expanded) && (
            <Advanced file={files.find((f) => f.id === expanded)!} />
          )}

          <ActionBar label="Convert">
            {(() => {
              const f = files.find((x) => x.id === selected)
              const why = f ? blocked(f) : null
              return why ? <span className="text-xs text-warn">{why}</span> : null
            })()}
          </ActionBar>
        </>
      )}
    </div>
  )
}

/** Per-file advanced options — only the ones that actually apply to this pair. */
function Advanced({ file }: { file: FileRef }): JSX.Element {
  const o = useOptions(file.id)
  const setOptions = useStore((s) => s.setOptions)
  const set = (patch: Record<string, unknown>): void => setOptions(file.id, patch)

  const target: string = o.target ?? ''
  const toImage = ['png', 'jpg', 'webp', 'avif', 'tiff', 'bmp', 'ico', 'gif'].includes(target)
  const toVideo = ['mp4', 'mkv', 'mov', 'webm'].includes(target)
  const toAudio = ['mp3', 'aac', 'ogg', 'opus', 'flac', 'wav'].includes(target)
  const lossy = ['jpg', 'webp', 'avif'].includes(target)

  return (
    <div className="shrink-0 border-t border-line bg-panel px-3 py-3 grid grid-cols-4 gap-4">
      {(lossy || toVideo || toAudio) && (
        <Slider
          label="Quality"
          min={1}
          max={100}
          value={o.quality ?? 80}
          unit="%"
          onChange={(v) => set({ quality: v })}
        />
      )}

      {toVideo && (
        <label className="block">
          <div className="text-xs text-muted mb-1">Resolution</div>
          <Select
            value={o.resolutionHeight ?? 0}
            onChange={(e) => set({ resolutionHeight: Number(e.target.value) })}
          >
            {RESOLUTION_PRESETS.map((r) => (
              <option key={r.height} value={r.height}>
                {r.label}
              </option>
            ))}
          </Select>
        </label>
      )}

      {toVideo && (
        <label className="block">
          <div className="text-xs text-muted mb-1">FPS</div>
          <Select value={o.fps ?? 0} onChange={(e) => set({ fps: Number(e.target.value) })}>
            <option value={0}>Original</option>
            {[24, 25, 30, 50, 60].map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </Select>
        </label>
      )}

      {toAudio && (
        <label className="block">
          <div className="text-xs text-muted mb-1">Bitrate</div>
          <Select value={o.bitrate ?? 192} onChange={(e) => set({ bitrate: Number(e.target.value) })}>
            {[64, 96, 128, 160, 192, 256, 320].map((b) => (
              <option key={b} value={b}>
                {b} kbps
              </option>
            ))}
          </Select>
        </label>
      )}

      {file.kind === 'pdf' && toImage && (
        <label className="block">
          <div className="text-xs text-muted mb-1">DPI</div>
          <Select value={o.dpi ?? 150} onChange={(e) => set({ dpi: Number(e.target.value) })}>
            {[72, 150, 300, 600].map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </Select>
        </label>
      )}

      {file.kind === 'pdf' && (
        <label className="block">
          <div className="text-xs text-muted mb-1">Page range</div>
          <input
            className="field mono text-xs"
            placeholder={`1-${file.meta.pages ?? 1}`}
            value={o.pageRange ?? ''}
            onChange={(e) =>
              set({ pageRange: e.target.value, pages: parseRanges(e.target.value, file.meta.pages ?? 1) })
            }
          />
        </label>
      )}

      <div className="col-span-4 pt-1">
        <Check
          checked={!!o.stripMetadata}
          onChange={(v) => set({ stripMetadata: v })}
          label="Strip metadata from the output"
        />
      </div>
    </div>
  )
}
