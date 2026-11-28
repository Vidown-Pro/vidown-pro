// Real yt-dlp against a local server that never answers: needs resources/bin (npm run fetch-bin), no internet.
import { createServer, type Server } from 'node:http'
import type { Socket } from 'node:net'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createEngine, type Engine } from '../../src/main/engine'

let server: Server
let url = ''
let dir = ''
let engine: Engine
const open = new Set<Socket>()

beforeAll(async () => {
  // accepts the connection and then says nothing, like a stalled site
  server = createServer(() => {})
  server.on('connection', (s) => {
    open.add(s)
    s.on('close', () => open.delete(s))
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  url = `http://127.0.0.1:${(server.address() as { port: number }).port}/video`
  dir = await mkdtemp(join(tmpdir(), 'ytd-prevcancel-'))
  engine = await createEngine({
    dataDir: join(dir, 'data'),
    bundledBinDir: resolve('resources/bin'),
    defaultDownloadDir: join(dir, 'Videos'),
    defaultFileDir: join(dir, 'Downloads'),
    isOnline: () => true,
    trash: async () => {},
    notify: () => {},
    log: () => {}
  })
})

afterAll(async () => {
  await engine?.shutdown()
  for (const s of open) s.destroy()
  server?.close()
  // the engine's start-up "yt-dlp --version" may still hold the exe for a moment
  if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 })
})

async function until(ok: () => boolean, ms: number): Promise<boolean> {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (ok()) return true
    await new Promise((r) => setTimeout(r, 50))
  }
  return ok()
}

describe('closing a preview', { timeout: 40_000 }, () => {
  it('stops the yt-dlp lookup instead of letting it read on', async () => {
    const lookup = engine.preview(url)
    // yt-dlp is now waiting on the stalled site
    expect(await until(() => open.size > 0, 15_000)).toBe(true)

    const started = Date.now()
    await engine.cancelPreview(url)
    const result = await lookup
    expect(result).toMatchObject({ ok: false, error: { message: 'Cancelled.' } })
    // left alone, yt-dlp would wait out its own long timeouts (20 s and more)
    expect(Date.now() - started).toBeLessThan(5_000)
    // and it let go of the connection: the process is gone
    expect(await until(() => open.size === 0, 5_000)).toBe(true)
  })

  it('cancelling a link nothing is looking up is harmless', async () => {
    await expect(engine.cancelPreview('http://127.0.0.1:1/none')).resolves.toBeUndefined()
  })
})
