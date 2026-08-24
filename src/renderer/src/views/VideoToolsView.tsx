import { useRef, useState } from 'react'
import { Play, Pause, FlagTriangleRight, FlagTriangleLeft, FileText } from 'lucide-react'
import type { JobOptions } from '@shared/types'
import { useStore } from '../store/useStore'
import { VIDEO_TOOLS } from '../lib/nav'
import { runTool } from '../lib/runTool'
import { ToolGrid, ToolShell, FilePicker, RunButton, useToolFiles, acceptCategory, acceptExt } from '../components/tools/ToolKit'
import { Field, Select, Slider, Segmented, Button } from '../components/ui'
import { humanDuration } from '../lib/format'

function TrimTool(): JSX.Element {
  const { files, add, remove } = useToolFiles({ accept: acceptCategory('video') })
  const f = files[0]
  const videoRef = useRef<HTMLVideoElement>(null)
  const [dur, setDur] = useState(0)
  const [cur, setCur] = useState(0)
  const [inP, setInP] = useState(0)
  const [outP, setOutP] = useState(0)
  const [playing, setPlaying] = useState(false)

  const onLoaded = (): void => {
    const d = videoRef.current?.duration ?? 0
    setDur(d)
    setOutP(d)
  }
  const seek = (t: number): void => {
    if (videoRef.current) videoRef.current.currentTime = t
    setCur(t)
  }
  return (
    <ToolShell title="Trim Video" desc="Set in and out points, then export the clip." footer={<RunButton label="Trim Video" disabled={!f || outP <= inP} onClick={() => runTool('video.trim', [f.path], f.ext, { startTime: inP, endTime: outP }, `Trim ${f.name}`)} />}>
      {!f ? (
        <FilePicker files={files} onAdd={add} onRemove={remove} />
      ) : (
        <div className="flex flex-col items-center gap-4">
          <video ref={videoRef} src={window.morphix.fileUrl(f.path)} onLoadedMetadata={onLoaded} onTimeUpdate={() => setCur(videoRef.current?.currentTime ?? 0)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} className="max-h-[46vh] rounded-lg border border-border bg-black" />
          <div className="w-full max-w-2xl">
            <input type="range" className="slider w-full" min={0} max={dur || 0} step={0.05} value={cur} onChange={(e) => seek(parseFloat(e.target.value))} style={{ background: `linear-gradient(to right, var(--accent-start) ${(inP / (dur || 1)) * 100}%, var(--accent-end) ${(outP / (dur || 1)) * 100}%, var(--bg-hover) ${(outP / (dur || 1)) * 100}%)` }} />
            <div className="mt-2 flex items-center justify-between">
              <Button variant="ghost" onClick={() => videoRef.current?.[playing ? 'pause' : 'play']()}>{playing ? <Pause size={14} /> : <Play size={14} />}<span className="mono">{humanDuration(cur)} / {humanDuration(dur)}</span></Button>
              <div className="flex items-center gap-2">
                <Button variant="ghost" onClick={() => setInP(cur)}><FlagTriangleLeft size={14} /> Set In ({humanDuration(inP)})</Button>
                <Button variant="ghost" onClick={() => setOutP(cur)}><FlagTriangleRight size={14} /> Set Out ({humanDuration(outP)})</Button>
              </div>
            </div>
            <p className="mono mt-1 text-center text-[11px] text-muted">Clip: {humanDuration(inP)} → {humanDuration(outP)} ({humanDuration(Math.max(0, outP - inP))})</p>
          </div>
        </div>
      )}
    </ToolShell>
  )
}

const RES = [
  { value: '', label: 'Source' },
  { value: '3840x2160', label: '4K · 2160p' },
  { value: '1920x1080', label: '1080p' },
  { value: '1280x720', label: '720p' },
  { value: '854x480', label: '480p' }
]

function CompressTool(): JSX.Element {
  const { files, add, remove } = useToolFiles({ accept: acceptCategory('video') })
  const [preset, setPreset] = useState<'low' | 'medium' | 'high' | 'custom'>('medium')
  const [crf, setCrf] = useState(24)
  const [res, setRes] = useState('')
  const f = files[0]
  const opts: JobOptions = { compressPreset: preset, crf: preset === 'custom' ? crf : undefined, resolution: res || null }
  return (
    <ToolShell title="Compress Video" desc="Shrink file size with quality and resolution presets." footer={<RunButton label="Compress Video" disabled={!f} onClick={() => runTool('video.compress', [f.path], f.ext, opts, `Compress ${f.name}`)} />}>
      <div className="flex max-w-xl flex-col gap-4">
        <FilePicker files={files} onAdd={add} onRemove={remove} />
        <Field label="Quality preset">
          <Segmented value={preset} onChange={setPreset} options={[{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }, { value: 'custom', label: 'Custom' }]} />
        </Field>
        {preset === 'custom' && <Field label={`CRF · ${crf} (lower = better quality)`}><Slider value={crf} min={14} max={40} onChange={setCrf} /></Field>}
        <Field label="Resolution"><Select value={res} onChange={setRes} options={RES} /></Field>
      </div>
    </ToolShell>
  )
}

function ExtractAudioTool(): JSX.Element {
  const { files, add, remove } = useToolFiles({ accept: acceptCategory('video') })
  const [fmt, setFmt] = useState('mp3')
  const [bitrate, setBitrate] = useState('192k')
  const f = files[0]
  return (
    <ToolShell title="Extract Audio" desc="Pull the audio track out of a video." footer={<RunButton label="Extract Audio" disabled={!f} onClick={() => runTool('video.extractAudio', [f.path], fmt, { bitrate }, `${f.name} → ${fmt.toUpperCase()}`)} />}>
      <div className="flex max-w-xl flex-col gap-4">
        <FilePicker files={files} onAdd={add} onRemove={remove} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Audio format"><Select value={fmt} onChange={setFmt} options={['mp3', 'wav', 'flac', 'aac'].map((x) => ({ value: x, label: x.toUpperCase() }))} /></Field>
          {fmt !== 'wav' && fmt !== 'flac' && <Field label="Bitrate"><Select value={bitrate} onChange={setBitrate} options={['128k', '192k', '256k', '320k'].map((b) => ({ value: b, label: b.replace('k', ' kbps') }))} /></Field>}
        </div>
      </div>
    </ToolShell>
  )
}

function ResolutionTool(): JSX.Element {
  const { files, add, remove } = useToolFiles({ accept: acceptCategory('video') })
  const [res, setRes] = useState('1280x720')
  const [fps, setFps] = useState('')
  const f = files[0]
  return (
    <ToolShell title="Change Resolution / FPS" desc="Re-scale and re-time a video." footer={<RunButton label="Apply" disabled={!f} onClick={() => runTool('video.resolution', [f.path], f.ext, { resolution: res || null, fps: fps ? parseInt(fps, 10) : null }, `Rescale ${f.name}`)} />}>
      <div className="flex max-w-xl flex-col gap-4">
        <FilePicker files={files} onAdd={add} onRemove={remove} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Resolution"><Select value={res} onChange={setRes} options={RES.filter((r) => r.value)} /></Field>
          <Field label="Frame rate"><Select value={fps} onChange={setFps} options={[{ value: '', label: 'Source' }, ...[24, 30, 48, 60].map((x) => ({ value: String(x), label: `${x} fps` }))]} /></Field>
        </div>
      </div>
    </ToolShell>
  )
}

function SubtitlesTool(): JSX.Element {
  const { files, add, remove } = useToolFiles({ accept: acceptCategory('video') })
  const [subPath, setSubPath] = useState<string | null>(null)
  const [mode, setMode] = useState<'hard' | 'soft'>('soft')
  const f = files[0]
  const pickSub = async (): Promise<void> => {
    const p = await window.morphix.openFiles()
    if (p[0]) setSubPath(p[0])
  }
  return (
    <ToolShell title="Add Subtitles" desc="Burn-in (hard) or mux (soft) an SRT / VTT file." footer={<RunButton label="Add Subtitles" disabled={!f || !subPath} onClick={() => runTool('video.subtitles', [f.path], mode === 'soft' ? 'mp4' : f.ext, { subtitlePath: subPath!, subtitleMode: mode }, `Subtitle ${f.name}`)} />}>
      <div className="flex max-w-xl flex-col gap-4">
        <FilePicker files={files} onAdd={add} onRemove={remove} />
        <Field label="Subtitle file">
          <Button variant="ghost" onClick={pickSub}><FileText size={14} /> {subPath ? 'Change subtitle' : 'Choose SRT / VTT'}</Button>
          {subPath && <span className="mono mt-1 truncate text-[11px] text-muted">{subPath}</span>}
        </Field>
        <Field label="Mode">
          <Segmented value={mode} onChange={setMode} options={[{ value: 'soft', label: 'Soft (toggleable)' }, { value: 'hard', label: 'Hard (burned in)' }]} />
        </Field>
      </div>
    </ToolShell>
  )
}

function GifTool(): JSX.Element {
  const [dir, setDir] = useState<'toGif' | 'toVideo'>('toGif')
  const vid = useToolFiles({ accept: acceptCategory('video') })
  const gif = useToolFiles({ accept: acceptExt('gif') })
  const [width, setWidth] = useState(480)
  const [fps, setFps] = useState(12)
  const active = dir === 'toGif' ? vid : gif
  const f = active.files[0]
  const run = (): void => {
    if (dir === 'toGif') runTool('video.toGif', [f.path], 'gif', { width, fps }, `${f.name} → GIF`)
    else runTool('gif.toVideo', [f.path], 'mp4', {}, `${f.name} → MP4`)
  }
  return (
    <ToolShell title="GIF ↔ Video" desc="Convert a video to an animated GIF, or a GIF to MP4." footer={<RunButton label={dir === 'toGif' ? 'Create GIF' : 'Create Video'} disabled={!f} onClick={run} />}>
      <div className="flex max-w-xl flex-col gap-4">
        <Segmented value={dir} onChange={setDir} options={[{ value: 'toGif', label: 'Video → GIF' }, { value: 'toVideo', label: 'GIF → Video' }]} />
        <FilePicker files={active.files} onAdd={active.add} onRemove={active.remove} />
        {dir === 'toGif' && f && (
          <div className="grid grid-cols-2 gap-3">
            <Field label={`Width · ${width}px`}><Slider value={width} min={120} max={1080} step={20} onChange={setWidth} /></Field>
            <Field label={`Frame rate · ${fps} fps`}><Slider value={fps} min={5} max={30} onChange={setFps} /></Field>
          </div>
        )}
      </div>
    </ToolShell>
  )
}

export function VideoToolsView(): JSX.Element {
  const activeTool = useStore((s) => s.activeTool)
  switch (activeTool) {
    case 'trim':
      return <TrimTool />
    case 'compress':
      return <CompressTool />
    case 'extractAudio':
      return <ExtractAudioTool />
    case 'resolution':
      return <ResolutionTool />
    case 'subtitles':
      return <SubtitlesTool />
    case 'gif':
      return <GifTool />
    default:
      return <ToolGrid title="Video Tools" desc="Trim, compress, extract audio, rescale and more." tools={VIDEO_TOOLS} />
  }
}
