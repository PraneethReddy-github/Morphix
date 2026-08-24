import { useState } from 'react'
import { RotateCw, RotateCcw } from 'lucide-react'
import type { JobOptions, PageNumberFormat, PageNumberPosition, WatermarkPosition } from '@shared/types'
import { useStore } from '../store/useStore'
import { PDF_TOOLS } from '../lib/nav'
import { runTool } from '../lib/runTool'
import { ToolGrid, ToolShell, FilePicker, RunButton, useToolFiles, acceptCategory, acceptExt } from '../components/tools/ToolKit'
import { PdfPageGrid } from '../components/tools/PdfPageGrid'
import { Field, Select, Slider, Segmented, NumberInput, Button } from '../components/ui'

const TOOL = (id: string) => PDF_TOOLS.find((t) => t.id === id)!

function MergeTool(): JSX.Element {
  const { files, add, remove, reorder } = useToolFiles({ multiple: true, accept: acceptCategory('pdf') })
  return (
    <ToolShell
      title="Merge PDFs"
      desc="Add PDFs, drag to reorder, then merge into one."
      footer={<RunButton label="Merge PDFs" disabled={files.length < 2} onClick={() => runTool('pdf.merge', files.map((f) => f.path), 'pdf', { order: files.map((f) => f.path) }, `Merge ${files.length} PDFs`)} />}
    >
      <FilePicker files={files} onAdd={add} onRemove={remove} onReorder={reorder} multiple hint="At least two PDFs" />
    </ToolShell>
  )
}

function SplitTool(): JSX.Element {
  const { files, add, remove } = useToolFiles({ accept: acceptCategory('pdf') })
  const [mode, setMode] = useState<'each' | 'everyN' | 'ranges'>('ranges')
  const [n, setN] = useState(2)
  const [ranges, setRanges] = useState('1-3, 4-6')
  const f = files[0]
  const opts: JobOptions = { splitMode: mode, splitEveryN: n, splitRanges: ranges }
  return (
    <ToolShell
      title="Split PDF"
      desc="By ranges, every N pages, or each page individually."
      footer={<RunButton label="Split PDF" disabled={!f} onClick={() => runTool('pdf.split', [f.path], 'pdf', opts, `Split ${f.name}`)} />}
    >
      <div className="flex max-w-xl flex-col gap-4">
        <FilePicker files={files} onAdd={add} onRemove={remove} />
        {f && (
          <>
            <Field label="Split mode">
              <Segmented value={mode} onChange={setMode} options={[{ value: 'ranges', label: 'By ranges' }, { value: 'everyN', label: 'Every N pages' }, { value: 'each', label: 'Each page' }]} />
            </Field>
            {mode === 'everyN' && (
              <Field label="Pages per file">
                <NumberInput value={n} min={1} onChange={setN} className="w-32" />
              </Field>
            )}
            {mode === 'ranges' && (
              <Field label="Page ranges" hint="Comma separated, e.g. 1-3, 4-6, 7">
                <input className="input" value={ranges} onChange={(e) => setRanges(e.target.value)} />
              </Field>
            )}
          </>
        )}
      </div>
    </ToolShell>
  )
}

function PagesTool({ mode }: { mode: 'remove' | 'extract' }): JSX.Element {
  const { files, add, remove } = useToolFiles({ accept: acceptCategory('pdf') })
  const [sel, setSel] = useState<Set<number>>(new Set())
  const f = files[0]
  const op = mode === 'remove' ? 'pdf.removePages' : 'pdf.extractPages'
  const toggle = (p: number): void =>
    setSel((s) => {
      const next = new Set(s)
      next.has(p) ? next.delete(p) : next.add(p)
      return next
    })
  return (
    <ToolShell
      title={mode === 'remove' ? 'Remove Pages' : 'Extract Pages'}
      desc={mode === 'remove' ? 'Select the pages to delete.' : 'Select the pages to keep.'}
      footer={<RunButton label={mode === 'remove' ? 'Remove Pages' : 'Extract Pages'} disabled={!f || sel.size === 0} onClick={() => runTool(op, [f.path], 'pdf', { pages: [...sel] }, `${mode === 'remove' ? 'Remove' : 'Extract'} ${sel.size} pages`)} />}
    >
      {!f ? (
        <FilePicker files={files} onAdd={add} onRemove={remove} />
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[12px] text-muted">{sel.size} page(s) selected</span>
            <Button variant="subtle" onClick={() => setSel(new Set())}>Clear selection</Button>
          </div>
          <PdfPageGrid url={window.morphix.fileUrl(f.path)} mode="select" selected={sel} onToggle={toggle} />
        </div>
      )}
    </ToolShell>
  )
}

function RotateTool(): JSX.Element {
  const { files, add, remove } = useToolFiles({ accept: acceptCategory('pdf') })
  const [rot, setRot] = useState<Record<number, number>>({})
  const [allDelta, setAllDelta] = useState(0)
  const f = files[0]
  const cycle = (p: number): void => setRot((r) => ({ ...r, [p]: ((r[p] ?? 0) + 90) % 360 }))
  return (
    <ToolShell
      title="Rotate Pages"
      desc="Click a page to rotate it 90°, or rotate all at once."
      footer={<RunButton label="Apply Rotation" disabled={!f} onClick={() => runTool('pdf.rotate', [f.path], 'pdf', { rotations: rot, rotateAll: allDelta }, `Rotate ${f.name}`)} />}
    >
      {!f ? (
        <FilePicker files={files} onAdd={add} onRemove={remove} />
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <span className="text-[12px] text-muted">Rotate all pages:</span>
            <Button variant="ghost" onClick={() => setAllDelta((d) => (d + 270) % 360)}><RotateCcw size={14} /> Left</Button>
            <Button variant="ghost" onClick={() => setAllDelta((d) => (d + 90) % 360)}><RotateCw size={14} /> Right</Button>
            <span className="mono text-[11px] text-muted">all +{allDelta}°</span>
          </div>
          <PdfPageGrid url={window.morphix.fileUrl(f.path)} mode="rotate" rotations={rot} onRotate={cycle} />
        </div>
      )}
    </ToolShell>
  )
}

function CompressTool(): JSX.Element {
  const { files, add, remove } = useToolFiles({ accept: acceptCategory('pdf') })
  const [q, setQ] = useState<'screen' | 'ebook' | 'printer' | 'prepress'>('ebook')
  const f = files[0]
  return (
    <ToolShell
      title="Compress PDF"
      desc="Reduce file size with a quality preset (needs Ghostscript for image downsampling)."
      footer={<RunButton label="Compress PDF" disabled={!f} onClick={() => runTool('pdf.compress', [f.path], 'pdf', { compressQuality: q }, `Compress ${f.name}`)} />}
    >
      <div className="flex max-w-xl flex-col gap-4">
        <FilePicker files={files} onAdd={add} onRemove={remove} />
        <Field label="Quality preset">
          <Segmented value={q} onChange={setQ} options={[{ value: 'screen', label: 'Screen 72dpi' }, { value: 'ebook', label: 'Ebook 150dpi' }, { value: 'printer', label: 'Printer 300dpi' }, { value: 'prepress', label: 'Prepress HQ' }]} />
        </Field>
      </div>
    </ToolShell>
  )
}

function WatermarkTool(): JSX.Element {
  const { files, add, remove } = useToolFiles({ accept: acceptCategory('pdf') })
  const [type, setType] = useState<'text' | 'image'>('text')
  const [text, setText] = useState('CONFIDENTIAL')
  const [font, setFont] = useState<'Helvetica' | 'Times' | 'Courier'>('Helvetica')
  const [size, setSize] = useState(48)
  const [opacity, setOpacity] = useState(0.25)
  const [angle, setAngle] = useState(45)
  const [color, setColor] = useState('#E8823C')
  const [position, setPosition] = useState<WatermarkPosition>('center')
  const [imagePath, setImagePath] = useState<string | null>(null)
  const f = files[0]
  const pickImage = async (): Promise<void> => {
    const p = await window.morphix.openFiles()
    if (p[0]) setImagePath(p[0])
  }
  const run = (): void =>
    void runTool('pdf.watermark', [f.path], 'pdf', { watermark: { type, text, font, fontSize: size, opacity, angle, color, position, imagePath: imagePath ?? undefined } }, `Watermark ${f.name}`)
  return (
    <ToolShell
      title="Add Watermark"
      desc="Stamp a text or image watermark on every page."
      footer={<RunButton label="Add Watermark" disabled={!f || (type === 'image' && !imagePath)} onClick={run} />}
    >
      <div className="flex max-w-xl flex-col gap-4">
        <FilePicker files={files} onAdd={add} onRemove={remove} />
        <Field label="Type">
          <Segmented value={type} onChange={setType} options={[{ value: 'text', label: 'Text' }, { value: 'image', label: 'Image' }]} />
        </Field>
        {type === 'text' ? (
          <>
            <Field label="Watermark text">
              <input className="input" value={text} onChange={(e) => setText(e.target.value)} />
            </Field>
            <Field label="Font">
              <Select value={font} onChange={(v) => setFont(v as 'Helvetica' | 'Times' | 'Courier')} options={[{ value: 'Helvetica', label: 'Helvetica' }, { value: 'Times', label: 'Times Roman' }, { value: 'Courier', label: 'Courier' }]} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={`Font size · ${size}`}><Slider value={size} min={12} max={120} onChange={setSize} /></Field>
              <Field label={`Opacity · ${Math.round(opacity * 100)}%`}><Slider value={opacity} min={0.05} max={1} step={0.05} onChange={setOpacity} /></Field>
              <Field label={`Angle · ${angle}°`}><Slider value={angle} min={0} max={90} onChange={setAngle} /></Field>
              <Field label="Colour"><input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-9 w-full rounded-lg border border-border bg-base" /></Field>
            </div>
          </>
        ) : (
          <Field label="Watermark image">
            <Button variant="ghost" onClick={pickImage}>{imagePath ? 'Change image' : 'Choose PNG / JPG'}</Button>
            {imagePath && <span className="mono mt-1 truncate text-[11px] text-muted">{imagePath}</span>}
          </Field>
        )}
        <Field label="Position">
          <Select value={position} onChange={(v) => setPosition(v as WatermarkPosition)} options={[
            { value: 'center', label: 'Center' }, { value: 'tile', label: 'Tiled' }, { value: 'top-left', label: 'Top left' }, { value: 'top-right', label: 'Top right' }, { value: 'bottom-left', label: 'Bottom left' }, { value: 'bottom-right', label: 'Bottom right' }
          ]} />
        </Field>
      </div>
    </ToolShell>
  )
}

function PasswordTool({ mode }: { mode: 'protect' | 'unlock' }): JSX.Element {
  const { files, add, remove } = useToolFiles({ accept: acceptCategory('pdf') })
  const [pw, setPw] = useState('')
  const f = files[0]
  const op = mode === 'protect' ? 'pdf.protect' : 'pdf.unlock'
  return (
    <ToolShell
      title={mode === 'protect' ? 'Protect PDF' : 'Unlock PDF'}
      desc={mode === 'protect' ? 'Add a password to a PDF (requires qpdf).' : 'Remove password protection (requires qpdf).'}
      footer={<RunButton label={mode === 'protect' ? 'Protect PDF' : 'Unlock PDF'} disabled={!f || !pw} onClick={() => runTool(op, [f.path], 'pdf', { password: pw }, `${mode} ${f.name}`)} />}
    >
      <div className="flex max-w-md flex-col gap-4">
        <FilePicker files={files} onAdd={add} onRemove={remove} />
        <Field label={mode === 'protect' ? 'New password' : 'Current password'}>
          <input className="input" type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="••••••••" />
        </Field>
      </div>
    </ToolShell>
  )
}

function Pdf2ImgTool(): JSX.Element {
  const { files, add, remove } = useToolFiles({ accept: acceptCategory('pdf') })
  const [fmt, setFmt] = useState<'png' | 'jpg'>('png')
  const [dpi, setDpi] = useState(150)
  const f = files[0]
  return (
    <ToolShell
      title="PDF to Images"
      desc="Export each page as an image at the chosen DPI."
      footer={<RunButton label="Export Images" disabled={!f} onClick={() => runTool('pdf.toImages', [f.path], fmt, { dpi }, `${f.name} → ${fmt.toUpperCase()}`)} />}
    >
      <div className="flex max-w-xl flex-col gap-4">
        <FilePicker files={files} onAdd={add} onRemove={remove} />
        <Field label="Format">
          <Segmented value={fmt} onChange={setFmt} options={[{ value: 'png', label: 'PNG' }, { value: 'jpg', label: 'JPG' }]} />
        </Field>
        <Field label={`DPI · ${dpi}`} hint="Higher = sharper & larger"><Slider value={dpi} min={72} max={600} step={6} onChange={setDpi} /></Field>
        {f && <PdfPageGrid url={window.morphix.fileUrl(f.path)} mode="select" />}
      </div>
    </ToolShell>
  )
}

function Img2PdfTool(): JSX.Element {
  const { files, add, remove, reorder } = useToolFiles({ multiple: true, accept: acceptCategory('image') })
  return (
    <ToolShell
      title="Images to PDF"
      desc="Combine images into a single PDF — drag to reorder."
      footer={<RunButton label="Create PDF" disabled={!files.length} onClick={() => runTool('image.toPdf', files.map((f) => f.path), 'pdf', { order: files.map((f) => f.path) }, `${files.length} images → PDF`)} />}
    >
      <FilePicker files={files} onAdd={add} onRemove={remove} onReorder={reorder} multiple hint="PNG, JPG, WebP…" />
    </ToolShell>
  )
}

function PageNumbersTool(): JSX.Element {
  const { files, add, remove } = useToolFiles({ accept: acceptCategory('pdf') })
  const [format, setFormat] = useState<PageNumberFormat>('1')
  const [position, setPosition] = useState<PageNumberPosition>('bottom-center')
  const [fontSize, setFontSize] = useState(11)
  const [startAt, setStartAt] = useState(1)
  const f = files[0]
  return (
    <ToolShell
      title="Add Page Numbers"
      desc="Insert page numbers with a chosen format and position."
      footer={<RunButton label="Add Page Numbers" disabled={!f} onClick={() => runTool('pdf.pageNumbers', [f.path], 'pdf', { pageNumber: { format, position, fontSize, startAt } }, `Number ${f.name}`)} />}
    >
      <div className="flex max-w-xl flex-col gap-4">
        <FilePicker files={files} onAdd={add} onRemove={remove} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Format">
            <Select value={format} onChange={(v) => setFormat(v as PageNumberFormat)} options={[{ value: '1', label: '1, 2, 3' }, { value: 'i', label: 'i, ii, iii' }, { value: 'I', label: 'I, II, III' }, { value: 'a', label: 'a, b, c' }, { value: 'A', label: 'A, B, C' }]} />
          </Field>
          <Field label="Position">
            <Select value={position} onChange={(v) => setPosition(v as PageNumberPosition)} options={[{ value: 'bottom-center', label: 'Bottom center' }, { value: 'bottom-right', label: 'Bottom right' }, { value: 'bottom-left', label: 'Bottom left' }, { value: 'top-center', label: 'Top center' }, { value: 'top-right', label: 'Top right' }, { value: 'top-left', label: 'Top left' }]} />
          </Field>
          <Field label={`Font size · ${fontSize}`}><Slider value={fontSize} min={8} max={24} onChange={setFontSize} /></Field>
          <Field label="Start at"><NumberInput value={startAt} min={1} onChange={setStartAt} /></Field>
        </div>
      </div>
    </ToolShell>
  )
}

export function PdfToolsView(): JSX.Element {
  const activeTool = useStore((s) => s.activeTool)
  switch (activeTool) {
    case 'merge':
      return <MergeTool />
    case 'split':
      return <SplitTool />
    case 'remove':
      return <PagesTool mode="remove" />
    case 'extract':
      return <PagesTool mode="extract" />
    case 'rotate':
      return <RotateTool />
    case 'compress':
      return <CompressTool />
    case 'watermark':
      return <WatermarkTool />
    case 'protect':
      return <PasswordTool mode="protect" />
    case 'unlock':
      return <PasswordTool mode="unlock" />
    case 'pdf2img':
      return <Pdf2ImgTool />
    case 'img2pdf':
      return <Img2PdfTool />
    case 'pageNumbers':
      return <PageNumbersTool />
    default:
      return <ToolGrid title="PDF Tools" desc="Everything you need to wrangle PDFs — merge, split, protect, watermark and more." tools={PDF_TOOLS} />
  }
}

void TOOL
void acceptExt
