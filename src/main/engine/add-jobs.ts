import { join } from 'node:path'
import { optionsKey } from '@shared/presets'
import type {
  AddRequest,
  Group,
  Job,
  JobStatus,
  PlaylistPreview,
  Preview,
  Settings
} from '@shared/types'

const ILLEGAL = /[<>:"/\\|?*\x00-\x1f]/g // eslint-disable-line no-control-regex
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i
// already in the list and not finished: adding it again would make a second copy
const BUSY: JobStatus[] = [
  'queued',
  'starting',
  'downloading',
  'processing',
  'pausing',
  'paused',
  'interrupted'
]

export function sanitizeFolderName(name: string): string {
  const s = name
    .replace(ILLEGAL, '_')
    .slice(0, 120)
    .replace(/[. ]+$/, '')
  if (!s) return 'Playlist'
  return RESERVED.test(s) ? `_${s}` : s
}

const PLAIN = '%(title)s.%(ext)s'
/** The file name a job will get (before yt-dlp's own sanitizing), for spotting clashes. */
const fileName = (template: string, title: string): string =>
  template.replace('%(title)s', title.trim()).toLocaleLowerCase()

/** Playlist videos to queue on "Check for new videos": not in this playlist's list (any status), not downloaded before. */
export function newPlaylistKeys(
  preview: PlaylistPreview,
  groupJobs: Job[],
  allJobs: Job[],
  history: string[] = []
): string[] {
  const known = new Set([
    ...history,
    ...groupJobs.map((j) => j.key),
    ...allJobs.filter((j) => j.status === 'completed').map((j) => j.key)
  ])
  return preview.entries.filter((e) => !known.has(e.key)).map((e) => e.key)
}

/** `target` adds a playlist's videos to an existing group (and its folder) instead of creating one. */
export function buildJobs(
  preview: Preview,
  req: AddRequest,
  settings: Settings,
  existing: Job[],
  now: number,
  newId: () => string,
  target?: { groupId: string; outDir: string }
): { jobs: Job[]; group?: Group; duplicates: number } {
  const wanted = optionsKey(req.options)
  const busy = new Set(
    existing
      .filter((j) => BUSY.includes(j.status) && optionsKey(j.options) === wanted)
      .map((j) => j.key)
  )
  let order = Math.max(0, ...existing.map((j) => j.queueOrder))
  let duplicates = 0
  const jobs: Job[] = []

  type Entry = {
    key: string
    url: string
    title: string
    uploader?: string
    durationSec?: number
    thumbnail?: string
  }
  const add = (e: Entry, outDir: string, groupId?: string, prefix = ''): void => {
    if (busy.has(e.key)) {
      duplicates++
      return
    }
    busy.add(e.key)
    const id = newId()
    // a different video (or this one at other options) already headed for the same file name:
    // put the video id in the name so neither is mistaken for the other
    // a stream's own title is "master" or "index": its file is named after the page instead
    const stream = preview.kind === 'video' && preview.fromStream
    const base = stream ? sanitizeFolderName(e.title).replaceAll('%', '%%') : '%(title)s'
    const plain = `${base}.%(ext)s`
    const name = fileName(prefix + plain, e.title)
    const clash = [...existing, ...jobs].some(
      (j) =>
        fileName(j.outputTemplate ?? PLAIN, j.title) === name &&
        j.outDir.toLowerCase() === outDir.toLowerCase() &&
        (j.key !== e.key || optionsKey(j.options) !== wanted)
    )
    const template = clash
      ? `${prefix}${base} [${stream ? id.slice(0, 8) : '%(id)s'}].%(ext)s`
      : prefix || stream
        ? prefix + plain
        : undefined
    jobs.push({
      id,
      ...(groupId && { groupId }),
      ...(template && { outputTemplate: template }),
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
  const outDir =
    target?.outDir ??
    (settings.playlistSubfolder
      ? join(settings.downloadDir, sanitizeFolderName(preview.title))
      : settings.downloadDir)
  const groupId = target?.groupId ?? group.id
  const selected = req.selectedKeys ? new Set(req.selectedKeys) : null
  // "07 - Title": position in the whole playlist, so folders keep the playlist's order
  const width = Math.max(2, String(preview.entries.length).length)
  preview.entries.forEach((e, i) => {
    if (selected && !selected.has(e.key)) return
    add(
      e,
      outDir,
      groupId,
      settings.numberPlaylistFiles ? `${String(i + 1).padStart(width, '0')} - ` : ''
    )
  })
  return jobs.length && !target ? { jobs, group, duplicates } : { jobs, duplicates }
}
