// Real downloads from YouTube: needs internet and `npm run fetch-bin`. Run with `npm run test:smoke`.
import { mkdtemp, readdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { buildDownloadArgs, type ToolPaths } from '../../src/main/engine/ytdlp/args'
import { parseLine, type OutputEvent } from '../../src/main/engine/ytdlp/output'
import { runYtDlp } from '../../src/main/engine/ytdlp/process'
import { DEFAULT_OPTIONS } from '@shared/presets'

const BIN = resolve('resources/bin')
const tools: ToolPaths = {
  ytdlp: join(BIN, 'yt-dlp.exe'),
  binDir: BIN,
  deno: join(BIN, 'deno.exe')
}
const ZOO = 'https://www.youtube.com/watch?v=jNQXAC9IVRw' // 19 s
const BBB = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ' // large 4K video
const dirs: string[] = []

async function workDir(): Promise<{ outDir: string; tempDir: string }> {
  const dir = await mkdtemp(join(tmpdir(), 'ytd-smoke-'))
  dirs.push(dir)
  return { outDir: join(dir, 'out'), tempDir: join(dir, 'tmp') }
}
afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true })
})

describe('yt-dlp smoke', () => {
  it('downloads a short audio file', async () => {
    const ctx = { tools, ...(await workDir()) }
    const args = buildDownloadArgs(
      ZOO,
      { ...DEFAULT_OPTIONS, mode: 'audio', audioFormat: 'm4a' },
      ctx
    )
    const events: OutputEvent[] = []
    const r = await runYtDlp(tools.ytdlp, args, (l) => {
      const e = parseLine(l)
      if (e) events.push(e)
    }).done
    expect(r.exitCode, r.stderrTail.join('\n')).toBe(0)
    const file = events.find((e) => e.type === 'file')
    expect(file?.type === 'file' && file.path.endsWith('.m4a')).toBe(true)
    if (file?.type === 'file') expect((await stat(file.path)).size).toBeGreaterThan(0)
    expect(events.some((e) => e.type === 'progress')).toBe(true)
  }, 180_000)

  it('reports the real path for a title with a Windows-illegal character', async () => {
    // "Default Cube: the Interview" is saved as "Default Cube： the Interview.m4a"
    const ctx = { tools, ...(await workDir()) }
    const args = buildDownloadArgs(
      'https://www.youtube.com/shorts/YsKxkP_kGbE',
      { ...DEFAULT_OPTIONS, mode: 'audio', audioFormat: 'm4a' },
      ctx
    )
    let path = ''
    const r = await runYtDlp(tools.ytdlp, args, (l) => {
      const e = parseLine(l)
      if (e?.type === 'file') path = e.path
    }).done
    expect(r.exitCode, r.stderrTail.join('\n')).toBe(0)
    expect(path).toContain('：')
    expect((await stat(path)).size).toBeGreaterThan(0)
  }, 180_000)

  it('resumes after kill', async () => {
    const ctx = { tools, ...(await workDir()) }
    const args = buildDownloadArgs(
      BBB,
      { ...DEFAULT_OPTIONS, maxHeight: 1080, container: 'mp4' },
      ctx
    )
    args.splice(args.indexOf('--'), 0, '--limit-rate', '1M')

    const first = runYtDlp(tools.ytdlp, args, (l) => {
      const e = parseLine(l)
      if (e?.type === 'progress' && e.downloaded > 2_000_000) void first.kill()
    })
    await first.done
    const part = (await readdir(ctx.tempDir)).find((f) => f.endsWith('.part'))
    expect(part, 'a .part file should survive the kill').toBeTruthy()
    const partSize = (await stat(join(ctx.tempDir, part!))).size

    let firstDownloaded = -1
    const second = runYtDlp(tools.ytdlp, args, (l) => {
      const e = parseLine(l)
      if (e?.type === 'progress' && firstDownloaded < 0) {
        firstDownloaded = e.downloaded
        void second.kill()
      }
    })
    await second.done
    expect(firstDownloaded).toBeGreaterThanOrEqual(partSize)
  }, 300_000)
})
