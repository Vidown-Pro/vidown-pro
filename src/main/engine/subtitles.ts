import { readdir } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import type { Job } from '@shared/types'

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * The subtitle files saved next to a video ("Name.en.srt"), when this download asked for separate ones.
 * Only the exact name plus a language code: "Name.1.en.srt" belongs to another video.
 */
export async function sidecarSubtitles(job: Job): Promise<string[]> {
  const { mode, subtitles } = job.options
  if (job.file || mode !== 'video' || !subtitles.enabled || subtitles.embed || !job.filePath)
    return []
  const dir = dirname(job.filePath)
  const name = basename(job.filePath, extname(job.filePath))
  const pattern = new RegExp(`^${escape(name)}\\.[A-Za-z]{2,3}(-[A-Za-z0-9]+)*\\.(srt|vtt)$`, 'i')
  const files = await readdir(dir).catch(() => [] as string[])
  return files.filter((f) => pattern.test(f)).map((f) => join(dir, f))
}
