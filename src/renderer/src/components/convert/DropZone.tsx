import { UploadCloud, FolderInput } from 'lucide-react'
import { useStore } from '../../store/useStore'

export function DropZone({ hero = false }: { hero?: boolean }): JSX.Element {
  const addFiles = useStore((s) => s.addFiles)
  const browse = async (): Promise<void> => {
    const paths = await window.morphix.openFiles()
    if (paths.length) await addFiles(paths)
  }

  if (!hero) {
    return (
      <button
        onClick={browse}
        className="no-drag flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border py-3 text-[12.5px] text-muted transition-colors hover:border-[var(--accent-start)] hover:text-primary"
      >
        <FolderInput size={15} /> Add more files
      </button>
    )
  }

  return (
    <button
      onClick={browse}
      className="no-drag group relative flex min-h-[300px] w-full flex-col items-center justify-center gap-4 rounded-3xl p-12 transition-transform hover:scale-[1.005]"
    >
      <svg className="pointer-events-none absolute inset-0 h-full w-full" preserveAspectRatio="none">
        <defs>
          <linearGradient id="dz" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#E8823C" />
            <stop offset="1" stopColor="#D2691E" />
          </linearGradient>
        </defs>
        <rect
          x="1.5"
          y="1.5"
          width="calc(100% - 3px)"
          height="calc(100% - 3px)"
          rx="22"
          fill="rgba(232,130,60,0.04)"
          stroke="url(#dz)"
          strokeWidth="2.5"
          strokeDasharray="11 9"
          className="transition-opacity group-hover:opacity-90"
        />
      </svg>
      <span className="flex h-20 w-20 items-center justify-center rounded-2xl bg-accent-gradient text-white shadow-accent-glow">
        <UploadCloud size={36} strokeWidth={1.6} />
      </span>
      <div className="text-center">
        <p className="text-lg font-bold text-primary">Drop files here or click to browse</p>
        <p className="mt-1 text-[13px] text-muted">Documents · Video · Audio · Images · PDFs — any file, one place.</p>
      </div>
      <span className="mono rounded-md bg-card px-2.5 py-1 text-[11px] text-muted">Accepts any file type</span>
    </button>
  )
}
