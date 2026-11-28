import { existsSync } from 'node:fs'
import { BrowserWindow, clipboard, dialog, ipcMain, shell } from 'electron'
import {
  invokeChannel,
  JOBS_EVENT,
  SETTINGS_EVENT,
  STATUS_EVENT,
  type InvokeName,
  type WindowAction
} from '@shared/ipc'
import type { BulkAction, GroupAction, JobAction, PowerAction } from '@shared/types'
import { isHttpUrl } from '@shared/url'
import type { Capture } from './capture'
import type { Engine } from './engine'
import { extensionDir } from './paths'
import { isFolder, isId, isValidOptions } from './validate'

const JOB_ACTIONS: JobAction[] = [
  'pause',
  'resume',
  'retry',
  'cancel',
  'remove',
  'replace',
  'open',
  'showInFolder',
  'moveTop',
  'moveBottom'
]
const GROUP_ACTIONS: GroupAction[] = ['pause', 'resume', 'retry', 'cancel', 'remove']
const BULK_ACTIONS: BulkAction[] = [
  'pauseAll',
  'resumeAll',
  'retryFailed',
  'resumeInterrupted',
  'keepInterrupted',
  'clearCompleted',
  'deleteSelected'
]
const WINDOW_ACTIONS: WindowAction[] = ['toggleMini', 'closeMini', 'showMain']

function check(ok: boolean, what: string): void {
  if (!ok) throw new Error(`Invalid ${what}`)
}

// Everything from the renderer is untrusted: validate before it reaches the engine or the shell.
export function registerIpc(
  engine: Engine,
  capture: Capture,
  windowAction: (a: WindowAction) => void
): void {
  // every window (main, mini, file popups) mirrors the same state
  const broadcast = (channel: string, payload: unknown): void => {
    for (const w of BrowserWindow.getAllWindows())
      if (!w.isDestroyed()) w.webContents.send(channel, payload)
  }
  const handle = (name: InvokeName, fn: (...args: unknown[]) => unknown): void => {
    ipcMain.handle(invokeChannel(name), (_e, ...args) => fn(...args))
  }

  handle('getState', () => engine.getState())

  handle('preview', (url, choice) => {
    check(isHttpUrl(url), 'link')
    check(choice === undefined || choice === 'video' || choice === 'playlist', 'choice')
    return engine.preview(url as string, choice as 'video' | 'playlist' | undefined)
  })

  handle('cancelPreview', (url, choice) => {
    check(isHttpUrl(url), 'link')
    check(choice === undefined || choice === 'video' || choice === 'playlist', 'choice')
    return engine.cancelPreview(url as string, choice as 'video' | 'playlist' | undefined)
  })

  handle('addJobs', (req) => {
    const r = req as Record<string, unknown> | null
    check(!!r && typeof r === 'object', 'request')
    check(isHttpUrl(r!.url), 'link')
    check(r!.choice === undefined || r!.choice === 'video' || r!.choice === 'playlist', 'choice')
    check(
      r!.selectedKeys === undefined ||
        (Array.isArray(r!.selectedKeys) &&
          r!.selectedKeys.length <= 10_000 &&
          r!.selectedKeys.every((k) => typeof k === 'string')),
      'selection'
    )
    check(isValidOptions(r!.options), 'options')
    return engine.addJobs(r as never)
  })

  handle('probeFile', (url) => {
    check(isHttpUrl(url), 'link')
    return engine.probeFile(url as string) // no headers: only the capture popup's own path passes cookies
  })

  handle('addFile', async (req) => {
    const r = req as Record<string, unknown> | null
    check(!!r && typeof r === 'object', 'request')
    check(isHttpUrl(r!.url), 'link')
    check(typeof r!.name === 'string' && r!.name.length > 0 && r!.name.length <= 255, 'file name')
    check(isFolder(r!.outDir), 'folder')
    const added = await engine.addFile({
      url: r!.url as string,
      name: r!.name as string,
      outDir: r!.outDir as string
    })
    broadcast(SETTINGS_EVENT, engine.settings()) // the folder is remembered for next time
    return added
  })

  handle('captureInfo', (id) => {
    check(isId(id), 'capture')
    return capture.info(id as string)
  })

  handle('captureDecide', async (id, d) => {
    check(isId(id), 'capture')
    const x = d as Record<string, unknown> | null
    check(
      !!x && (x.action === 'download' || x.action === 'browser' || x.action === 'cancel'),
      'decision'
    )
    if (x!.action === 'download') {
      check(typeof x!.name === 'string' && x!.name.length > 0 && x!.name.length <= 255, 'file name')
      check(isFolder(x!.outDir), 'folder')
    }
    await capture.decide(id as string, x as never)
    if (x!.action === 'download') broadcast(SETTINGS_EVENT, engine.settings()) // the folder is remembered
  })

  handle('takeVideoLink', () => capture.takeVideo())

  handle('getHistory', () => engine.getHistory())

  handle('removeHistory', (ids) => {
    check(
      ids === undefined || (Array.isArray(ids) && ids.every((id) => typeof id === 'string')),
      'selection'
    )
    return engine.removeHistory(ids as string[] | undefined)
  })

  handle('revealHistory', async (id) => {
    check(typeof id === 'string', 'entry')
    const path = engine.historyPath(id as string)
    if (!path || !existsSync(path)) return false
    shell.showItemInFolder(path)
    return true
  })

  handle('setWhenDone', (a) => {
    check(a === 'none' || a === 'sleep' || a === 'shutdown', 'action')
    return engine.setWhenDone(a as PowerAction)
  })

  handle('browserStatus', async () => ({ seenAt: capture.seenAt() }))

  handle('openExtensionFolder', async () => {
    const dir = extensionDir()
    const err = await shell.openPath(dir)
    if (err) throw new Error(err)
    return dir
  })

  handle('jobAction', async (id, a) => {
    check(typeof id === 'string' && engine.hasJob(id), 'job')
    check(JOB_ACTIONS.includes(a as JobAction), 'action')
    const path = engine.filePath(id as string)
    if (a === 'open') {
      if (path) {
        const err = await shell.openPath(path)
        if (err) throw new Error(err)
      }
    } else if (a === 'showInFolder') {
      if (path) shell.showItemInFolder(path)
    } else await engine.jobAction(id as string, a as JobAction)
  })

  handle('groupAction', (id, a) => {
    check(typeof id === 'string' && engine.hasGroup(id), 'group')
    check(GROUP_ACTIONS.includes(a as GroupAction), 'action')
    return engine.groupAction(id as string, a as GroupAction)
  })

  handle('checkPlaylist', (id) => {
    check(typeof id === 'string' && engine.hasGroup(id), 'group')
    return engine.checkPlaylist(id as string)
  })

  handle('bulkAction', (a, ids) => {
    check(BULK_ACTIONS.includes(a as BulkAction), 'action')
    check(
      ids === undefined || (Array.isArray(ids) && ids.every((id) => typeof id === 'string')),
      'selection'
    )
    return engine.bulkAction(a as BulkAction, ids as string[] | undefined)
  })

  handle('updateSettings', async (patch) => {
    const s = await engine.updateSettings(patch as never) // validated in the engine
    broadcast(SETTINGS_EVENT, s)
    return s
  })

  handle('chooseFolder', async () => {
    const win = BrowserWindow.getFocusedWindow() // the main window or a capture popup
    const opts = {
      properties: ['openDirectory', 'createDirectory'] as ('openDirectory' | 'createDirectory')[]
    }
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    return r.canceled ? null : (r.filePaths[0] ?? null)
  })

  handle('updateYtDlp', () => engine.updateYtDlp())

  // read only when the window gains focus and the user has 'Detect copied links' on
  handle('readClipboard', async () => (await clipboard.readText()).trim().slice(0, 2048))

  handle('windowAction', (a) => {
    check(WINDOW_ACTIONS.includes(a as WindowAction), 'window action')
    windowAction(a as WindowAction)
  })

  engine.onJobs((p) => broadcast(JOBS_EVENT, p))
  engine.onStatus((s) => broadcast(STATUS_EVENT, s))
}
