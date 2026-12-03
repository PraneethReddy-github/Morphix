import { useEffect } from 'react'
import {
  ChevronDown,
  ChevronRight,
  FileText,
  Image,
  Music,
  Repeat,
  Settings as Cog,
  Video,
  Combine,
  Scissors,
  Trash2,
  FileUp,
  RotateCw,
  ArrowUpDown,
  Minimize2,
  PenTool,
  ListOrdered,
  Lock,
  Unlock,
  Images,
  Crop,
  FileOutput,
  AudioLines,
  Activity,
  Settings2,
  Subtitles,
  PlaySquare,
  type LucideIcon,
  FilePen
} from 'lucide-react'
import type { ToolId } from '@shared/types'
import { useStore, type Section } from '../store'
import { cx } from './ui'

interface Node {
  section: Section
  label: string
  icon: LucideIcon
  tools?: { id: ToolId; label: string; icon: LucideIcon }[]
}

const NAV: Node[] = [
  {
    section: 'pdf',
    label: 'PDF Tools',
    icon: FileText,
    tools: [
      { id: 'convert', label: 'Convert', icon: Repeat },
      { id: 'pdf.edit', label: 'Edit / Sign', icon: FilePen },
      { id: 'pdf.merge', label: 'Merge', icon: Combine },
      { id: 'pdf.split', label: 'Split', icon: Scissors },
      { id: 'pdf.removePages', label: 'Remove Pages', icon: Trash2 },
      { id: 'pdf.extractPages', label: 'Extract Pages', icon: FileUp },
      { id: 'pdf.rotate', label: 'Rotate', icon: RotateCw },
      { id: 'pdf.reorder', label: 'Reorder', icon: ArrowUpDown },
      { id: 'pdf.compress', label: 'Compress', icon: Minimize2 },
      { id: 'pdf.watermark', label: 'Watermark', icon: PenTool },
      { id: 'pdf.pageNumbers', label: 'Page Numbers', icon: ListOrdered },
      { id: 'pdf.protect', label: 'Protect', icon: Lock },
      { id: 'pdf.unlock', label: 'Unlock', icon: Unlock },
      { id: 'pdf.toImages', label: 'PDF → Images', icon: Images },
      { id: 'pdf.fromImages', label: 'Images → PDF', icon: FileText }
    ]
  },
  {
    section: 'image',
    label: 'Image Tools',
    icon: Image,
    tools: [
      { id: 'image.resize', label: 'Resize', icon: Settings2 },
      { id: 'image.crop', label: 'Crop', icon: Crop },
      { id: 'image.rotate', label: 'Rotate / Flip', icon: RotateCw },
      { id: 'image.compress', label: 'Compress', icon: Minimize2 },
      { id: 'image.convert', label: 'Convert', icon: Repeat },
      { id: 'image.ico', label: 'ICO Generator', icon: FileOutput }
    ]
  },
  {
    section: 'video',
    label: 'Video Tools',
    icon: Video,
    tools: [
      { id: 'video.trim', label: 'Trim', icon: Scissors },
      { id: 'video.compress', label: 'Compress', icon: Minimize2 },
      { id: 'video.convert', label: 'Convert', icon: Repeat },
      { id: 'video.extractAudio', label: 'Extract Audio', icon: AudioLines },
      { id: 'video.resolution', label: 'Resolution / FPS', icon: Settings2 },
      { id: 'video.subtitles', label: 'Subtitles', icon: Subtitles },
      { id: 'video.gif', label: 'Video → GIF', icon: PlaySquare }
    ]
  },
  {
    section: 'audio',
    label: 'Audio Tools',
    icon: Music,
    tools: [
      { id: 'audio.convert', label: 'Convert', icon: Repeat },
      { id: 'audio.trim', label: 'Trim', icon: Scissors },
      { id: 'audio.merge', label: 'Merge', icon: Combine },
      { id: 'audio.bitrate', label: 'Bitrate', icon: Activity },
      { id: 'video.extractAudio', label: 'Extract from video', icon: AudioLines },
      { id: 'audio.normalize', label: 'Normalize', icon: Activity }
    ]
  },
  { section: 'settings', label: 'Settings', icon: Cog }
]

export function ActivityBar(): JSX.Element {
  const section = useStore((s) => s.section)
  const setSection = useStore((s) => s.setSection)
  const sidebarVisible = useStore((s) => s.settings?.sidebarVisible ?? true)
  const setSettings = useStore((s) => s.setSettings)

  const toggleSidebar = (target: Section) => {
    if (section === target) {
      void setSettings({ sidebarVisible: !sidebarVisible })
    } else {
      setSection(target)
      if (!sidebarVisible) void setSettings({ sidebarVisible: true })
    }
  }

  const mainNav = NAV.filter(n => n.section !== 'settings')
  const settingsNav = NAV.find(n => n.section === 'settings')!

  return (
    <nav className="w-[48px] shrink-0 bg-panel border-r border-line flex flex-col items-center py-2">
      <div className="flex-1 flex flex-col items-center w-full gap-2 mt-1">
        {mainNav.map(n => (
          <button
            key={n.section}
            onClick={() => toggleSidebar(n.section)}
            className={cx(
              'w-10 h-10 rounded-xl flex items-center justify-center transition-colors relative',
              section === n.section ? 'bg-accent/10 text-accent' : 'text-muted hover:text-default hover:bg-hover'
            )}
            title={n.label}
          >
            {section === n.section && <div className="absolute left-0 top-1 bottom-1 w-[3px] bg-accent rounded-r-full" />}
            <n.icon size={20} strokeWidth={2} />
          </button>
        ))}
      </div>

      <div className="shrink-0 w-full flex flex-col items-center gap-2">
        <button
          onClick={() => toggleSidebar('settings')}
          className={cx(
            'w-10 h-10 rounded-xl flex items-center justify-center transition-colors',
            section === 'settings' ? 'text-accent bg-accent/10' : 'text-muted hover:text-default hover:bg-hover'
          )}
          title={settingsNav.label}
        >
          <settingsNav.icon size={20} strokeWidth={2} />
        </button>
      </div>
    </nav>
  )
}

export function Sidebar(): JSX.Element | null {
  const section = useStore((s) => s.section)
  const tool = useStore((s) => s.tool)
  const setTool = useStore((s) => s.setTool)
  const visible = useStore((s) => s.settings?.sidebarVisible ?? true)

  if (!visible) return null

  const activeGroup = NAV.find((n) => n.section === section)
  if (!activeGroup || !activeGroup.tools) return null

  return (
    <nav className="w-[200px] shrink-0 bg-panel border-r border-line flex flex-col">
      <div className="px-4 h-10 flex items-center text-xs font-semibold uppercase tracking-wider text-muted sticky top-0 bg-panel/90 backdrop-blur-sm z-10 shrink-0 border-b border-line">
        {activeGroup.label}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto py-2">
        <div className="flex flex-col">
          {activeGroup.tools.map((t) => (
            <button
              key={t.id}
              className={cx(
                'nav-item pl-[16px] text-sm gap-3 py-1.5 mx-2 rounded-md',
                tool === t.id ? 'text-accent bg-accent/10 font-medium' : 'text-default hover:bg-hover'
              )}
              onClick={() => setTool(t.id)}
            >
              <t.icon size={16} className={tool === t.id ? 'text-accent' : 'text-muted'} />
              <span className="truncate">{t.label}</span>
            </button>
          ))}
        </div>
      </div>
    </nav>
  )
}
