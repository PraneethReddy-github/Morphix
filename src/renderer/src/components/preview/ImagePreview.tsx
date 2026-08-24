import { useEffect, useState } from 'react'
import { ZoomIn, ZoomOut, Maximize2 } from 'lucide-react'
import { clamp } from '../../lib/format'

export function ImagePreview({ url }: { url: string }): JSX.Element {
  const [scale, setScale] = useState(1)
  const [fit, setFit] = useState(true)

  useEffect(() => {
    setScale(1)
    setFit(true)
  }, [url])

  const onWheel = (e: React.WheelEvent): void => {
    e.preventDefault()
    setFit(false)
    setScale((s) => clamp(s - e.deltaY * 0.0015, 0.2, 8))
  }

  return (
    <div className="flex h-full flex-col gap-2">
      <div
        className="checker relative flex min-h-0 flex-1 items-center justify-center overflow-auto rounded-lg border border-border bg-base"
        onWheel={onWheel}
        onDoubleClick={() => {
          setFit((f) => !f)
          setScale(1)
        }}
      >
        <img
          src={url}
          alt="preview"
          draggable={false}
          className={fit ? 'max-h-full max-w-full object-contain' : ''}
          style={fit ? undefined : { transform: `scale(${scale})`, transformOrigin: 'center' }}
        />
      </div>
      <div className="flex items-center justify-center gap-1">
        <button
          onClick={() => {
            setFit(false)
            setScale((s) => clamp(s - 0.25, 0.2, 8))
          }}
          className="flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-primary"
        >
          <ZoomOut size={15} />
        </button>
        <span className="mono w-12 text-center text-[11px] text-muted">{Math.round((fit ? 1 : scale) * 100)}%</span>
        <button
          onClick={() => {
            setFit(false)
            setScale((s) => clamp(s + 0.25, 0.2, 8))
          }}
          className="flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-primary"
        >
          <ZoomIn size={15} />
        </button>
        <button
          onClick={() => {
            setFit(true)
            setScale(1)
          }}
          className="ml-1 flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-primary"
          title="Fit to pane"
        >
          <Maximize2 size={14} />
        </button>
      </div>
    </div>
  )
}
