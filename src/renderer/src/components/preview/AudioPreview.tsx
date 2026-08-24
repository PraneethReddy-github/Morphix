import { useEffect, useRef, useState } from 'react'
import { Play, Pause } from 'lucide-react'
import WaveSurfer from 'wavesurfer.js'
import { humanDuration } from '../../lib/format'

export function AudioPreview({ url }: { url: string }): JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null)
  const wsRef = useRef<WaveSurfer | null>(null)
  const [playing, setPlaying] = useState(false)
  const [current, setCurrent] = useState(0)
  const [duration, setDuration] = useState(0)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (!containerRef.current) return
    setReady(false)
    setPlaying(false)
    const ws = WaveSurfer.create({
      container: containerRef.current,
      waveColor: '#3a3a48',
      progressColor: '#e8a06c',
      cursorColor: '#D2691E',
      barWidth: 2,
      barGap: 2,
      barRadius: 2,
      height: 88,
      normalize: true
    })
    wsRef.current = ws
    ws.load(url)
    ws.on('ready', () => {
      setReady(true)
      setDuration(ws.getDuration())
    })
    ws.on('timeupdate', (t) => setCurrent(t))
    ws.on('play', () => setPlaying(true))
    ws.on('pause', () => setPlaying(false))
    ws.on('finish', () => setPlaying(false))
    return () => {
      ws.destroy()
      wsRef.current = null
    }
  }, [url])

  return (
    <div className="flex h-full flex-col justify-center gap-4 px-1">
      <div className="card p-3">
        <div ref={containerRef} />
      </div>
      <div className="flex items-center gap-3">
        <button
          onClick={() => wsRef.current?.playPause()}
          disabled={!ready}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-accent-gradient text-white shadow-accent-glow disabled:opacity-40"
        >
          {playing ? <Pause size={18} /> : <Play size={18} className="ml-0.5" />}
        </button>
        <div className="mono flex-1 text-[12px] text-muted">
          {humanDuration(current)} <span className="opacity-40">/</span> {humanDuration(duration)}
        </div>
      </div>
    </div>
  )
}
