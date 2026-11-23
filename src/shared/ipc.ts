import type {
  AddFileRequest,
  AddRequest,
  AddResult,
  AppState,
  BulkAction,
  CaptureDecision,
  CaptureInfo,
  FileProbe,
  GroupAction,
  JobAction,
  JobsPatch,
  PreviewResult,
  Settings,
  StatusInfo,
  UpdateResult
} from './types'

export interface Api {
  getState(): Promise<AppState>
  preview(url: string, choice?: 'video' | 'playlist'): Promise<PreviewResult>
  /** the preview for this link was closed: stop looking it up */
  cancelPreview(url: string, choice?: 'video' | 'playlist'): Promise<void>
  addJobs(req: AddRequest): Promise<AddResult>
  /** reads a link's file name, size and type; required before addFile */
  probeFile(url: string): Promise<FileProbe>
  addFile(req: AddFileRequest): Promise<AddResult>
  /** the capture popup: what the browser handed over (null once decided) */
  captureInfo(id: string): Promise<CaptureInfo | null>
  captureDecide(id: string, d: CaptureDecision): Promise<void>
  /** when the browser extension last talked to the app */
  browserStatus(): Promise<{ seenAt?: number }>
  /** opens the browser extension's folder in Explorer (for "Load unpacked"); returns its path */
  openExtensionFolder(): Promise<string>
  jobAction(id: string, a: JobAction): Promise<void>
  groupAction(id: string, a: GroupAction): Promise<void>
  /** re-fetch a playlist and queue only videos not seen before */
  checkPlaylist(groupId: string): Promise<{ added: number }>
  bulkAction(a: BulkAction): Promise<void>
  updateSettings(patch: Partial<Settings>): Promise<Settings>
  chooseFolder(): Promise<string | null>
  updateYtDlp(): Promise<UpdateResult>
  readClipboard(): Promise<string>
  windowAction(a: WindowAction): Promise<void>
  onJobs(cb: (p: JobsPatch) => void): () => void
  onStatus(cb: (s: StatusInfo) => void): () => void
  /** settings changed by any window (or by main, e.g. the last folder used for files) */
  onSettings(cb: (s: Settings) => void): () => void
}

export type WindowAction = 'toggleMini' | 'closeMini' | 'showMain'

export type InvokeName = Exclude<keyof Api, 'onJobs' | 'onStatus' | 'onSettings'>
export const invokeChannel = (name: InvokeName): string => 'api:' + name
export const JOBS_EVENT = 'evt:jobs'
export const STATUS_EVENT = 'evt:status'
export const SETTINGS_EVENT = 'evt:settings'

declare global {
  interface Window {
    api: Api
  }
}
