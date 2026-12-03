import { useMemo } from 'react'
import type { ToolId } from '@shared/types'
import { formatRanges, parseRanges } from '@shared/naming'
import { GROUP_ID, useStore, useOptions } from '../store'
import { DropZone } from '../components/DropZone'
import { FileList } from '../components/FileList'
import { ActionBar } from '../components/ActionBar'
import { Button, Check, Field, Group, Input, Select, Slider, Empty } from '../components/ui'
import { PageGrid } from '../preview/PageGrid'
import { EditorPanel } from '../preview/PdfEditor'

/** Tools driven by the shared page grid. */
const GRID_TOOLS: ToolId[] = ['pdf.removePages', 'pdf.extractPages', 'pdf.rotate', 'pdf.reorder', 'pdf.split']
const MULTI: ToolId[] = ['pdf.merge', 'pdf.fromImages']

export function PdfToolsView(): JSX.Element {
  const tool = useStore((s) => s.tool)
  const files = useStore((s) => s.files)
  const selected = useStore((s) => s.selected)
  const engines = useStore((s) => s.engines)

  const file = files.find((f) => f.id === selected) ?? files[0]
  const multi = MULTI.includes(tool)
  const jobId = multi ? GROUP_ID : (file?.id ?? '')
  const o = useOptions(jobId)

  let disabled = false
  if (tool === 'pdf.unlock') disabled = !file?.meta.encrypted
  if (tool === 'pdf.protect') disabled = !o.userPassword && !o.ownerPassword
  if (tool === 'pdf.edit') disabled = !o.items?.length

  return (
    <div className="flex flex-col h-full min-h-0">
      <DropZone accept={tool === 'pdf.fromImages' ? 'Images' : 'PDF'} />

      {files.length > 0 && (
        <>
          <div className="shrink-0 max-h-[140px] overflow-auto border-b border-line">
            <FileList reorderable={multi} />
          </div>

          <div className="flex-1 min-h-0 flex flex-col">
            <div className={tool === 'pdf.edit' ? 'flex-1 min-h-0 p-3 overflow-y-auto' : 'shrink-0 p-3 border-b border-line overflow-y-auto max-h-[300px]'}>
              <Options jobId={jobId} pages={file?.meta.pages ?? 0} />
              {tool === 'pdf.compress' && !engines?.ghostscript.found && (
                <p className="text-xs text-warn mt-3">
                  Ghostscript not found — Morphix can only optimize the file structure, not recompress images.
                </p>
              )}
              {(tool === 'pdf.protect' || tool === 'pdf.unlock') &&
                !engines?.qpdf.found &&
                !engines?.ghostscript.found && (
                  <p className="text-xs text-warn mt-3">Password tools need qpdf or Ghostscript installed.</p>
                )}
            </div>

            {GRID_TOOLS.includes(tool) && file?.kind === 'pdf' && (
              <div className="flex-1 min-h-0 overflow-auto relative">
                <GridForTool jobId={jobId} src={file.path} />
              </div>
            )}
          </div>

          <ActionBar label="Apply" disabled={disabled} />
        </>
      )}
    </div>
  )
}

/** The selection/rotation/order grid — the same component the Result tab uses. */
function GridForTool({ jobId, src }: { jobId: string; src: string }): JSX.Element {
  const tool = useStore((s) => s.tool)
  const o = useOptions(jobId)
  const setOptions = useStore((s) => s.setOptions)

  if (tool === 'pdf.rotate') {
    return (
      <PageGrid
        src={src}
        rotations={o.rotations ?? {}}
        selected={o.selection ?? []}
        onSelect={(selection) => setOptions(jobId, { selection })}
      />
    )
  }
  if (tool === 'pdf.reorder') {
    return <PageGrid src={src} order={o.order} onReorder={(order) => setOptions(jobId, { order })} />
  }
  // remove / extract / split all pick pages.
  return (
    <PageGrid
      src={src}
      selected={o.pages ?? []}
      onSelect={(pages) => setOptions(jobId, { pages, ranges: tool === 'pdf.split' ? [pages] : undefined })}
    />
  )
}

function Options({ jobId, pages }: { jobId: string; pages: number }): JSX.Element {
  const tool = useStore((s) => s.tool)
  const o = useOptions(jobId)
  const setOptions = useStore((s) => s.setOptions)
  const files = useStore((s) => s.files)
  const set = (patch: Record<string, unknown>): void => setOptions(jobId, patch)

  const selection: number[] = o.pages ?? []
  const rangeText = useMemo(() => formatRanges(selection), [selection])

  switch (tool) {
    case 'pdf.edit':
      return <EditorPanel jobId={jobId} />

    case 'pdf.merge':
      return (
        <Group title="Merge">
          <p className="text-xs text-muted">
            {files.length} document{files.length === 1 ? '' : 's'} · drag the rows to reorder.
          </p>
          <Check checked={!!o.stripMetadata} onChange={(v) => set({ stripMetadata: v })} label="Strip metadata" />
        </Group>
      )

    case 'pdf.split':
      return (
        <Group title="Split">
          <Field label="Mode">
            <Select
              value={o.mode ?? 'every'}
              onChange={(e) =>
                set({ mode: e.target.value, ranges: e.target.value === 'every' ? undefined : o.ranges })
              }
            >
              <option value="every">Every page — one file per page</option>
              <option value="ranges">Custom ranges</option>
            </Select>
          </Field>
          {o.mode === 'ranges' && (
            <Field label="Ranges" hint="e.g. 1-3, 4-6, 7 — one output file per range">
              <Input
                className="mono text-xs"
                placeholder="1-3, 4-6"
                value={o.rangeText ?? ''}
                onChange={(e) => {
                  const text = e.target.value
                  const ranges = text
                    .split(',')
                    .map((p) => parseRanges(p, pages))
                    .filter((r) => r.length)
                  set({ rangeText: text, ranges })
                }}
              />
            </Field>
          )}
        </Group>
      )

    case 'pdf.removePages':
    case 'pdf.extractPages':
      return (
        <Group title={tool === 'pdf.removePages' ? 'Remove pages' : 'Extract pages'}>
          <Field label="Pages" hint={`${selection.length} of ${pages} selected`}>
            <Input
              className="mono text-xs"
              placeholder="1-3, 5"
              value={rangeText}
              onChange={(e) => set({ pages: parseRanges(e.target.value, pages) })}
            />
          </Field>
          <div className="flex gap-2">
            <Button
              className="flex-1"
              onClick={() => set({ pages: Array.from({ length: pages }, (_, i) => i + 1) })}
            >
              Select all
            </Button>
            <Button className="flex-1" onClick={() => set({ pages: [] })}>
              Clear
            </Button>
          </div>
          <Check checked={!!o.stripMetadata} onChange={(v) => set({ stripMetadata: v })} label="Strip metadata" />
        </Group>
      )

    case 'pdf.rotate': {
      const sel: number[] = o.selection ?? []
      const turn = (deg: number): void => {
        const rotations = { ...(o.rotations ?? {}) }
        const targets = sel.length ? sel : Array.from({ length: pages }, (_, i) => i + 1)
        for (const p of targets) rotations[p] = (((rotations[p] ?? 0) + deg) % 360 + 360) % 360
        set({ rotations })
      }
      return (
        <Group title="Rotate">
          <p className="text-xs text-muted">
            {sel.length ? `${sel.length} page${sel.length > 1 ? 's' : ''} selected` : 'No selection — applies to all'}
          </p>
          <div className="flex gap-2">
            <Button className="flex-1" onClick={() => turn(-90)}>
              ↺ 90°
            </Button>
            <Button className="flex-1" onClick={() => turn(90)}>
              ↻ 90°
            </Button>
          </div>
          <Button onClick={() => set({ rotations: {} })}>Reset</Button>
        </Group>
      )
    }

    case 'pdf.reorder':
      return (
        <Group title="Reorder">
          <p className="text-xs text-muted">Drag the thumbnails into the order you want.</p>
          <Button onClick={() => set({ order: undefined })}>Reset order</Button>
        </Group>
      )

    case 'pdf.compress':
      return (
        <Group title="Compress">
          <Field label="Preset">
            <Select value={o.preset ?? 'ebook'} onChange={(e) => set({ preset: e.target.value })}>
              <option value="screen">Low Quality (Screen - 72 DPI)</option>
              <option value="ebook">Medium Quality (Ebook - 150 DPI)</option>
              <option value="printer">High Quality (Print - 300 DPI)</option>
            </Select>
          </Field>
        </Group>
      )

    case 'pdf.watermark':
      return (
        <>
          <Group title="Watermark">
            <Field label="Type">
              <Select value={o.mode ?? 'text'} onChange={(e) => set({ mode: e.target.value })}>
                <option value="text">Text</option>
                <option value="image">Image</option>
              </Select>
            </Field>
            {o.mode === 'image' ? (
              <Field label="Image file">
                <Input
                  className="mono text-xs"
                  placeholder="/path/to/logo.png"
                  value={o.imagePath ?? ''}
                  onChange={(e) => set({ imagePath: e.target.value })}
                />
              </Field>
            ) : (
              <Field label="Text">
                <Input value={o.text ?? ''} onChange={(e) => set({ text: e.target.value })} />
              </Field>
            )}
          </Group>
          <Group title="Style">
            <Slider label="Size" min={8} max={200} value={o.fontSize ?? 48} unit="pt" onChange={(v) => set({ fontSize: v })} />
            <Slider
              label="Opacity"
              min={5}
              max={100}
              value={Math.round((o.opacity ?? 0.3) * 100)}
              unit="%"
              onChange={(v) => set({ opacity: v / 100 })}
            />
            <Slider label="Angle" min={-90} max={90} value={o.angle ?? 45} unit="°" onChange={(v) => set({ angle: v })} />
            <Field label="Position">
              <PositionGrid value={o.position ?? 'center'} onChange={(position) => set({ position })} />
            </Field>
          </Group>
        </>
      )

    case 'pdf.pageNumbers':
      return (
        <Group title="Page numbers">
          <Field label="Format" hint="{n} · {n} / {total} · Page {n}">
            <Select value={o.format ?? '{n}'} onChange={(e) => set({ format: e.target.value })}>
              <option value="{n}">1</option>
              <option value="{n} / {total}">1 / 12</option>
              <option value="Page {n}">Page 1</option>
              <option value="Page {n} of {total}">Page 1 of 12</option>
            </Select>
          </Field>
          <Field label="Position">
            <Select value={o.position ?? 'bottom-center'} onChange={(e) => set({ position: e.target.value })}>
              {['bottom-center', 'bottom-left', 'bottom-right', 'top-center', 'top-left', 'top-right'].map((p) => (
                <option key={p} value={p}>
                  {p.replace('-', ' ')}
                </option>
              ))}
            </Select>
          </Field>
          <Slider label="Size" min={6} max={24} value={o.fontSize ?? 10} unit="pt" onChange={(v) => set({ fontSize: v })} />
          <Field label="Start at">
            <Input
              type="number"
              min={1}
              value={o.startAt ?? 1}
              onChange={(e) => set({ startAt: Number(e.target.value) })}
            />
          </Field>
          <Check checked={!!o.skipFirst} onChange={(v) => set({ skipFirst: v })} label="Skip the first page" />
        </Group>
      )

    case 'pdf.protect':
      return (
        <Group title="Protect">
          <Field label="Open password" hint="Required to open the document">
            <Input
              type="password"
              value={o.userPassword ?? ''}
              onChange={(e) => set({ userPassword: e.target.value })}
            />
          </Field>
          <Field label="Owner password" hint="Optional — controls permissions">
            <Input
              type="password"
              value={o.ownerPassword ?? ''}
              onChange={(e) => set({ ownerPassword: e.target.value })}
            />
          </Field>
          <Check
            checked={o.allowPrinting ?? true}
            onChange={(v) => set({ allowPrinting: v })}
            label="Allow printing"
          />
          <Check checked={o.allowCopying ?? true} onChange={(v) => set({ allowCopying: v })} label="Allow copying text" />
        </Group>
      )

    case 'pdf.unlock': {
      const file = files.find((f) => f.id === jobId)
      if (file && !file.meta.encrypted) {
        return (
          <Group title="Unlock">
            <Empty>This PDF is not encrypted and doesn't need to be unlocked.</Empty>
          </Group>
        )
      }
      return (
        <Group title="Unlock">
          <Field label="Current password" hint="Leave empty if the PDF opens without a password (owner lock only).">
            <Input type="password" value={o.password ?? ''} onChange={(e) => set({ password: e.target.value })} />
          </Field>
        </Group>
      )
    }

    case 'pdf.toImages':
      return (
        <Group title="PDF → Images">
          <Field label="Format">
            <Select value={o.target ?? 'png'} onChange={(e) => set({ target: e.target.value })}>
              <option value="png">PNG</option>
              <option value="jpg">JPG</option>
            </Select>
          </Field>
          <Field label="DPI">
            <Select value={o.dpi ?? 150} onChange={(e) => set({ dpi: Number(e.target.value) })}>
              {[72, 150, 300, 600].map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </Select>
          </Field>
          {o.target === 'jpg' && (
            <Slider label="Quality" min={1} max={100} value={o.quality ?? 85} unit="%" onChange={(v) => set({ quality: v })} />
          )}
          <p className="text-xs text-muted">Images are saved into a subfolder named after the document.</p>
        </Group>
      )

    case 'pdf.fromImages':
      return (
        <Group title="Images → PDF">
          <p className="text-xs text-muted">
            {files.length} image{files.length === 1 ? '' : 's'} · one page each, drag the rows to reorder.
          </p>
          <Field label="Page size">
            <Select value={o.pageSize ?? 'fit'} onChange={(e) => set({ pageSize: e.target.value })}>
              <option value="fit">Fit to image</option>
              <option value="a4">A4</option>
              <option value="letter">Letter</option>
            </Select>
          </Field>
          {o.pageSize && o.pageSize !== 'fit' && (
            <Slider label="Margin" min={0} max={72} value={o.margin ?? 24} unit="pt" onChange={(v) => set({ margin: v })} />
          )}
        </Group>
      )

    default:
      return <Empty>Select a tool.</Empty>
  }
}

/** The 9-grid, drawn as a 9-grid. */
function PositionGrid({ value, onChange }: { value: string; onChange: (v: string) => void }): JSX.Element {
  const cells = [
    'top-left',
    'top-center',
    'top-right',
    'middle-left',
    'center',
    'middle-right',
    'bottom-left',
    'bottom-center',
    'bottom-right'
  ]
  return (
    <div className="grid grid-cols-3 gap-px w-[72px] bg-line border border-line">
      {cells.map((c) => (
        <button
          key={c}
          title={c.replace('-', ' ')}
          onClick={() => onChange(c)}
          className={value === c ? 'h-6 bg-accent' : 'h-6 bg-base hover:bg-hover'}
        />
      ))}
    </div>
  )
}
