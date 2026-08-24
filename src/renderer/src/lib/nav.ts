import {
  Repeat,
  FileType2,
  Image as ImageIcon,
  Film,
  Music,
  Settings as SettingsIcon,
  Combine,
  Scissors,
  Trash2,
  FileOutput,
  RotateCw,
  Minimize2,
  Stamp,
  LockOpen,
  Lock,
  Images,
  FileStack,
  Hash,
  Crop,
  Maximize,
  Layers,
  Eraser,
  AppWindow,
  Volume2,
  Captions,
  Film as FilmIcon,
  AudioLines,
  Gauge,
  Magnet,
  type LucideIcon
} from 'lucide-react'
import type { ViewId } from '../store/useStore'

export interface ToolDef {
  id: string
  label: string
  icon: LucideIcon
  desc: string
}

export const VIEWS: { id: ViewId; label: string; icon: LucideIcon; hasTools: boolean }[] = [
  { id: 'convert', label: 'Convert', icon: Repeat, hasTools: false },
  { id: 'pdf', label: 'PDF Tools', icon: FileType2, hasTools: true },
  { id: 'image', label: 'Image Tools', icon: ImageIcon, hasTools: true },
  { id: 'video', label: 'Video Tools', icon: Film, hasTools: true },
  { id: 'audio', label: 'Audio Tools', icon: Music, hasTools: true },
  { id: 'settings', label: 'Settings', icon: SettingsIcon, hasTools: false }
]

export const PDF_TOOLS: ToolDef[] = [
  { id: 'merge', label: 'Merge PDFs', icon: Combine, desc: 'Combine multiple PDFs into one, reorder by drag' },
  { id: 'split', label: 'Split PDF', icon: Scissors, desc: 'By page ranges, every N pages, or each page' },
  { id: 'remove', label: 'Remove Pages', icon: Trash2, desc: 'Select pages to delete from a PDF' },
  { id: 'extract', label: 'Extract Pages', icon: FileOutput, desc: 'Pull selected pages into a new PDF' },
  { id: 'rotate', label: 'Rotate Pages', icon: RotateCw, desc: 'Rotate individual or all pages' },
  { id: 'compress', label: 'Compress PDF', icon: Minimize2, desc: 'Screen, Ebook, Printer & Prepress presets' },
  { id: 'watermark', label: 'Add Watermark', icon: Stamp, desc: 'Text or image watermark with full control' },
  { id: 'unlock', label: 'Unlock PDF', icon: LockOpen, desc: 'Remove password protection' },
  { id: 'protect', label: 'Protect PDF', icon: Lock, desc: 'Add password protection' },
  { id: 'pdf2img', label: 'PDF to Images', icon: Images, desc: 'Export each page as PNG / JPG' },
  { id: 'img2pdf', label: 'Images to PDF', icon: FileStack, desc: 'Combine images into a single PDF' },
  { id: 'pageNumbers', label: 'Page Numbers', icon: Hash, desc: 'Add page numbers with format & position' }
]

export const IMAGE_TOOLS: ToolDef[] = [
  { id: 'resize', label: 'Resize', icon: Maximize, desc: 'By pixels or percent, keep aspect ratio' },
  { id: 'crop', label: 'Crop', icon: Crop, desc: 'Interactive crop with drag handles' },
  { id: 'compress', label: 'Compress', icon: Minimize2, desc: 'Quality slider with size estimate' },
  { id: 'convert', label: 'Convert Format', icon: Repeat, desc: 'PNG, JPG, WebP, AVIF, TIFF, BMP, ICO, GIF' },
  { id: 'batch', label: 'Batch Process', icon: Layers, desc: 'Apply uniform settings to many images' },
  { id: 'removeBg', label: 'Remove Background', icon: Eraser, desc: 'AI background removal (needs API key)' },
  { id: 'ico', label: 'Convert to ICO', icon: AppWindow, desc: 'Multi-size icon (16–256px) generator' }
]

export const VIDEO_TOOLS: ToolDef[] = [
  { id: 'trim', label: 'Trim Video', icon: Scissors, desc: 'Set in / out points on a timeline' },
  { id: 'compress', label: 'Compress Video', icon: Minimize2, desc: 'CRF presets & resolution presets' },
  { id: 'extractAudio', label: 'Extract Audio', icon: Volume2, desc: 'MP3 / WAV / FLAC / AAC with bitrate' },
  { id: 'resolution', label: 'Resolution / FPS', icon: Gauge, desc: 'Change resolution and frame rate' },
  { id: 'subtitles', label: 'Add Subtitles', icon: Captions, desc: 'Burn-in or soft-mux SRT / VTT' },
  { id: 'gif', label: 'GIF ↔ Video', icon: FilmIcon, desc: 'Video to GIF and GIF to video' }
]

export const AUDIO_TOOLS: ToolDef[] = [
  { id: 'convert', label: 'Convert Format', icon: Repeat, desc: 'MP3, WAV, FLAC, AAC, OGG, OPUS' },
  { id: 'trim', label: 'Trim Audio', icon: Scissors, desc: 'Waveform with in / out markers' },
  { id: 'merge', label: 'Merge Audio', icon: Combine, desc: 'Concatenate multiple files' },
  { id: 'bitrate', label: 'Change Bitrate', icon: AudioLines, desc: '64 / 128 / 192 / 256 / 320 kbps' },
  { id: 'extractFromVideo', label: 'Extract from Video', icon: Volume2, desc: 'Pull audio out of a video file' },
  { id: 'normalize', label: 'Normalize Volume', icon: Magnet, desc: 'Auto-level loudness (EBU R128)' }
]

export function toolsForView(view: ViewId): ToolDef[] {
  switch (view) {
    case 'pdf':
      return PDF_TOOLS
    case 'image':
      return IMAGE_TOOLS
    case 'video':
      return VIDEO_TOOLS
    case 'audio':
      return AUDIO_TOOLS
    default:
      return []
  }
}
