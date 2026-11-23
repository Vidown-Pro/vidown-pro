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
  FileHeaders,
  FileProbe
} from '@shared/types'
import { hostOf, isHttpUrl } from '@shared/url'
import type { Engine } from '../engine'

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

/** Pipe messages come from any local program, so they are checked like IPC. */
export function parseMessage(
  line: string
): { type: 'ping' } | ({ type: 'download' } & DownloadRequest) | null {
  let m: Record<string, unknown>
  try {
    m = JSON.parse(line)
  } catch {
    return null
  }
  if (!m || typeof m !== 'object') return null
  if (m.type === 'ping') return { type: 'ping' }
  if (m.type !== 'download' || !noBreaks(m.id, 64) || !isHttpUrl(m.url)) return null
  const headers: FileHeaders = {}
  const cookies = parseCookies(m.cookies)
  if (cookies.length) headers.cookies = cookies
  if (isHttpUrl(m.referrer)) headers.referer = m.referrer
  if (noBreaks(m.userAgent, 512) && m.userAgent) headers.userAgent = m.userAgent
  return { type: 'download', id: m.id, url: m.url, headers }
}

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
  log(level: 'info' | 'warn' | 'error', msg: string, data?: unknown): void
}

export async function startCapture(deps: CaptureDeps): Promise<Capture> {
  const pending = new Map<string, Pending>()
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
      return
    }
    markSeen()
    const capturing = deps.engine.settings().captureBrowserDownloads
    if (msg.type === 'ping') return send({ type: 'pong', capture: capturing })
    // switched off in Settings: the browser keeps its own download
    if (!capturing) return send({ type: 'decision', id: msg.id, action: 'browser' })
    const id = randomUUID()
    const req = { id: msg.id, url: msg.url, headers: msg.headers }
    pending.set(id, {
      req,
      probe: deps.engine.probeFile(req.url, req.headers),
      reply: (action) => send({ type: 'decision', id: msg.id, action })
    })
    deps.log('info', 'capture: browser download', { host: hostOf(req.url) })
    deps.openPopup(id)
  }

  const server: Server = createServer((socket) => {
    socket.on('error', () => {}) // the browser closing mid-message isn't the app's problem
    createInterface({ input: socket }).on('line', (line) => onLine(line, socket))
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
      return {
        url: p.req.url,
        probe: await p.probe,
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
    seenAt: () => seen,
    stop() {
      for (const id of [...pending.keys()]) finish(id, 'browser')
      server.close()
    }
  }
}
