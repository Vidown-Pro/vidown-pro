export type JobStatus =
  | 'queued'
  | 'starting'
  | 'downloading'
  | 'processing'
  | 'pausing'
  | 'paused'
  | 'interrupted'
  | 'completed'
  | 'failed'
  | 'cancelled'
export type Container = 'mkv' | 'mp4' | 'webm'
export type AudioFormat = 'm4a' | 'opus' | 'mp3'
/** off; mark = chapters only, nothing removed; remove = cut the 'sponsor' category only */
export type SponsorBlockMode = 'off' | 'mark' | 'remove'
export interface SubtitleOptions {
  enabled: boolean
  langs: string[]
  includeAuto: boolean
  embed: boolean
}
export interface DownloadOptions {
  mode: 'video' | 'audio'
  maxHeight: number | null
  container: Container
  audioFormat: AudioFormat
  mp3Kbps: 128 | 192
  subtitles: SubtitleOptions
  sponsorBlock?: SponsorBlockMode // missing in options saved before v1.1 = off
}
/** expired: a file link that stopped working (404/403/401) */
export type ErrorKind =
  'network' | 'unavailable' | 'outdated' | 'botcheck' | 'disk' | 'expired' | 'unknown'
export interface JobError {
  kind: ErrorKind
  message: string
  details: string
}
export interface JobProgress {
  downloaded: number
  total?: number
  totalIsEstimate: boolean
  speed?: number
  eta?: number
  stage?: string
}
/** A cookie as the browser extension reports it (chrome.cookies); expires = epoch seconds, missing = session. */
export interface BrowserCookie {
  name: string
  value: string
  domain: string
  path: string
  secure: boolean
  hostOnly: boolean
  expires?: number
}
/** What the browser sends along with a download, for links that need a login. Held in memory only. */
export interface FileHeaders {
  cookies?: BrowserCookie[]
  referer?: string
  origin?: string // only for video streams, which some sites check
  userAgent?: string
}
/** A video stream (.m3u8, .mpd, .mp4) the browser saw a player load, with how to ask for it. */
export interface Stream {
  url: string
  headers: FileHeaders
}
/** What the browser's player button sent along with the page's address. */
export interface VideoPage {
  headers: FileHeaders
  title?: string
  /** tried in order when yt-dlp can't read the page itself */
  streams: Stream[]
}
/** A plain file download (aria2c) instead of a yt-dlp video. */
export interface FileInfo {
  name: string
  size?: number
  resumable: boolean
  connections: number
  referer?: string
  userAgent?: string
  /** the browser's login cookies are in the app's data folder, cookies/<job id>.txt (never in jobs.json) */
  hasCookies?: boolean
}
export interface Job {
  id: string
  groupId?: string
  key: string // `${extractorKey}:${videoId}`, e.g. "Youtube:jNQXAC9IVRw"
  url: string
  title: string
  uploader?: string
  durationSec?: number
  thumbnail?: string
  options: DownloadOptions
  formatId?: string
  outDir: string
  tempDir: string
  filePath?: string
  status: JobStatus
  queueOrder: number
  attempts: number
  retryAt?: number
  progress?: JobProgress
  error?: JobError
  alreadyExisted?: boolean
  forceOverwrite?: boolean
  resumeBytes?: number
  fileMissing?: boolean
  restartedFromZero?: boolean // resume couldn't continue the partial file
  file?: FileInfo // set for file downloads; yt-dlp and `options` aren't used for them
  /** a video sent from the browser: what yt-dlp passes on to the site (cookies as for FileInfo) */
  web?: Pick<FileInfo, 'referer' | 'userAgent' | 'hasCookies'> & { origin?: string }
  outputTemplate?: string // yt-dlp -o; set to include the video id when another video would get the same file name
  pid?: number
  createdAt: number // epoch ms
  startedAt?: number
  finishedAt?: number
}
export interface Group {
  id: string
  url: string
  title: string
  uploader?: string
  thumbnail?: string
  createdAt: number
}
export interface Preset {
  id: string
  name: string
  options: DownloadOptions
  builtIn: boolean
}
export interface Settings {
  downloadDir: string
  defaultPresetId: string
  maxConcurrent: number
  playlistSubfolder: boolean
  autoRetries: number
  theme: 'system' | 'light' | 'dark'
  notifications: boolean
  numberPlaylistFiles: boolean
  speedLimitKBps: number // total for all downloads; 0 = unlimited
  watchClipboard: boolean // offer copied YouTube links when the window gains focus
  closeToTray: boolean // closing the window keeps the app (and downloads) running in the tray
  language: 'en' | 'ar'
  fileDownloadDir: string // where file downloads go (default: Windows Downloads)
  fileConnections: number // aria2c connections per file, 1-16
  captureBrowserDownloads: boolean // the browser extension hands downloads to the app
  scheduleEnabled: boolean // downloads run only between scheduleFrom and scheduleTo
  scheduleFrom: string // "HH:MM"
  scheduleTo: string // "HH:MM"; earlier than the start = past midnight
  pauseOnMetered: boolean // wait while Windows says the connection is metered
  presets: Preset[]
  lastOptions?: DownloadOptions
}
/** A finished download as the history remembers it, whether or not it is still in the list. */
export interface HistoryEntry {
  id: string
  key: string
  url: string
  title: string
  filePath?: string
  groupId?: string
  finishedAt: number
}
/** Enough of a playlist to check it for new videos after it left the list. */
export interface SavedPlaylist {
  group: Group
  outDir: string
  options: DownloadOptions
}
export interface History {
  entries: HistoryEntry[]
  playlists: SavedPlaylist[]
}
/** why queued downloads are waiting: outside the schedule, or a metered connection */
export type Hold = 'schedule' | 'metered'
/** what to do with the PC once every download has finished (not saved: off again at next start) */
export type PowerAction = 'none' | 'sleep' | 'shutdown'
export interface HeightOption {
  height: number
  size?: number // ≈ video at this height + best audio
}
export interface VideoPreview {
  kind: 'video'
  url: string
  key: string
  title: string
  uploader?: string
  durationSec?: number
  uploadDate?: string // "YYYY-MM-DD"
  thumbnail?: string
  heights: HeightOption[]
  audioSizes: { m4a?: number; opus?: number }
  subtitleLangs: string[]
  downloadedAt?: number
  /** found through a stream the browser saw: the title is the page's, and names the file */
  fromStream?: boolean
}
export interface PlaylistEntry {
  key: string
  url: string
  title: string
  durationSec?: number
  thumbnail?: string
  downloadedAt?: number
}
export interface PlaylistPreview {
  kind: 'playlist'
  url: string
  title: string
  uploader?: string
  thumbnail?: string
  entries: PlaylistEntry[]
}
export type Preview = VideoPreview | PlaylistPreview
export type PreviewResult = { ok: true; preview: Preview } | { ok: false; error: JobError }
export interface AddRequest {
  url: string
  /** the choice the preview was fetched with */
  choice?: 'video' | 'playlist'
  selectedKeys?: string[]
  options: DownloadOptions
}
export interface AddResult {
  added: number
  duplicates: number
}
export type JobAction =
  | 'pause'
  | 'resume'
  | 'retry'
  | 'cancel'
  | 'remove'
  | 'replace'
  | 'open'
  | 'showInFolder'
  | 'moveTop'
  | 'moveBottom'
export type GroupAction = 'pause' | 'resume' | 'retry' | 'cancel' | 'remove'
/** resumeInterrupted / keepInterrupted answer the after-a-crash banner */
export type BulkAction =
  | 'pauseAll'
  | 'resumeAll'
  | 'retryFailed'
  | 'resumeInterrupted'
  | 'keepInterrupted'
  /** takes finished downloads off the list; their files stay */
  | 'clearCompleted'
  /** cancels and removes the chosen downloads; their files go to the Recycle Bin */
  | 'deleteSelected'
export interface ToolVersions {
  ytdlp?: string
  ffmpeg?: string
  deno?: string
}
export interface StatusInfo {
  online: boolean
  tools: ToolVersions
  interruptedOnStartup: number
  hold?: Hold
  whenDone?: PowerAction
  /** bytes downloaded */
  usage?: { today: number; month: number }
}
export interface AppState {
  jobs: Job[]
  groups: Group[]
  settings: Settings
  status: StatusInfo
}
export interface JobsPatch {
  upsert: Job[]
  remove: string[]
  groups?: Group[]
}
export type UpdateResult = { ok: true; version: string } | { ok: false; message: string }
/** What a link points to, read from the server's reply headers before downloading. */
export interface FileProbe {
  url: string
  name: string
  size?: number
  resumable: boolean
  mime?: string
  /** an HTML page, not a file */
  isPage: boolean
  /** the server didn't answer as expected; the dialog still opens with what's known */
  error?: string
}
export interface AddFileRequest {
  url: string // must have been probed first
  name: string
  outDir: string
}
/** A download the browser extension handed over, shown in the capture popup. */
export interface CaptureInfo {
  url: string
  probe: FileProbe
  folder: string
}
export type CaptureDecision =
  | { action: 'download'; name: string; outDir: string }
  | { action: 'browser' }
  | { action: 'cancel' }
