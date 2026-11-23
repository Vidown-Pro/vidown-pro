// Each option really produces the promised file (checked with ffprobe). Run with `npm run test:smoke`.
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { buildDownloadArgs, type ToolPaths } from '../../src/main/engine/ytdlp/args'
import { parseLine } from '../../src/main/engine/ytdlp/output'
import { runYtDlp } from '../../src/main/engine/ytdlp/process'
import { DEFAULT_OPTIONS } from '@shared/presets'
import type { DownloadOptions } from '@shared/types'

const BIN = resolve('resources/bin')
const tools: ToolPaths = {
  ytdlp: join(BIN, 'yt-dlp.exe'),
  binDir: BIN,
  deno: join(BIN, 'deno.exe')
}
// 19 s, offers H.264 (133/134), VP9 (242) and AV1 (395) at 240p, plus en/de subtitles
const ZOO = 'https://www.youtube.com/watch?v=jNQXAC9IVRw'
const dirs: string[] = []
afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true })
})

interface Probe {
  streams: {
    codec_type: string
    codec_name: string
    bit_rate?: string
    tags?: Record<string, string>
    disposition?: Record<string, number>
  }[]
  format: { tags?: Record<string, string> }
}

async function download(o: Partial<DownloadOptions>): Promise<{ path: string; probe: Probe }> {
  const dir = await mkdtemp(join(tmpdir(), 'ytd-fmt-'))
  dirs.push(dir)
  let path = ''
  const r = await runYtDlp(
    tools.ytdlp,
    buildDownloadArgs(
      ZOO,
      { ...DEFAULT_OPTIONS, ...o },
      { tools, outDir: join(dir, 'out'), tempDir: join(dir, 'tmp') }
    ),
    (l) => {
      const e = parseLine(l)
      if (e?.type === 'file') path = e.path
    }
  ).done
  expect(r.exitCode, r.stderrTail.join('\n')).toBe(0)
  const json = execFileSync(join(BIN, 'ffprobe.exe'), [
    '-v',
    'error',
    '-show_streams',
    '-show_format',
    '-of',
    'json',
    path
  ]).toString()
  return { path, probe: JSON.parse(json) }
}
const video = (p: Probe): string | undefined =>
  p.streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic)?.codec_name
const audio = (p: Probe): string | undefined =>
  p.streams.find((s) => s.codec_type === 'audio')?.codec_name

describe('formats smoke', () => {
  it('MP4 prefers H.264 + AAC over AV1', async () => {
    const { path, probe } = await download({ maxHeight: 1080, container: 'mp4' })
    expect(path.endsWith('.mp4')).toBe(true)
    expect(video(probe)).toBe('h264')
    expect(audio(probe)).toBe('aac')
    expect(
      probe.streams.some((s) => s.disposition?.attached_pic === 1),
      'cover art embedded (#6)'
    ).toBe(true)
  }, 180_000)

  it('WebM is VP9/AV1 + Opus', async () => {
    const { path, probe } = await download({ container: 'webm' })
    expect(path.endsWith('.webm')).toBe(true)
    expect(['vp9', 'av1']).toContain(video(probe))
    expect(audio(probe)).toBe('opus')
  }, 180_000)

  it('MKV with embedded English subtitles', async () => {
    const { path, probe } = await download({
      container: 'mkv',
      subtitles: { enabled: true, langs: ['en'], includeAuto: false, embed: true }
    })
    expect(path.endsWith('.mkv')).toBe(true)
    expect(probe.streams.some((s) => s.codec_type === 'subtitle')).toBe(true)
    // MKV stores the cover as an attachment (or an attached_pic video stream)
    expect(
      probe.streams.some((s) => s.codec_type === 'attachment' || s.disposition?.attached_pic === 1),
      'cover embedded (#6)'
    ).toBe(true)
  }, 180_000)

  it('WebM with embedded English subtitles (as WebVTT)', async () => {
    const { path, probe } = await download({
      container: 'webm',
      subtitles: { enabled: true, langs: ['en'], includeAuto: false, embed: true }
    })
    expect(path.endsWith('.webm')).toBe(true)
    expect(probe.streams.find((s) => s.codec_type === 'subtitle')?.codec_name).toBe('webvtt')
    expect(
      existsSync(path.replace(/\.webm$/, '.en.srt')),
      'no leftover .srt next to the video'
    ).toBe(false)
  }, 180_000)

  it('MP3 192 kbps with tags and cover art', async () => {
    const { path, probe } = await download({ mode: 'audio', audioFormat: 'mp3', mp3Kbps: 192 })
    expect(path.endsWith('.mp3')).toBe(true)
    expect(audio(probe)).toBe('mp3')
    expect(Number(probe.streams.find((s) => s.codec_type === 'audio')?.bit_rate)).toBeGreaterThan(
      150_000
    )
    expect(probe.format.tags?.title).toBe('Me at the zoo')
    expect(probe.streams.some((s) => s.disposition?.attached_pic === 1)).toBe(true)
  }, 180_000)

  it('Opus keeps the original stream', async () => {
    const { path, probe } = await download({ mode: 'audio', audioFormat: 'opus' })
    expect(path.endsWith('.opus')).toBe(true)
    expect(audio(probe)).toBe('opus')
  }, 180_000)
})
