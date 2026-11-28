import type { Job, JobError, JobStatus } from '@shared/types'
import type { JobStore } from './store/job-store'
import { classifyAria2Error } from './aria2/errors'
import { parseAria2Line } from './aria2/output'
import { classifyError } from './ytdlp/errors'
import { parseLine, stageForPostprocessor } from './ytdlp/output'
import type { RunHandle, RunResult } from './ytdlp/process'

export interface SchedulerDeps {
  store: JobStore
  start(job: Job, onLine: (line: string, stream: 'out' | 'err') => void): RunHandle
  isOnline(): boolean
  /** false while the schedule or a metered connection says to wait */
  allowed?(): boolean
  /** bytes newly downloaded, as the tools report them */
  downloaded?(bytes: number): void
  /** a download has just finished, or given up for good */
  ended?(): void
  statFile(path: string): Promise<{ size: number; mtimeMs: number } | null>
  /** a job's partial files, and anything else kept only for it (cookies) */
  removeJobFiles(job: Job): Promise<void>
  notify(kind: 'completed' | 'failed' | 'playlistCompleted', job: Job): void
  now?: () => number
}

export const RETRY_DELAYS_MS = [15_000, 60_000, 240_000]
/** Files get their own slots: a browser download must not wait behind a long playlist. */
export const FILE_SLOTS = 3
const ACTIVE: JobStatus[] = ['starting', 'downloading', 'processing', 'pausing']
const PAUSED: JobStatus[] = ['paused', 'interrupted']
const RETRYABLE: JobStatus[] = ['paused', 'interrupted', 'failed', 'cancelled']
const TERMINAL: JobStatus[] = ['completed', 'failed', 'cancelled']

/** wait = stopped by the schedule or a metered connection: back to the queue */
type Intent = 'pause' | 'cancel' | 'shutdown' | 'wait'
interface RunState {
  handle: RunHandle
  finished: Promise<void>
  parts: number // 2 when video and audio download separately
  finishedParts: number
  sawProgress: boolean
  prevDownloaded: number
  /** the byte count of the last progress line of the current part */
  seen?: number
  filePath?: string
}

export class Scheduler {
  private runs = new Map<string, RunState>()
  private intents = new Map<string, Intent>()
  private stopped = false
  private held = false

  constructor(private deps: SchedulerDeps) {}

  private get store(): JobStore {
    return this.deps.store
  }
  private now(): number {
    return this.deps.now?.() ?? Date.now()
  }

  activeCount(): number {
    return this.store.jobs().filter((j) => ACTIVE.includes(j.status)).length
  }

  tick(): void {
    if (this.stopped || this.held || !this.deps.isOnline() || this.deps.allowed?.() === false)
      return
    const active = this.store.jobs().filter((j) => ACTIVE.includes(j.status))
    const free = {
      video: this.store.settings().maxConcurrent - active.filter((j) => !j.file).length,
      file: FILE_SLOTS - active.filter((j) => j.file).length
    }
    const now = this.now()
    const ready = this.store
      .jobs()
      .filter((j) => j.status === 'queued' && (!j.retryAt || j.retryAt <= now))
      .sort((a, b) => a.queueOrder - b.queueOrder)
    for (const j of ready) {
      const kind = j.file ? 'file' : 'video'
      if (free[kind] > 0 && this.startJob(j)) free[kind]--
    }
  }

  async pause(id: string): Promise<void> {
    const job = this.store.get(id)
    if (!job) return
    if (job.status === 'queued') {
      this.store.update(id, { status: 'paused', retryAt: undefined })
      return
    }
    const run = this.runs.get(id)
    if (!run || job.status === 'pausing' || this.intents.has(id)) return
    this.intents.set(id, 'pause')
    this.store.update(id, { status: 'pausing' })
    await run.handle.kill()
  }

  resume(id: string): void {
    this.requeue(id, {}, PAUSED)
    this.release()
  }

  retry(id: string): void {
    this.requeue(id, { attempts: 0 }, RETRYABLE)
    this.release()
  }

  /**
   * After a crash nothing starts until the user answers the "interrupted" banner (or acts on any
   * download), so queued downloads don't take the slots of the ones that were running.
   */
  hold(): void {
    this.held = true
  }

  release(): void {
    this.held = false
    this.tick()
  }

  /** Banner "Resume all": the interrupted downloads go back first, ahead of everything waiting. */
  resumeInterrupted(): void {
    const jobs = this.store.jobs()
    const interrupted = jobs
      .filter((j) => j.status === 'interrupted')
      .sort((a, b) => a.queueOrder - b.queueOrder)
    const first = Math.min(...jobs.map((j) => j.queueOrder)) - interrupted.length
    interrupted.forEach((j, i) => this.requeue(j.id, { queueOrder: first + i }, PAUSED))
    this.release()
  }

  /** Banner dismissed: they become ordinary paused downloads, so the banner doesn't come back. */
  keepInterrupted(): void {
    for (const j of this.store.jobs())
      if (j.status === 'interrupted') this.store.update(j.id, { status: 'paused' })
    this.release()
  }

  async cancel(id: string): Promise<void> {
    const job = this.store.get(id)
    if (!job) return
    const run = this.runs.get(id)
    if (run) {
      if (this.intents.get(id) === 'cancel') return
      this.intents.set(id, 'cancel')
      await run.handle.kill()
    } else if (job.status !== 'completed' && job.status !== 'cancelled') {
      this.store.update(id, { status: 'cancelled', retryAt: undefined })
      await this.deps.removeJobFiles(job)
    }
  }

  /**
   * Bulk pause/cancel: settle every waiting job first (synchronously), then stop the running ones in
   * parallel. Doing them one by one let each freed slot start the next waiting job mid-loop.
   */
  async pauseMany(ids: string[]): Promise<void> {
    const running = ids.filter((id) => this.runs.has(id))
    for (const id of ids)
      if (!this.runs.has(id) && this.store.get(id)?.status === 'queued')
        this.store.update(id, { status: 'paused', retryAt: undefined })
    await Promise.all(running.map((id) => this.pause(id)))
  }

  async cancelMany(ids: string[]): Promise<void> {
    const running = ids.filter((id) => this.runs.has(id))
    const idle = ids.filter((id) => !this.runs.has(id))
    await Promise.all([...idle, ...running].map((id) => this.cancel(id)))
  }

  /** Stops what is downloading and puts it back in the queue. A merge or conversion is left to finish. */
  async suspend(): Promise<void> {
    const ids = [...this.runs.keys()].filter(
      (id) =>
        !this.intents.has(id) && ['starting', 'downloading'].includes(this.store.get(id)!.status)
    )
    await Promise.all(
      ids.map((id) => {
        this.intents.set(id, 'wait')
        this.store.update(id, { status: 'pausing' })
        return this.runs.get(id)!.handle.kill()
      })
    )
  }

  /** Cancels these and returns only once their processes are gone and their partial files erased. */
  async cancelAndWait(ids: string[]): Promise<void> {
    const running = ids.map((id) => this.runs.get(id)?.finished)
    await this.cancelMany(ids)
    await Promise.all(running)
  }

  replace(id: string): void {
    if (this.store.get(id)?.status !== 'completed') return
    this.store.update(id, {
      status: 'queued',
      forceOverwrite: true,
      alreadyExisted: false,
      error: undefined
    })
    this.release()
  }

  move(id: string, to: 'top' | 'bottom'): void {
    const orders = this.store.jobs().map((j) => j.queueOrder)
    this.store.update(id, {
      queueOrder: to === 'top' ? Math.min(...orders) - 1 : Math.max(...orders) + 1
    })
    this.tick()
  }

  /** Stops every download; gives up waiting after `timeoutMs` so a stuck process can't block quitting. */
  async shutdown(timeoutMs = 10_000): Promise<void> {
    this.stopped = true
    const active = [...this.runs.entries()]
    for (const [id] of active) this.intents.set(id, 'shutdown')
    let timer: ReturnType<typeof setTimeout> | undefined
    const gaveUp = new Promise<void>((r) => (timer = setTimeout(r, timeoutMs)))
    const stopped = Promise.all(
      active.map(async ([, run]) => {
        await run.handle.kill()
        await run.finished
      })
    )
    await Promise.race([stopped, gaveUp])
    clearTimeout(timer)
    await this.store.flush()
  }

  private requeue(id: string, extra: Partial<Job>, allowed: JobStatus[]): void {
    const job = this.store.get(id)
    if (!job || !allowed.includes(job.status)) return
    this.store.update(id, {
      status: 'queued',
      error: undefined,
      retryAt: undefined,
      restartedFromZero: false,
      ...extra
    })
  }

  /** false when the process could not be started (the job is failed instead) */
  private startJob(job: Job): boolean {
    const started = this.store.update(job.id, {
      status: 'starting',
      startedAt: this.now(),
      error: undefined,
      retryAt: undefined,
      progress: job.progress && {
        ...job.progress,
        stage: undefined,
        speed: undefined,
        eta: undefined
      }
    })
    const state = {
      parts: job.formatId ? job.formatId.split('+').length : 1,
      finishedParts: 0,
      sawProgress: false,
      prevDownloaded: job.progress?.downloaded ?? 0
    } as RunState
    try {
      state.handle = this.deps.start(started, (line) => this.onLine(job.id, state, line))
    } catch (e) {
      // e.g. spawn rejecting a bad argument: fail now instead of holding a slot forever
      this.fail(
        started,
        { kind: 'unknown', message: 'Could not start the download.', details: String(e) },
        {}
      )
      return false
    }
    this.runs.set(job.id, state)
    this.store.update(job.id, { pid: state.handle.pid })
    state.finished = state.handle.done.then((r) => this.onExit(job.id, state, r))
    return true
  }

  private onLine(id: string, st: RunState, line: string): void {
    const job = this.store.get(id)
    const ev = job && (job.file ? parseAria2Line(line) : parseLine(line))
    if (!ev || !job) return
    const stopping = job.status === 'pausing' || this.intents.has(id)
    switch (ev.type) {
      case 'format':
        st.parts = ev.formatId.split('+').length
        this.store.update(id, { formatId: ev.formatId })
        break
      case 'file':
        st.filePath = ev.path
        this.store.update(id, { filePath: ev.path })
        break
      case 'postprocess':
        if (stopping) break
        this.store.update(id, {
          status: 'processing',
          progress: {
            downloaded: job.progress?.downloaded ?? 0,
            total: job.progress?.total,
            totalIsEstimate: false,
            stage: stageForPostprocessor(ev.name)
          }
        })
        break
      case 'progress': {
        this.count(st, ev.downloaded, ev.finished)
        if (ev.finished) {
          st.finishedParts++
          break
        }
        const patch: Partial<Job> = {
          progress: {
            downloaded: ev.downloaded,
            total: ev.total,
            totalIsEstimate: ev.totalIsEstimate,
            speed: ev.speed,
            eta: ev.eta,
            stage: st.parts === 2 ? (st.finishedParts === 0 ? 'Video' : 'Audio') : undefined
          }
        }
        if (!st.sawProgress) {
          st.sawProgress = true
          if (ev.downloaded < st.prevDownloaded / 2) patch.restartedFromZero = true
        }
        if (job.status === 'starting' && !stopping) patch.status = 'downloading'
        this.store.update(id, patch, patch.status || patch.restartedFromZero ? 'now' : 'throttled')
        break
      }
    }
  }

  /** Adds up what is new since the last progress line, for the "data used" figure. */
  private count(st: RunState, bytes: number, finished: boolean): void {
    // a "finished" line with nothing before it is a part that was already on disk
    if (finished && st.seen === undefined) return
    // the first line of a resumed download includes what an earlier run fetched
    const from = st.seen ?? (bytes >= st.prevDownloaded ? st.prevDownloaded : 0)
    const added = bytes >= from ? bytes - from : bytes // smaller = the next part has begun
    if (added > 0) this.deps.downloaded?.(added)
    st.seen = finished ? 0 : bytes
  }

  private async onExit(id: string, st: RunState, r: RunResult): Promise<void> {
    this.runs.delete(id)
    const intent = this.intents.get(id)
    this.intents.delete(id)
    const job = this.store.get(id)
    if (job) {
      const base: Partial<Job> = {
        pid: undefined,
        progress: job.progress && { ...job.progress, speed: undefined, eta: undefined }
      }
      if (intent === 'pause') this.store.update(id, { ...base, status: 'paused' })
      else if (intent === 'shutdown') this.store.update(id, { ...base, status: 'interrupted' })
      else if (intent === 'wait') this.store.update(id, { ...base, status: 'queued' })
      else if (intent === 'cancel') {
        this.store.update(id, { ...base, status: 'cancelled' })
        await this.deps.removeJobFiles(job)
      } else if (r.exitCode === 0) await this.complete(job, st, base)
      else
        this.fail(
          job,
          job.file ? classifyAria2Error(r) : classifyError(r.stderrTail, job.url),
          base
        )
    }
    this.tick()
  }

  private async complete(job: Job, st: RunState, base: Partial<Job>): Promise<void> {
    const path = st.filePath // only this run's @@FILE counts, never a path from an earlier run
    // yt-dlp only: a file download always gets a free name, so an older record with the same path
    // (its file since deleted or renamed) is no clash
    const owner =
      path &&
      !job.file &&
      this.store
        .jobs()
        .find((j) => j.key !== job.key && j.filePath?.toLowerCase() === path.toLowerCase())
    if (owner) {
      // yt-dlp saw another video's file with the same name and skipped; keep our partial files
      this.fail(
        job,
        {
          kind: 'unknown',
          message: `Another video with the same name is already saved there (“${owner.title}”).`,
          details: path
        },
        base
      )
      return
    }
    const stat = path ? await this.deps.statFile(path) : null
    if (!path || !stat || stat.size <= 0) {
      this.fail(
        job,
        { kind: 'unknown', message: 'Finished but the output file is missing.', details: '' },
        base
      )
      return
    }
    const done = this.store.update(job.id, {
      ...base,
      status: 'completed',
      filePath: path,
      finishedAt: this.now(),
      // --print hides yt-dlp's "already downloaded" notice, so an existing file shows up as older than the job
      alreadyExisted: !job.forceOverwrite && stat.mtimeMs < job.createdAt,
      forceOverwrite: false,
      fileMissing: false,
      error: undefined
    })
    // a file can finish between two progress lines (a small one never prints any)
    if (job.file) {
      const from = st.seen ?? st.prevDownloaded
      if (stat.size > from) this.deps.downloaded?.(stat.size - from)
    }
    await this.deps.removeJobFiles(job)
    this.notifyDone(done)
    this.deps.ended?.()
  }

  /** A single video notifies on its own; a playlist once, when its last video is done (failed or not). */
  private notifyDone(job: Job): void {
    if (!job.groupId) this.deps.notify(job.status === 'completed' ? 'completed' : 'failed', job)
    else if (
      this.store.jobs().every((j) => j.groupId !== job.groupId || TERMINAL.includes(j.status))
    )
      this.deps.notify('playlistCompleted', job)
  }

  private fail(job: Job, error: JobError, base: Partial<Job>): void {
    const limit = this.store.settings().autoRetries
    // YouTube sometimes refuses one request (403) and serves it on the next try, so "outdated" gets one retry
    const retryable =
      (error.kind === 'network' && job.attempts < limit) ||
      (error.kind === 'outdated' && job.attempts < Math.min(1, limit))
    if (retryable) {
      const attempts = job.attempts + 1
      const delay = RETRY_DELAYS_MS[Math.min(attempts, RETRY_DELAYS_MS.length) - 1]
      this.store.update(job.id, {
        ...base,
        status: 'queued',
        attempts,
        retryAt: this.now() + delay,
        error
      })
      return
    }
    this.notifyDone(this.store.update(job.id, { ...base, status: 'failed', error }))
    this.deps.ended?.()
  }
}
