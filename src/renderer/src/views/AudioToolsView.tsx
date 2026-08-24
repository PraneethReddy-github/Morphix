import { useEffect, useRef, useState } from 'react'
import { Play, Pause, FlagTriangleRight, FlagTriangleLeft, Magnet } from 'lucide-react'
import WaveSurfer from 'wavesurfer.js'
import { conversionTargets, formatLabel } from '@shared/formats'
import { useStore } from '../store/useStore'
import { AUDIO_TOOLS } from '../lib/nav'
import { runTool } from '../lib/runTool'
import { ToolGrid, ToolShell, FilePicker, RunButton, useToolFiles, acceptCategory } from '../components/tools/ToolKit'
import { Field, Select, Segmented, Button } from '../components/ui'
import { humanDuration } from '../lib/format'

const audioTargets = (ext: string): { value: string; label: string }[] => {
  const t = conversionTargets(ext).filter((x) => ['mp3', 'wav', 'flac', 'aac', 'ogg', 'opus'].includes(x))
  return (t.length ? t : ['mp3', 'wav', 'flac', 'aac', 'ogg', 'opus']).map((x) => ({ value: x, label: x.toUpperCase() }))
}
const BITRATES = ['64k', '128k', '192k', '256k', '320k'].map((b) => ({ value: b, label: b.replace('k', ' kbps') }))

function ConvertTool(): JSX.Element {
  const { files, add, remove } = useToolFiles({ accept: acceptCategory('audio') })
  const f = files[0]
  const [target, setTarget] = useState('mp3')
  const [bitrate, setBitrate] = useState('192k')
  useEffect(() => {
    if (f) setTarget(audioTargets(f.ext)[0].value)
  }, [f?.path])
  return (
    <ToolShell title="Convert Audio Format" desc="Convert between audio formats." footer={<RunButton label="Convert" disabled={!f} onClick={() => runTool('audio.convert', [f.path], target, { bitrate }, `${f.name} → ${formatLabel(target)}`)} />}>
      <div className="flex max-w-xl flex-col gap-4">
        <FilePicker files={files} onAdd={add} onRemove={remove} />
        {f && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Convert to"><Select value={target} onChange={setTarget} options={audioTargets(f.ext)} /></Field>
            {!['wav', 'flac'].includes(target) && <Field label="Bitrate"><Select value={bitrate} onChange={setBitrate} options={BITRATES} /></Field>}
          </div>
        )}
      </div>
    </ToolShell>
  )
}

function WaveTrim({ url, onIn, onOut, inP, outP }: { url: string; onIn: (t: number) => void; onOut: (t: number) => void; inP: number; outP: number }): JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const wsRef = useRef<WaveSurfer | null>(null)
  const [playing, setPlaying] = useState(false)
  const [cur, setCur] = useState(0)
  const [dur, setDur] = useState(0)
  useEffect(() => {
    if (!ref.current) return
    const ws = WaveSurfer.create({ container: ref.current, waveColor: '#3a3a48', progressColor: '#e8a06c', cursorColor: '#D2691E', barWidth: 2, barGap: 2, height: 96, normalize: true })
    wsRef.current = ws
    ws.load(url)
    ws.on('ready', () => {
      setDur(ws.getDuration())
      onOut(ws.getDuration())
    })
    ws.on('timeupdate', (t) => setCur(t))
    ws.on('play', () => setPlaying(true))
    ws.on('pause', () => setPlaying(false))
    return () => ws.destroy()
  }, [url])
  return (
    <div className="flex flex-col gap-3">
      <div className="card p-3"><div ref={ref} /></div>
      <div className="flex items-center justify-between">
        <Button variant="ghost" onClick={() => wsRef.current?.playPause()}>{playing ? <Pause size={14} /> : <Play size={14} />}<span className="mono">{humanDuration(cur)} / {humanDuration(dur)}</span></Button>
        <div className="flex items-center gap-2">
          <Button variant="ghost" onClick={() => onIn(cur)}><FlagTriangleLeft size={14} /> Set In ({humanDuration(inP)})</Button>
          <Button variant="ghost" onClick={() => onOut(cur)}><FlagTriangleRight size={14} /> Set Out ({humanDuration(outP)})</Button>
        </div>
      </div>
    </div>
  )
}

function TrimTool(): JSX.Element {
  const { files, add, remove } = useToolFiles({ accept: acceptCategory('audio') })
  const f = files[0]
  const [inP, setInP] = useState(0)
  const [outP, setOutP] = useState(0)
  useEffect(() => {
    setInP(0)
    setOutP(0)
  }, [f?.path])
  return (
    <ToolShell title="Trim Audio" desc="Use the waveform to set in and out points." footer={<RunButton label="Trim Audio" disabled={!f || outP <= inP} onClick={() => runTool('audio.trim', [f.path], f.ext, { startTime: inP, endTime: outP }, `Trim ${f.name}`)} />}>
      {!f ? <FilePicker files={files} onAdd={add} onRemove={remove} /> : <WaveTrim url={window.morphix.fileUrl(f.path)} inP={inP} outP={outP} onIn={setInP} onOut={setOutP} />}
    </ToolShell>
  )
}

function MergeTool(): JSX.Element {
  const { files, add, remove, reorder } = useToolFiles({ multiple: true, accept: acceptCategory('audio') })
  const [target, setTarget] = useState('mp3')
  return (
    <ToolShell title="Merge Audio Files" desc="Concatenate audio files in order." footer={<RunButton label="Merge Audio" disabled={files.length < 2} onClick={() => runTool('audio.merge', files.map((f) => f.path), target, { order: files.map((f) => f.path) }, `Merge ${files.length} files`)} />}>
      <div className="flex flex-col gap-4">
        <FilePicker files={files} onAdd={add} onRemove={remove} onReorder={reorder} multiple hint="At least two audio files" />
        <Field label="Output format" className="max-w-[220px]"><Select value={target} onChange={setTarget} options={['mp3', 'wav', 'flac', 'aac', 'ogg'].map((x) => ({ value: x, label: x.toUpperCase() }))} /></Field>
      </div>
    </ToolShell>
  )
}

function BitrateTool(): JSX.Element {
  const { files, add, remove } = useToolFiles({ accept: acceptCategory('audio') })
  const [bitrate, setBitrate] = useState('192k')
  const f = files[0]
  return (
    <ToolShell title="Change Bitrate" desc="Re-encode audio at a target bitrate." footer={<RunButton label="Apply Bitrate" disabled={!f} onClick={() => runTool('audio.bitrate', [f.path], f.ext === 'wav' || f.ext === 'flac' ? 'mp3' : f.ext, { bitrate }, `${f.name} @ ${bitrate}`)} />}>
      <div className="flex max-w-xl flex-col gap-4">
        <FilePicker files={files} onAdd={add} onRemove={remove} />
        <Field label="Bitrate"><Segmented value={bitrate} onChange={setBitrate} options={BITRATES.map((b) => ({ value: b.value, label: b.value.replace('k', '') }))} /></Field>
      </div>
    </ToolShell>
  )
}

function ExtractFromVideoTool(): JSX.Element {
  const { files, add, remove } = useToolFiles({ accept: acceptCategory('video') })
  const [fmt, setFmt] = useState('mp3')
  const [bitrate, setBitrate] = useState('192k')
  const f = files[0]
  return (
    <ToolShell title="Extract Audio from Video" desc="Save a video’s audio track as a file." footer={<RunButton label="Extract Audio" disabled={!f} onClick={() => runTool('video.extractAudio', [f.path], fmt, { bitrate }, `${f.name} → ${fmt.toUpperCase()}`)} />}>
      <div className="flex max-w-xl flex-col gap-4">
        <FilePicker files={files} onAdd={add} onRemove={remove} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Audio format"><Select value={fmt} onChange={setFmt} options={['mp3', 'wav', 'flac', 'aac'].map((x) => ({ value: x, label: x.toUpperCase() }))} /></Field>
          {!['wav', 'flac'].includes(fmt) && <Field label="Bitrate"><Select value={bitrate} onChange={setBitrate} options={BITRATES} /></Field>}
        </div>
      </div>
    </ToolShell>
  )
}

function NormalizeTool(): JSX.Element {
  const { files, add, remove } = useToolFiles({ accept: acceptCategory('audio') })
  const f = files[0]
  return (
    <ToolShell title="Normalize Volume" desc="Auto-level loudness to a broadcast standard (EBU R128)." footer={<RunButton label="Normalize" disabled={!f} onClick={() => runTool('audio.normalize', [f.path], f.ext, { normalize: true }, `Normalize ${f.name}`)} />}>
      <div className="flex max-w-xl flex-col gap-4">
        <FilePicker files={files} onAdd={add} onRemove={remove} />
        <div className="card flex items-center gap-3 p-4">
          <Magnet size={18} className="text-[var(--accent-start)]" />
          <p className="text-[12.5px] text-muted">Loudness is normalised to −16 LUFS with −1.5 dB true-peak limiting for consistent perceived volume.</p>
        </div>
      </div>
    </ToolShell>
  )
}

export function AudioToolsView(): JSX.Element {
  const activeTool = useStore((s) => s.activeTool)
  switch (activeTool) {
    case 'convert':
      return <ConvertTool />
    case 'trim':
      return <TrimTool />
    case 'merge':
      return <MergeTool />
    case 'bitrate':
      return <BitrateTool />
    case 'extractFromVideo':
      return <ExtractFromVideoTool />
    case 'normalize':
      return <NormalizeTool />
    default:
      return <ToolGrid title="Audio Tools" desc="Convert, trim, merge, re-encode and normalise audio." tools={AUDIO_TOOLS} />
  }
}
