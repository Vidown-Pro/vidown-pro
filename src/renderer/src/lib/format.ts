import type { DownloadOptions, JobProgress } from '@shared/types'

const UNITS = ['KB', 'MB', 'GB', 'TB']

export function formatBytes(n: number): string {
  if (n < 1024) return `${Math.round(n)} B`
  let v = n / 1024
  let i = 0
  while (v >= 1024 && i < UNITS.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toFixed(1)} ${UNITS[i]}`
}

const pad = (n: number): string => String(n).padStart(2, '0')

export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`
}

export function formatEta(sec?: number): string {
  return sec === undefined ? '' : `${formatDuration(sec)} left`
}

/** undefined when the total size isn't known, so the UI shows an indeterminate bar instead of NaN. */
export function percent(p?: JobProgress): number | undefined {
  if (!p?.total) return undefined
  return Math.min(100, (p.downloaded / p.total) * 100)
}

export function optionsLabel(o: DownloadOptions): string {
  if (o.mode === 'video') return `${o.maxHeight ? `${o.maxHeight}p` : 'Best'} · ${o.container.toUpperCase()}`
  if (o.audioFormat === 'mp3') return `MP3 · ${o.mp3Kbps} kbps`
  return `${o.audioFormat === 'm4a' ? 'M4A' : 'Opus'} · original`
}

export function estimateMp3Size(durationSec: number, kbps: number): number {
  return Math.round(((kbps * 1000) / 8) * durationSec)
}
