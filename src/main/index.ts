import { app, shell, BrowserWindow, dialog, net, Notification } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import { createEngine, type Engine } from './engine'
import { registerIpc } from './ipc'
import { createLogger } from './log'
import { bundledBinDir, userDataDir } from './paths'
import icon from '../../resources/icon.png?asset'

let win: BrowserWindow | null = null
let engine: Engine | null = null
let quitting = false

function createWindow(): BrowserWindow {
  const w = new BrowserWindow({
    width: 1100,
    height: 720,
    minWidth: 800,
    minHeight: 560,
    show: false,
    autoHideMenuBar: true,
    title: 'YT Downloader',
    icon,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  w.on('ready-to-show', () => w.show())
  w.webContents.setWindowOpenHandler((details) => {
    if (details.url.startsWith('https://')) shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // Closing pauses active downloads (they come back as "interrupted") and flushes state to disk.
  w.on('close', async (e) => {
    if (quitting || !engine) return
    e.preventDefault()
    const n = engine.activeCount()
    if (n > 0) {
      const { response } = await dialog.showMessageBox(w, {
        type: 'question',
        buttons: ['Quit', 'Cancel'],
        defaultId: 0,
        cancelId: 1,
        message: `Quit and pause ${n} download${n === 1 ? '' : 's'}?`,
        detail: 'They will be ready to resume next time you open the app.'
      })
      if (response !== 0) return
    }
    quitting = true
    await engine.shutdown()
    app.exit()
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) w.loadURL(process.env['ELECTRON_RENDERER_URL'])
  else w.loadFile(join(__dirname, '../renderer/index.html'))
  return w
}

app.whenReady().then(async () => {
  electronApp.setAppUserModelId('com.ytdownloader.app')
  app.on('browser-window-created', (_, window) => optimizer.watchWindowShortcuts(window))

  const log = createLogger(join(userDataDir(), 'logs'))
  try {
    engine = await createEngine({
      dataDir: userDataDir(),
      bundledBinDir: bundledBinDir(),
      defaultDownloadDir: app.getPath('videos'),
      isOnline: () => net.isOnline(),
      notify: (title, body) => {
        if (win?.isFocused() || !Notification.isSupported()) return
        new Notification({ title, body }).show()
      },
      log
    })
  } catch (e) {
    log('error', 'engine failed to start', String(e))
    dialog.showErrorBox('YT Downloader', `The app could not start:\n${e instanceof Error ? e.message : e}`)
    app.exit(1)
    return
  }
  log('info', 'started', { version: app.getVersion() })
  registerIpc(engine, () => win)
  win = createWindow()
})

app.on('window-all-closed', () => app.quit())
