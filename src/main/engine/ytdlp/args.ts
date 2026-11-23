import type { DownloadOptions } from '@shared/types'

export interface ToolPaths {
  ytdlp: string
  binDir: string // holds ffmpeg.exe / ffprobe.exe
  deno: string
}
export interface DownloadCtx {
  tools: ToolPaths
  outDir: string
  tempDir: string
  formatId?: string
  forceOverwrite?: boolean
  outputTemplate?: string
  rateLimit?: string // yt-dlp --limit-rate, e.g. "512K"
}

const WEBM = 'bv*[ext=webm]+ba[ext=webm]/b[ext=webm]'
const AUDIO_FORMAT = { m4a: 'ba[ext=m4a]/ba', opus: 'ba[acodec=opus]/ba', mp3: 'ba' } as const

function formatArgs(o: DownloadOptions, formatId?: string): string[] {
  const args: string[] = []
  let rule: string | undefined
  if (o.mode === 'audio') {
    rule = AUDIO_FORMAT[o.audioFormat]
    args.push('-x', '--audio-format', o.audioFormat)
    if (o.audioFormat === 'mp3') args.push('--audio-quality', `${o.mp3Kbps}K`)
    args.push('--embed-metadata', '--embed-thumbnail')
  } else {
    const res = o.maxHeight ? `res:${o.maxHeight}` : 'res'
    if (o.container === 'webm') rule = WEBM
    // verified 2026-11-14: gives H.264+AAC up to 1080p, VP9 above (YouTube has no H.264 there)
    args.push('-S', o.container === 'mp4' ? `${res},vcodec:h264,acodec:aac` : res)
    args.push('--merge-output-format', o.container)
    if (o.container !== 'webm') args.push('--embed-thumbnail') // WebM has no cover-art slot
    const s = o.subtitles
    if (s.enabled) {
      args.push('--write-subs')
      if (s.includeAuto) args.push('--write-auto-subs')
      // WebM can only hold WebVTT subtitles
      args.push(
        '--sub-langs',
        s.langs.join(','),
        '--convert-subs',
        o.container === 'webm' && s.embed ? 'vtt' : 'srt'
      )
      if (s.embed) args.push('--embed-subs')
    }
  }
  args.push('--embed-chapters')
  if (o.sponsorBlock === 'mark') args.push('--sponsorblock-mark', 'all')
  else if (o.sponsorBlock === 'remove') args.push('--sponsorblock-remove', 'sponsor') // never intro/outro/filler
  // Resume pins the format chosen on the first run, falling back to the rule if YouTube dropped it.
  const f = formatId ? `${formatId}/${rule ?? 'bv*+ba/b'}` : rule
  return f ? ['-f', f, ...args] : args
}

export function buildDownloadArgs(url: string, o: DownloadOptions, ctx: DownloadCtx): string[] {
  const t = ctx.tools
  return [
    '--ffmpeg-location',
    t.binDir,
    '--js-runtimes',
    `deno:${t.deno}`,
    '--newline',
    '--progress',
    '--color',
    'never',
    // the env vars in process.ts aren't enough for yt-dlp.exe: without this, "：" vanished from printed paths
    '--encoding',
    'utf-8',
    '--progress-template',
    'download:@@P %(progress)j',
    '--progress-template',
    'postprocess:@@PP %(progress.status)s %(progress.postprocessor)s',
    '--print',
    'before_dl:@@FMT %(format_id)s',
    '--print',
    'after_move:@@FILE %(filepath)s',
    '-P',
    ctx.outDir,
    '-P',
    `temp:${ctx.tempDir}`,
    '-o',
    ctx.outputTemplate ?? '%(title)s.%(ext)s',
    '--windows-filenames',
    '--retries',
    '10',
    '--fragment-retries',
    '10',
    '--retry-sleep',
    'exp=1:30',
    '--retry-sleep',
    'fragment:exp=1:30',
    '--no-playlist',
    ...formatArgs(o, ctx.formatId),
    ...(ctx.forceOverwrite ? ['--force-overwrites'] : []),
    ...(ctx.rateLimit ? ['--limit-rate', ctx.rateLimit] : []),
    '--',
    url
  ]
}

/**
 * yt-dlp limits each download separately, so a total cap is split by the simultaneous-download
 * limit: the total never exceeds it, at the cost of a lone download using only its share.
 */
export function perDownloadRate(totalKBps: number, maxConcurrent: number): string | undefined {
  return totalKBps > 0 ? `${Math.max(1, Math.floor(totalKBps / maxConcurrent))}K` : undefined
}

export function buildPreviewArgs(
  url: string,
  tools: ToolPaths,
  choice?: 'video' | 'playlist'
): string[] {
  return [
    '-J',
    '--flat-playlist',
    '--ffmpeg-location',
    tools.binDir,
    '--js-runtimes',
    `deno:${tools.deno}`,
    '--color',
    'never',
    '--encoding',
    'utf-8',
    ...(choice === 'video' ? ['--no-playlist'] : choice === 'playlist' ? ['--yes-playlist'] : []),
    '--',
    url
  ]
}
