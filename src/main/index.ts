import { app, BrowserWindow, shell, ipcMain, screen } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { IPC } from '@shared/ipc'
import { getSettings, setSettings } from './settings'
import { detectEngines } from './engines'
import { registerIpc } from './ipc'
import { registerProtocol, registerSchemePrivileges, allowPath } from './protocol'
import { clearSessionSync, initTemp } from './temp'
import { logError, logInfo } from './logs'
import { syncTray } from './tray'
import { checkForUpdates } from './updates'

// One window, one queue: a second launch (e.g. "Open with Morphix") hands its files to the first.
if (!app.requestSingleInstanceLock()) app.exit(0)

registerSchemePrivileges()

let win: BrowserWindow | null = null

// A bug in one job must never take the whole app (and every unsaved result) down with it.
process.on('uncaughtException', (e) => logError(`Uncaught: ${e?.stack ?? e}`))
process.on('unhandledRejection', (e) => logError(`Unhandled rejection: ${(e as Error)?.stack ?? e}`))

/** Files from the OS, held until the renderer asks for them. */
let pendingOpen: string[] = []

function filesFromArgv(argv: string[]): string[] {
  return argv.slice(1).filter((a) => {
    if (a.startsWith('-')) return false
    try {
      return fs.statSync(a).isFile()
    } catch {
      return false
    }
  })
}

function openPaths(paths: string[]): void {
  if (!paths.length) return
  if (win && !win.webContents.isLoading()) win.webContents.send(IPC.openRequest, paths)
  else pendingOpen.push(...paths)
  if (win) {
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  }
}

app.on('second-instance', (_e, argv) => openPaths(filesFromArgv(argv)))
// macOS delivers Finder "Open with" here, possibly before ready.
app.on('open-file', (e, p) => {
  e.preventDefault()
  openPaths([p])
})
pendingOpen.push(...filesFromArgv(process.argv))

/** Saved geometry, ignored if that display is gone. */
function restoredBounds(): { x?: number; y?: number; width: number; height: number } {
  const w = getSettings().window
  if (!w) return { width: 1280, height: 820 }
  const visible =
    w.x === undefined ||
    screen.getAllDisplays().some(({ workArea: a }) => w.x! >= a.x - 50 && w.y! >= a.y - 50 && w.x! < a.x + a.width && w.y! < a.y + a.height)
  return visible ? { x: w.x, y: w.y, width: w.width, height: w.height } : { width: w.width, height: w.height }
}

function createWindow(): void {
  win = new BrowserWindow({
    ...restoredBounds(),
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

  win.once('ready-to-show', () => {
    if (getSettings().window?.maximized) win?.maximize()
    win?.show()
  })

  const saveBounds = (): void => {
    if (!win || win.isMinimized()) return
    setSettings({ window: { ...win.getNormalBounds(), maximized: win.isMaximized() } })
  }
  win.on('close', saveBounds)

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
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  // A file dropped outside a drop target would otherwise navigate the window away from the app.
  win.webContents.on('will-navigate', (e, url) => {
    if (url !== win?.webContents.getURL()) e.preventDefault()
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
  ipcMain.handle(IPC.takePending, () => {
    const p = pendingOpen
    pendingOpen = []
    return p
  })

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
