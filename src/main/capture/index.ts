import { randomUUID } from 'node:crypto'
import { createServer, type Server, type Socket } from 'node:net'
import { userInfo } from 'node:os'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import type {
  BrowserCookie,
  CaptureDecision,
  CaptureInfo,
  DownloadOptions,
  FileHeaders,
  FileProbe,
  Settings,
  Stream,
  VideoPage
} from '@shared/types'
import { DEFAULT_OPTIONS } from '@shared/presets'
import { hostOf, isHttpUrl, isYouTubeHost, needsPlaylistChoice, withExtension } from '@shared/url'
import type { Engine } from '../engine'
import { safeFileName } from '../engine/aria2/files'

/**
 * One pipe per Windows user; host.js builds the same name. VIDOWN_PIPE_SUFFIX is for test runs: they use
 * their own pipe, so they never meet (or take over from) the app that is really installed.
 */
export const pipePath = (): string =>
  `\\\\.\\pipe\\vidownpro-${userInfo().username.replace(/[^\w.-]/g, '_')}${process.env.VIDOWN_PIPE_SUFFIX ?? ''}`

export interface DownloadRequest {
  id: string // the extension's id for this download, echoed back with the decision
  url: string
  headers: FileHeaders
  /** the name the browser was going to save it as */
  filename?: string
}

const noBreaks = (v: unknown, max: number): v is string =>
  typeof v === 'string' && v.length <= max && !/[\r\n]/.test(v)

const noTabs = (v: unknown, max: number): v is string => noBreaks(v, max) && !v.includes('\t')

/** The valid cookies of a message; a broken one is skipped rather than failing the whole download. */
function parseCookies(v: unknown): BrowserCookie[] {
  if (!Array.isArray(v)) return []
  const out: BrowserCookie[] = []
  for (const c of v.slice(0, 300)) {
    const x = (c ?? {}) as Record<string, unknown>
    if (
      !noTabs(x.name, 256) ||
      !x.name ||
      !noTabs(x.value, 4096) ||
      !noTabs(x.domain, 256) ||
      !x.domain
    )
      continue
    if (!noTabs(x.path, 1024) || !x.path.startsWith('/')) continue
    const expires =
      typeof x.expires === 'number' && Number.isFinite(x.expires)
        ? Math.floor(x.expires)
        : undefined
    out.push({
      name: x.name,
      value: x.value,
      domain: x.domain,
      path: x.path,
      secure: x.secure === true,
      hostOnly: x.hostOnly === true,
      ...(expires !== undefined && { expires })
    })
  }
  return out
}

function parseHeaders(m: Record<string, unknown>): FileHeaders {
  const headers: FileHeaders = {}
  const cookies = parseCookies(m.cookies)
  if (cookies.length) headers.cookies = cookies
  if (isHttpUrl(m.referrer)) headers.referer = m.referrer
  if (noBreaks(m.userAgent, 512) && m.userAgent) headers.userAgent = m.userAgent
  return headers
}

/** Video streams, each asked for the way the player did it: from the player's site. */
function parseStreams(v: unknown, pageUrl: string, userAgent: unknown): Stream[] {
  if (!Array.isArray(v)) return []
  return v.slice(0, 5).flatMap((s) => {
    const x = (s ?? {}) as Record<string, unknown>
    if (!isHttpUrl(x.url)) return []
    const headers = parseHeaders({ cookies: x.cookies, userAgent })
    const from = isHttpUrl(x.origin) ? new URL(x.origin).origin : undefined
    const cross = !!from && from !== new URL(x.url).origin
    // like a browser: another site learns only where the player is, the same site the whole page
    headers.referer = cross ? `${from}/` : pageUrl
    if (cross) headers.origin = from
    return [{ url: x.url, headers }]
  })
}

/** Never YouTube logins: yt-dlp using an account's cookies can get the account restricted. */
function safeHeaders(url: string, m: Record<string, unknown>): FileHeaders {
  const headers = parseHeaders(m)
  if (!isYouTubeHost(url)) return headers
  return { ...(headers.referer && { referer: headers.referer }) }
}

/** what the quality menu on the player button can ask for: a height limit, the best, or MP3 */
export type Quality = number | 'best' | 'mp3'

export type Message =
  | { type: 'ping' }
  /** the player button: 'qualities' lists the choices in the page, 'video' opens the app instead */
  | { type: 'video'; url: string; page: VideoPage }
  | { type: 'qualities'; url: string; page: VideoPage }
  /** a choice from that list */
  | { type: 'queue'; url: string; quality: Quality }
  /** right-click on a link, picture or video */
  | ({ type: 'link' } & DownloadRequest)
  | ({ type: 'download' } & DownloadRequest)

/** Pipe messages come from any local program, so they are checked like IPC. */
export function parseMessage(line: string): Message | null {
  let m: Record<string, unknown>
  try {
    m = JSON.parse(line)
  } catch {
    return null
  }
  if (!m || typeof m !== 'object') return null
  if (m.type === 'ping') return { type: 'ping' }
  if (m.type === 'video' || m.type === 'qualities') {
    if (!isHttpUrl(m.url)) return null
    const title = noBreaks(m.title, 300) && m.title ? m.title : undefined
    return {
      type: m.type as 'video', // or 'qualities': the same shape
      url: m.url,
      page: {
        headers: safeHeaders(m.url, m),
        ...(title && { title }),
        // yt-dlp reads YouTube from the page address; its streams are useless on their own
        streams: isYouTubeHost(m.url) ? [] : parseStreams(m.streams, m.url, m.userAgent)
      }
    }
  }
  if (m.type === 'queue') {
    const q = m.quality
    const height = Number.isInteger(q) && (q as number) > 0 && (q as number) <= 10_000
    if (!isHttpUrl(m.url) || !(height || q === 'best' || q === 'mp3')) return null
    return { type: 'queue', url: m.url, quality: q as Quality }
  }
  const type = m.type
  if ((type !== 'download' && type !== 'link') || !noBreaks(m.id, 64) || !isHttpUrl(m.url))
    return null
  const headers = type === 'link' ? safeHeaders(m.url, m) : parseHeaders(m)
  // the name only: any folder in it is dropped (the user picks the folder)
  const filename = noBreaks(m.filename, 1024) ? m.filename.split(/[\\/]/).pop() : undefined
  return { type, id: m.id, url: m.url, headers, ...(filename && { filename }) }
}

/** The default preset, adjusted to the quality picked in the browser. */
export function quickOptions(s: Settings, quality: Quality): DownloadOptions {
  const base = s.presets.find((p) => p.id === s.defaultPresetId)?.options ?? DEFAULT_OPTIONS
  if (quality === 'mp3') return { ...base, mode: 'audio', audioFormat: 'mp3', mp3Kbps: 192 }
  return { ...base, mode: 'video', maxHeight: quality === 'best' ? null : quality }
}

/** A watch link inside a playlist means "this video" when picked on its player. */
const choiceFor = (url: string): 'video' | undefined =>
  isYouTubeHost(url) && needsPlaylistChoice(url) ? 'video' : undefined

interface Pending {
  req: DownloadRequest
  probe: Promise<FileProbe>
  reply: (action: 'download' | 'browser' | 'cancel') => void
}

export interface Capture {
  info(id: string): Promise<CaptureInfo | null>
  decide(id: string, d: CaptureDecision): Promise<void>
  /** the popup closed without a choice: cancel */
  closed(id: string): void
  /** the link from the player button that the main window hasn't shown yet (once) */
  takeVideo(): string | null
  /** when the extension last talked to the app (survives restarts) */
  seenAt(): number | undefined
  stop(): void
}

export interface CaptureDeps {
  engine: Engine
  dataDir: string
  /** the pipe's name; tests use their own so they never meet a running app */
  pipe?: string
  openPopup(id: string): void
  closePopup(id: string): void
  /** bring up the main window; it collects the link with takeVideo() */
  showVideo(): void
  log(level: 'info' | 'warn' | 'error', msg: string, data?: unknown): void
}

export async function startCapture(deps: CaptureDeps): Promise<Capture> {
  const pending = new Map<string, Pending>()
  let video: string | null = null
  const seenFile = join(deps.dataDir, 'browser.json')
  let seen: number | undefined = await readFile(seenFile, 'utf8').then(
    (s) => (JSON.parse(s) as { seenAt?: number }).seenAt,
    () => undefined
  )
  const markSeen = (): void => {
    seen = Date.now()
    void writeFile(seenFile, JSON.stringify({ seenAt: seen })).catch(() => {})
  }

  const onLine = (line: string, socket: Socket): void => {
    const send = (obj: object): void => {
      if (!socket.destroyed) socket.write(JSON.stringify(obj) + '\n')
    }
    const msg = parseMessage(line)
    if (!msg) {
      deps.log('warn', 'capture: ignored a bad message')
      // never leave the browser's download paused: if we can tell which one it was, hand it back
      const id = (() => {
        try {
          return (JSON.parse(line) as { id?: unknown }).id
        } catch {
          return undefined
        }
      })()
      if (noBreaks(id, 64)) send({ type: 'decision', id, action: 'browser' })
      else send({ type: 'error' })
      return
    }
    markSeen()
    // the player button and the right-click menu are explicit: wanted even with catching switched off
    if (msg.type === 'video') {
      showPage(msg.url, msg.page)
      return send({ type: 'video-ack' })
    }
    if (msg.type === 'qualities') return void listQualities(msg.url, msg.page, send)
    if (msg.type === 'queue') return void queue(msg.url, msg.quality, send)
    if (msg.type === 'link') return void openLink(msg, send)
    const capturing = deps.engine.settings().captureBrowserDownloads
    if (msg.type === 'ping') return send({ type: 'pong', capture: capturing })
    // switched off in Settings: the browser keeps its own download
    if (!capturing) return send({ type: 'decision', id: msg.id, action: 'browser' })
    popup(msg, deps.engine.probeFile(msg.url, msg.headers), send)
  }

  type Send = (obj: object) => void

  const showPage = (url: string, page: VideoPage): void => {
    deps.engine.rememberPage(url, page)
    video = url
    deps.log('info', 'capture: video from the browser', { host: hostOf(url) })
    deps.showVideo()
  }

  const popup = (req: DownloadRequest, probe: Promise<FileProbe>, send: Send): void => {
    const id = randomUUID()
    pending.set(id, {
      req,
      probe,
      reply: (action) => send({ type: 'decision', id: req.id, action })
    })
    deps.log('info', 'capture: browser download', { host: hostOf(req.url) })
    deps.openPopup(id)
  }

  const listQualities = async (url: string, page: VideoPage, send: Send): Promise<void> => {
    deps.engine.rememberPage(url, page)
    const r = await deps.engine.preview(url, choiceFor(url)).catch(() => null)
    // a playlist, or nothing readable: the extension opens the app instead
    if (!r?.ok || r.preview.kind !== 'video') return send({ type: 'qualities', ok: false })
    send({ type: 'qualities', ok: true, heights: r.preview.heights })
  }

  const queue = async (url: string, quality: Quality, send: Send): Promise<void> => {
    try {
      const options = quickOptions(deps.engine.settings(), quality)
      const r = await deps.engine.addJobs({ url, choice: choiceFor(url), options })
      send({ type: 'queued', ok: true, ...r })
    } catch (e) {
      deps.log('warn', 'capture: could not queue a video', { host: hostOf(url), error: String(e) })
      send({ type: 'queued', ok: false })
    }
  }

  /** A file gets the same popup as a browser download; a web page or video page opens the preview. */
  const openLink = async (req: DownloadRequest, send: Send): Promise<void> => {
    const probe = isYouTubeHost(req.url) ? null : deps.engine.probeFile(req.url, req.headers)
    if (probe && !(await probe).isPage) return popup(req, probe, send)
    showPage(req.url, { headers: req.headers, streams: [] })
    send({ type: 'video-ack' })
  }

  const server: Server = createServer((socket) => {
    socket.on('error', () => {}) // the browser closing mid-message isn't the app's problem
    createInterface({ input: socket })
      .on('line', (line) => onLine(line, socket))
      .on('error', () => {}) // readline repeats the socket's errors, and an unheard one ends the app
  })
  server.on('error', (e) => deps.log('error', 'capture pipe failed', String(e)))
  server.listen(deps.pipe ?? pipePath())

  const finish = (id: string, action: 'download' | 'browser' | 'cancel'): void => {
    const p = pending.get(id)
    if (!p) return
    pending.delete(id)
    p.reply(action)
  }

  return {
    async info(id) {
      const p = pending.get(id)
      if (!p) return null
      const probe = await p.probe
      // the browser's name wins over the app's guess: it knows the page's download="…" name
      const name = p.req.filename
        ? withExtension(safeFileName(p.req.filename), probe.mime)
        : probe.name
      return {
        url: p.req.url,
        probe: { ...probe, name },
        folder: deps.engine.settings().fileDownloadDir
      }
    },
    async decide(id, d) {
      const p = pending.get(id)
      if (!p) return
      if (d.action === 'download') {
        // the probe and the browser's cookies go straight in: no lookup in a cache that other links can push out
        const probe = await p.probe
        await deps.engine.addFile(
          { url: p.req.url, name: d.name, outDir: d.outDir },
          { probe, headers: p.req.headers }
        )
      }
      finish(id, d.action)
      deps.closePopup(id)
    },
    closed: (id) => finish(id, 'cancel'),
    takeVideo() {
      const url = video
      video = null
      return url
    },
    seenAt: () => seen,
    stop() {
      for (const id of [...pending.keys()]) finish(id, 'browser')
      server.close()
    }
  }
}
