import { useEffect, useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  FileText,
  Image,
  Music,
  Repeat,
  Settings as Cog,
  Video,
  type LucideIcon
} from 'lucide-react'
import type { ToolId } from '@shared/types'
import { useStore, type Section } from '../store'
import { cx } from './ui'

interface Node {
  section: Section
  label: string
  icon: LucideIcon
  tools?: { id: ToolId; label: string }[]
}

const NAV: Node[] = [
  { section: 'convert', label: 'Convert', icon: Repeat },
  {
    section: 'pdf',
    label: 'PDF Tools',
    icon: FileText,
    tools: [
      { id: 'pdf.merge', label: 'Merge' },
      { id: 'pdf.split', label: 'Split' },
      { id: 'pdf.removePages', label: 'Remove Pages' },
      { id: 'pdf.extractPages', label: 'Extract Pages' },
      { id: 'pdf.rotate', label: 'Rotate' },
      { id: 'pdf.reorder', label: 'Reorder' },
      { id: 'pdf.compress', label: 'Compress' },
      { id: 'pdf.watermark', label: 'Watermark' },
      { id: 'pdf.pageNumbers', label: 'Page Numbers' },
      { id: 'pdf.protect', label: 'Protect' },
      { id: 'pdf.unlock', label: 'Unlock' },
      { id: 'pdf.toImages', label: 'PDF → Images' },
      { id: 'pdf.fromImages', label: 'Images → PDF' }
    ]
  },
  {
    section: 'image',
    label: 'Image Tools',
    icon: Image,
    tools: [
      { id: 'image.resize', label: 'Resize' },
      { id: 'image.crop', label: 'Crop' },
      { id: 'image.compress', label: 'Compress' },
      { id: 'image.convert', label: 'Convert' },
      { id: 'image.ico', label: 'ICO Generator' }
    ]
  },
  {
    section: 'video',
    label: 'Video Tools',
    icon: Video,
    tools: [
      { id: 'video.trim', label: 'Trim' },
      { id: 'video.compress', label: 'Compress' },
      { id: 'video.convert', label: 'Convert' },
      { id: 'video.extractAudio', label: 'Extract Audio' },
      { id: 'video.resolution', label: 'Resolution / FPS' },
      { id: 'video.subtitles', label: 'Subtitles' },
      { id: 'video.gif', label: 'Video → GIF' }
    ]
  },
  {
    section: 'audio',
    label: 'Audio Tools',
    icon: Music,
    tools: [
      { id: 'audio.convert', label: 'Convert' },
      { id: 'audio.trim', label: 'Trim' },
      { id: 'audio.merge', label: 'Merge' },
      { id: 'audio.bitrate', label: 'Bitrate' },
      { id: 'video.extractAudio', label: 'Extract from video' },
      { id: 'audio.normalize', label: 'Normalize' }
    ]
  },
  { section: 'settings', label: 'Settings', icon: Cog }
]

/** VS Code's explorer tree: 28px rows, inline expanders, 2px accent indicator. */
export function Sidebar(): JSX.Element {
  const section = useStore((s) => s.section)
  const tool = useStore((s) => s.tool)
  const setSection = useStore((s) => s.setSection)
  const setTool = useStore((s) => s.setTool)
  const [open, setOpen] = useState<Section[]>(['pdf'])

  const toggle = (s: Section): void => setOpen((o) => (o.includes(s) ? o.filter((x) => x !== s) : [...o, s]))

  // The active section's tools are always visible — you can see where you are.
  useEffect(() => {
    setOpen((o) => (o.includes(section) ? o : [...o, section]))
  }, [section])

  return (
    <nav className="w-[220px] shrink-0 bg-panel border-r border-line flex flex-col overflow-y-auto py-1">
      {NAV.map((n) => {
        const Icon = n.icon
        const expanded = open.includes(n.section)
        const active = section === n.section
        return (
          <div key={n.section}>
            <button
              className="nav-item"
              data-active={active && (!n.tools || !expanded)}
              onClick={() => {
                setSection(n.section)
                if (n.tools && !expanded) toggle(n.section)
              }}
            >
              {n.tools ? (
                <span
                  onClick={(e) => {
                    e.stopPropagation()
                    toggle(n.section)
                  }}
                  className="-ml-1 text-muted"
                >
                  {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </span>
              ) : (
                <span className="w-[13px]" />
              )}
              <Icon size={15} className="text-muted" />
              <span className="truncate">{n.label}</span>
            </button>

            {n.tools && expanded && (
              <div>
                {n.tools.map((t) => (
                  <button
                    key={t.id}
                    className={cx('nav-item pl-[42px] text-sm')}
                    data-active={active && tool === t.id}
                    onClick={() => {
                      setSection(n.section)
                      setTool(t.id)
                    }}
                  >
                    <span className="truncate">{t.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )
      })}
    </nav>
  )
}
