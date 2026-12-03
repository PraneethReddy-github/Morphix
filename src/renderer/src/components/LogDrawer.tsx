import { useEffect, useRef } from 'react'
import { X, Trash2 } from 'lucide-react'
import { useStore } from '../store'
import { Button, cx } from './ui'
import { useVDrag } from '../hooks'

const time = (t: number): string => new Date(t).toLocaleTimeString('en-GB', { hour12: false })

/** Bottom drawer, resizable, mono. Every spawned command line lands here. */
export function LogDrawer(): JSX.Element | null {
  const open = useStore((s) => s.logOpen)
  const logs = useStore((s) => s.logs)
  const toggle = useStore((s) => s.toggleLogs)
  const clear = useStore((s) => s.clearLogs)
  const height = useStore((s) => s.settings?.logDrawerHeight ?? 200)
  const setSettings = useStore((s) => s.setSettings)
  const end = useRef<HTMLDivElement>(null)

  const drag = useVDrag({
    value: height,
    min: 80,
    max: 500,
    invert: true,
    onChange: (h) => setSettings({ logDrawerHeight: h })
  })

  useEffect(() => {
    if (open) end.current?.scrollIntoView()
  }, [logs.length, open])

  if (!open) return null

  return (
    <div className="shrink-0 flex flex-col bg-panel" style={{ height }}>
      <div className="divider-h" data-dragging={drag.dragging} onMouseDown={drag.onMouseDown} />
      <div className="h-7 flex items-center px-3 border-b border-line shrink-0">
        <span className="text-xs uppercase tracking-wide text-muted">Logs</span>
        <div className="flex-1" />
        {logs.length > 0 && (
          <Button variant="icon" onClick={clear} aria-label="Clear logs">
            <Trash2 size={14} />
          </Button>
        )}
        <Button variant="icon" onClick={toggle} aria-label="Close logs">
          <X size={14} />
        </Button>
      </div>
      <div className="flex-1 overflow-auto px-3 py-1 mono text-xs leading-[18px]">
        {logs.length === 0 && <div className="text-muted">No output yet.</div>}
        {logs.map((l, i) => (
          <div key={i} className="flex gap-2 whitespace-pre-wrap break-all">
            <span className="text-muted shrink-0">{time(l.t)}</span>
            <span className={cx(l.level === 'error' && 'text-err', l.level === 'warn' && 'text-warn')}>{l.msg}</span>
          </div>
        ))}
        <div ref={end} />
      </div>
    </div>
  )
}
