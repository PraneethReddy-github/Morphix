import { X } from 'lucide-react'
import { useStore } from '../store'

/** First run: engine detection + output folder. One line, dismissible, then never again. */
export function Banner(): JSX.Element | null {
  const dismissed = useStore((s) => s.bannerDismissed)
  const engines = useStore((s) => s.engines)
  const settings = useStore((s) => s.settings)
  const dismiss = useStore((s) => s.dismissBanner)
  const locate = useStore((s) => s.locateLibreOffice)
  const setSection = useStore((s) => s.setSection)

  if (dismissed || !engines || !settings) return null

  const lo = engines.libreoffice.found

  return (
    <div className="shrink-0 h-8 bg-card border-b border-line px-3 flex items-center gap-3 text-sm whitespace-nowrap overflow-hidden">
      <span className="text-muted">ffmpeg</span>
      <span className="text-ok">✓</span>

      <span className="text-muted ml-2">LibreOffice</span>
      {lo ? (
        <span className="text-ok">✓</span>
      ) : (
        <>
          <span className="text-warn">✗</span>
          <button className="text-accent hover:underline" onClick={() => void locate()}>
            Locate…
          </button>
          <span className="text-muted text-xs hidden lg:inline">needed for document conversions</span>
        </>
      )}

      <span className="w-px h-4 bg-line mx-1" />

      <span className="text-muted">Output</span>
      <span className="mono text-xs truncate max-w-[240px]" title={settings.outputDir}>
        {settings.sameFolderAsInput ? 'Same folder as input' : settings.outputDir}
      </span>
      <button className="text-accent hover:underline" onClick={() => setSection('settings')}>
        Change
      </button>

      <div className="flex-1" />
      <button className="btn btn-icon" onClick={dismiss} aria-label="Dismiss">
        <X size={14} />
      </button>
    </div>
  )
}
