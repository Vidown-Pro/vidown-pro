import { app, shell, screen, BrowserWindow, dialog, net, Notification, type Tray } from 'electron'
import { VIDEO_EVENT, type WindowAction } from '@shared/ipc'
import type { PowerAction } from '@shared/types'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import { startCapture, type Capture } from './capture'
import { registerNativeHost } from './capture/register'
import { createEngine, type Engine } from './engine'
import { registerIpc } from './ipc'
import { createLogger, type Logger } from './log'
import { bundledBinDir, userDataDir } from './paths'
import { isMetered, runPowerAction } from './power'
import { strings } from './strings'
import { createTray } from './tray'
import icon from '../../resources/icon.png?asset'
import trayIcon from '../../resources/icon.ico?asset'
import hostScript from './capture/native-host.cjs?asset&asarUnpack'

let win: BrowserWindow | null = null
let mini: BrowserWindow | null = null
let engine: Engine | null = null
let capture: Capture | null = null
const captures = new Map<string, BrowserWindow>()
let tray: Tray | null = null
let quitting = false
let trayHintShown = false
let log: Logger = () => {}

const text = (): ReturnType<typeof strings> => strings(engine?.settings().language ?? 'en')

function showMain(): void {
  if (!win || win.isDestroyed()) {
    win = createWindow()
    return
  }
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

/** The browser's player button: the main window comes forward and asks for the link. */
function showVideo(): void {
  showMain()
  // the browser is in front and Windows won't let another app take focus; this still raises the window
  win!.setAlwaysOnTop(true)
  win!.show()
  win!.setAlwaysOnTop(false)
  win!.focus()
  win!.webContents.send(VIDEO_EVENT) // a window still loading misses this and asks on its own
}

/** Everything has downloaded: give the user a minute to stop it, then sleep or shut down. */
async function whenAllDone(action: Exclude<PowerAction, 'none'>): Promise<void> {
  showMain()
  const countdown = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    countdown.abort()
  }, 60_000)
  const { response } = await dialog.showMessageBox(win!, {
    type: 'warning',
    buttons: [text().cancel, text().powerNow[action]],
    defaultId: 0,
    cancelId: 0,
    message: text().powerTitle[action],
    detail: text().powerDetail,
    signal: countdown.signal
  })
  clearTimeout(timer)
  if (!timedOut && response !== 1) return
  // a test run must never put the PC to sleep or turn it off
  if (process.env.VIDOWN_PIPE_SUFFIX) {
    log('info', 'power action skipped in a test run', { action })
    return
  }
  if (action === 'shutdown') {
    quitting = true
    await engine?.shutdown() // saves the list before Windows closes the app
  }
  await runPowerAction(action)
}

/** Quitting pauses active downloads (they come back as "interrupted") and flushes state to disk. */
async function quitApp(): Promise<void> {
  if (quitting || !engine) return
  const n = engine.activeCount()
  if (n > 0) {
    showMain()
    const { response } = await dialog.showMessageBox(win!, {
      type: 'question',
      buttons: [text().quit, text().cancel],
      defaultId: 0,
      cancelId: 1,
      message: text().quitTitle(n),
      detail: text().quitDetail
    })
    if (response !== 0) return
  }
  quitting = true
  capture?.stop() // open popups hand their downloads back to the browser
  tray?.destroy()
  await engine.shutdown()
  app.exit()
}

const webPreferences = {
  preload: join(__dirname, '../preload/index.js'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true
}

/** Both windows only ever show the app: no navigation away (a dropped link/file would load it and get window.api). */
function guard(w: BrowserWindow): void {
  // run from source, the program is electron.exe and the taskbar shows its logo: name the icon per window
  if (!app.isPackaged)
    w.setAppDetails({ appId: 'com.vidownpro.app.dev', appIconPath: trayIcon, appIconIndex: 0 })
  w.webContents.setWindowOpenHandler((details) => {
    if (details.url.startsWith('https://')) shell.openExternal(details.url)
    return { action: 'deny' }
  })
  w.webContents.on('will-navigate', (e, url) => {
    const devUrl = is.dev ? process.env['ELECTRON_RENDERER_URL'] : undefined
    if (!devUrl || !url.startsWith(devUrl)) e.preventDefault()
  })
}

function load(w: BrowserWindow, hash = ''): void {
  if (is.dev && process.env['ELECTRON_RENDERER_URL'])
    w.loadURL(process.env['ELECTRON_RENDERER_URL'] + hash)
  else
    w.loadFile(
      join(__dirname, '../renderer/index.html'),
      hash ? { hash: hash.slice(1) } : undefined
    )
}

/** Small always-on-top window with just the active downloads. */
function toggleMini(): void {
  if (mini && !mini.isDestroyed()) {
    mini.close()
    return
  }
  const { workArea } = screen.getPrimaryDisplay()
  const width = 360
  const height = 250
  mini = new BrowserWindow({
    width,
    height,
    x: workArea.x + workArea.width - width - 16,
    y: workArea.y + workArea.height - height - 16,
    frame: false,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    title: 'VIDown Pro — mini',
    icon,
    webPreferences
  })
  guard(mini)
  mini.on('ready-to-show', () => mini?.showInactive())
  mini.on('closed', () => (mini = null))
  load(mini, '#mini')
}

/** The popup for one download the browser handed over; offset so several stay visible. */
function openCapture(id: string): void {
  const { workArea } = screen.getPrimaryDisplay()
  const width = 460
  const height = 330
  const n = captures.size
  const w = new BrowserWindow({
    width,
    height,
    x: Math.round(workArea.x + (workArea.width - width) / 2 + (n % 8) * 28), // a page with many downloads cascades, then starts over
    y: Math.round(workArea.y + (workArea.height - height) / 2 + (n % 8) * 28),
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    alwaysOnTop: true,
    show: false,
    title: 'VIDown Pro',
    icon,
    webPreferences
  })
  guard(w)
  captures.set(id, w)
  w.on('ready-to-show', () => {
    w.show()
    w.focus()
  })
  w.on('closed', () => {
    captures.delete(id)
    capture?.closed(id)
  })
  load(w, `#capture/${id}`)
}

function closeCapture(id: string): void {
  const w = captures.get(id)
  if (w && !w.isDestroyed()) w.close()
}

function windowAction(a: WindowAction): void {
  if (a === 'toggleMini') toggleMini()
  else if (a === 'closeMini') mini?.close()
  else showMain()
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
    webPreferences
  })

  w.on('ready-to-show', () => w.show())
  // nothing may touch a destroyed window (notifications check focus, dialogs use it as parent)
  w.on('closed', () => {
    if (win === w) win = null
  })
  guard(w)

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
      const n = new Notification({ title: text().stillRunning, body: text().stillRunningBody })
      n.on('click', showMain)
      n.show()
    }
  })

  load(w)
  return w
}

// One copy at a time: a second one would kill the first one's downloads during recovery and both
// would write jobs.json. Launching again just brings the open window forward.
const isFirstInstance = app.requestSingleInstanceLock()
if (!isFirstInstance) app.exit(0)
// "--background" is how the browser's helper starts the app: tray only, no window
const background = (argv: string[]): boolean => argv.includes('--background')
app.on('second-instance', (_e, argv) => {
  if (engine && !background(argv)) showMain()
})

app.whenReady().then(async () => {
  if (!isFirstInstance) return
  electronApp.setAppUserModelId('com.vidownpro.app')
  app.on('browser-window-created', (_, window) => optimizer.watchWindowShortcuts(window))

  log = createLogger(join(userDataDir(), 'logs'))
  try {
    engine = await createEngine({
      dataDir: userDataDir(),
      bundledBinDir: bundledBinDir(),
      defaultDownloadDir: app.getPath('videos'),
      defaultFileDir: app.getPath('downloads'),
      isOnline: () => net.isOnline(),
      trash: (path) => shell.trashItem(path),
      isMetered,
      allDone: (action) =>
        void whenAllDone(action).catch((err) => log('error', 'power action failed', String(err))),
      notify: (kind, subject, error, failed) => {
        if (win?.isFocused() || !Notification.isSupported()) return
        const s = text()
        const detail =
          kind === 'failed' && error ? s.error(error) : failed ? s.playlistFailed(failed) : ''
        const n = new Notification({
          title: s[kind],
          body: detail ? `${subject} — ${detail}` : subject
        })
        n.on('click', showMain)
        n.show()
      },
      log
    })
  } catch (e) {
    log('error', 'engine failed to start', String(e))
    dialog.showErrorBox(
      'VIDown Pro',
      `${text().startFailed}\n${e instanceof Error ? e.message : e}`
    )
    app.exit(1)
    return
  }
  log('info', 'started', { version: app.getVersion() })
  const e = engine
  capture = await startCapture({
    engine: e,
    dataDir: userDataDir(),
    openPopup: openCapture,
    closePopup: closeCapture,
    showVideo,
    log
  })
  registerIpc(e, capture, windowAction)
  // The browser extension finds the app through these files and registry entries. Only the installed app
  // points the browsers at itself: a development run (or a test run) must not take them over.
  registerNativeHost(
    join(userDataDir(), 'native-host'),
    hostScript,
    {
      exe: process.execPath,
      args: app.isPackaged ? ['--background'] : [app.getAppPath(), '--background']
    },
    app.isPackaged && !process.env.VIDOWN_PIPE_SUFFIX
  ).catch((err) => log('warn', 'browser helper registration failed', String(err)))
  tray = createTray(
    trayIcon,
    {
      show: showMain,
      mini: toggleMini,
      pauseAll: () => void e.bulkAction('pauseAll'),
      resumeAll: () => void e.bulkAction('resumeAll'),
      quit: () => void quitApp()
    },
    () => e.summary(),
    text
  )
  if (!background(process.argv)) win = createWindow()
})

// Windows are hidden, not closed, while the app lives in the tray; quitting goes through quitApp().
app.on('window-all-closed', () => {})
