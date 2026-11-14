import { app, shell, BrowserWindow, dialog, net, Notification, type Tray } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import { createEngine, type Engine } from './engine'
import { registerIpc } from './ipc'
import { createLogger } from './log'
import { bundledBinDir, userDataDir } from './paths'
import { createTray } from './tray'
import icon from '../../resources/icon.png?asset'
import trayIcon from '../../resources/icon.ico?asset'

let win: BrowserWindow | null = null
let engine: Engine | null = null
let tray: Tray | null = null
let quitting = false
let trayHintShown = false

function showMain(): void {
  if (!win || win.isDestroyed()) {
    win = createWindow()
    return
  }
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

/** Quitting pauses active downloads (they come back as "interrupted") and flushes state to disk. */
async function quitApp(): Promise<void> {
  if (quitting || !engine) return
  const n = engine.activeCount()
  if (n > 0) {
    showMain()
    const { response } = await dialog.showMessageBox(win!, {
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
  tray?.destroy()
  await engine.shutdown()
  app.exit()
}

function createWindow(): BrowserWindow {
  const w = new BrowserWindow({
    width: 1100,
    height: 720,
    minWidth: 800,
    minHeight: 560,
    show: false,
    autoHideMenuBar: true,
    title: 'VIDown Pro',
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
  // The window only ever shows the app. Without this, dropping a link or file on it navigates away,
  // and the foreign page would get window.api through the preload.
  w.webContents.on('will-navigate', (e, url) => {
    const devUrl = is.dev ? process.env['ELECTRON_RENDERER_URL'] : undefined
    if (!devUrl || !url.startsWith(devUrl)) e.preventDefault()
  })

  w.on('close', (e) => {
    if (quitting || !engine) return
    e.preventDefault()
    if (!engine.settings().closeToTray) {
      void quitApp()
      return
    }
    // keep running in the tray; downloads continue
    w.hide()
    if (!trayHintShown && Notification.isSupported()) {
      trayHintShown = true
      const n = new Notification({ title: 'VIDown Pro is still running', body: 'Downloads continue in the background. Use the tray icon to open or quit the app.' })
      n.on('click', showMain)
      n.show()
    }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) w.loadURL(process.env['ELECTRON_RENDERER_URL'])
  else w.loadFile(join(__dirname, '../renderer/index.html'))
  return w
}

// One copy at a time: a second one would kill the first one's downloads during recovery and both
// would write jobs.json. Launching again just brings the open window forward.
const isFirstInstance = app.requestSingleInstanceLock()
if (!isFirstInstance) app.exit(0)
app.on('second-instance', () => {
  if (win) showMain()
})

app.whenReady().then(async () => {
  if (!isFirstInstance) return
  electronApp.setAppUserModelId('com.vidownpro.app')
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
        const n = new Notification({ title, body })
        n.on('click', showMain)
        n.show()
      },
      log
    })
  } catch (e) {
    log('error', 'engine failed to start', String(e))
    dialog.showErrorBox('VIDown Pro', `The app could not start:\n${e instanceof Error ? e.message : e}`)
    app.exit(1)
    return
  }
  log('info', 'started', { version: app.getVersion() })
  registerIpc(engine, () => win)
  const e = engine
  tray = createTray(
    trayIcon,
    {
      show: showMain,
      pauseAll: () => void e.bulkAction('pauseAll'),
      resumeAll: () => void e.bulkAction('resumeAll'),
      quit: () => void quitApp()
    },
    () => e.summary()
  )
  win = createWindow()
})

// Windows are hidden, not closed, while the app lives in the tray; quitting goes through quitApp().
app.on('window-all-closed', () => {})
