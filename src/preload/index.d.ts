import type { MorphixAPI } from '@shared/ipc'

declare global {
  interface Window {
    morphix: MorphixAPI
    morphixFiles: {
      pathForFile: (file: File) => string
    }
  }
}

export {}
