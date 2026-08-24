import { AlertTriangle, X, ExternalLink } from 'lucide-react'
import { useStore } from '../store/useStore'

function Banner({
  id,
  message,
  detail,
  linkLabel,
  href
}: {
  id: string
  message: string
  detail: string
  linkLabel: string
  href: string
}): JSX.Element {
  const dismiss = useStore((s) => s.dismissBanner)
  return (
    <div className="flex items-center gap-3 border-b border-warning/30 bg-warning/10 px-4 py-2 text-[12.5px]">
      <AlertTriangle size={15} className="shrink-0 text-warning" />
      <div className="min-w-0 flex-1">
        <span className="font-medium text-primary">{message}</span>{' '}
        <span className="text-muted">{detail}</span>
      </div>
      <button onClick={() => window.morphix.openExternal(href)} className="btn-subtle shrink-0 px-2 py-1 text-[11px] text-warning">
        <ExternalLink size={12} /> {linkLabel}
      </button>
      <button onClick={() => dismiss(id)} className="shrink-0 text-muted hover:text-primary">
        <X size={14} />
      </button>
    </div>
  )
}

export function ToolBanners(): JSX.Element | null {
  const tools = useStore((s) => s.tools)
  const dismissed = useStore((s) => s.dismissedBanners)
  if (!tools) return null

  const banners: JSX.Element[] = []
  if (!tools.ffmpeg.found && !dismissed.has('ffmpeg')) {
    banners.push(
      <Banner
        key="ffmpeg"
        id="ffmpeg"
        message="ffmpeg not found."
        detail="Audio and video conversions are disabled until ffmpeg is available. Set its path in Settings."
        linkLabel="Download ffmpeg"
        href="https://ffmpeg.org/download.html"
      />
    )
  }
  if (!tools.libreoffice.found && !dismissed.has('libreoffice')) {
    banners.push(
      <Banner
        key="libreoffice"
        id="libreoffice"
        message="LibreOffice not found."
        detail="Document conversions (DOCX, PDF, PPTX, XLSX…) need LibreOffice installed. On Linux: install via your package manager."
        linkLabel="Get LibreOffice"
        href="https://www.libreoffice.org/download/download/"
      />
    )
  }
  if (!banners.length) return null
  return <div className="shrink-0">{banners}</div>
}
