import { app } from 'electron'
import { join } from 'node:path'

export const bundledBinDir = (): string =>
  app.isPackaged ? join(process.resourcesPath, 'bin') : join(app.getAppPath(), 'resources', 'bin')

/** The browser extension's folder, for "Load unpacked" (shipped next to the app by the installer). */
export const extensionDir = (): string =>
  app.isPackaged ? join(process.resourcesPath, 'extension') : join(app.getAppPath(), 'extension')

/** %APPDATA%\VIDown Pro — settings, jobs, logs and the updatable yt-dlp copy. */
export const userDataDir = (): string => app.getPath('userData')
