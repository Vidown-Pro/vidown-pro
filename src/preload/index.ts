import { contextBridge, ipcRenderer } from 'electron'
import {
  invokeChannel,
  JOBS_EVENT,
  SETTINGS_EVENT,
  STATUS_EVENT,
  VIDEO_EVENT,
  type Api,
  type InvokeName
} from '@shared/ipc'

const invoke = <K extends InvokeName>(name: K): Api[K] =>
  ((...args: unknown[]) => ipcRenderer.invoke(invokeChannel(name), ...args)) as Api[K]

const subscribe =
  <T>(channel: string) =>
  (cb: (v: T) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, v: T): void => cb(v)
    ipcRenderer.on(channel, handler)
    return () => ipcRenderer.off(channel, handler)
  }

const api: Api = {
  getState: invoke('getState'),
  preview: invoke('preview'),
  cancelPreview: invoke('cancelPreview'),
  addJobs: invoke('addJobs'),
  probeFile: invoke('probeFile'),
  addFile: invoke('addFile'),
  captureInfo: invoke('captureInfo'),
  captureDecide: invoke('captureDecide'),
  getHistory: invoke('getHistory'),
  removeHistory: invoke('removeHistory'),
  revealHistory: invoke('revealHistory'),
  setWhenDone: invoke('setWhenDone'),
  takeVideoLink: invoke('takeVideoLink'),
  onVideoLink: subscribe<void>(VIDEO_EVENT),
  browserStatus: invoke('browserStatus'),
  openExtensionFolder: invoke('openExtensionFolder'),
  jobAction: invoke('jobAction'),
  groupAction: invoke('groupAction'),
  checkPlaylist: invoke('checkPlaylist'),
  bulkAction: invoke('bulkAction'),
  updateSettings: invoke('updateSettings'),
  chooseFolder: invoke('chooseFolder'),
  updateYtDlp: invoke('updateYtDlp'),
  readClipboard: invoke('readClipboard'),
  windowAction: invoke('windowAction'),
  onJobs: subscribe(JOBS_EVENT),
  onStatus: subscribe(STATUS_EVENT),
  onSettings: subscribe(SETTINGS_EVENT)
}

contextBridge.exposeInMainWorld('api', api)
