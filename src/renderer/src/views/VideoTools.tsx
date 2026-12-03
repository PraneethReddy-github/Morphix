import type { FileRef } from '@shared/types'
import { CRF_PRESETS, RESOLUTION_PRESETS } from '@shared/formats'
import { formatDuration } from '@shared/naming'
import { useStore, useOptions } from '../store'
import { DropZone } from '../components/DropZone'
import { FileList } from '../components/FileList'
import { ActionBar } from '../components/ActionBar'
import { Button, Check, Field, Group, Input, Select, Slider, Empty } from '../components/ui'
import { VideoView } from '../preview/viewers'

export function VideoToolsView(): JSX.Element {
  const tool = useStore((s) => s.tool)
  const files = useStore((s) => s.files)
  const selected = useStore((s) => s.selected)
  const engines = useStore((s) => s.engines)
  const options = useStore((s) => s.options)
  const setOptions = useStore((s) => s.setOptions)
  const preview = useStore((s) => s.preview)
  const jobs = useStore((s) => s.jobs)

  const file = files.find((f) => f.id === selected) ?? files[0]
  const o = file ? (options[file.id] ?? {}) : {}
  const job = file ? jobs[file.id] : undefined
  const busy = job?.stage === 'running'

  if (!engines?.ffmpeg.found) {
    return <Empty>ffmpeg not found — video tools are disabled.</Empty>
  }

  return (
    <div className="flex flex-col h-full min-h-0">
      <DropZone accept="MP4 · MKV · AVI · MOV · WEBM" />

      {files.length > 0 && file && (
        <>
          <div className="shrink-0 max-h-[140px] overflow-auto border-b border-line">
            <FileList />
          </div>

          <div className="flex-1 min-h-0 flex flex-col">
            <div className="shrink-0 p-3 border-b border-line overflow-y-auto max-h-[400px]">
              <Options file={file} />

              {/* Full encodes are slow — judge the real quality on a 10s sample first. */}
              <div className="mt-4 pt-3 border-t border-line space-y-2">
                <Button
                  className="w-full justify-center"
                  disabled={busy}
                  onClick={() => {
                    setOptions(file.id, { sampleOnly: true })
                    void preview(file.id)
                  }}
                >
                  {busy ? 'Rendering…' : 'Render 10s preview'}
                </Button>
                <p className="text-xs text-muted">
                  Encodes a 10-second sample from the middle at these exact settings, so you can judge quality before
                  committing to the full encode.
                </p>
              </div>
            </div>

            <div className="flex-1 min-h-0 relative">
              {tool === 'video.trim' ? (
                <VideoView
                  path={file.path}
                  trim={{ start: o.start ?? 0, end: o.end ?? (file.meta.duration ?? 0), duration: file.meta.duration ?? 0 }}
                  onTrim={(t) => setOptions(file.id, t)}
                />
              ) : (
                <VideoView path={file.path} />
              )}
            </div>
          </div>

          <ActionBar label="Render" />
        </>
      )}
    </div>
  )
}

function Options({ file }: { file: FileRef }): JSX.Element {
  const tool = useStore((s) => s.tool)
  const o = useOptions(file.id)
  const setOptions = useStore((s) => s.setOptions)
  // Any option change invalidates a sample render — the next run is the real thing.
  const set = (patch: Record<string, unknown>): void => setOptions(file.id, { ...patch, sampleOnly: false })
  const dur = file.meta.duration ?? 0

  switch (tool) {
    case 'video.trim':
      return (
        <Group title="Trim">
          <div className="grid grid-cols-2 gap-2">
            <Field label="Start" hint={formatDuration(o.start ?? 0)}>
              <Input
                type="number"
                step={0.1}
                min={0}
                max={dur}
                className="mono"
                value={o.start ?? 0}
                onChange={(e) => set({ start: Number(e.target.value) })}
              />
            </Field>
            <Field label="End" hint={formatDuration(o.end ?? dur)}>
              <Input
                type="number"
                step={0.1}
                min={0}
                max={dur}
                className="mono"
                value={o.end ?? dur}
                onChange={(e) => set({ end: Number(e.target.value) })}
              />
            </Field>
          </div>
          <p className="text-xs text-muted mono">
            {formatDuration(dur)} → {formatDuration(Math.max(0, (o.end ?? dur) - (o.start ?? 0)))}
          </p>
          <Check
            checked={o.reencode !== false}
            onChange={(v) => set({ reencode: v })}
            label="Frame-accurate (re-encode)"
          />
          <p className="text-xs text-muted">Uncheck for an instant, keyframe-aligned cut with no re-encode.</p>
        </Group>
      )

    case 'video.compress':
      return (
        <Group title="Compress">
          <Field label="Quality">
            <Select value={o.crf ?? 23} onChange={(e) => set({ crf: Number(e.target.value) })}>
              {CRF_PRESETS.map((p) => (
                <option key={p.crf} value={p.crf}>
                  {p.label} — CRF {p.crf}
                </option>
              ))}
            </Select>
          </Field>
          <Slider label="CRF" min={0} max={51} value={o.crf ?? 23} onChange={(v) => set({ crf: v })} />
          <p className="text-xs text-muted">Lower CRF = better quality and a bigger file.</p>
          <Resolution o={o} set={set} />
          <Field label="Encoder preset">
            <Select value={o.preset ?? 'medium'} onChange={(e) => set({ preset: e.target.value })}>
              {['ultrafast', 'veryfast', 'fast', 'medium', 'slow', 'veryslow'].map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </Select>
          </Field>
        </Group>
      )

    case 'video.convert':
      return (
        <Group title="Convert">
          <Field label="Format">
            <Select value={o.target ?? 'mp4'} onChange={(e) => set({ target: e.target.value })}>
              {['mp4', 'mkv', 'mov', 'webm'].map((t) => (
                <option key={t} value={t}>
                  {t.toUpperCase()}
                </option>
              ))}
            </Select>
          </Field>
          <Resolution o={o} set={set} />
          <Slider label="Quality" min={1} max={100} value={o.quality ?? 80} unit="%" onChange={(v) => set({ quality: v })} />
        </Group>
      )

    case 'video.extractAudio':
      return (
        <Group title="Extract audio">
          <Field label="Format">
            <Select value={o.target ?? 'mp3'} onChange={(e) => set({ target: e.target.value })}>
              {['mp3', 'wav', 'flac', 'aac', 'ogg', 'opus'].map((t) => (
                <option key={t} value={t}>
                  {t.toUpperCase()}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Bitrate">
            <Select value={o.bitrate ?? 192} onChange={(e) => set({ bitrate: Number(e.target.value) })}>
              {[64, 96, 128, 160, 192, 256, 320].map((b) => (
                <option key={b} value={b}>
                  {b} kbps
                </option>
              ))}
            </Select>
          </Field>
        </Group>
      )

    case 'video.resolution':
      return (
        <Group title="Resolution / FPS">
          <Resolution o={o} set={set} />
          <Field label="FPS">
            <Select value={o.fps ?? 0} onChange={(e) => set({ fps: Number(e.target.value) })}>
              <option value={0}>Original{file.meta.fps ? ` — ${file.meta.fps}` : ''}</option>
              {[24, 25, 30, 50, 60].map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </Select>
          </Field>
        </Group>
      )

    case 'video.subtitles':
      return (
        <Group title="Subtitles">
          <Field label="Subtitle file" hint="SRT or VTT">
            <Input
              className="mono text-xs"
              placeholder="/path/to/subs.srt"
              value={o.subPath ?? ''}
              onChange={(e) => set({ subPath: e.target.value })}
            />
          </Field>
          <Field label="Mode">
            <Select value={o.mode ?? 'soft'} onChange={(e) => set({ mode: e.target.value })}>
              <option value="soft">Soft — a toggleable subtitle track</option>
              <option value="hard">Hard — burned into the picture</option>
            </Select>
          </Field>
          <p className="text-xs text-muted">
            {o.mode === 'hard'
              ? 'Burning re-encodes the video and cannot be undone.'
              : 'Soft muxing is instant and keeps the video stream untouched.'}
          </p>
        </Group>
      )

    case 'video.gif':
      return (
        <Group title="Video → GIF">
          <Slider label="FPS" min={5} max={30} value={o.fps ?? 12} onChange={(v) => set({ fps: v })} />
          <Slider label="Width" min={120} max={1280} step={20} value={o.width ?? 480} unit="px" onChange={(v) => set({ width: v })} />
          <div className="grid grid-cols-2 gap-2">
            <Field label="Start">
              <Input
                type="number"
                step={0.1}
                className="mono"
                value={o.start ?? 0}
                onChange={(e) => set({ start: Number(e.target.value) })}
              />
            </Field>
            <Field label="End">
              <Input
                type="number"
                step={0.1}
                className="mono"
                value={o.end ?? dur}
                onChange={(e) => set({ end: Number(e.target.value) })}
              />
            </Field>
          </div>
          <p className="text-xs text-muted">Uses a generated palette — bigger file, far better colour.</p>
        </Group>
      )

    default:
      return <Empty>Select a tool.</Empty>
  }
}

function Resolution({
  o,
  set
}: {
  o: Record<string, any>
  set: (p: Record<string, unknown>) => void
}): JSX.Element {
  return (
    <Field label="Resolution">
      <Select value={o.resolutionHeight ?? 0} onChange={(e) => set({ resolutionHeight: Number(e.target.value) })}>
        {RESOLUTION_PRESETS.map((r) => (
          <option key={r.height} value={r.height}>
            {r.label}
          </option>
        ))}
      </Select>
    </Field>
  )
}
