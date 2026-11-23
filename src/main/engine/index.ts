import { randomUUID } from 'node:crypto'
import { access, mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { Api } from '@shared/ipc'
import { DEFAULT_OPTIONS } from '@shared/presets'
import type {
  AddFileRequest,
  AddResult,
  FileHeaders,
  FileProbe,
  Job,
  JobError,
  JobStatus,
  Preview,
  Settings,
  StatusInfo
} from '@shared/types'
import { validateSettingsPatch } from '../validate'
import { hostOf, needsPlaylistChoice } from '@shared/url'
import { buildJobs, newPlaylistKeys } from './add-jobs'
import { buildAria2Args } from './aria2/args'
import { cookiesToNetscape } from './aria2/cookies'
import { markFromInternet, moveIntoPlace, safeFileName } from './aria2/files'
import { probeFile } from './aria2/probe'
import { ensureHiddenDir } from './hidden-dir'
import { fetchPreview } from './preview'
import { checkMissingFiles, reconcile } from './recovery'
import { Scheduler } from './scheduler'
import { JobStore } from './store/job-store'
import { prepareTools, toolVersions, updateYtDlp } from './tools'
import { buildDownloadArgs, perDownloadRate } from './ytdlp/args'
import { isToolProcess, killTree, runYtDlp, type RunHandle } from './ytdlp/process'

export interface EngineDeps {
  dataDir: string
  bundledBinDir: string
  defaultDownloadDir: string
  defaultFileDir: string
  isOnline(): boolean
  /** subject = video or playlist title; the main process words it in the UI language. failed = a playlist's failed videos */
  notify(
    kind: 'completed' | 'failed' | 'playlistCompleted',
    subject: string,
    error?: JobError,
    failed?: number
  ): void
  log(level: 'info' | 'warn' | 'error', msg: string, data?: unknown): void
}
export interface Engine extends Omit<
  Api,
  | 'chooseFolder'
  | 'readClipboard'
  | 'windowAction'
  | 'onSettings'
  | 'captureInfo'
  | 'captureDecide'
  | 'browserStatus'
  | 'openExtensionFolder'
  | 'addFile'
> {
  activeCount(): number
  filePath(id: string): string | undefined
  hasJob(id: string): boolean
  hasGroup(id: string): boolean
  settings(): Settings
  /** the capture popup passes the browser's cookies along; the renderer never can */
  probeFile(url: string, headers?: FileHeaders): Promise<FileProbe>
  /** `known` = a probe the app made itself (the capture popup); the renderer's call looks it up by link */
  addFile(req: AddFileRequest, known?: KnownFile): Promise<AddResult>
  /** live counts for the tray tooltip */
  summary(): { active: number; queued: number; speed: number }
  shutdown(): Promise<void>
}

/** What the app learned about a link: its details, and the browser's cookies for it (memory only). */
export interface KnownFile {
  probe: FileProbe
  headers?: FileHeaders
}

const ACTIVE: JobStatus[] = ['starting', 'downloading', 'processing', 'pausing']
const PREVIEW_CACHE = 20
const PROBE_CACHE = 50

/** Bytes of partial download data in a job's temp folder (0 if it doesn't exist). */
async function dirBytes(dir: string): Promise<number> {
  try {
    const files = await readdir(dir, { withFileTypes: true })
    const sizes = await Promise.all(
      files.filter((f) => f.isFile()).map((f) => stat(join(dir, f.name)).then((s) => s.size))
    )
    return sizes.reduce((a, b) => a + b, 0)
  } catch {
    return 0
  }
}

export async function createEngine(deps: EngineDeps): Promise<Engine> {
  const store = await JobStore.load(deps.dataDir, deps.defaultDownloadDir, deps.defaultFileDir)
  // Recover from a crash / power loss before anything starts.
  const interrupted = await reconcile(store, { isToolProcess, killTree, dirBytes })
  if (interrupted) deps.log('info', 'recovered interrupted downloads', { count: interrupted })
  const tools = await prepareTools(deps.bundledBinDir, join(deps.dataDir, 'bin'))

  // The browser's login cookies for a file download live here, one file per job: in the app's own
  // data folder (not synced to the cloud, unlike the folder a user saves to), deleted with the job.
  const cookiesDir = join(deps.dataDir, 'cookies')
  const cookieFile = (id: string): string => join(cookiesDir, `${id}.txt`)
  /** A job's partial files, and its cookie file if it has one. */
  const dropJobFiles = async (job: Job): Promise<void> => {
    await Promise.all([
      rm(job.tempDir, { recursive: true, force: true }),
      rm(cookieFile(job.id), { force: true })
    ])
  }
  // a cookie file whose job is gone (e.g. a crash between writing it and saving the job) is not kept
  void readdir(cookiesDir)
    .then((names) =>
      Promise.all(
        names
          .filter((n) => !store.get(n.replace(/[.]txt$/, '')))
          .map((n) => rm(join(cookiesDir, n), { force: true }))
      )
    )
    .catch(() => {}) // no folder yet

  const status: StatusInfo = {
    online: deps.isOnline(),
    tools: {},
    interruptedOnStartup: interrupted
  }
  const statusListeners = new Set<(s: StatusInfo) => void>()
  const emitStatus = (): void => statusListeners.forEach((cb) => cb({ ...status }))
  void toolVersions(tools).then((v) => {
    status.tools = v
    emitStatus()
  })

  const groupTitle = (job: Job): string =>
    store.groups().find((g) => g.id === job.groupId)?.title ?? job.title
  const rateLimit = (): string | undefined =>
    perDownloadRate(store.settings().speedLimitKBps, store.settings().maxConcurrent)
  const aria2 = join(tools.binDir, 'aria2c.exe')
  /** aria2c downloads into the temp folder; the file is moved next to the others only once it's complete. */
  const startFile = (
    job: Job,
    onLine: (line: string, stream: 'out' | 'err') => void
  ): RunHandle => {
    const h = runYtDlp(
      aria2,
      buildAria2Args(job, {
        rateLimit: rateLimit(),
        parentPid: process.pid,
        cookieFile: job.file?.hasCookies ? cookieFile(job.id) : undefined
      }),
      onLine,
      true
    )
    const done = h.done.then(async (r) => {
      if (r.exitCode !== 0) return r
      try {
        const target = await moveIntoPlace(
          join(job.tempDir, job.file!.name),
          job.outDir,
          job.file!.name
        )
        // like a browser: Windows warns before running it, Office opens it in Protected View
        await markFromInternet(target, job.url, job.file!.referer)
        onLine(`@@FILE ${target}`, 'out')
        return r
      } catch (e) {
        return {
          exitCode: -1,
          stderrTail: [
            ...r.stderrTail,
            `errorCode=-1 Could not move the file into its folder: ${String(e)}`
          ]
        }
      }
    })
    return { ...h, done }
  }
  const scheduler = new Scheduler({
    store,
    start: (job, onLine) => {
      void ensureHiddenDir(dirname(job.tempDir))
      if (job.file) return startFile(job, onLine)
      return runYtDlp(
        tools.ytdlp,
        buildDownloadArgs(job.url, job.options, {
          tools,
          outDir: job.outDir,
          tempDir: job.tempDir,
          formatId: job.formatId,
          forceOverwrite: job.forceOverwrite,
          outputTemplate: job.outputTemplate,
          rateLimit: rateLimit()
        }),
        onLine
      )
    },
    isOnline: () => status.online,
    statFile: async (p) => {
      try {
        const s = await stat(p)
        return { size: s.size, mtimeMs: s.mtimeMs }
      } catch {
        return null
      }
    },
    removeJobFiles: dropJobFiles,
    notify: (kind, job) => {
      if (kind === 'failed')
        deps.log(
          'warn',
          'job failed',
          // a file link can carry a one-time key, and aria2's error text repeats the whole link: log only the site
          job.file
            ? {
                id: job.id,
                host: hostOf(job.url),
                error: job.error && { kind: job.error.kind, message: job.error.message }
              }
            : { id: job.id, url: job.url, error: job.error }
        )
      if (!store.settings().notifications) return
      if (kind !== 'playlistCompleted') return deps.notify(kind, job.title, job.error)
      deps.notify(
        kind,
        groupTitle(job),
        undefined,
        store.jobs().filter((j) => j.groupId === job.groupId && j.status === 'failed').length
      )
    }
  })

  const tickTimer = setInterval(() => scheduler.tick(), 1000)
  const onlineTimer = setInterval(() => {
    const online = deps.isOnline()
    if (online === status.online) return
    status.online = online
    emitStatus()
    scheduler.tick()
  }, 3000)
  // after a crash, wait for the user's answer to the banner before starting anything
  if (interrupted) scheduler.hold()
  scheduler.tick()
  void checkMissingFiles(store, (p) =>
    access(p).then(
      () => true,
      () => false
    )
  )

  // keyed by link + video/playlist choice: a slow playlist preview finishing late must not replace
  // the single-video preview the user is looking at
  const previews = new Map<string, Preview>()
  // lookups still running, so closing a preview can stop its yt-dlp instead of letting it read on
  const lookups = new Map<string, AbortController>()
  const cacheKey = (url: string, choice?: string): string => `${choice ?? ''} ${url}`
  const remember = (key: string, p: Preview): void => {
    previews.delete(key)
    previews.set(key, p)
    if (previews.size > PREVIEW_CACHE) previews.delete(previews.keys().next().value!)
  }
  const probes = new Map<string, KnownFile>()
  const downloadedAt = (key: string): number | undefined => store.findCompleted(key)?.finishedAt
  const removeJob = async (job: Job): Promise<void> => {
    if (ACTIVE.includes(job.status))
      throw new Error('Pause or cancel the download before removing it.')
    store.remove(job.id)
    // partial files only; a finished download is never deleted
    await dropJobFiles(job)
  }

  return {
    async getState() {
      return {
        jobs: store.jobs(),
        groups: store.groups(),
        settings: store.settings(),
        status: { ...status }
      }
    },

    async preview(url, choice) {
      const key = cacheKey(url, choice)
      const lookup = new AbortController()
      lookups.set(key, lookup)
      const r = await fetchPreview(tools, url, choice, lookup.signal).finally(() => {
        if (lookups.get(key) === lookup) lookups.delete(key)
      })
      if (lookup.signal.aborted) return r // the preview was closed; nothing to log or remember
      if (!r.ok) {
        deps.log('warn', 'preview failed', { url, error: r.error })
        return r
      }
      const p = r.preview
      const marked: Preview =
        p.kind === 'video'
          ? { ...p, downloadedAt: downloadedAt(p.key) }
          : { ...p, entries: p.entries.map((e) => ({ ...e, downloadedAt: downloadedAt(e.key) })) }
      remember(cacheKey(url, choice), marked)
      return { ok: true, preview: marked }
    },

    async cancelPreview(url, choice) {
      lookups.get(cacheKey(url, choice))?.abort()
    },

    async addJobs(req) {
      const preview = previews.get(cacheKey(req.url, req.choice))
      if (!preview) throw new Error('Preview expired — paste the link again.')
      const { jobs, group, duplicates } = buildJobs(
        preview,
        req,
        store.settings(),
        store.jobs(),
        Date.now(),
        randomUUID
      )
      if (jobs.length) store.add(jobs, group)
      scheduler.release()
      return { added: jobs.length, duplicates }
    },

    async probeFile(url, headers) {
      const probe = await probeFile(url, headers)
      if (probe.error)
        deps.log('warn', 'file probe failed', { host: hostOf(url), error: probe.error })
      probes.delete(url)
      probes.set(url, { probe, headers })
      if (probes.size > PROBE_CACHE) probes.delete(probes.keys().next().value!)
      return probe
    },

    async addFile(req, known) {
      const hit = known ?? probes.get(req.url)
      if (!hit) throw new Error('Link expired — add it again.')
      const s = store.settings()
      const name = safeFileName(req.name)
      const key = `file:${req.url.split('#')[0]}` // the query matters: dl.php?id=1 and ?id=2 are different files
      const id = randomUUID()
      const busy = store
        .jobs()
        .some((j) => j.key === key && j.status !== 'completed' && j.status !== 'cancelled')
      const job: Job = {
        id,
        key,
        url: req.url,
        title: name,
        options: s.lastOptions ?? DEFAULT_OPTIONS, // unused for files; keeps Job's shape
        outDir: req.outDir,
        // next to the target folder, so finishing is a rename on the same drive
        tempDir: join(req.outDir, '.yt-downloader-temp', id),
        status: 'queued',
        queueOrder: Math.max(0, ...store.jobs().map((j) => j.queueOrder)) + 1,
        attempts: 0,
        createdAt: Date.now(),
        file: {
          name,
          size: hit.probe.size,
          resumable: hit.probe.resumable,
          connections: s.fileConnections,
          ...(hit.headers?.referer && { referer: hit.headers.referer }),
          ...(hit.headers?.userAgent && { userAgent: hit.headers.userAgent }),
          ...(hit.headers?.cookies?.length && { hasCookies: true })
        }
      }
      if (job.file?.hasCookies) {
        // not into jobs.json, and not next to the download (that folder may sync to the cloud)
        await mkdir(cookiesDir, { recursive: true })
        await writeFile(cookieFile(id), cookiesToNetscape(hit.headers!.cookies!))
      }
      store.add([job])
      if (req.outDir !== s.fileDownloadDir) store.setSettings({ fileDownloadDir: req.outDir })
      probes.delete(req.url)
      scheduler.release()
      return { added: 1, duplicates: busy ? 1 : 0 }
    },

    async jobAction(id, a) {
      const job = store.get(id)
      if (!job) return
      if (a === 'pause') await scheduler.pause(id)
      else if (a === 'resume') scheduler.resume(id)
      else if (a === 'retry') scheduler.retry(id)
      else if (a === 'cancel') await scheduler.cancel(id)
      else if (a === 'replace') scheduler.replace(id)
      else if (a === 'moveTop') scheduler.move(id, 'top')
      else if (a === 'moveBottom') scheduler.move(id, 'bottom')
      else if (a === 'remove') await removeJob(job)
      // 'open' / 'showInFolder' need Electron's shell and are handled in ipc.ts
    },

    async checkPlaylist(id) {
      const group = store.groups().find((g) => g.id === id)
      const groupJobs = store
        .jobs()
        .filter((j) => j.groupId === id)
        .sort((a, b) => a.queueOrder - b.queueOrder)
      if (!group || !groupJobs.length)
        throw new Error('This playlist has no videos left in the list.')
      const r = await fetchPreview(
        tools,
        group.url,
        needsPlaylistChoice(group.url) ? 'playlist' : undefined
      )
      if (!r.ok) throw new Error(r.error.message)
      if (r.preview.kind !== 'playlist')
        throw new Error('This link no longer points to a playlist.')
      const selectedKeys = newPlaylistKeys(r.preview, groupJobs, store.jobs())
      if (!selectedKeys.length) return { added: 0 }
      // same options and folder as the videos already queued from this playlist
      const { options, outDir } = groupJobs[0]
      const { jobs } = buildJobs(
        r.preview,
        { url: group.url, selectedKeys, options },
        store.settings(),
        store.jobs(),
        Date.now(),
        randomUUID,
        { groupId: id, outDir }
      )
      if (jobs.length) store.add(jobs)
      scheduler.release()
      return { added: jobs.length }
    },

    async groupAction(id, a) {
      const jobs = store.jobs().filter((j) => j.groupId === id)
      if (a === 'pause') await scheduler.pauseMany(jobs.map((j) => j.id))
      else if (a === 'cancel') await scheduler.cancelMany(jobs.map((j) => j.id))
      else
        for (const j of jobs) {
          if (a === 'resume') scheduler.resume(j.id)
          else if (a === 'retry' && j.status === 'failed') scheduler.retry(j.id)
          else if (a === 'remove' && !ACTIVE.includes(j.status)) await removeJob(j)
        }
      if (a === 'remove' && !store.jobs().some((j) => j.groupId === id)) store.removeGroup(id)
    },

    async bulkAction(a) {
      if (a === 'pauseAll') {
        await scheduler.pauseMany(
          store
            .jobs()
            .filter((j) => j.status === 'queued' || ACTIVE.includes(j.status))
            .map((j) => j.id)
        )
        return
      }
      if (a === 'resumeInterrupted') return scheduler.resumeInterrupted()
      if (a === 'keepInterrupted') return scheduler.keepInterrupted()
      for (const j of store.jobs()) {
        if (a === 'resumeAll' && (j.status === 'paused' || j.status === 'interrupted'))
          scheduler.resume(j.id)
        else if (a === 'retryFailed' && j.status === 'failed') scheduler.retry(j.id)
      }
    },

    async updateSettings(patch) {
      const s = store.setSettings(validateSettingsPatch(patch))
      scheduler.tick()
      return s
    },

    async updateYtDlp() {
      const r = await updateYtDlp(tools)
      deps.log(r.ok ? 'info' : 'warn', 'yt-dlp update', r)
      if (r.ok) {
        status.tools = { ...status.tools, ytdlp: r.version }
        emitStatus()
      }
      return r
    },

    onJobs: (cb) => store.onChange(cb),
    onStatus: (cb) => {
      statusListeners.add(cb)
      return () => statusListeners.delete(cb)
    },
    activeCount: () => scheduler.activeCount(),
    filePath: (id) => store.get(id)?.filePath,
    hasJob: (id) => !!store.get(id),
    hasGroup: (id) => store.groups().some((g) => g.id === id),
    settings: () => store.settings(),
    summary: () => {
      const jobs = store.jobs()
      const active = jobs.filter((j) => ACTIVE.includes(j.status))
      return {
        active: active.length,
        queued: jobs.filter((j) => j.status === 'queued').length,
        speed: active.reduce((n, j) => n + (j.progress?.speed ?? 0), 0)
      }
    },
    async shutdown() {
      clearInterval(tickTimer)
      clearInterval(onlineTimer)
      await scheduler.shutdown()
    }
  }
}
