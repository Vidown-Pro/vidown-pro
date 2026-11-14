import { app } from 'electron'
import { join } from 'node:path'

export const bundledBinDir = (): string =>
  app.isPackaged ? join(process.resourcesPath, 'bin') : join(app.getAppPath(), 'resources', 'bin')

/** %APPDATA%\VIDown Pro — settings, jobs, logs and the updatable yt-dlp copy. */
export const userDataDir = (): string => app.getPath('userData')
