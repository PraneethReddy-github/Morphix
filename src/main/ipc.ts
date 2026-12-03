import { BrowserWindow, dialog, ipcMain, shell, app, Notification } from 'electron'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { IPC } from '@shared/ipc'
import { sanitize } from '@shared/naming'
import type { Job, SaveOutcome, SaveRequest, Settings } from '@shared/types'
import { getSettings, setSettings } from './settings'
import { detectEngines, engines, locateLibreOffice } from './engines'
import { getLogs, clearLogs, logError, logInfo } from './logs'
import { cancel, clearResult, discard, enqueue, getResult, markReady, markSaved, markSaving } from './queue'
import { CollisionError, DiskFullError, commit } from './temp'
import { syncTray } from './tray'
import { expandPaths, probeFile } from './services/probe'
import * as render from './services/pdfrender'
import * as docs from './services/docs'

/** Destination, first match wins: per-job pick → same-folder-as-input → default output folder. */
function resolveDir(job: Job, req: SaveRequest, s: Settings): string {
  if (req.dir) return req.dir
  if (s.sameFolderAsInput && job.inputs[0]) return path.dirname(job.inputs[0].path)
  return s.outputDir
}

export function registerIpc(): void {
  // ── window ───────────────────────────────────────────────
  const win = (e: Electron.IpcMainInvokeEvent): BrowserWindow | null => BrowserWindow.fromWebContents(e.sender)
  ipcMain.handle(IPC.windowMinimize, (e) => win(e)?.minimize())
  ipcMain.handle(IPC.windowMaximize, (e) => {
    const w = win(e)
    if (!w) return
    w.isMaximized() ? w.unmaximize() : w.maximize()
  })
  ipcMain.handle(IPC.windowClose, (e) => win(e)?.close())
  ipcMain.handle(IPC.windowIsMaximized, (e) => win(e)?.isMaximized() ?? false)

  // ── files ────────────────────────────────────────────────
  ipcMain.handle(IPC.openFiles, async (e) => {
    const w = win(e)
    const r = await dialog.showOpenDialog(w!, {
      properties: ['openFile', 'multiSelections'],
      title: 'Add files'
    })
    if (r.canceled) return []
    return Promise.all(r.filePaths.map(probeFile))
  })

  ipcMain.handle(IPC.pickFolder, async (e, current?: string) => {
    const r = await dialog.showOpenDialog(win(e)!, {
      properties: ['openDirectory', 'createDirectory'],
      defaultPath: current,
      title: 'Choose destination'
    })
    return r.canceled ? null : r.filePaths[0]
  })

  ipcMain.handle(IPC.probe, async (_e, input: string[]) => {
    const out = []
    const paths = await expandPaths(input)
    for (const p of paths) {
      try {
        out.push(await probeFile(p))
      } catch (err: any) {
        logError(`Could not read ${p}: ${err.message}`)
      }
    }
    return out
  })

  ipcMain.handle(IPC.reveal, (_e, p: string) => shell.showItemInFolder(p))
  ipcMain.handle(IPC.openPath, (_e, p: string) => shell.openPath(p))
  ipcMain.handle(IPC.readText, async (_e, p: string) => {
    const buf = await fsp.readFile(p)
    // Enough for a preview; a 2 GB log file must not blow up the renderer.
    return buf.subarray(0, 512 * 1024).toString('utf8')
  })
  ipcMain.handle(IPC.docxHtml, (_e, p: string) => docs.docxToHtml(p))

  // ── pdf rendering ────────────────────────────────────────
  ipcMain.handle(IPC.pdfRender, (_e, src: string, page: number, opts) => render.renderPage(src, page, opts))
  ipcMain.handle(IPC.pdfThumbs, (_e, src: string, opts) => render.renderThumbs(src, opts))
  ipcMain.handle(IPC.pdfCount, (_e, src: string, password?: string) => render.pageCount(src, password))
  ipcMain.handle(IPC.pdfText, (_e, src: string, page: number) => render.textRuns(src, page))

  // ── jobs ─────────────────────────────────────────────────
  ipcMain.handle(IPC.jobRun, async (_e, job: Job) => {
    try {
      return await enqueue(job)
    } catch (err: any) {
      // The renderer already got the failure over the progress channel.
      throw new Error(err?.message ?? String(err))
    }
  })

  ipcMain.handle(IPC.jobCancel, (_e, jobId: string) => cancel(jobId))
  ipcMain.handle(IPC.jobDiscard, (_e, jobId: string) => discard(jobId))

  // ── save: the only place bytes reach the user's folders ──
  ipcMain.handle(IPC.jobSave, async (_e, req: SaveRequest): Promise<SaveOutcome> => {
    const entry = getResult(req.jobId)
    if (!entry) return { ok: false, error: 'No result to save — run the preview again' }

    const s = getSettings()
    const dir = resolveDir(entry.job, req, s)
    const mode = req.resolution
      ? req.resolution === 'replace'
        ? 'overwrite'
        : req.resolution === 'keepBoth'
          ? 'rename'
          : 'skip'
      : s.overwrite

    if (mode === 'skip') return { ok: true, paths: [] }

    markSaving(req.jobId)
    const paths: string[] = []
    try {
      for (let i = 0; i < entry.result.artifacts.length; i++) {
        const a = entry.result.artifacts[i]
        // The renderer validates too, but this is the trust boundary: a name coming over
        // IPC never reaches the filesystem unsanitized (reserved names, traversal, …).
        const filename = sanitize(path.basename(req.filenames?.[i] || a.filename))
        const destDir = a.subdir ? path.join(dir, a.subdir) : dir
        // Never replace one of this job's own inputs, whatever the overwrite setting says.
        const clobbersInput = entry.job.inputs.some((f) => path.resolve(f.path) === path.resolve(destDir, filename))
        const saved = await commit(a.tempPath, destDir, filename, clobbersInput ? 'rename' : (mode as any))
        a.savedPath = saved
        paths.push(saved)
      }
    } catch (err: any) {
      if (err instanceof CollisionError) {
        markReady(req.jobId)
        return { ok: false, collision: { filename: path.basename(err.dest), dir: path.dirname(err.dest) } }
      }
      if (err instanceof DiskFullError) {
        // Never lose a finished result: the temp copy stays alive and the job stays
        // saveable, so the user can free space or pick another destination and retry.
        markReady(req.jobId)
        logError(`Save failed (disk full): ${err.message}`, req.jobId)
        return { ok: false, error: err.message, code: 'ENOSPC', keepTemp: true }
      }
      // Any other save failure also keeps the result — the bytes are still in temp.
      markReady(req.jobId)
      logError(`Save failed: ${err.message}`, req.jobId)
      return { ok: false, error: err.message }
    }

    markSaved(req.jobId)
    logInfo(`Saved ${paths.length} file(s) → ${dir}`, req.jobId)
    await clearResult(req.jobId).catch(() => {})

    const focused = BrowserWindow.getAllWindows().some((w) => w.isVisible() && w.isFocused())
    if (s.notifyOnComplete && !focused && Notification.isSupported()) {
      new Notification({
        title: 'Morphix',
        body: paths.length === 1 ? `Saved ${path.basename(paths[0])}` : `Saved ${paths.length} files`
      }).show()
    }
    return { ok: true, paths }
  })

  // ── settings / engines / logs ────────────────────────────
  ipcMain.handle(IPC.settingsGet, () => getSettings())
  ipcMain.handle(IPC.settingsSet, (_e, patch: Partial<Settings>) => {
    const next = setSettings(patch)
    if ('minimizeToTray' in patch) syncTray(next.minimizeToTray)
    return next
  })
  ipcMain.handle(IPC.engines, () => engines())
  ipcMain.handle(IPC.enginesLocate, async (e, which: 'libreoffice') => {
    const r = await dialog.showOpenDialog(win(e)!, {
      title: 'Locate the LibreOffice executable',
      properties: ['openFile'],
      defaultPath: process.platform === 'win32' ? 'C:\\Program Files' : '/usr/bin'
    })
    if (r.canceled) return engines()
    if (which === 'libreoffice') return locateLibreOffice(r.filePaths[0])
    return detectEngines()
  })
  ipcMain.handle(IPC.logs, () => getLogs())
  ipcMain.handle(IPC.logsClear, () => clearLogs())
  ipcMain.handle(IPC.appInfo, () => ({
    version: app.getVersion(),
    platform: process.platform,
    documents: app.getPath('documents')
  }))
}
