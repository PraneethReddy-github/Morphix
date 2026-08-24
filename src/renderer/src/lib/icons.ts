import {
  FileText,
  Image as ImageIcon,
  Film,
  Music,
  FileSpreadsheet,
  Presentation,
  FileType2,
  File as FileIcon,
  type LucideIcon
} from 'lucide-react'
import type { FileCategory } from '@shared/types'

export function categoryIcon(cat: FileCategory): LucideIcon {
  switch (cat) {
    case 'pdf':
      return FileType2
    case 'image':
      return ImageIcon
    case 'video':
      return Film
    case 'audio':
      return Music
    case 'document':
      return FileText
    case 'spreadsheet':
      return FileSpreadsheet
    case 'presentation':
      return Presentation
    default:
      return FileIcon
  }
}

export function categoryTint(cat: FileCategory): string {
  switch (cat) {
    case 'pdf':
      return '#EF4444'
    case 'image':
      return '#22C55E'
    case 'video':
      return '#6C63FF'
    case 'audio':
      return '#A855F7'
    case 'document':
      return '#3B82F6'
    case 'spreadsheet':
      return '#16A34A'
    case 'presentation':
      return '#F59E0B'
    default:
      return '#6B6B80'
  }
}
