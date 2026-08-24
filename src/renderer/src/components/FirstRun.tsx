import { UploadCloud, SlidersHorizontal, Sparkles, CheckCircle2, XCircle, FolderOpen } from 'lucide-react'
import { useStore } from '../store/useStore'
import { Logo } from './Logo'
import { Button, Modal } from './ui'

const STEPS = [
  { icon: UploadCloud, title: 'Drop files', desc: 'Drag any file into Morphix — or click to browse.' },
  { icon: SlidersHorizontal, title: 'Choose format', desc: 'Pick an output format and fine-tune the options.' },
  { icon: Sparkles, title: 'Convert', desc: 'Hit convert and watch the ring fill. That’s it.' }
]

function ToolStatus({ ok, label }: { ok: boolean; label: string }): JSX.Element {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2">
      {ok ? <CheckCircle2 size={16} className="text-success" /> : <XCircle size={16} className="text-error" />}
      <span className="text-[12.5px] text-primary">{label}</span>
      <span className={`ml-auto text-[11px] ${ok ? 'text-success' : 'text-error'}`}>{ok ? 'Ready' : 'Not found'}</span>
    </div>
  )
}

export function FirstRun(): JSX.Element | null {
  const open = useStore((s) => s.firstRunOpen)
  const tools = useStore((s) => s.tools)
  const settings = useStore((s) => s.settings)
  const updateSettings = useStore((s) => s.updateSettings)
  const setOpen = useStore((s) => s.setFirstRunOpen)

  if (!open) return null

  const pickFolder = async (): Promise<void> => {
    const dir = await window.morphix.pickOutputDir()
    if (dir) await updateSettings({ outputDir: dir, sameAsInput: false })
  }

  const finish = async (): Promise<void> => {
    await updateSettings({ firstRunComplete: true })
    setOpen(false)
  }

  return (
    <Modal open={open} onClose={() => undefined} closable={false} className="w-[560px] p-8">
      <div className="flex flex-col items-center text-center">
        <Logo size={56} />
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-primary">
          Welcome to <span className="accent-text">Morphix</span>
        </h1>
        <p className="mt-1 text-[13px] text-muted">Convert anything. Instantly.</p>
      </div>

      <div className="mt-7 grid grid-cols-3 gap-3">
        {STEPS.map((s, i) => (
          <div key={s.title} className="card flex flex-col items-center gap-2 p-4 text-center">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-gradient text-white">
              <s.icon size={18} />
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">Step {i + 1}</span>
            <span className="text-[13px] font-semibold text-primary">{s.title}</span>
            <span className="text-[11.5px] leading-snug text-muted">{s.desc}</span>
          </div>
        ))}
      </div>

      <div className="mt-6 space-y-2">
        <p className="label">Toolchain</p>
        <ToolStatus ok={!!tools?.ffmpeg.found} label={`ffmpeg ${tools?.ffmpeg.bundled ? '(bundled)' : ''}`} />
        <ToolStatus ok={!!tools?.libreoffice.found} label="LibreOffice (for documents)" />
      </div>

      <div className="mt-5">
        <p className="label mb-2">Default output folder</p>
        <button
          onClick={pickFolder}
          className="card flex w-full items-center gap-2 px-3 py-2.5 text-left text-[12.5px] hover:bg-hover"
        >
          <FolderOpen size={15} className="text-[var(--accent-start)]" />
          <span className="mono flex-1 truncate text-primary">
            {settings?.outputDir || 'Same folder as input file'}
          </span>
          <span className="text-[11px] text-muted">Change</span>
        </button>
      </div>

      <div className="mt-7 flex justify-center">
        <Button variant="accent" className="px-8 py-2.5" onClick={finish}>
          Get Started
        </Button>
      </div>
    </Modal>
  )
}
