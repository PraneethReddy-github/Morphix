import { app } from 'electron'
import { EventEmitter } from 'events'
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs'
import { dirname, join } from 'path'
import { AppSettings, DEFAULT_SETTINGS } from '@shared/types'
import { logger } from './logger'

class SettingsStore extends EventEmitter {
  private cache: AppSettings = { ...DEFAULT_SETTINGS }
  private file = ''
  private loaded = false

  private path(): string {
    if (!this.file) this.file = join(app.getPath('userData'), 'morphix-settings.json')
    return this.file
  }

  load(): AppSettings {
    if (this.loaded) return this.cache
    try {
      const p = this.path()
      if (existsSync(p)) {
        const raw = JSON.parse(readFileSync(p, 'utf-8'))
        this.cache = { ...DEFAULT_SETTINGS, ...raw }
      }
    } catch (e) {
      logger.warn(`Failed to read settings, using defaults: ${(e as Error).message}`)
      this.cache = { ...DEFAULT_SETTINGS }
    }
    this.loaded = true
    return this.cache
  }

  get(): AppSettings {
    return this.load()
  }

  set(patch: Partial<AppSettings>): AppSettings {
    this.cache = { ...this.load(), ...patch }
    // clamp concurrency
    this.cache.concurrentJobs = Math.min(4, Math.max(1, this.cache.concurrentJobs))
    this.persist()
    this.emit('changed', this.cache)
    return this.cache
  }

  private persist(): void {
    try {
      const p = this.path()
      mkdirSync(dirname(p), { recursive: true })
      writeFileSync(p, JSON.stringify(this.cache, null, 2), 'utf-8')
    } catch (e) {
      logger.error(`Failed to persist settings: ${(e as Error).message}`)
    }
  }
}

export const settings = new SettingsStore()
