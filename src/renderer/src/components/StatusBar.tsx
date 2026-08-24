import { useJobList, useStore } from '../store'
import { cx } from './ui'

/** 22px, dense, factual. Left: queue. Center: engines. Right: logs. */
export function StatusBar(): JSX.Element {
  const jobs = useJobList()
  const engines = useStore((s) => s.engines)
  const logOpen = useStore((s) => s.logOpen)
  const toggleLogs = useStore((s) => s.toggleLogs)
  const errors = useStore((s) => s.logs.filter((l) => l.level === 'error').length)

  const queued = jobs.filter((j) => j.stage === 'queued').length
  const running = jobs.filter((j) => j.stage === 'running' || j.stage === 'saving').length
  const ready = jobs.filter((j) => j.stage === 'ready').length
  const failed = jobs.filter((j) => j.stage === 'failed').length

  const left = [
    queued > 0 && `${queued} queued`,
    running > 0 && `${running} running`,
    ready > 0 && `${ready} preview ready`,
    failed > 0 && `${failed} failed`
  ].filter(Boolean) as string[]

  const ff = engines?.ffmpeg.found
  const lo = engines?.libreoffice.found

  return (
    <footer className="h-[22px] shrink-0 bg-panel border-t border-line flex items-center text-xs">
      <div className="px-3 text-muted mono truncate">{left.length ? left.join(' · ') : 'Idle'}</div>

      <div className="flex-1" />

      <div className="px-3 flex items-center gap-3 text-muted">
        <span className={cx(!ff && 'text-warn')} title={engines?.ffmpeg.version ? `ffmpeg ${engines.ffmpeg.version}` : ''}>
          ffmpeg {ff ? '✓' : '✗'}
        </span>
        <span
          className={cx(!lo && 'text-warn')}
          title={engines?.libreoffice.path ?? 'LibreOffice not found — document conversions are disabled'}
        >
          LibreOffice {lo ? '✓' : '✗'}
        </span>
      </div>

      <button
        onClick={toggleLogs}
        className={cx('h-full px-3 hover:bg-hover', logOpen && 'bg-hover', errors > 0 && 'text-err')}
      >
        Logs{errors > 0 ? ` · ${errors}` : ''}
      </button>
    </footer>
  )
}
