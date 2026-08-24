import { app } from 'electron'
import { join } from 'path'

/** Resolve a bundled resource path in both dev and packaged builds. */
export function resourcePath(name: string): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'resources', name)
    : join(app.getAppPath(), 'resources', name)
}
