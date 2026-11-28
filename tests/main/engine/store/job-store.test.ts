import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { JobStore } from '../../../../src/main/engine/store/job-store'
import type { Job } from '@shared/types'
import { mkJob } from '../../../helpers/jobs'

let dir: string
const readJobs = async (): Promise<Job[]> =>
  JSON.parse(await readFile(join(dir, 'jobs.json'), 'utf8')).jobs

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ytd-store-'))
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})
afterEach(() => vi.useRealTimers())

describe('JobStore', () => {
  it('starts with default settings for the given folder', async () => {
    const s = await JobStore.load(dir, 'D:\\Videos')
    expect(s.settings()).toMatchObject({ downloadDir: 'D:\\Videos', maxConcurrent: 2 })
    expect(s.jobs()).toEqual([])
  })

  it('a saved folder that is not an absolute path falls back to the default', async () => {
    await writeFile(
      join(dir, 'settings.json'),
      JSON.stringify({ downloadDir: 'Videos', fileDownloadDir: 'D:\\Mine', theme: 'dark' })
    )
    const s = await JobStore.load(dir, 'D:\\Default', 'D:\\DefaultFiles')
    // the damaged one is replaced; the good one and every other saved setting are kept
    expect(s.settings()).toMatchObject({
      downloadDir: 'D:\\Default',
      fileDownloadDir: 'D:\\Mine',
      theme: 'dark'
    })
  })

  it('persists status changes immediately', async () => {
    const s = await JobStore.load(dir, 'D:\\V')
    s.add([mkJob(1)])
    s.update('j1', { status: 'paused' })
    await vi.waitFor(async () => expect((await readJobs())[0].status).toBe('paused'))
    const again = await JobStore.load(dir, 'D:\\V')
    expect(again.get('j1')?.status).toBe('paused')
  })

  it('a burst of status changes in one tick is saved once', async () => {
    // review finding: "Pause all" on 1,218 jobs queued 1,218 full-file snapshots
    vi.useRealTimers()
    const s = await JobStore.load(dir, 'D:\\V')
    s.add(Array.from({ length: 1000 }, (_, i) => mkJob(i)))
    for (let i = 0; i < 1000; i++) s.update(`j${i}`, { status: 'paused' })
    await s.flush()
    const { readdir } = await import('node:fs/promises')
    expect(await readdir(dir)).not.toContain('jobs.json.bak') // a second write would have created it
    expect((await readJobs()).every((j) => j.status === 'paused')).toBe(true)
  })

  it('throttles progress saves', async () => {
    const s = await JobStore.load(dir, 'D:\\V')
    s.add([mkJob(1)])
    await vi.waitFor(async () => expect(await readJobs()).toHaveLength(1))
    s.update('j1', { progress: { downloaded: 1, totalIsEstimate: false } }, 'throttled')
    s.update('j1', { progress: { downloaded: 2, totalIsEstimate: false } }, 'throttled')
    await new Promise((r) => setImmediate(r))
    expect((await readJobs())[0].progress).toBeUndefined()
    await vi.advanceTimersByTimeAsync(2000)
    await vi.waitFor(async () => expect((await readJobs())[0].progress?.downloaded).toBe(2))
  })

  it('batches change events', async () => {
    const s = await JobStore.load(dir, 'D:\\V')
    s.add([mkJob(1)])
    await vi.advanceTimersByTimeAsync(250)
    const seen = vi.fn()
    s.onChange(seen)
    s.update('j1', { status: 'starting' })
    s.update('j1', { status: 'downloading' })
    s.update('j1', { progress: { downloaded: 5, totalIsEstimate: false } }, 'throttled')
    expect(seen).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(250)
    expect(seen).toHaveBeenCalledTimes(1)
    const patch = seen.mock.calls[0][0]
    expect(patch.upsert).toHaveLength(1)
    expect(patch.upsert[0]).toMatchObject({
      id: 'j1',
      status: 'downloading',
      progress: { downloaded: 5 }
    })
    expect(patch.remove).toEqual([])
  })

  it('reports removals in the patch', async () => {
    const s = await JobStore.load(dir, 'D:\\V')
    s.add([mkJob(1)])
    await vi.advanceTimersByTimeAsync(250)
    const seen = vi.fn()
    s.onChange(seen)
    s.remove('j1')
    await vi.advanceTimersByTimeAsync(250)
    expect(seen.mock.calls[0][0]).toMatchObject({ upsert: [], remove: ['j1'] })
    expect(s.get('j1')).toBeUndefined()
  })

  it('findCompleted only returns completed jobs with the key', async () => {
    const s = await JobStore.load(dir, 'D:\\V')
    s.add([
      mkJob(1, { status: 'failed' }),
      mkJob(2, { key: 'Youtube:v1', status: 'completed', finishedAt: 5 })
    ])
    expect(s.downloadedAt('Youtube:v1')).toBe(s.get('j2')!.finishedAt)
    expect(s.downloadedAt('Youtube:v9')).toBeUndefined()
  })

  it('saves settings patches', async () => {
    const s = await JobStore.load(dir, 'D:\\V')
    expect(s.setSettings({ maxConcurrent: 4 }).maxConcurrent).toBe(4)
    await s.flush()
    expect((await JobStore.load(dir, 'D:\\V')).settings().maxConcurrent).toBe(4)
  })
})
