import type { DownloadOptions, JobProgress } from '@shared/types'

import { formatBytes } from '@shared/format'
import i18n from '@/i18n'

export { formatBytes }

const pad = (n: number): string => String(n).padStart(2, '0')

/** Keeps a figure like "14.1 MB / 64.8 MB" in left-to-right order inside Arabic text (invisible LRI…PDI marks). */
export const ltr = (s: string): string => `⁦${s}⁩`

export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`
}

export function formatEta(sec?: number): string {
  return sec === undefined ? '' : i18n.t('label.left', { time: formatDuration(sec) })
}

/** undefined when the total size isn't known, so the UI shows an indeterminate bar instead of NaN. */
export function percent(p?: JobProgress): number | undefined {
  if (!p?.total) return undefined
  return Math.min(100, (p.downloaded / p.total) * 100)
}

export function optionsLabel(o: DownloadOptions): string {
  if (o.mode === 'video')
    return `${o.maxHeight ? `${o.maxHeight}p` : i18n.t('label.best')} · ${o.container.toUpperCase()}`
  if (o.audioFormat === 'mp3') return `MP3 · ${i18n.t('label.kbps', { n: o.mp3Kbps })}`
  return `${o.audioFormat === 'm4a' ? 'M4A' : 'Opus'} · ${i18n.t('label.original')}`
}

export function estimateMp3Size(durationSec: number, kbps: number): number {
  return Math.round(((kbps * 1000) / 8) * durationSec)
}
