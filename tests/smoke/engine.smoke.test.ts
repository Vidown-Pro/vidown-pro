// Drives the real engine (no Electron) through preview → add → download. Run with `npm run test:smoke`.
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { createEngine } from '../../src/main/engine'
import { DEFAULT_OPTIONS } from '@shared/presets'

const ZOO = 'https://www.youtube.com/watch?v=jNQXAC9IVRw'
let dir = ''
afterAll(async () => {
  if (dir) await rm(dir, { recursive: true, force: true })
})

describe('engine smoke', () => {
  it('previews, queues and downloads a video, then refuses a duplicate', async () => {
    dir = await mkdtemp(join(tmpdir(), 'ytd-engine-'))
    const notes: string[] = []
    const engine = await createEngine({
      dataDir: join(dir, 'data'),
      bundledBinDir: resolve('resources/bin'),
      defaultDownloadDir: join(dir, 'Videos'),
      defaultFileDir: join(dir, 'Downloads'),
      isOnline: () => true,
      trash: async () => {},
      notify: (kind) => notes.push(kind),
      log: () => {}
    })
    try {
      const r = await engine.preview(ZOO)
      expect(r.ok && r.preview.kind).toBe('video')

      const options = { ...DEFAULT_OPTIONS, mode: 'audio' as const, audioFormat: 'mp3' as const }
      expect(await engine.addJobs({ url: ZOO, options })).toEqual({ added: 1, duplicates: 0 })
      expect(await engine.addJobs({ url: ZOO, options })).toEqual({ added: 0, duplicates: 1 })

      await vi.waitFor(
        async () => {
          const job = (await engine.getState()).jobs[0]
          expect(job.status, JSON.stringify(job.error)).toBe('completed')
        },
        { timeout: 150_000, interval: 1000 }
      )
      const job = (await engine.getState()).jobs[0]
      expect(job.filePath?.endsWith('.mp3')).toBe(true)
      expect((await stat(job.filePath!)).size).toBeGreaterThan(0)
      expect(notes).toEqual(['completed'])

      const again = await engine.preview(ZOO)
      expect(again.ok && again.preview.kind === 'video' && again.preview.downloadedAt).toBe(
        job.finishedAt
      )
    } finally {
      await engine.shutdown()
    }
  }, 200_000)
})
