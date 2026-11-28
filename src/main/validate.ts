import type { DownloadOptions, Preset, Settings } from '@shared/types'

const isInt = (v: unknown, min: number, max: number): boolean =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max
const isStr = (v: unknown, max = 1024): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= max

/** An absolute Windows folder: "D:\…" or a network share "\\server\…". Relative paths are refused. */
export const isFolder = (v: unknown): v is string =>
  typeof v === 'string' && v.length <= 1024 && /^([a-zA-Z]:\\|\\\\)/.test(v)
/** An id made by the app (a UUID or the extension's download number). */
export const isId = (v: unknown): v is string => isStr(v, 64)
const isBool = (v: unknown): v is boolean => typeof v === 'boolean'
const isTime = (v: unknown): boolean => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)
const oneOf = <T>(v: unknown, list: readonly T[]): v is T => list.includes(v as T)

export function isValidOptions(o: unknown): o is DownloadOptions {
  if (!o || typeof o !== 'object') return false
  const x = o as Record<string, unknown>
  const s = x.subtitles as Record<string, unknown> | undefined
  return (
    oneOf(x.mode, ['video', 'audio'] as const) &&
    (x.maxHeight === null || isInt(x.maxHeight, 1, 10_000)) &&
    oneOf(x.container, ['mkv', 'mp4', 'webm'] as const) &&
    oneOf(x.audioFormat, ['m4a', 'opus', 'mp3'] as const) &&
    oneOf(x.mp3Kbps, [128, 192] as const) &&
    (x.sponsorBlock === undefined || oneOf(x.sponsorBlock, ['off', 'mark', 'remove'] as const)) &&
    !!s &&
    isBool(s.enabled) &&
    isBool(s.includeAuto) &&
    isBool(s.embed) &&
    Array.isArray(s.langs) &&
    s.langs.length <= 20 &&
    s.langs.every((l) => typeof l === 'string' && /^[\w.*-]{1,32}$/.test(l))
  )
}

const isPreset = (p: unknown): p is Preset => {
  const x = p as Record<string, unknown>
  return (
    !!x && isStr(x.id, 64) && isStr(x.name, 60) && isBool(x.builtIn) && isValidOptions(x.options)
  )
}

const CHECKS: { [K in keyof Settings]-?: (v: unknown) => boolean } = {
  downloadDir: isFolder,
  defaultPresetId: (v) => isStr(v, 64),
  maxConcurrent: (v) => isInt(v, 1, 5),
  playlistSubfolder: isBool,
  autoRetries: (v) => isInt(v, 0, 10),
  theme: (v) => oneOf(v, ['system', 'light', 'dark'] as const),
  notifications: isBool,
  numberPlaylistFiles: isBool,
  speedLimitKBps: (v) => isInt(v, 0, 1_000_000),
  watchClipboard: isBool,
  closeToTray: isBool,
  language: (v) => oneOf(v, ['en', 'ar'] as const),
  fileDownloadDir: isFolder,
  fileConnections: (v) => isInt(v, 1, 16),
  captureBrowserDownloads: isBool,
  scheduleEnabled: isBool,
  scheduleFrom: isTime,
  scheduleTo: isTime,
  pauseOnMetered: isBool,
  presets: (v) => Array.isArray(v) && v.length <= 100 && v.every(isPreset),
  lastOptions: isValidOptions
}

/** Validates a settings patch coming from the renderer; throws on anything unexpected. */
export function validateSettingsPatch(p: unknown): Partial<Settings> {
  if (!p || typeof p !== 'object' || Array.isArray(p)) throw new Error('Invalid settings')
  for (const [k, v] of Object.entries(p)) {
    const check = CHECKS[k as keyof Settings]
    if (!check || !check(v)) throw new Error(`Invalid setting: ${k}`)
  }
  return p as Partial<Settings>
}
