import { app, BrowserWindow, shell, ipcMain } from 'electron'
import path from 'node:path'
import { IPC } from '@shared/ipc'
import { getSettings } from './settings'
import { detectEngines } from './engines'
import { registerIpc } from './ipc'
import { registerProtocol, registerSchemePrivileges, allowPath } from './protocol'
import { clearSessionSync, initTemp } from './temp'
import { logInfo } from './logs'
import { syncTray } from './tray'
import { checkForUpdates } from './updates'

app.commandLine.appendSwitch('disable-features', 'OutOfBlinkCors')

registerSchemePrivileges()

let win: BrowserWindow | null = null

function createWindow(): void {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    show: false,
    frame: false, // custom 32px titlebar
    backgroundColor: getSettings().theme === 'light' ? '#FFFFFF' : '#1F1F1F',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false
    }
  })

  win.once('ready-to-show', () => win?.show())

  const notify = (): void => win?.webContents.send(IPC.windowMaximizedChanged, win.isMaximized())
  win.on('maximize', notify)
  win.on('unmaximize', notify)

  // Minimize to tray, when the user asked for it.
  win.on('close', (e) => {
    if (getSettings().minimizeToTray && !quitting) {
      e.preventDefault()
      win?.hide()
    }
  })

  // Everything external opens in the real browser; nothing navigates the app away.
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void win.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

let quitting = false

app.whenReady().then(async () => {
  initTemp()
  registerProtocol()
  registerIpc()

  // The renderer asks the protocol layer to allow the originals it wants to display.
  ipcMain.handle('protocol:allow', (_e, paths: string[]) => paths.forEach(allowPath))

  await detectEngines()
  createWindow()
  syncTray(getSettings().minimizeToTray)
  logInfo(`Morphix ${app.getVersion()} ready · ${process.platform}`)
  if (win) void checkForUpdates(win)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', () => {
  quitting = true
})

app.on('window-all-closed', () => {
  if (!getSettings().minimizeToTray) app.quit()
})

// Un-saved results never outlive the session.
app.on('will-quit', clearSessionSync)
