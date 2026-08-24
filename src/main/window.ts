import { BrowserWindow, protocol, net, shell } from 'electron'
import { join, extname } from 'path'
import { statSync, createReadStream } from 'fs'
import { Readable } from 'stream'
import { pathToFileURL } from 'url'
import { mimeForExt } from '@shared/formats'
import { resourcePath } from './services/resources'

export const FILE_SCHEME = 'morphix-file'

let mainWindow: BrowserWindow | null = null

export function getMainWindow(): BrowserWindow | null {
  return mainWindow
}

export function sendToRenderer(channel: string, ...args: unknown[]): void {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, ...args)
}

export function registerPrivilegedSchemes(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: FILE_SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, bypassCSP: true }
    }
  ])
}

export function registerFileProtocol(): void {
  protocol.handle(FILE_SCHEME, async (request) => {
    try {
      const url = new URL(request.url)
      const filePath = decodeURIComponent(url.pathname.replace(/^\//, ''))
      const size = statSync(filePath).size
      const type = mimeForExt(extname(filePath).slice(1))
      const range = request.headers.get('range')

      if (range) {
        const m = /bytes=(\d+)-(\d*)/.exec(range)
        if (m) {
          const start = parseInt(m[1], 10)
          const end = m[2] ? Math.min(parseInt(m[2], 10), size - 1) : size - 1
          const stream = createReadStream(filePath, { start, end })
          return new Response(Readable.toWeb(stream) as ReadableStream, {
            status: 206,
            headers: {
              'Content-Type': type,
              'Content-Range': `bytes ${start}-${end}/${size}`,
              'Accept-Ranges': 'bytes',
              'Content-Length': String(end - start + 1)
            }
          })
        }
      }
      const stream = createReadStream(filePath)
      return new Response(Readable.toWeb(stream) as ReadableStream, {
        status: 200,
        headers: { 'Content-Type': type, 'Content-Length': String(size), 'Accept-Ranges': 'bytes' }
      })
    } catch (e) {
      return new Response(`Not found: ${(e as Error).message}`, { status: 404 })
    }
  })
  void net
  void pathToFileURL
}

export function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 1000,
    minHeight: 660,
    show: false,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#0E0E11',
    icon: resourcePath('icon.png'),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }
  })

  win.once('ready-to-show', () => win.show())

  win.on('maximize', () => win.webContents.send('evt:window:maximized', true))
  win.on('unmaximize', () => win.webContents.send('evt:window:maximized', false))

  // Open external links in the OS browser, never in-app
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http')) shell.openExternal(url)
    return { action: 'deny' }
  })

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (devUrl) {
    win.loadURL(devUrl)
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  mainWindow = win
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null
  })
  return win
}

/** Build a renderer-safe URL for a local file via the custom protocol. */
export function toFileUrl(path: string): string {
  return `${FILE_SCHEME}://m/${encodeURIComponent(path)}`
}
