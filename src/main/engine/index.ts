import { randomUUID } from 'node:crypto'
import { access, mkdir, readdir, rm, rmdir, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import type { Api } from '@shared/ipc'
import { ownsFile } from '@shared/jobs'
import { inWindow } from '@shared/schedule'
import { DEFAULT_OPTIONS } from '@shared/presets'
import type {
  AddFileRequest,
  AddResult,
  BrowserCookie,
  FileHeaders,
  FileProbe,
  Hold,
  Job,
  JobError,
  JobStatus,
  PowerAction,
  Preview,
  PreviewResult,
  Settings,
  StatusInfo,
  Stream,
  VideoPage
} from '@shared/types'
import { validateSettingsPatch } from '../validate'
import { hostOf, needsPlaylistChoice } from '@shared/url'
import { buildJobs, newPlaylistKeys, sanitizeFolderName } from './add-jobs'
import { buildAria2Args } from './aria2/args'
import { cookiesToNetscape } from './aria2/cookies'
import { markFromInternet, moveIntoPlace, safeFileName } from './aria2/files'
import { probeFile } from './aria2/probe'
import { ensureHiddenDir } from './hidden-dir'
import { fetchPreview, previewPageOrStream } from './preview'
import { checkMissingFiles, reconcile } from './recovery'
import { Scheduler } from './scheduler'
import { JobStore } from './store/job-store'
import { UsageStore } from './store/usage'
import { sidecarSubtitles } from './subtitles'
import { prepareTools, toolVersions, updateYtDlp } from './tools'
import { buildDownloadArgs, perDownloadRate } from './ytdlp/args'
import { isToolProcess, killTree, runYtDlp, type RunHandle } from './ytdlp/process'

export interface EngineDeps {
  dataDir: string
  bundledBinDir: string
  defaultDownloadDir: string
  defaultFileDir: string
  isOnline(): boolean
  /** moves a file to the Recycle Bin */
  trash(path: string): Promise<void>
  /** whether Windows says the connection is metered (asked only while that setting is on) */
  isMetered?(): Promise<boolean>
  /** every download has finished and the user asked for this to happen then */
  allDone?(action: Exclude<PowerAction, 'none'>): void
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
  | 'takeVideoLink'
  | 'onVideoLink'
  | 'openExtensionFolder'
  | 'addFile'
  | 'revealHistory'
> {
  activeCount(): number
  filePath(id: string): string | undefined
  hasJob(id: string): boolean
  hasGroup(id: string): boolean
  historyPath(id: string): string | undefined
  settings(): Settings
  /** the capture popup passes the browser's cookies along; the renderer never can */
  probeFile(url: string, headers?: FileHeaders): Promise<FileProbe>
  /** `known` = a probe the app made itself (the capture popup); the renderer's call looks it up by link */
  addFile(req: AddFileRequest, known?: KnownFile): Promise<AddResult>
  /** the browser sent this video page: its preview and downloads use what came with it (memory only) */
  rememberPage(url: string, page: VideoPage): void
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
  const writeCookies = async (file: string, cookies: BrowserCookie[]): Promise<void> => {
    await mkdir(cookiesDir, { recursive: true })
    await writeFile(file, cookiesToNetscape(cookies))
  }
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

  const usage = await UsageStore.load(deps.dataDir)
  const status: StatusInfo = {
    online: deps.isOnline(),
    tools: {},
    interruptedOnStartup: interrupted,
    whenDone: 'none',
    usage: usage.totals()
  }
  let metered = false
  /** why nothing may download right now, if so */
  const holdNow = (): Hold | undefined => {
    const s = store.settings()
    if (s.scheduleEnabled && !inWindow(new Date(), s.scheduleFrom, s.scheduleTo)) return 'schedule'
    if (s.pauseOnMetered && metered) return 'metered'
    return undefined
  }
  const askMetered = async (): Promise<void> => {
    metered = store.settings().pauseOnMetered && !!(await deps.isMetered?.())
  }
  await askMetered() // before the first download can start
  status.hold = holdNow()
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
          rateLimit: rateLimit(),
          web: job.web && {
            ...job.web,
            cookieFile: job.web.hasCookies ? cookieFile(job.id) : undefined
          }
        }),
        onLine
      )
    },
    isOnline: () => status.online,
    allowed: () => !holdNow(),
    downloaded: (bytes) => usage.add(bytes),
    ended: () => {
      const action = status.whenDone
      if (!action || action === 'none') return
      if (store.jobs().some((j) => j.status === 'queued' || ACTIVE.includes(j.status))) return
      status.whenDone = 'none' // once
      emitStatus()
      deps.allDone?.(action)
    },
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
          // (the same goes for a video stream the browser sent)
          job.file || job.web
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
  /** Publishes changes to the connection, the hold and the data used; acts on them. */
  const refresh = (): void => {
    const next = { online: deps.isOnline(), hold: holdNow(), usage: usage.totals() }
    const changed =
      next.online !== status.online ||
      next.hold !== status.hold ||
      next.usage.today !== status.usage?.today
    Object.assign(status, next)
    if (changed) emitStatus()
    if (next.hold) void scheduler.suspend()
    else scheduler.tick()
  }
  const onlineTimer = setInterval(refresh, 3000)
  const meteredTimer = setInterval(() => void askMetered(), 20_000)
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
  const pages = new Map<string, VideoPage>() // video pages the browser sent, by link
  const streamUsed = new Map<string, Stream>() // previews that came from a stream, not the page itself
  const downloadedAt = (key: string): number | undefined => store.downloadedAt(key)
  const removeJob = async (job: Job): Promise<void> => {
    if (ACTIVE.includes(job.status))
      throw new Error('Pause or cancel the download before removing it.')
    store.remove(job.id)
    // partial files only; a finished download is never deleted
    await dropJobFiles(job)
  }

  const dropEmptyGroups = (): void => {
    for (const g of store.groups())
      if (!store.jobs().some((j) => j.groupId === g.id)) store.removeGroup(g.id)
  }
  /** Cancels and removes these downloads. A file that can't be deleted keeps its row in the list. */
  const deleteJobs = async (ids: Set<string>): Promise<void> => {
    await scheduler.cancelAndWait([...ids])
    // a file another download in the list also points to is not this one's to delete
    const kept = new Set(
      store
        .jobs()
        .filter((j) => !ids.has(j.id))
        .map((j) => j.filePath?.toLowerCase())
    )
    let failed = 0
    const folders = new Map(store.groups().map((g) => [g.id, sanitizeFolderName(g.title)]))
    for (const job of store.jobs().filter((j) => ids.has(j.id))) {
      if (ownsFile(job) && !kept.has(job.filePath!.toLowerCase())) {
        try {
          const subtitles = await sidecarSubtitles(job)
          await deps.trash(job.filePath!)
          for (const s of subtitles) await deps.trash(s).catch(() => {})
        } catch (e) {
          const stillThere = await access(job.filePath!).then(
            () => true,
            () => false
          )
          if (stillThere) {
            failed++
            deps.log('warn', 'could not delete a file', { id: job.id, error: String(e) })
            continue
          }
        }
      }
      await removeJob(job)
      store.history.remove(new Set([job.id]))
      if (job.groupId && basename(job.outDir) === folders.get(job.groupId))
        await rmdir(job.outDir).catch(() => {}) // only goes if the playlist folder is now empty
    }
    dropEmptyGroups()
    if (failed)
      throw new Error(
        `Could not delete ${failed} file(s). They are still in the list: close any app using them and try again.`
      )
  }

  return {
    async getState() {
      return {
        jobs: store.jobs(),
        groups: store.groups(),
        settings: store.settings(),
        status: { ...status, usage: usage.totals() }
      }
    },

    async preview(url, choice) {
      const key = cacheKey(url, choice)
      const lookup = new AbortController()
      lookups.set(key, lookup)
      const look = async (target: string, headers?: FileHeaders): Promise<PreviewResult> => {
        // no job yet, so the cookies go in a file that lives only as long as the lookup
        const cookies = headers?.cookies?.length
          ? join(cookiesDir, `preview-${randomUUID()}.txt`)
          : undefined
        if (cookies) await writeCookies(cookies, headers!.cookies!)
        try {
          return await fetchPreview(tools, target, choice, lookup.signal, {
            referer: headers?.referer,
            origin: headers?.origin,
            userAgent: headers?.userAgent,
            cookieFile: cookies
          })
        } finally {
          if (cookies) await rm(cookies, { force: true })
        }
      }
      const { result: r, stream } = await previewPageOrStream(
        url,
        pages.get(url),
        look,
        () => lookup.signal.aborted
      ).finally(() => {
        if (lookups.get(key) === lookup) lookups.delete(key)
      })
      if (lookup.signal.aborted) return r // the preview was closed; nothing to log or remember
      if (stream) streamUsed.set(key, stream)
      else streamUsed.delete(key)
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
      const stream = streamUsed.get(cacheKey(req.url, req.choice))
      const headers = stream?.headers ?? pages.get(req.url)?.headers
      if (headers)
        for (const job of jobs) {
          if (stream) job.url = stream.url
          const { cookies, ...rest } = headers
          job.web = { ...rest, ...(cookies?.length && { hasCookies: true }) }
          if (cookies?.length) await writeCookies(cookieFile(job.id), cookies)
        }
      if (jobs.length) store.add(jobs, group)
      scheduler.release()
      return { added: jobs.length, duplicates }
    },

    rememberPage(url, page) {
      pages.delete(url)
      pages.set(url, page)
      if (pages.size > PREVIEW_CACHE) pages.delete(pages.keys().next().value!)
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
        await writeCookies(cookieFile(id), hit.headers!.cookies!)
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
      // a playlist that left the list is still known from the history
      const saved = store.history.playlist(id)
      const listed = store.groups().find((g) => g.id === id)
      const group = listed ?? saved?.group
      const groupJobs = store
        .jobs()
        .filter((j) => j.groupId === id)
        .sort((a, b) => a.queueOrder - b.queueOrder)
      const model = groupJobs[0] ?? saved
      if (!group || !model) throw new Error('This playlist has no videos left in the list.')
      const r = await fetchPreview(
        tools,
        group.url,
        needsPlaylistChoice(group.url) ? 'playlist' : undefined
      )
      if (!r.ok) throw new Error(r.error.message)
      if (r.preview.kind !== 'playlist')
        throw new Error('This link no longer points to a playlist.')
      const before = store.history.all().entries.map((e) => e.key)
      const selectedKeys = newPlaylistKeys(r.preview, groupJobs, store.jobs(), before)
      if (!selectedKeys.length) return { added: 0 }
      // same options and folder as the videos already queued from this playlist
      const { options, outDir } = model
      const { jobs } = buildJobs(
        r.preview,
        { url: group.url, selectedKeys, options },
        store.settings(),
        store.jobs(),
        Date.now(),
        randomUUID,
        { groupId: id, outDir }
      )
      if (jobs.length) store.add(jobs, listed ? undefined : group)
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

    async bulkAction(a, ids) {
      const only = ids && new Set(ids)
      const chosen = (): Job[] => store.jobs().filter((j) => !only || only.has(j.id))
      if (a === 'deleteSelected') {
        if (only) await deleteJobs(only) // never "everything" by default
        return
      }
      if (a === 'pauseAll') {
        await scheduler.pauseMany(
          chosen()
            .filter((j) => j.status === 'queued' || ACTIVE.includes(j.status))
            .map((j) => j.id)
        )
        return
      }
      if (a === 'clearCompleted') {
        // removeJob deletes partial files only: what was downloaded stays on disk
        for (const j of chosen()) if (j.status === 'completed') await removeJob(j)
        dropEmptyGroups()
        return
      }
      if (a === 'resumeInterrupted') return scheduler.resumeInterrupted()
      if (a === 'keepInterrupted') return scheduler.keepInterrupted()
      for (const j of chosen()) {
        if (a === 'resumeAll' && (j.status === 'paused' || j.status === 'interrupted'))
          scheduler.resume(j.id)
        else if (a === 'retryFailed' && j.status === 'failed') scheduler.retry(j.id)
      }
    },

    async updateSettings(patch) {
      const s = store.setSettings(validateSettingsPatch(patch))
      if (patch.pauseOnMetered !== undefined) await askMetered()
      refresh()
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

    async getHistory() {
      return store.history.all()
    },
    async removeHistory(ids) {
      if (ids) store.history.remove(new Set(ids))
      else store.history.clear()
    },
    async setWhenDone(action) {
      status.whenDone = action
      emitStatus()
    },
    historyPath: (id) => store.history.all().entries.find((e) => e.id === id)?.filePath,

    onJobs: (cb) => store.onChange(cb),
    onStatus: (cb) => {
      statusListeners.add(cb)
      return () => statusListeners.delete(cb)
    },
    activeCount: () => scheduler.activeCount(),
    filePath: (id) => store.get(id)?.filePath,
    hasJob: (id) => !!store.get(id),
    hasGroup: (id) => store.groups().some((g) => g.id === id) || !!store.history.playlist(id),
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
      clearInterval(meteredTimer)
      await scheduler.shutdown()
      await usage.flush()
    }
  }
}
