import type { FileRef } from '@shared/types'
import { formatDuration } from '@shared/naming'
import { GROUP_ID, useStore, useOptions } from '../store'
import { DropZone } from '../components/DropZone'
import { FileList } from '../components/FileList'
import { ActionBar } from '../components/ActionBar'
import { Check, Field, Group, Input, Select, Empty } from '../components/ui'
import { AudioView } from '../preview/viewers'

const FORMATS = ['mp3', 'wav', 'flac', 'aac', 'ogg', 'opus']

export function AudioToolsView(): JSX.Element {
  const tool = useStore((s) => s.tool)
  const files = useStore((s) => s.files)
  const selected = useStore((s) => s.selected)
  const engines = useStore((s) => s.engines)
  const options = useStore((s) => s.options)
  const setOptions = useStore((s) => s.setOptions)

  const file = files.find((f) => f.id === selected) ?? files[0]
  const merge = tool === 'audio.merge'
  const o = file ? (options[merge ? GROUP_ID : file.id] ?? {}) : {}

  if (!engines?.ffmpeg.found) return <Empty>ffmpeg not found — audio tools are disabled.</Empty>

  return (
    <div className="flex flex-col h-full min-h-0">
      <DropZone accept={tool === 'video.extractAudio' ? 'MP4 · MKV · MOV · WEBM' : 'MP3 · WAV · FLAC · AAC · OGG · OPUS'} />

      {files.length > 0 && file && (
        <>
          <div className="shrink-0 max-h-[160px] overflow-auto border-b border-line">
            <FileList reorderable={merge} />
          </div>

          <div className="flex-1 min-h-0 flex flex-col">
            <div className="shrink-0 p-3 border-b border-line overflow-y-auto max-h-[300px]">
              <Options file={file} jobId={merge ? GROUP_ID : file.id} />
            </div>

            <div className="flex-1 min-h-0 relative">
              {tool === 'audio.trim' ? (
                <AudioView
                  path={file.path}
                  trim={{ start: o.start ?? 0, end: o.end ?? (file.meta.duration ?? 0) }}
                  onTrim={(t) => setOptions(file.id, t)}
                />
              ) : (
                <AudioView path={file.path} />
              )}
            </div>
          </div>

          <ActionBar label="Render" />
        </>
      )}
    </div>
  )
}

function Options({ file, jobId }: { file: FileRef; jobId: string }): JSX.Element {
  const tool = useStore((s) => s.tool)
  const files = useStore((s) => s.files)
  const o = useOptions(jobId)
  const setOptions = useStore((s) => s.setOptions)
  const set = (patch: Record<string, unknown>): void => setOptions(jobId, patch)
  const dur = file.meta.duration ?? 0

  switch (tool) {
    case 'audio.convert':
      return (
        <Group title="Convert">
          <Field label="Format">
            <Select value={o.target ?? 'mp3'} onChange={(e) => set({ target: e.target.value })}>
              {FORMATS.map((f) => (
                <option key={f} value={f}>
                  {f.toUpperCase()}
                </option>
              ))}
            </Select>
          </Field>
          <Bitrate o={o} set={set} />
        </Group>
      )

    case 'audio.trim':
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
          <p className="text-xs text-muted">Set the markers on the waveform, or type exact seconds.</p>
        </Group>
      )

    case 'audio.merge':
      return (
        <Group title="Merge">
          <p className="text-xs text-muted">
            {files.length} track{files.length === 1 ? '' : 's'} · drag the rows to set the order.
          </p>
          <Field label="Format">
            <Select value={o.target ?? 'mp3'} onChange={(e) => set({ target: e.target.value })}>
              {FORMATS.map((f) => (
                <option key={f} value={f}>
                  {f.toUpperCase()}
                </option>
              ))}
            </Select>
          </Field>
          <Bitrate o={o} set={set} />
        </Group>
      )

    case 'video.extractAudio':
      return (
        <Group title="Extract from video">
          <p className="text-xs text-muted">Pulls the audio track out of a video file.</p>
          <Field label="Format">
            <Select value={o.target ?? 'mp3'} onChange={(e) => set({ target: e.target.value })}>
              {FORMATS.map((f) => (
                <option key={f} value={f}>
                  {f.toUpperCase()}
                </option>
              ))}
            </Select>
          </Field>
          <Bitrate o={o} set={set} />
        </Group>
      )

    case 'audio.bitrate':
      return (
        <Group title="Bitrate">
          <Bitrate o={o} set={set} />
          <p className="text-xs text-muted mono">
            {file.meta.bitrate ? `${Math.round(file.meta.bitrate / 1000)} kbps → ${o.bitrate ?? 192} kbps` : ''}
          </p>
        </Group>
      )

    case 'audio.normalize':
      return (
        <Group title="Normalize">
          <p className="text-xs text-muted">
            EBU R128 loudness normalization to −16 LUFS, measured in a first pass and applied in a second. The measured
            loudness is reported in the diff strip.
          </p>
          <Check checked={o.target !== undefined} onChange={(v) => set({ target: v ? 'mp3' : undefined })} label="Also change format" />
          {o.target !== undefined && (
            <Field label="Format">
              <Select value={o.target ?? 'mp3'} onChange={(e) => set({ target: e.target.value })}>
                {FORMATS.map((f) => (
                  <option key={f} value={f}>
                    {f.toUpperCase()}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </Group>
      )

    default:
      return <Empty>Select a tool.</Empty>
  }
}

function Bitrate({ o, set }: { o: Record<string, any>; set: (p: Record<string, unknown>) => void }): JSX.Element {
  const lossless = ['wav', 'flac'].includes(o.target ?? '')
  return (
    <Field label="Bitrate" hint={lossless ? 'Lossless — bitrate does not apply' : undefined}>
      <Select
        value={o.bitrate ?? 192}
        disabled={lossless}
        onChange={(e) => set({ bitrate: Number(e.target.value) })}
      >
        {[64, 96, 128, 160, 192, 256, 320].map((b) => (
          <option key={b} value={b}>
            {b} kbps
          </option>
        ))}
      </Select>
    </Field>
  )
}
