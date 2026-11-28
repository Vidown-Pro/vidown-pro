import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { JobStore } from '../../../src/main/engine/store/job-store'
import { Scheduler } from '../../../src/main/engine/scheduler'
import type { RunHandle, RunResult } from '../../../src/main/engine/ytdlp/process'
import type { Job } from '@shared/types'
import { mkJob, settle } from '../../helpers/jobs'

interface FakeRun {
  job: Job
  kills: number
  out(line: string): void
  err(line: string): void
  exit(code: number | null, tail?: string[]): void
}

const P = (o: object): string => '@@P ' + JSON.stringify(o)
const prog = (downloaded: number, extra: object = {}): string =>
  P({
    status: 'downloading',
    downloaded_bytes: downloaded,
    total_bytes: 1000,
    speed: 10,
    eta: 5,
    ...extra
  })

let store: JobStore
let sched: Scheduler
let runs: FakeRun[]
let online: boolean
let clock: number
let files: Map<string, { size: number; mtimeMs: number }>
let removed: string[]
let notes: [string, string][]

async function setup(
  jobs: Job[],
  settings: { maxConcurrent?: number; autoRetries?: number } = {}
): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), 'ytd-sched-'))
  store = await JobStore.load(dir, 'D:\\V')
  store.setSettings({ maxConcurrent: 2, autoRetries: 3, ...settings })
  store.add(jobs)
  runs = []
  online = true
  clock = 10_000
  files = new Map()
  removed = []
  notes = []
  sched = new Scheduler({
    store,
    start: (job, onLine): RunHandle => {
      let resolve!: (r: RunResult) => void
      const done = new Promise<RunResult>((r) => (resolve = r))
      const run: FakeRun = {
        job: { ...job },
        kills: 0,
        out: (l) => onLine(l, 'out'),
        err: (l) => onLine(l, 'err'),
        exit: (code, tail = []) => resolve({ exitCode: code, stderrTail: tail })
      }
      runs.push(run)
      return {
        pid: 1000 + runs.length,
        done,
        kill: async () => {
          run.kills++
          resolve({ exitCode: null, stderrTail: [] })
        }
      }
    },
    isOnline: () => online,
    statFile: async (p) => files.get(p) ?? null,
    removeJobFiles: async (j) => {
      removed.push(j.tempDir)
    },
    notify: (kind, job) => notes.push([kind, job.id]),
    now: () => clock
  })
}

const job = (id: string): Job => store.get(id)!

beforeEach(() => {
  runs = []
})

describe('Scheduler starting', () => {
  it('starts up to maxConcurrent in queueOrder', async () => {
    await setup([
      mkJob(3, { queueOrder: 3 }),
      mkJob(1, { queueOrder: 1 }),
      mkJob(2, { queueOrder: 2 })
    ])
    sched.tick()
    expect(runs.map((r) => r.job.id)).toEqual(['j1', 'j2'])
    expect(job('j1')).toMatchObject({ status: 'starting', pid: 1001, startedAt: 10_000 })
    expect(job('j3').status).toBe('queued')
    expect(sched.activeCount()).toBe(2)
  })

  it('file downloads have their own slots, so they do not wait behind videos', async () => {
    const f = (i: number): Job =>
      mkJob(i, { key: `file:${i}`, file: { name: `f${i}.zip`, resumable: true, connections: 8 } })
    // two videos fill the video slots; a third video waits; the file was added last
    await setup([mkJob(1), mkJob(2), mkJob(3), f(4)])
    sched.tick()
    expect(runs.map((r) => r.job.id).sort()).toEqual(['j1', 'j2', 'j4'])
    expect(job('j3').status).toBe('queued')
  })

  it('at most FILE_SLOTS files run at once, in queue order', async () => {
    const f = (i: number): Job =>
      mkJob(i, { key: `file:${i}`, file: { name: `f${i}.zip`, resumable: true, connections: 8 } })
    await setup([f(1), f(2), f(3), f(4), f(5)])
    sched.tick()
    expect(runs.map((r) => r.job.id)).toEqual(['j1', 'j2', 'j3'])
    runs[0].exit(1, ['errorCode=22 status=403'])
    await settle()
    expect(runs.map((r) => r.job.id)).toEqual(['j1', 'j2', 'j3', 'j4'])
  })

  it('a job whose process cannot even start fails and frees its slot', async () => {
    // review: a synchronous throw in start() left the job "starting" forever, holding a slot
    await setup([mkJob(1), mkJob(2)], { maxConcurrent: 1 })
    const realStart = (sched as unknown as { deps: { start: (...a: unknown[]) => unknown } }).deps
      .start
    ;(sched as unknown as { deps: { start: (...a: unknown[]) => unknown } }).deps.start = (
      job,
      onLine
    ) => {
      if ((job as { id: string }).id === 'j1')
        throw new TypeError('The "args[44]" argument must be of type string. Received undefined')
      return realStart(job, onLine)
    }
    sched.tick()
    expect(job('j1')).toMatchObject({
      status: 'failed',
      error: { kind: 'unknown', message: 'Could not start the download.' }
    })
    expect(job('j2').status).toBe('starting')
  })

  it('offline starts nothing', async () => {
    await setup([mkJob(1)])
    online = false
    sched.tick()
    expect(runs).toHaveLength(0)
    online = true
    sched.tick()
    expect(runs).toHaveLength(1)
  })

  it('starts the next job when one finishes', async () => {
    await setup([mkJob(1), mkJob(2)], { maxConcurrent: 1 })
    sched.tick()
    files.set('F1', { size: 10, mtimeMs: clock })
    runs[0].out('@@FILE F1')
    runs[0].exit(0)
    await settle()
    expect(runs.map((r) => r.job.id)).toEqual(['j1', 'j2'])
  })
})

describe('Scheduler output handling', () => {
  it('progress moves to downloading and records the format', async () => {
    await setup([mkJob(1)])
    sched.tick()
    runs[0].out('@@FMT 299+258')
    runs[0].out(prog(100))
    expect(job('j1')).toMatchObject({
      status: 'downloading',
      formatId: '299+258',
      progress: { downloaded: 100, total: 1000, speed: 10, eta: 5, stage: 'Video' }
    })
    runs[0].out(P({ status: 'finished', downloaded_bytes: 1000, total_bytes: 1000 }))
    runs[0].out(prog(50))
    expect(job('j1').progress).toMatchObject({ downloaded: 50, stage: 'Audio' })
  })

  it('single-stream downloads have no stage label', async () => {
    await setup([mkJob(1)])
    sched.tick()
    runs[0].out('@@FMT 140')
    runs[0].out(prog(100))
    expect(job('j1').progress?.stage).toBeUndefined()
  })

  it('postprocess sets processing', async () => {
    await setup([mkJob(1)])
    sched.tick()
    runs[0].err('@@PP started Merger')
    expect(job('j1')).toMatchObject({ status: 'processing', progress: { stage: 'Merging' } })
  })
})

describe('Scheduler completion', () => {
  it('completes only when file exists', async () => {
    await setup([mkJob(1)])
    sched.tick()
    files.set('X', { size: 10, mtimeMs: clock })
    runs[0].out('@@FILE X')
    runs[0].exit(0)
    await settle()
    expect(job('j1')).toMatchObject({ status: 'completed', filePath: 'X', finishedAt: 10_000 })
    expect(job('j1').alreadyExisted).toBeFalsy()
    expect(job('j1').pid).toBeUndefined()
    expect(removed).toEqual([job('j1').tempDir])
    expect(notes).toEqual([['completed', 'j1']])
  })

  it('a file download is not failed because an older download once had the same path', async () => {
    const file = { name: 'images.jpg', resumable: true, connections: 8 }
    const path = 'D:\\Downloads\\images.jpg'
    // the first one finished, then the user deleted or renamed its file, so the name is free again
    await setup([
      mkJob(1, { key: 'file:a', file, status: 'completed', filePath: path }),
      mkJob(2, { key: 'file:b', file })
    ])
    sched.tick()
    files.set(path, { size: 10, mtimeMs: 20_000 })
    runs[0].out(`@@FILE ${path}`)
    runs[0].exit(0)
    await settle()
    expect(job('j2')).toMatchObject({ status: 'completed', filePath: path })
  })

  it('exit 0 without file is a failure', async () => {
    await setup([mkJob(1)])
    sched.tick()
    runs[0].out('@@FILE X')
    runs[0].exit(0)
    await settle()
    expect(job('j1')).toMatchObject({
      status: 'failed',
      error: { kind: 'unknown', message: 'Finished but the output file is missing.' }
    })
  })

  it('an empty output file is a failure', async () => {
    await setup([mkJob(1)])
    sched.tick()
    files.set('X', { size: 0, mtimeMs: clock })
    runs[0].out('@@FILE X')
    runs[0].exit(0)
    await settle()
    expect(job('j1').status).toBe('failed')
  })

  it('refuses a file another video owns and keeps its own partial files', async () => {
    // review Critical #1: job 2 was marked Completed with job 1's file and its own download deleted
    await setup([
      mkJob(1, { status: 'completed', filePath: 'D:\\V\\Song.mkv', key: 'Youtube:one' }),
      mkJob(2, { key: 'Youtube:two' })
    ])
    sched.tick()
    files.set('d:\\v\\song.mkv', { size: 10, mtimeMs: clock })
    runs[0].out('@@FILE d:\\v\\song.mkv')
    runs[0].exit(0)
    await settle()
    expect(job('j2')).toMatchObject({ status: 'failed', error: { kind: 'unknown' } })
    expect(job('j2').error!.message).toMatch(/same name/)
    expect(removed).toEqual([])
  })

  it('ignores a file path left over from an earlier run', async () => {
    await setup([mkJob(1, { status: 'paused', filePath: 'OLD' })])
    files.set('OLD', { size: 10, mtimeMs: clock })
    sched.resume('j1')
    runs[0].exit(0)
    await settle()
    expect(job('j1').status).toBe('failed')
  })

  it('marks alreadyExisted when the file predates the job', async () => {
    await setup([mkJob(1, { createdAt: 5_000 })])
    sched.tick()
    files.set('X', { size: 10, mtimeMs: 4_000 })
    runs[0].out('@@FILE X')
    runs[0].exit(0)
    await settle()
    expect(job('j1')).toMatchObject({ status: 'completed', alreadyExisted: true })
    sched.replace('j1')
    expect(job('j1')).toMatchObject({ forceOverwrite: true })
    expect(job('j1').alreadyExisted).toBeFalsy()
    expect(runs[1].job).toMatchObject({ id: 'j1', forceOverwrite: true })
  })

  it('a replaced file is not reported as already existing', async () => {
    await setup([mkJob(1, { createdAt: 5_000, forceOverwrite: true })])
    sched.tick()
    files.set('X', { size: 10, mtimeMs: 4_000 })
    runs[0].out('@@FILE X')
    runs[0].exit(0)
    await settle()
    expect(job('j1').alreadyExisted).toBeFalsy()
    expect(job('j1').forceOverwrite).toBeFalsy()
  })

  it('playlist completed notifies once', async () => {
    await setup([mkJob(1, { groupId: 'g' }), mkJob(2, { groupId: 'g' })])
    sched.tick()
    files.set('A', { size: 1, mtimeMs: clock })
    files.set('B', { size: 1, mtimeMs: clock })
    runs[0].out('@@FILE A')
    runs[0].exit(0)
    await settle()
    expect(notes).toEqual([])
    runs[1].out('@@FILE B')
    runs[1].exit(0)
    await settle()
    expect(notes).toEqual([['playlistCompleted', 'j2']])
  })

  it('a playlist whose last video fails still says complete, with no note per failed video', async () => {
    // review minor #9
    await setup([mkJob(1, { groupId: 'g' }), mkJob(2, { groupId: 'g' })])
    sched.tick()
    files.set('A', { size: 1, mtimeMs: clock })
    runs[0].out('@@FILE A')
    runs[0].exit(0)
    await settle()
    runs[1].exit(1, ['ERROR: [youtube] v2: This video is unavailable'])
    await settle()
    expect(notes).toEqual([['playlistCompleted', 'j2']])
  })
})

describe('Scheduler pause / resume / cancel', () => {
  it('pause during starting kills once and ends paused', async () => {
    await setup([mkJob(1)])
    sched.tick()
    const a = sched.pause('j1')
    const b = sched.pause('j1')
    await Promise.all([a, b])
    await settle()
    expect(runs[0].kills).toBe(1)
    expect(job('j1').status).toBe('paused')
    expect(job('j1').pid).toBeUndefined()
    sched.tick()
    expect(runs).toHaveLength(1)
  })

  it('pausing a queued job does not start it', async () => {
    await setup([mkJob(1)], { maxConcurrent: 1 })
    await sched.pause('j1')
    sched.tick()
    expect(job('j1').status).toBe('paused')
    expect(runs).toHaveLength(0)
  })

  it('resume keeps formatId', async () => {
    await setup([mkJob(1)])
    sched.tick()
    runs[0].out('@@FMT 299+258')
    await sched.pause('j1')
    await settle()
    sched.resume('j1')
    expect(runs[1].job).toMatchObject({ id: 'j1', formatId: '299+258' })
  })

  it('flags restart when resume could not continue', async () => {
    await setup([mkJob(1)])
    sched.tick()
    runs[0].out(prog(5_000_000, { total_bytes: 9_000_000 }))
    await sched.pause('j1')
    await settle()
    sched.resume('j1')
    runs[1].out(prog(1024, { total_bytes: 9_000_000 }))
    expect(job('j1').restartedFromZero).toBe(true)
    await sched.pause('j1')
    await settle()
    sched.resume('j1')
    expect(job('j1').restartedFromZero).toBeFalsy()
  })

  it('a resume that continues is not flagged', async () => {
    await setup([mkJob(1)])
    sched.tick()
    runs[0].out(prog(5_000_000, { total_bytes: 9_000_000 }))
    await sched.pause('j1')
    await settle()
    sched.resume('j1')
    runs[1].out(prog(5_000_100, { total_bytes: 9_000_000 }))
    expect(job('j1').restartedFromZero).toBeFalsy()
  })

  it('cancel removes temp', async () => {
    await setup([mkJob(1)])
    sched.tick()
    await sched.cancel('j1')
    await settle()
    expect(job('j1').status).toBe('cancelled')
    expect(removed).toEqual([job('j1').tempDir])
    expect(runs[0].kills).toBe(1)
  })

  it('cancel of a paused job removes temp without a process', async () => {
    await setup([mkJob(1, { status: 'paused' })])
    await sched.cancel('j1')
    expect(job('j1').status).toBe('cancelled')
    expect(removed).toEqual([job('j1').tempDir])
  })

  it('cancelMany stops waiting jobs first, so no new downloads start mid-way', async () => {
    // seen for real: "Cancel remaining" on 33 videos let freed slots start videos 06/07, left "starting"
    await setup([1, 2, 3, 4, 5, 6].map((i) => mkJob(i)))
    sched.tick()
    expect(runs).toHaveLength(2)
    await sched.cancelMany(['j1', 'j2', 'j3', 'j4', 'j5', 'j6'])
    await settle()
    expect(runs).toHaveLength(2) // nothing else was started
    expect([1, 2, 3, 4, 5, 6].map((i) => job(`j${i}`).status)).toEqual(Array(6).fill('cancelled'))
  })

  it('pauseMany pauses waiting jobs first, then the running ones', async () => {
    await setup([1, 2, 3, 4].map((i) => mkJob(i)))
    sched.tick()
    await sched.pauseMany(['j1', 'j2', 'j3', 'j4'])
    await settle()
    expect(runs).toHaveLength(2)
    expect([1, 2, 3, 4].map((i) => job(`j${i}`).status)).toEqual(Array(4).fill('paused'))
  })

  it('move top and bottom', async () => {
    await setup([mkJob(1), mkJob(2), mkJob(3)], { maxConcurrent: 1 })
    sched.move('j3', 'top')
    expect(job('j3').queueOrder).toBe(0)
    sched.move('j1', 'bottom')
    expect(job('j1').queueOrder).toBe(3)
  })

  it('shutdown interrupts active', async () => {
    await setup([mkJob(1), mkJob(2), mkJob(3)])
    sched.tick()
    await sched.shutdown()
    expect(job('j1').status).toBe('interrupted')
    expect(job('j2').status).toBe('interrupted')
    expect(job('j3').status).toBe('queued')
    expect(runs.every((r) => r.kills === 1)).toBe(true)
    sched.tick()
    expect(runs).toHaveLength(2)
  })

  it('shutdown gives up waiting on a process that will not die, and still saves', async () => {
    // review minor #7: a hung kill kept the app from ever quitting
    await setup([mkJob(1)])
    sched.tick()
    ;(
      sched as unknown as { runs: Map<string, { handle: { kill: () => Promise<void> } }> }
    ).runs.get('j1')!.handle.kill = async () => {}
    const flushed = vi.spyOn(store, 'flush')
    await sched.shutdown(20)
    expect(flushed).toHaveBeenCalled()
  })

  it('resume only applies to paused or interrupted downloads', async () => {
    await setup([mkJob(1, { status: 'failed' }), mkJob(2, { status: 'cancelled' })])
    sched.resume('j1')
    sched.resume('j2')
    expect(runs).toHaveLength(0)
  })
})

describe('Scheduler after a crash', () => {
  // review minor #3: queued downloads used to start before the interrupted ones were resumed,
  // and the banner's "Resume all" also resumed downloads paused on purpose
  const crashed = (): Job[] => [
    mkJob(1, { status: 'interrupted', queueOrder: 5 }),
    mkJob(2, { queueOrder: 1 }),
    mkJob(3, { status: 'paused', queueOrder: 2 }),
    mkJob(4, { status: 'interrupted', queueOrder: 7 })
  ]

  it('holds the queue until the interrupted downloads are dealt with', async () => {
    await setup(crashed())
    sched.hold()
    sched.tick()
    expect(runs).toHaveLength(0)
  })

  it('resuming them puts them first and leaves paused ones alone', async () => {
    await setup(crashed())
    sched.hold()
    sched.resumeInterrupted()
    expect(runs.map((r) => r.job.id)).toEqual(['j1', 'j4'])
    expect(job('j3').status).toBe('paused')
    expect(job('j2').queueOrder).toBeGreaterThan(job('j4').queueOrder)
  })

  it('keeping them paused lets the queue run and stops the banner coming back', async () => {
    await setup(crashed())
    sched.hold()
    sched.keepInterrupted()
    expect(job('j1').status).toBe('paused')
    expect(job('j4').status).toBe('paused')
    expect(runs.map((r) => r.job.id)).toEqual(['j2'])
  })

  it('resuming any single download releases the hold', async () => {
    await setup(crashed())
    sched.hold()
    sched.resume('j3')
    expect(runs.map((r) => r.job.id)).toEqual(['j2', 'j3'])
  })
})

describe('waiting, data used and "all done"', () => {
  let allowed: boolean
  let used: number
  let ends: number
  async function wired(jobs: Job[]): Promise<void> {
    await setup(jobs)
    allowed = true
    used = 0
    ends = 0
    Object.assign((sched as unknown as { deps: object }).deps, {
      allowed: () => allowed,
      downloaded: (n: number) => (used += n),
      ended: () => ends++
    })
  }

  it('starts nothing while held, and puts a running download back in the queue', async () => {
    await wired([mkJob(1)])
    allowed = false
    sched.tick()
    expect(runs).toHaveLength(0)
    allowed = true
    sched.tick()
    runs[0].out(prog(100))
    allowed = false
    await sched.suspend()
    await settle()
    expect(runs[0].kills).toBe(1)
    expect(job('j1')).toMatchObject({ status: 'queued', progress: { downloaded: 100 } })
    allowed = true
    sched.tick()
    expect(runs).toHaveLength(2)
  })

  it('counts only new bytes: across both parts, and not again after a resume', async () => {
    await wired([mkJob(1)])
    sched.tick()
    runs[0].out(prog(100))
    runs[0].out(prog(600))
    runs[0].out(prog(1000, { status: 'finished' }))
    runs[0].out(prog(50)) // the audio part starts from zero
    runs[0].out(prog(80))
    expect(used).toBe(1080)
    await sched.pause('j1')
    await settle()
    sched.resume('j1')
    runs[1].out(prog(1000, { status: 'finished' })) // the video part was already there
    runs[1].out(prog(90))
    expect(used).toBe(1090)
  })

  it('says when a download finishes or gives up', async () => {
    await wired([mkJob(1)])
    sched.tick()
    runs[0].exit(1, ['ERROR: something odd'])
    await settle()
    expect(ends).toBe(1)
  })
})

describe('Scheduler failures', () => {
  const NET = ['ERROR: [download] Got error: The read operation timed out']

  it('network failure schedules retry', async () => {
    await setup([mkJob(1)])
    sched.tick()
    runs[0].exit(1, NET)
    await settle()
    expect(job('j1')).toMatchObject({
      status: 'queued',
      attempts: 1,
      retryAt: 25_000,
      error: { kind: 'network' }
    })
    sched.tick()
    expect(runs).toHaveLength(1)
    clock += 15_000
    sched.tick()
    expect(runs).toHaveLength(2)
    expect(job('j1').error).toBeUndefined()
  })

  it('gives up after autoRetries network failures', async () => {
    await setup([mkJob(1)])
    const delays: number[] = []
    for (let i = 0; i < 4; i++) {
      sched.tick()
      runs[i].exit(1, NET)
      await settle()
      if (job('j1').retryAt) {
        delays.push(job('j1').retryAt! - clock)
        clock = job('j1').retryAt!
      }
    }
    expect(delays).toEqual([15_000, 60_000, 240_000])
    expect(job('j1')).toMatchObject({ status: 'failed', attempts: 3, error: { kind: 'network' } })
    expect(notes).toEqual([['failed', 'j1']])
  })

  it('a 403 retries once before suggesting an update', async () => {
    // seen for real: one video got 403 Forbidden, the same video worked minutes earlier
    const FORBIDDEN = ['ERROR: unable to download video data: HTTP Error 403: Forbidden']
    await setup([mkJob(1)])
    sched.tick()
    runs[0].exit(1, FORBIDDEN)
    await settle()
    expect(job('j1')).toMatchObject({
      status: 'queued',
      attempts: 1,
      retryAt: 25_000,
      error: { kind: 'outdated' }
    })
    clock = 25_000
    sched.tick()
    runs[1].exit(1, FORBIDDEN)
    await settle()
    expect(job('j1')).toMatchObject({ status: 'failed', attempts: 1, error: { kind: 'outdated' } })
  })

  it('unavailable fails immediately', async () => {
    await setup([mkJob(1)])
    sched.tick()
    runs[0].exit(1, ['ERROR: [youtube] v1: This video is unavailable'])
    await settle()
    expect(job('j1')).toMatchObject({
      status: 'failed',
      attempts: 0,
      error: { kind: 'unavailable' }
    })
  })

  it('retry resets attempts and requeues', async () => {
    await setup([mkJob(1, { status: 'failed', attempts: 3 })])
    sched.retry('j1')
    expect(runs).toHaveLength(1)
    expect(job('j1')).toMatchObject({ status: 'starting', attempts: 0 })
  })
})
