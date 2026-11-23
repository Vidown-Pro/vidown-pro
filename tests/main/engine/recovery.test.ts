import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { JobStore } from '../../../src/main/engine/store/job-store'
import { checkMissingFiles, reconcile } from '../../../src/main/engine/recovery'
import { mkJob } from '../../helpers/jobs'

async function storeWith(...jobs: Parameters<JobStore['add']>[0]): Promise<JobStore> {
  const s = await JobStore.load(await mkdtemp(join(tmpdir(), 'ytd-rec-')), 'D:\\V')
  s.add(jobs)
  return s
}

describe('reconcile', () => {
  it('kills orphaned yt-dlp processes and clears pids', async () => {
    const s = await storeWith(
      mkJob(1, { status: 'downloading', pid: 123 }),
      mkJob(2, { status: 'paused', pid: 456 })
    )
    const killTree = vi.fn(async () => {})
    await reconcile(s, {
      isToolProcess: async (pid) => pid === 123,
      killTree,
      dirBytes: async () => 0
    })
    expect(killTree.mock.calls).toEqual([[123]])
    expect(s.get('j1')!.pid).toBeUndefined()
    expect(s.get('j2')!.pid).toBeUndefined()
  })

  it('interrupts unfinished jobs and records resumable bytes', async () => {
    const s = await storeWith(
      mkJob(1, { status: 'starting' }),
      mkJob(2, { status: 'downloading' }),
      mkJob(3, { status: 'processing' }),
      mkJob(4, { status: 'pausing' }),
      mkJob(5, { status: 'queued' }),
      mkJob(6, { status: 'paused' }),
      mkJob(7, { status: 'completed' })
    )
    const bytes: Record<string, number> = { [mkJob(2).tempDir]: 5_000_000 }
    const n = await reconcile(s, {
      isToolProcess: async () => false,
      killTree: async () => {},
      dirBytes: async (d) => bytes[d] ?? 0
    })
    expect(n).toBe(4)
    expect([1, 2, 3, 4].map((i) => s.get(`j${i}`)!.status)).toEqual([
      'interrupted',
      'interrupted',
      'interrupted',
      'interrupted'
    ])
    expect(s.get('j2')!.resumeBytes).toBe(5_000_000)
    expect(s.get('j1')!.resumeBytes).toBe(0)
    expect([5, 6, 7].map((i) => s.get(`j${i}`)!.status)).toEqual(['queued', 'paused', 'completed'])
  })
})

describe('reconcile after a normal quit', () => {
  it('counts jobs the quit dialog already marked interrupted', async () => {
    const s = await storeWith(
      mkJob(1, { status: 'interrupted' }),
      mkJob(2, { status: 'downloading' }),
      mkJob(3, { status: 'paused' })
    )
    const n = await reconcile(s, {
      isToolProcess: async () => false,
      killTree: async () => {},
      dirBytes: async () => 7
    })
    expect(n).toBe(2)
    expect(s.get('j1')!.resumeBytes).toBe(7)
  })
})

describe('checkMissingFiles', () => {
  it('flags completed jobs whose file is gone', async () => {
    const s = await storeWith(
      mkJob(1, { status: 'completed', filePath: 'A' }),
      mkJob(2, { status: 'completed', filePath: 'B', fileMissing: true })
    )
    await checkMissingFiles(s, async (p) => p === 'B')
    expect(s.get('j1')!.fileMissing).toBe(true)
    expect(s.get('j2')!.fileMissing).toBeFalsy()
  })
})
