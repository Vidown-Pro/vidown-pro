import type { Job } from '@shared/types'

export interface Aria2Ctx {
  rateLimit?: string // e.g. "512K", the same per-download share yt-dlp gets
  parentPid?: number // aria2c quits by itself if the app dies
}

/** aria2c arguments for a file job. Downloads into the job's temp folder; the app moves the file when it's done. */
export function buildAria2Args(job: Job, ctx: Aria2Ctx = {}): string[] {
  const f = job.file!
  const n = f.resumable ? f.connections : 1
  const h = f.headers ?? {}
  return [
    `--dir=${job.tempDir}`,
    `--out=${f.name}`,
    // a server that can't resume always starts over; otherwise continue from the .aria2 control file
    ...(f.resumable
      ? ['--continue=true', '--allow-overwrite=false']
      : ['--continue=false', '--allow-overwrite=true']),
    '--auto-file-renaming=false',
    `--max-connection-per-server=${n}`,
    `--split=${n}`,
    '--min-split-size=1M',
    '--file-allocation=none',
    '--human-readable=false',
    '--summary-interval=1',
    // pausing kills aria2c, which would lose up to a minute of progress at its default of 60 s
    '--auto-save-interval=1',
    '--console-log-level=warn',
    '--enable-color=false',
    '--max-tries=3',
    ...(h.cookie ? ['--header', `Cookie: ${h.cookie}`] : []),
    ...(h.referer ? [`--referer=${h.referer}`] : []),
    ...(h.userAgent ? [`--user-agent=${h.userAgent}`] : []),
    ...(ctx.rateLimit ? [`--max-download-limit=${ctx.rateLimit}`] : []),
    ...(ctx.parentPid ? [`--stop-with-process=${ctx.parentPid}`] : []),
    job.url
  ]
}
