import { join } from 'node:path'
import { optionsKey } from '@shared/presets'
import type { AddRequest, Group, Job, JobStatus, Preview, Settings } from '@shared/types'

const ILLEGAL = /[<>:"/\\|?*\x00-\x1f]/g // eslint-disable-line no-control-regex
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i
const BUSY: JobStatus[] = ['queued', 'starting', 'downloading', 'processing', 'pausing']

export function sanitizeFolderName(name: string): string {
  const s = name.replace(ILLEGAL, '_').slice(0, 120).replace(/[. ]+$/, '')
  if (!s) return 'Playlist'
  return RESERVED.test(s) ? `_${s}` : s
}

const ID_TEMPLATE = '%(title)s [%(id)s].%(ext)s'
const sameName = (title: string): string => title.trim().toLocaleLowerCase()

export function buildJobs(
  preview: Preview,
  req: AddRequest,
  settings: Settings,
  existing: Job[],
  now: number,
  newId: () => string
): { jobs: Job[]; group?: Group; duplicates: number } {
  const wanted = optionsKey(req.options)
  const busy = new Set(existing.filter((j) => BUSY.includes(j.status) && optionsKey(j.options) === wanted).map((j) => j.key))
  let order = Math.max(0, ...existing.map((j) => j.queueOrder))
  let duplicates = 0
  const jobs: Job[] = []

  const add = (e: { key: string; url: string; title: string; uploader?: string; durationSec?: number; thumbnail?: string }, outDir: string, groupId?: string): void => {
    if (busy.has(e.key)) {
      duplicates++
      return
    }
    busy.add(e.key)
    const id = newId()
    // a different video (or this one at other options) already headed for the same file name:
    // put the video id in the name so neither is mistaken for the other
    const name = sameName(e.title)
    const clash = [...existing, ...jobs].some(
      (j) => sameName(j.title) === name && j.outDir.toLowerCase() === outDir.toLowerCase() && (j.key !== e.key || optionsKey(j.options) !== wanted)
    )
    jobs.push({
      id,
      ...(groupId && { groupId }),
      ...(clash && { outputTemplate: ID_TEMPLATE }),
      key: e.key,
      url: e.url,
      title: e.title,
      ...(e.uploader !== undefined && { uploader: e.uploader }),
      ...(e.durationSec !== undefined && { durationSec: e.durationSec }),
      ...(e.thumbnail !== undefined && { thumbnail: e.thumbnail }),
      options: req.options,
      outDir,
      tempDir: join(settings.downloadDir, '.yt-downloader-temp', id),
      status: 'queued',
      queueOrder: ++order,
      attempts: 0,
      createdAt: now
    })
  }

  if (preview.kind === 'video') {
    add(preview, settings.downloadDir)
    return { jobs, duplicates }
  }
  const group: Group = {
    id: newId(),
    url: preview.url,
    title: preview.title,
    ...(preview.uploader !== undefined && { uploader: preview.uploader }),
    ...(preview.thumbnail !== undefined && { thumbnail: preview.thumbnail }),
    createdAt: now
  }
  const outDir = settings.playlistSubfolder ? join(settings.downloadDir, sanitizeFolderName(preview.title)) : settings.downloadDir
  const selected = req.selectedKeys ? new Set(req.selectedKeys) : null
  for (const e of preview.entries) if (!selected || selected.has(e.key)) add(e, outDir, group.id)
  return jobs.length ? { jobs, group, duplicates } : { jobs, duplicates }
}
