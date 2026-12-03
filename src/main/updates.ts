import { app, BrowserWindow, dialog } from 'electron'
import { autoUpdater } from 'electron-updater'
import { logWarn } from './logs'

export async function checkForUpdates(window: BrowserWindow): Promise<void> {
  if (!app.isPackaged) return

  autoUpdater.autoDownload = false
  try {
    const update = await autoUpdater.checkForUpdates()
    if (!update?.isUpdateAvailable || window.isDestroyed()) return

    const { response } = await dialog.showMessageBox(window, {
      type: 'info',
      message: `Morphix ${update.updateInfo.version} is available.`,
      detail: 'Download the update now and install it when you quit Morphix.',
      buttons: ['Download update', 'Later'],
      defaultId: 0,
      cancelId: 1
    })
    if (response === 0) await autoUpdater.downloadUpdate()
  } catch (error) {
    logWarn(`Update failed: ${error}`)
  }
}
