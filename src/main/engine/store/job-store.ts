import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { BUILT_IN_PRESETS, defaultSettings } from '@shared/presets'
import type { Group, Job, JobsPatch, Settings } from '@shared/types'
import { isFolder } from '../../validate'
import { HistoryStore } from './history'
import { readJson, writeJsonAtomic } from './json-file'

interface JobsFile {
  jobs: Job[]
  groups: Group[]
}

const EMIT_MS = 250
const PROGRESS_SAVE_MS = 2000

/** In-memory jobs/groups/settings, persisted to JSON; change events are batched for IPC. */
export class JobStore {
  private jobMap = new Map<string, Job>()
  private groupMap = new Map<string, Group>()
  private changed = new Set<string>()
  private removed = new Set<string>()
  private groupsChanged = false
  private listeners = new Set<(p: JobsPatch) => void>()
  private emitTimer?: ReturnType<typeof setTimeout>
  private saveTimer?: ReturnType<typeof setTimeout>
  private saveQueued?: ReturnType<typeof setImmediate>
  private settingsWrite: Promise<void> = Promise.resolve()

  private constructor(
    private dir: string,
    private s: Settings,
    readonly history: HistoryStore
  ) {}

  static async load(
    dataDir: string,
    defaultDownloadDir: string,
    defaultFileDir = defaultDownloadDir
  ): Promise<JobStore> {
    await mkdir(dataDir, { recursive: true })
    const data = await readJson<JobsFile>(join(dataDir, 'jobs.json'), { jobs: [], groups: [] })
    const saved = await readJson<Partial<Settings>>(join(dataDir, 'settings.json'), {})
    // a folder that isn't an absolute path (a damaged or hand-edited file) goes back to the default,
    // instead of saving downloads relative to wherever the program happens to run
    for (const k of ['downloadDir', 'fileDownloadDir'] as const)
      if (saved[k] !== undefined && !isFolder(saved[k])) delete saved[k]
    const custom = (saved.presets ?? []).filter((p) => !p.builtIn)
    const store = new JobStore(
      dataDir,
      {
        ...defaultSettings(defaultDownloadDir, defaultFileDir),
        ...saved,
        presets: [...BUILT_IN_PRESETS, ...custom]
      },
      await HistoryStore.load(dataDir)
    )
    for (const j of data.jobs ?? []) store.jobMap.set(j.id, j)
    for (const g of data.groups ?? []) store.groupMap.set(g.id, g)
    // downloads finished before there was a history
    if (store.history.fresh) store.remember(store.jobs().filter((j) => j.status === 'completed'))
    return store
  }

  jobs(): Job[] {
    return [...this.jobMap.values()]
  }
  groups(): Group[] {
    return [...this.groupMap.values()]
  }
  settings(): Settings {
    return this.s
  }
  get(id: string): Job | undefined {
    return this.jobMap.get(id)
  }

  add(jobs: Job[], group?: Group): void {
    if (group) {
      this.groupMap.set(group.id, group)
      this.groupsChanged = true
    }
    for (const j of jobs) {
      this.jobMap.set(j.id, j)
      this.changed.add(j.id)
    }
    this.remember(jobs.filter((j) => j.status === 'completed'))
    this.saveNow()
    this.scheduleEmit()
  }

  update(id: string, patch: Partial<Job>, save: 'now' | 'throttled' = 'now'): Job {
    const j = this.jobMap.get(id)
    if (!j) throw new Error(`Unknown job ${id}`)
    const next = { ...j, ...patch }
    this.jobMap.set(id, next)
    if (next.status === 'completed' && j.status !== 'completed') this.remember([next])
    this.changed.add(id)
    if (save === 'now') this.saveNow()
    else this.saveSoon()
    this.scheduleEmit()
    return next
  }

  remove(id: string): void {
    if (!this.jobMap.delete(id)) return
    this.changed.delete(id)
    this.removed.add(id)
    this.saveNow()
    this.scheduleEmit()
  }

  removeGroup(id: string): void {
    if (!this.groupMap.delete(id)) return
    this.groupsChanged = true
    this.saveNow()
    this.scheduleEmit()
  }

  setSettings(patch: Partial<Settings>): Settings {
    this.s = { ...this.s, ...patch }
    this.settingsWrite = writeJsonAtomic(join(this.dir, 'settings.json'), this.s).catch((e) =>
      console.error('settings.json write failed', e)
    )
    return this.s
  }

  /** When this video was last downloaded, even if it has since left the list. */
  downloadedAt(key: string): number | undefined {
    let best: number | undefined
    for (const e of this.history.all().entries)
      if (e.key === key && (best === undefined || e.finishedAt > best)) best = e.finishedAt
    return best
  }

  private remember(jobs: Job[]): void {
    this.history.record(jobs, (id) => this.groupMap.get(id))
  }

  onChange(cb: (p: JobsPatch) => void): () => void {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  async flush(): Promise<void> {
    if (this.emitTimer) this.emit()
    clearTimeout(this.saveTimer)
    this.saveTimer = undefined
    clearImmediate(this.saveQueued)
    await Promise.all([this.writeJobs(), this.settingsWrite, this.history.flush()])
  }

  /** Coalesces every change made in the same tick (e.g. "Pause all" on 1,000 jobs) into one write. */
  private saveNow(): void {
    clearTimeout(this.saveTimer)
    this.saveTimer = undefined
    this.saveQueued ??= setImmediate(() => void this.writeJobs())
  }

  private writeJobs(): Promise<void> {
    this.saveQueued = undefined
    return writeJsonAtomic(join(this.dir, 'jobs.json'), {
      jobs: this.jobs(),
      groups: this.groups()
    }).catch((e) => console.error('jobs.json write failed', e))
  }

  private saveSoon(): void {
    this.saveTimer ??= setTimeout(() => this.saveNow(), PROGRESS_SAVE_MS)
  }

  private scheduleEmit(): void {
    this.emitTimer ??= setTimeout(() => this.emit(), EMIT_MS)
  }

  private emit(): void {
    clearTimeout(this.emitTimer)
    this.emitTimer = undefined
    const patch: JobsPatch = {
      upsert: [...this.changed].map((id) => this.jobMap.get(id)).filter((j): j is Job => !!j),
      remove: [...this.removed],
      ...(this.groupsChanged && { groups: this.groups() })
    }
    this.changed.clear()
    this.removed.clear()
    this.groupsChanged = false
    if (patch.upsert.length || patch.remove.length || patch.groups)
      for (const cb of this.listeners) cb(patch)
  }
}
