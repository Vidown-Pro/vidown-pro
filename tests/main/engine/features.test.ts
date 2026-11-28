import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { newPlaylistKeys } from '../../../src/main/engine/add-jobs'
import { reconcile } from '../../../src/main/engine/recovery'
import { JobStore } from '../../../src/main/engine/store/job-store'
import { UsageStore } from '../../../src/main/engine/store/usage'
import { sidecarSubtitles } from '../../../src/main/engine/subtitles'
import { buildDownloadArgs } from '../../../src/main/engine/ytdlp/args'
import { parseMessage, quickOptions } from '../../../src/main/capture'
import { isMeteredCost } from '../../../src/main/power'
import { DEFAULT_OPTIONS, defaultSettings } from '@shared/presets'
import { inWindow } from '@shared/schedule'
import type { PlaylistPreview } from '@shared/types'
import { mkJob } from '../../helpers/jobs'

const temp = (): Promise<string> => mkdtemp(join(tmpdir(), 'ytd-feat-'))
const group = { id: 'g', url: 'https://x.com/list', title: 'List', createdAt: 1 }

describe('history', () => {
  const done = mkJob(1, { status: 'completed', filePath: 'D:\\a.mp4', finishedAt: 5, groupId: 'g' })

  it('remembers a download and its playlist after both left the list, across a restart', async () => {
    const dir = await temp()
    const s = await JobStore.load(dir, 'D:\\V')
    s.add([{ ...done, status: 'downloading' }], group)
    expect(s.history.all().entries).toEqual([])
    s.update(done.id, { status: 'completed' })
    s.remove(done.id)
    s.removeGroup('g')
    await s.flush()
    const again = await JobStore.load(dir, 'D:\\V')
    expect(again.downloadedAt(done.key)).toBe(5)
    expect(again.history.playlist('g')).toMatchObject({ group, outDir: done.outDir })
  })

  it('takes in downloads finished before it existed, once, and forgets on request', async () => {
    const dir = await temp()
    await writeFile(join(dir, 'jobs.json'), JSON.stringify({ jobs: [done], groups: [group] }))
    const s = await JobStore.load(dir, 'D:\\V')
    await s.flush()
    const again = await JobStore.load(dir, 'D:\\V')
    expect(again.history.all().entries).toHaveLength(1)
    again.history.remove(new Set([done.id]))
    expect(again.downloadedAt(done.key)).toBeUndefined()
    expect(again.history.playlist('g')).toBeUndefined() // nothing of it left to check
    await again.flush()
    // forgotten stays forgotten, although the download is still in the list
    expect((await JobStore.load(dir, 'D:\\V')).history.all().entries).toEqual([])
  })

  it('keeps cleared videos out of "Check for new videos"', () => {
    const preview = {
      entries: [{ key: 'a' }, { key: 'b' }, { key: 'c' }]
    } as unknown as PlaylistPreview
    expect(newPlaylistKeys(preview, [], [], ['a', 'b'])).toEqual(['c'])
  })
})

describe('download window and data', () => {
  const at = (h: number, m = 0): Date => new Date(2026, 0, 2, h, m)
  it('knows whether now is inside it, also past midnight', () => {
    expect(inWindow(at(1), '01:00', '07:00')).toBe(true)
    expect(inWindow(at(7), '01:00', '07:00')).toBe(false)
    expect(inWindow(at(0, 59), '01:00', '07:00')).toBe(false)
    expect(inWindow(at(23, 30), '23:00', '06:00')).toBe(true)
    expect(inWindow(at(5), '23:00', '06:00')).toBe(true)
    expect(inWindow(at(12), '23:00', '06:00')).toBe(false)
    expect(inWindow(at(12), '08:00', '08:00')).toBe(true)
  })
  it("reads Windows' connection cost", () => {
    expect(isMeteredCost('Unrestricted False False\r\n')).toBe(false)
    expect(isMeteredCost('Fixed False False')).toBe(true)
    expect(isMeteredCost('Variable False False')).toBe(true)
    expect(isMeteredCost('Unrestricted True False')).toBe(true)
    expect(isMeteredCost('')).toBe(false)
  })
  it('adds up bytes per day and month, across a restart', async () => {
    const dir = await temp()
    const u = await UsageStore.load(dir)
    u.add(100, new Date(2026, 0, 1, 12))
    u.add(50, new Date(2026, 0, 2, 12))
    u.add(-5, new Date(2026, 0, 2, 12))
    u.add(7, new Date(2025, 11, 31, 12))
    await u.flush()
    expect((await UsageStore.load(dir)).totals(new Date(2026, 0, 2, 20))).toEqual({
      today: 50,
      month: 150
    })
  })
})

describe('fixes', () => {
  it('repackages a single file into MKV or MP4, never into WebM', () => {
    const tools = { ytdlp: 'Y', binDir: 'B', deno: 'D' }
    const remux = (container: 'mkv' | 'mp4' | 'webm'): string | undefined => {
      const a = buildDownloadArgs(
        'https://x.com/v',
        { ...DEFAULT_OPTIONS, container },
        { tools, outDir: 'O', tempDir: 'T' }
      )
      const i = a.indexOf('--remux-video')
      return i < 0 ? undefined : a[i + 1]
    }
    expect(remux('mkv')).toBe('mkv')
    expect(remux('mp4')).toContain('webm>mkv')
    expect(remux('webm')).toBeUndefined()
  })

  it('after a crash, a file download reports what it really fetched, not its size on disk', async () => {
    const s = await JobStore.load(await temp(), 'D:\\V')
    const file = { name: 'a.zip', resumable: true, connections: 8 }
    s.add([
      mkJob(1, {
        status: 'downloading',
        file,
        progress: { downloaded: 1000, totalIsEstimate: false }
      }),
      mkJob(2, { status: 'downloading' })
    ])
    await reconcile(s, {
      isToolProcess: async () => false,
      killTree: async () => {},
      dirBytes: async () => 9000
    })
    expect(s.jobs().map((j) => j.resumeBytes)).toEqual([1000, 9000])
  })

  it("finds only this video's separate subtitle files", async () => {
    const dir = await temp()
    for (const f of ['A.mp4', 'A.en.srt', 'A.ar-EG.vtt', 'A.1.en.srt', 'AB.en.srt', 'A.srt.txt'])
      await writeFile(join(dir, f), 'x')
    const options = {
      ...DEFAULT_OPTIONS,
      subtitles: { enabled: true, langs: ['en'], includeAuto: false, embed: false }
    }
    const job = mkJob(1, { status: 'completed', filePath: join(dir, 'A.mp4'), options })
    expect((await sidecarSubtitles(job)).sort()).toEqual(
      [join(dir, 'A.ar-EG.vtt'), join(dir, 'A.en.srt')].sort()
    )
    expect(await sidecarSubtitles({ ...job, options: DEFAULT_OPTIONS })).toEqual([])
  })
})

describe('quality menu and right-click messages', () => {
  const msg = (o: object): ReturnType<typeof parseMessage> => parseMessage(JSON.stringify(o))
  it('accepts only the qualities the menu offers', () => {
    const url = 'https://x.com/v'
    for (const quality of ['best', 'mp3', 720])
      expect(msg({ type: 'queue', url, quality })).toEqual({ type: 'queue', url, quality })
    for (const quality of ['worst', 0, -1, 7.5, null, 99999])
      expect(msg({ type: 'queue', url, quality })).toBeNull()
    expect(msg({ type: 'queue', url: 'file:///x', quality: 'best' })).toBeNull()
  })
  it('turns a quality into download options from the default preset', () => {
    const s = { ...defaultSettings('D:\\V'), defaultPresetId: '1080-mp4' }
    expect(quickOptions(s, 480)).toMatchObject({ mode: 'video', maxHeight: 480, container: 'mp4' })
    expect(quickOptions(s, 'best').maxHeight).toBeNull()
    expect(quickOptions(s, 'mp3')).toMatchObject({ mode: 'audio', audioFormat: 'mp3' })
  })
  it('reads a right-clicked link, without any YouTube login', () => {
    const cookie = { name: 'n', value: 'v', domain: 'youtube.com', path: '/' }
    const link = { type: 'link', id: 'menu-1', cookies: [cookie] }
    expect(msg({ ...link, url: 'https://youtu.be/a' })).toMatchObject({
      type: 'link',
      headers: {}
    })
    expect(msg({ ...link, url: 'https://x.com/a.zip' })).toMatchObject({
      headers: { cookies: [{ name: 'n' }] }
    })
  })
})
