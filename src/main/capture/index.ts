import { randomUUID } from 'node:crypto'
import { createServer, type Server, type Socket } from 'node:net'
import { userInfo } from 'node:os'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import type { CaptureDecision, CaptureInfo, FileHeaders, FileProbe } from '@shared/types'
import { isHttpUrl } from '@shared/url'
import type { Engine } from '../engine'

/** One pipe per Windows user; host.js builds the same name. */
export const pipePath = (): string => `\\\\.\\pipe\\vidownpro-${userInfo().username.replace(/[^\w.-]/g, '_')}`

export interface DownloadRequest {
  id: string // the extension's id for this download, echoed back with the decision
  url: string
  headers: FileHeaders
}

const noBreaks = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max && !/[\r\n]/.test(v)

/** Pipe messages come from any local program, so they are checked like IPC. */
export function parseMessage(line: string): { type: 'ping' } | ({ type: 'download' } & DownloadRequest) | null {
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
  if (noBreaks(m.cookies, 16_384) && m.cookies) headers.cookie = m.cookies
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
    if (!msg) return deps.log('warn', 'capture: ignored a bad message')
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
    deps.log('info', 'capture: browser download', { url: req.url })
    deps.openPopup(id)
  }

  const server: Server = createServer((socket) => {
    socket.on('error', () => {}) // the browser closing mid-message isn't the app's problem
    createInterface({ input: socket }).on('line', (line) => onLine(line, socket))
  })
  server.on('error', (e) => deps.log('error', 'capture pipe failed', String(e)))
  server.listen(pipePath())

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
      return { url: p.req.url, probe: await p.probe, folder: deps.engine.settings().fileDownloadDir }
    },
    async decide(id, d) {
      const p = pending.get(id)
      if (!p) return
      if (d.action === 'download') {
        await p.probe // addFile needs the probe (with the browser's cookies) in the engine's cache
        await deps.engine.addFile({ url: p.req.url, name: d.name, outDir: d.outDir })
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
