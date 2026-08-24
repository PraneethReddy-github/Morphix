import type { FileCategory, JobOptions } from '@shared/types'
import { categoryForExt } from '@shared/formats'
import { Field, Slider, Select, NumberInput, Toggle } from '../ui'

const RES_PRESETS = [
  { value: '', label: 'Source' },
  { value: '3840x2160', label: '4K · 2160p' },
  { value: '1920x1080', label: '1080p' },
  { value: '1280x720', label: '720p' },
  { value: '854x480', label: '480p' }
]
const BITRATES = ['64k', '128k', '192k', '256k', '320k'].map((b) => ({ value: b, label: b.replace('k', ' kbps') }))
const LOSSY = new Set(['jpg', 'jpeg', 'webp', 'avif'])

export function AdvancedOptions({
  inputCategory,
  inputExt,
  target,
  options,
  onChange
}: {
  inputCategory: FileCategory
  inputExt: string
  target: string
  options: JobOptions
  onChange: (patch: Partial<JobOptions>) => void
}): JSX.Element {
  const targetCat = categoryForExt(target)
  const blocks: JSX.Element[] = []

  // Images (input image, or any source → image raster)
  if (inputCategory === 'image' || (inputCategory !== 'video' && targetCat === 'image' && inputCategory !== 'pdf')) {
    if (LOSSY.has(target)) {
      blocks.push(
        <Field key="q" label={`Quality · ${options.quality ?? 82}`}>
          <Slider value={options.quality ?? 82} min={1} max={100} onChange={(v) => onChange({ quality: v })} />
        </Field>
      )
    }
    blocks.push(
      <div key="wh" className="grid grid-cols-2 gap-2">
        <Field label="Width (px)">
          <NumberInput value={options.width ?? ('' as const)} placeholder="auto" min={1} onChange={(v) => onChange({ width: v || undefined })} />
        </Field>
        <Field label="Height (px)">
          <NumberInput value={options.height ?? ('' as const)} placeholder="auto" min={1} onChange={(v) => onChange({ height: v || undefined })} />
        </Field>
      </div>
    )
    blocks.push(
      <Toggle
        key="ar"
        checked={options.maintainAspect !== false}
        onChange={(b) => onChange({ maintainAspect: b })}
        label="Maintain aspect ratio"
      />
    )
  }

  // Video → video
  if (inputCategory === 'video' && targetCat === 'video') {
    blocks.push(
      <Field key="crf" label={`Quality (CRF ${options.crf ?? 23}) · lower = better`}>
        <Slider value={options.crf ?? 23} min={14} max={40} onChange={(v) => onChange({ crf: v })} />
      </Field>
    )
    blocks.push(
      <Field key="res" label="Resolution">
        <Select value={options.resolution ?? ''} options={RES_PRESETS} onChange={(v) => onChange({ resolution: v || null })} />
      </Field>
    )
    blocks.push(
      <Field key="fps" label="Frame rate (FPS)">
        <Select
          value={String(options.fps ?? '')}
          options={[{ value: '', label: 'Source' }, ...[24, 30, 48, 60].map((f) => ({ value: String(f), label: `${f} fps` }))]}
          onChange={(v) => onChange({ fps: v ? parseInt(v, 10) : null })}
        />
      </Field>
    )
  }

  // Audio output (video→audio extract, or audio→audio)
  if (targetCat === 'audio') {
    blocks.push(
      <Field key="br" label="Bitrate">
        <Select value={options.bitrate ?? '192k'} options={BITRATES} onChange={(v) => onChange({ bitrate: v })} />
      </Field>
    )
    if (inputCategory === 'audio') {
      blocks.push(
        <Field key="sr" label="Sample rate">
          <Select
            value={String(options.sampleRate ?? '')}
            options={[{ value: '', label: 'Source' }, ...[22050, 44100, 48000].map((s) => ({ value: String(s), label: `${s / 1000} kHz` }))]}
            onChange={(v) => onChange({ sampleRate: v ? parseInt(v, 10) : undefined })}
          />
        </Field>
      )
    }
  }

  // PDF → images
  if (inputCategory === 'pdf' && targetCat === 'image') {
    blocks.push(
      <Field key="dpi" label={`DPI · ${options.dpi ?? 150}`} hint="Higher DPI = sharper, larger files">
        <Slider value={options.dpi ?? 150} min={72} max={600} step={6} onChange={(v) => onChange({ dpi: v })} />
      </Field>
    )
    blocks.push(
      <Field key="pr" label="Page range" hint="Blank = all pages. e.g. 1-3, 5, 8-10">
        <input
          className="input"
          placeholder="all pages"
          value={options.pageRange ?? ''}
          onChange={(e) => onChange({ pageRange: e.target.value })}
        />
      </Field>
    )
  }

  // GIF output controls (video → gif)
  if (inputCategory === 'video' && target === 'gif') {
    blocks.push(
      <Field key="gw" label={`GIF width · ${options.width ?? 480}px`}>
        <Slider value={options.width ?? 480} min={120} max={1080} step={20} onChange={(v) => onChange({ width: v })} />
      </Field>
    )
    blocks.push(
      <Field key="gfps" label={`GIF frame rate · ${options.fps ?? 12} fps`}>
        <Slider value={options.fps ?? 12} min={5} max={30} onChange={(v) => onChange({ fps: v })} />
      </Field>
    )
  }

  if (!blocks.length) {
    return <p className="text-[12px] text-muted">No additional options for this conversion.</p>
  }
  return <div className="flex flex-col gap-3">{blocks}</div>
}
