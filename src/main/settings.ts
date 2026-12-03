import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import type { Settings } from '@shared/types'

// ponytail: ~30 lines of fs beats a dependency for one JSON file.
let cache: Settings | null = null

function file(): string {
  return path.join(app.getPath('userData'), 'settings.json')
}

function defaults(): Settings {
  return {
    outputDir: path.join(app.getPath('documents'), 'Morphix'),
    sameFolderAsInput: true,
    filenamePattern: '{name}_morphix.{ext}',
    overwrite: 'rename',
    concurrency: 2,
    minimizeToTray: false,
    notifyOnComplete: true,
    theme: 'dark',
    sidebarVisible: true,
    previewVisible: true,
    previewWidth: 360,
    libreOfficePath: null,
    logDrawerHeight: 200,
    firstRunBannerDismissed: false
  }
}

export function getSettings(): Settings {
  if (cache) return cache
  try {
    const raw = JSON.parse(fs.readFileSync(file(), 'utf8'))
    cache = { ...defaults(), ...raw }
  } catch {
    cache = defaults()
  }
  return cache!
}

export function setSettings(patch: Partial<Settings>): Settings {
  cache = { ...getSettings(), ...patch }
  try {
    fs.mkdirSync(path.dirname(file()), { recursive: true })
    // tmp + rename: a crash mid-write can't leave a truncated settings.json behind.
    const tmp = `${file()}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(cache, null, 2))
    fs.renameSync(tmp, file())
  } catch {
    // Read-only userData is survivable — settings just won't persist.
  }
  return cache
}
