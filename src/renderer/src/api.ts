import type { MorphixApi } from '../../preload'

declare global {
  interface Window {
    morphix: MorphixApi
  }
}

export const api = window.morphix
