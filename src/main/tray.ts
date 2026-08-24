import { app, BrowserWindow, Menu, nativeImage, shell, Tray } from 'electron'
import path from 'node:path'
import { getSettings } from './settings'

let tray: Tray | null = null

function show(): void {
  const win = BrowserWindow.getAllWindows()[0]
  if (!win) return
  win.show()
  win.focus()
}

/** Create or destroy the tray icon so it always matches the setting. */
export function syncTray(enabled: boolean): void {
  if (!enabled) {
    tray?.destroy()
    tray = null
    return
  }
  if (tray) return

  const img = nativeImage.createFromPath(path.join(__dirname, '../../resources/icon.png'))
  tray = new Tray(img.isEmpty() ? nativeImage.createEmpty() : img.resize({ width: 16, height: 16 }))
  tray.setToolTip('Morphix')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open Morphix', click: show },
      { label: 'Open output folder', click: () => void shell.openPath(getSettings().outputDir) },
      { type: 'separator' },
      { label: 'Quit', click: () => app.quit() }
    ])
  )
  tray.on('click', () => {
    const win = BrowserWindow.getAllWindows()[0]
    win?.isVisible() ? win.hide() : show()
  })
}
