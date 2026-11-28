import { describe, expect, it } from 'vitest'
import {
  buildDownloadArgs,
  buildPreviewArgs,
  perDownloadRate,
  type DownloadCtx,
  type ToolPaths
} from '../../../../src/main/engine/ytdlp/args'
import type { DownloadOptions } from '@shared/types'

const t: ToolPaths = { ytdlp: 'Y', binDir: 'B', deno: 'B\\deno.exe' }
const ctx: DownloadCtx = { tools: t, outDir: 'O', tempDir: 'T' }
const U = 'https://www.youtube.com/watch?v=x'
const video = (o: Partial<DownloadOptions> = {}): DownloadOptions => ({
  mode: 'video',
  maxHeight: 720,
  container: 'mkv',
  audioFormat: 'mp3',
  mp3Kbps: 192,
  subtitles: { enabled: false, langs: ['en'], includeAuto: false, embed: true },
  ...o
})
const audio = (o: Partial<DownloadOptions> = {}): DownloadOptions => video({ mode: 'audio', ...o })

const pairs = (args: string[], flag: string): string[] =>
  args.flatMap((a, i) => (a === flag ? [args[i + 1]] : []))
const pair = (args: string[], flag: string): string | undefined => pairs(args, flag)[0]

describe('buildDownloadArgs base', () => {
  const a = buildDownloadArgs(U, video(), ctx)
  it('wires tools, paths and output parsing', () => {
    for (const f of ['--newline', '--progress', '--windows-filenames', '--no-playlist'])
      expect(a).toContain(f)
    expect(pair(a, '--color')).toBe('never')
    expect(pair(a, '--ffmpeg-location')).toBe('B')
    expect(pair(a, '--js-runtimes')).toBe('deno:B\\deno.exe')
    expect(pairs(a, '-P')).toEqual(['O', 'temp:T'])
    expect(pair(a, '-o')).toBe('%(title)s.%(ext)s')
    expect(pairs(a, '--progress-template')).toEqual([
      'download:@@P %(progress)j',
      'postprocess:@@PP %(progress.status)s %(progress.postprocessor)s'
    ])
    expect(pairs(a, '--print')).toEqual([
      'before_dl:@@FMT %(format_id)s',
      'after_move:@@FILE %(filepath)s'
    ])
  })
  it('forces UTF-8 output so non-ASCII filenames print intact', () => {
    // real bug: without it yt-dlp.exe dropped "：" from "Default Cube： the Interview.m4a"
    expect(pair(a, '--encoding')).toBe('utf-8')
    expect(pair(buildPreviewArgs(U, t), '--encoding')).toBe('utf-8')
  })
  it('retries with exponential sleep', () => {
    expect(pair(a, '--retries')).toBe('10')
    expect(pair(a, '--fragment-retries')).toBe('10')
    expect(pairs(a, '--retry-sleep')).toEqual(['exp=1:30', 'fragment:exp=1:30'])
  })
  it('ends with -- and the url', () => {
    expect(a.slice(-2)).toEqual(['--', U])
  })
  it('keeps an option-looking url after --', () => {
    expect(buildDownloadArgs('-x', video(), ctx).slice(-2)).toEqual(['--', '-x'])
  })
})

describe('a page sent from the browser', () => {
  const web = { referer: 'https://blog.com/', userAgent: 'UA', cookieFile: 'C\\1.txt' }
  it('passes its headers and cookie file to both the preview and the download', () => {
    for (const a of [
      buildPreviewArgs(U, t, undefined, web),
      buildDownloadArgs(U, video(), { ...ctx, web })
    ]) {
      expect(pairs(a, '--add-headers')).toEqual(['Referer:https://blog.com/', 'User-Agent:UA'])
      expect(pair(a, '--cookies')).toBe('C\\1.txt')
      expect(a.slice(-2)).toEqual(['--', U])
    }
  })
  it('adds nothing for a pasted link', () => {
    for (const a of [buildPreviewArgs(U, t), buildDownloadArgs(U, video(), ctx)]) {
      expect(a).not.toContain('--add-headers')
      expect(a).not.toContain('--cookies')
    }
  })
})

describe('video formats', () => {
  it('mkv 720 sorts by res and merges to mkv', () => {
    const a = buildDownloadArgs(U, video(), ctx)
    expect(pair(a, '-S')).toBe('res:720')
    expect(pair(a, '--merge-output-format')).toBe('mkv')
    expect(a).not.toContain('-f')
  })
  it('mkv best has no res limit', () => {
    expect(pair(buildDownloadArgs(U, video({ maxHeight: null }), ctx), '-S')).toBe('res')
  })
  it('mp4 prefers h264 and aac', () => {
    const a = buildDownloadArgs(U, video({ maxHeight: 1080, container: 'mp4' }), ctx)
    expect(pair(a, '-S')).toBe('res:1080,vcodec:h264,acodec:aac')
    expect(pair(a, '--merge-output-format')).toBe('mp4')
  })
  it('webm only picks webm streams', () => {
    const a = buildDownloadArgs(U, video({ container: 'webm' }), ctx)
    expect(pair(a, '-f')).toBe('bv*[ext=webm]+ba[ext=webm]/b[ext=webm]')
    expect(pair(a, '-S')).toBe('res:720')
    expect(pair(a, '--merge-output-format')).toBe('webm')
  })
  it('embeds chapters and the cover image in MKV/MP4 (#6)', () => {
    for (const container of ['mkv', 'mp4'] as const) {
      const a = buildDownloadArgs(U, video({ container }), ctx)
      expect(a).toContain('--embed-chapters')
      expect(a).toContain('--embed-thumbnail')
    }
  })
  it('embeds chapters but no cover in WebM, which cannot hold one', () => {
    const a = buildDownloadArgs(U, video({ container: 'webm' }), ctx)
    expect(a).toContain('--embed-chapters')
    expect(a).not.toContain('--embed-thumbnail')
  })
  it('embeds chapters in audio files too', () => {
    expect(buildDownloadArgs(U, audio({ audioFormat: 'm4a' }), ctx)).toContain('--embed-chapters')
  })
  it('does not embed thumbnails or metadata flags meant for audio', () => {
    expect(buildDownloadArgs(U, video(), ctx)).not.toContain('-x')
  })
})

describe('audio formats', () => {
  it('mp3 converts at the chosen bitrate with tags', () => {
    const a = buildDownloadArgs(U, audio({ audioFormat: 'mp3', mp3Kbps: 192 }), ctx)
    expect(pair(a, '-f')).toBe('ba/b')
    expect(a).toContain('-x')
    expect(pair(a, '--audio-format')).toBe('mp3')
    expect(pair(a, '--audio-quality')).toBe('192K')
    expect(a).toContain('--embed-metadata')
    expect(a).toContain('--embed-thumbnail')
    expect(a).not.toContain('--merge-output-format')
    expect(a).not.toContain('-S')
  })
  it('mp3 128 uses 128K', () => {
    expect(pair(buildDownloadArgs(U, audio({ mp3Kbps: 128 }), ctx), '--audio-quality')).toBe('128K')
  })
  it('m4a keeps the original stream', () => {
    const a = buildDownloadArgs(U, audio({ audioFormat: 'm4a' }), ctx)
    expect(pair(a, '-f')).toBe('ba[ext=m4a]/ba/b')
    expect(pair(a, '--audio-format')).toBe('m4a')
    expect(a).not.toContain('--audio-quality')
  })
  it('opus keeps the original stream', () => {
    const a = buildDownloadArgs(U, audio({ audioFormat: 'opus' }), ctx)
    expect(pair(a, '-f')).toBe('ba[acodec=opus]/ba/b')
    expect(pair(a, '--audio-format')).toBe('opus')
  })
})

describe('subtitles', () => {
  const subs = (s: Partial<DownloadOptions['subtitles']>): DownloadOptions['subtitles'] => ({
    enabled: true,
    langs: ['en', 'ar'],
    includeAuto: false,
    embed: true,
    ...s
  })
  it('embeds converted srt subtitles', () => {
    const a = buildDownloadArgs(U, video({ subtitles: subs({}) }), ctx)
    expect(a).toContain('--write-subs')
    expect(pair(a, '--sub-langs')).toBe('en,ar')
    expect(pair(a, '--convert-subs')).toBe('srt')
    expect(a).toContain('--embed-subs')
    expect(a).not.toContain('--write-auto-subs')
  })
  it('WebM embeds vtt subtitles (it cannot hold srt)', () => {
    // review minor #1: WebM + embed left a separate .srt file next to the video
    expect(
      pair(
        buildDownloadArgs(U, video({ container: 'webm', subtitles: subs({}) }), ctx),
        '--convert-subs'
      )
    ).toBe('vtt')
    expect(
      pair(
        buildDownloadArgs(U, video({ container: 'webm', subtitles: subs({ embed: false }) }), ctx),
        '--convert-subs'
      )
    ).toBe('srt')
  })
  it('adds auto subs when asked', () => {
    expect(buildDownloadArgs(U, video({ subtitles: subs({ includeAuto: true }) }), ctx)).toContain(
      '--write-auto-subs'
    )
  })
  it('saves a file instead of embedding', () => {
    const a = buildDownloadArgs(U, video({ subtitles: subs({ embed: false }) }), ctx)
    expect(a).toContain('--write-subs')
    expect(a).not.toContain('--embed-subs')
  })
  it('is ignored for audio and when disabled', () => {
    expect(buildDownloadArgs(U, audio({ subtitles: subs({}) }), ctx)).not.toContain('--write-subs')
    expect(buildDownloadArgs(U, video(), ctx)).not.toContain('--write-subs')
  })
})

describe('speed limit (#7)', () => {
  it('passes the per-download rate to yt-dlp', () => {
    expect(pair(buildDownloadArgs(U, video(), { ...ctx, rateLimit: '512K' }), '--limit-rate')).toBe(
      '512K'
    )
    expect(buildDownloadArgs(U, video(), ctx)).not.toContain('--limit-rate')
  })
  it('splits the total cap across the simultaneous-download limit so the total never exceeds it', () => {
    expect(perDownloadRate(1024, 2)).toBe('512K')
    expect(perDownloadRate(100, 3)).toBe('33K')
    expect(perDownloadRate(1, 5)).toBe('1K')
    expect(perDownloadRate(0, 2)).toBeUndefined()
  })
})

describe('SponsorBlock (#5)', () => {
  it('mark adds chapters for every category and removes nothing', () => {
    const a = buildDownloadArgs(U, video({ sponsorBlock: 'mark' }), ctx)
    expect(pair(a, '--sponsorblock-mark')).toBe('all')
    expect(a).not.toContain('--sponsorblock-remove')
  })
  it('remove cuts only the sponsor category', () => {
    const a = buildDownloadArgs(U, audio({ sponsorBlock: 'remove' }), ctx)
    expect(pair(a, '--sponsorblock-remove')).toBe('sponsor')
    expect(a).not.toContain('--sponsorblock-mark')
  })
  it('off (or missing in older saved options) does nothing', () => {
    for (const o of [video({ sponsorBlock: 'off' }), video({ sponsorBlock: undefined })]) {
      const a = buildDownloadArgs(U, o, ctx)
      expect(a.some((x) => x.startsWith('--sponsorblock'))).toBe(false)
    }
  })
})

describe('resume and overwrite', () => {
  it('pins the recorded format with the rule as fallback', () => {
    expect(pair(buildDownloadArgs(U, video(), { ...ctx, formatId: '299+258' }), '-f')).toBe(
      '299+258/bv*+ba/b'
    )
    expect(
      pair(
        buildDownloadArgs(U, video({ container: 'webm' }), { ...ctx, formatId: '299+258' }),
        '-f'
      )
    ).toBe('299+258/bv*[ext=webm]+ba[ext=webm]/b[ext=webm]')
    expect(
      pair(buildDownloadArgs(U, audio({ audioFormat: 'm4a' }), { ...ctx, formatId: '140' }), '-f')
    ).toBe('140/ba[ext=m4a]/ba/b')
  })
  it('uses the job output template when given', () => {
    expect(
      pair(
        buildDownloadArgs(U, video(), { ...ctx, outputTemplate: '%(title)s [%(id)s].%(ext)s' }),
        '-o'
      )
    ).toBe('%(title)s [%(id)s].%(ext)s')
  })
  it('forces overwrite only for Replace', () => {
    expect(buildDownloadArgs(U, video(), { ...ctx, forceOverwrite: true })).toContain(
      '--force-overwrites'
    )
    expect(buildDownloadArgs(U, video(), ctx)).not.toContain('--force-overwrites')
  })
})

describe('buildPreviewArgs', () => {
  it('dumps flat json for the url', () => {
    const a = buildPreviewArgs(U, t)
    expect(a).toContain('-J')
    expect(a).toContain('--flat-playlist')
    expect(pair(a, '--js-runtimes')).toBe('deno:B\\deno.exe')
    expect(a.slice(-2)).toEqual(['--', U])
    expect(a).not.toContain('--no-playlist')
    expect(a).not.toContain('--yes-playlist')
  })
  it('honours the playlist choice', () => {
    expect(buildPreviewArgs(U, t, 'video')).toContain('--no-playlist')
    expect(buildPreviewArgs(U, t, 'playlist')).toContain('--yes-playlist')
  })
})
