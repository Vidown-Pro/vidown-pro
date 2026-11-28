import type { DownloadOptions, Preset, Settings } from './types'

const base: DownloadOptions = {
  mode: 'video',
  maxHeight: 720,
  container: 'mkv',
  audioFormat: 'mp3',
  mp3Kbps: 192,
  subtitles: { enabled: false, langs: ['en'], includeAuto: false, embed: true },
  sponsorBlock: 'off'
}

const preset = (id: string, name: string, o: Partial<DownloadOptions>): Preset => ({
  id,
  name,
  builtIn: true,
  options: { ...base, ...o }
})

export const BUILT_IN_PRESETS: Preset[] = [
  preset('best-mkv', 'Best (MKV)', { maxHeight: null }),
  preset('1080-mp4', '1080p MP4', { maxHeight: 1080, container: 'mp4' }),
  preset('720-mkv', '720p MKV', {}),
  preset('mp3-192', 'MP3 192', { mode: 'audio', audioFormat: 'mp3', mp3Kbps: 192 }),
  preset('best-audio', 'Best audio (original)', { mode: 'audio', audioFormat: 'opus' })
]

export const DEFAULT_OPTIONS: DownloadOptions = base

export function defaultSettings(downloadDir: string, fileDownloadDir = downloadDir): Settings {
  return {
    downloadDir,
    fileDownloadDir,
    fileConnections: 8,
    captureBrowserDownloads: true,
    defaultPresetId: '720-mkv',
    maxConcurrent: 2,
    playlistSubfolder: true,
    autoRetries: 3,
    theme: 'system',
    notifications: true,
    numberPlaylistFiles: true,
    speedLimitKBps: 0,
    watchClipboard: true,
    closeToTray: true,
    language: 'en',
    scheduleEnabled: false,
    scheduleFrom: '01:00',
    scheduleTo: '07:00',
    pauseOnMetered: false,
    presets: BUILT_IN_PRESETS
  }
}

/** Only the fields that change the output file. */
export function optionsKey(o: DownloadOptions): string {
  const sb = `sb:${o.sponsorBlock ?? 'off'}`
  if (o.mode === 'audio')
    return `a|${o.audioFormat}|${o.audioFormat === 'mp3' ? o.mp3Kbps : ''}|${sb}`
  const s = o.subtitles
  return `v|${o.maxHeight}|${o.container}|${s.enabled ? `${s.langs.join(',')}|${s.includeAuto}|${s.embed}` : ''}|${sb}`
}
