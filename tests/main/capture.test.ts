import { mkdtemp, rm } from 'node:fs/promises'
import { connect, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseMessage, startCapture, type Capture } from '../../src/main/capture'
import { EXTENSION_ID, hostBat, hostManifest } from '../../src/main/capture/register'
import type { Engine } from '../../src/main/engine'
import type { FileHeaders, FileProbe, VideoPage } from '../../src/shared/types'

const cookie = {
  name: 'login',
  value: 'secret42',
  domain: '127.0.0.1',
  path: '/',
  secure: false,
  hostOnly: true,
  expires: 1900000000.9
}

describe('parseMessage', () => {
  it('accepts a ping and a download with the browser headers', () => {
    expect(parseMessage('{"type":"ping"}')).toEqual({ type: 'ping' })
    const m = parseMessage(
      JSON.stringify({
        type: 'download',
        id: '12',
        url: 'https://x.com/a.zip',
        cookies: [cookie],
        referrer: 'https://x.com/',
        userAgent: 'UA'
      })
    )
    expect(m).toEqual({
      type: 'download',
      id: '12',
      url: 'https://x.com/a.zip',
      headers: {
        cookies: [{ ...cookie, expires: 1900000000 }],
        referer: 'https://x.com/',
        userAgent: 'UA'
      }
    })
  })

  it('drops headers that could inject other headers, and bad referrers', () => {
    const m = parseMessage(
      JSON.stringify({
        type: 'download',
        id: '1',
        url: 'https://x.com/a',
        userAgent: 'U\nA',
        referrer: 'javascript:1'
      })
    )
    expect(m).toEqual({ type: 'download', id: '1', url: 'https://x.com/a', headers: {} })
  })

  it('skips broken cookies but keeps the good ones', () => {
    const bad = [
      { ...cookie, name: '' },
      { ...cookie, value: 'a\nb' },
      { ...cookie, domain: 'x\ty' },
      { ...cookie, path: 'no-slash' },
      'not an object',
      null
    ]
    const m = parseMessage(
      JSON.stringify({
        type: 'download',
        id: '1',
        url: 'https://x.com/a',
        cookies: [...bad, cookie]
      })
    )
    expect(m).toMatchObject({ headers: { cookies: [{ name: 'login' }] } })
    expect((m as { headers: FileHeaders }).headers.cookies).toHaveLength(1)
    // an old extension sending a plain string is simply "no cookies"
    expect(
      parseMessage('{"type":"download","id":"1","url":"https://x.com/a","cookies":"a=1"}')
    ).toMatchObject({ headers: {} })
  })

  it('accepts a video page with the browser headers', () => {
    const video = (url: string): string =>
      JSON.stringify({
        type: 'video',
        url,
        cookies: [cookie],
        referrer: 'https://blog.com/',
        userAgent: 'UA'
      })
    expect(parseMessage(video('https://x.com/watch/1'))).toEqual({
      type: 'video',
      url: 'https://x.com/watch/1',
      page: {
        headers: {
          cookies: [{ ...cookie, expires: 1900000000 }],
          referer: 'https://blog.com/',
          userAgent: 'UA'
        },
        streams: []
      }
    })
    expect(parseMessage('{"type":"video","url":"file:///C:/x"}')).toBeNull()
  })

  it("asks for each stream the way the player's site would, and drops unusable ones", () => {
    const m = parseMessage(
      JSON.stringify({
        type: 'video',
        url: 'https://x.com/watch/1',
        title: 'A clip',
        userAgent: 'UA',
        streams: [
          { url: 'https://cdn.net/a.m3u8', origin: 'https://player.com', cookies: [cookie] },
          { url: 'https://x.com/b.mp4', origin: 'https://x.com' },
          { url: 'blob:https://x.com/1' },
          null,
          { url: 'https://cdn.net/c.mpd', origin: 'null' }
        ]
      })
    )
    expect(m).toMatchObject({ page: { title: 'A clip' } })
    expect((m as { page: VideoPage }).page.streams).toEqual([
      {
        url: 'https://cdn.net/a.m3u8',
        headers: {
          cookies: [{ ...cookie, expires: 1900000000 }],
          referer: 'https://player.com/',
          origin: 'https://player.com',
          userAgent: 'UA'
        }
      },
      {
        url: 'https://x.com/b.mp4',
        headers: { referer: 'https://x.com/watch/1', userAgent: 'UA' }
      },
      {
        url: 'https://cdn.net/c.mpd',
        headers: { referer: 'https://x.com/watch/1', userAgent: 'UA' }
      }
    ])
  })

  it("never passes a YouTube login on, whatever form the site's address takes", () => {
    for (const url of [
      'https://www.youtube.com/watch?v=a',
      'https://youtube.com/shorts/a',
      'https://gaming.youtube.com/watch?v=a',
      'https://youtu.be/a',
      'https://www.youtube-nocookie.com/embed/a'
    ])
      expect(
        parseMessage(
          JSON.stringify({
            type: 'video',
            url,
            cookies: [cookie],
            referrer: 'https://blog.com/',
            userAgent: 'UA'
          })
        )
      ).toEqual({
        type: 'video',
        url,
        page: { headers: { referer: 'https://blog.com/' }, streams: [] }
      })
    // a look-alike address is not YouTube
    expect(
      parseMessage(
        JSON.stringify({ type: 'video', url: 'https://notyoutube.com/a', cookies: [cookie] })
      )
    ).toMatchObject({ page: { headers: { cookies: [{ name: 'login' }] } } })
  })

  it('rejects anything else', () => {
    expect(parseMessage('not json')).toBeNull()
    expect(parseMessage('null')).toBeNull()
    expect(parseMessage('{"type":"download","id":"1","url":"file:///C:/x"}')).toBeNull()
    expect(parseMessage('{"type":"download","url":"https://x.com/a"}')).toBeNull()
    expect(parseMessage('{"type":"exec"}')).toBeNull()
  })
})

describe('native host files', () => {
  it('runs the app exe as Node on host.js, passing the browser arguments on', () => {
    const bat = hostBat('C:\\Program Files\\VIDown Pro\\VIDown Pro.exe')
    expect(bat).toContain('set ELECTRON_RUN_AS_NODE=1')
    expect(bat).toContain('"C:\\Program Files\\VIDown Pro\\VIDown Pro.exe" "%~dp0host.js" %*')
  })

  it('only lets our extension connect', () => {
    expect(hostManifest('C:\\d\\vidown-host.bat')).toEqual({
      name: 'com.vidownpro.app',
      description: expect.any(String),
      path: 'C:\\d\\vidown-host.bat',
      type: 'stdio',
      allowed_origins: [`chrome-extension://${EXTENSION_ID}/`]
    })
  })
})

// The hand-off the extension relies on, over a real named pipe: whatever happens, the browser gets an
// answer, so its paused download is never stuck and never lost.
describe('capture over the pipe', () => {
  const probe: FileProbe = {
    url: 'https://x.com/a.zip',
    name: 'a.zip',
    size: 10,
    resumable: true,
    isPage: false
  }
  let capture: Capture | undefined
  let socket: Socket | undefined
  let dir = ''

  afterEach(async () => {
    socket?.destroy()
    capture?.stop()
    if (dir) await rm(dir, { recursive: true, force: true })
    capture = socket = undefined
  })

  async function start(capturing = true): Promise<{
    send(o: object | string): void
    next(): Promise<Record<string, unknown>>
    engine: {
      probeFile: ReturnType<typeof vi.fn>
      addFile: ReturnType<typeof vi.fn>
      rememberPage: ReturnType<typeof vi.fn>
    }
    popups: string[]
    showVideo: ReturnType<typeof vi.fn>
  }> {
    dir = await mkdtemp(join(tmpdir(), 'ytd-cap-'))
    const engine = {
      settings: () => ({ captureBrowserDownloads: capturing, fileDownloadDir: 'D:\\Files' }),
      probeFile: vi.fn(async () => probe),
      addFile: vi.fn(async () => ({ added: 1, duplicates: 0 })),
      rememberPage: vi.fn()
    }
    const showVideo = vi.fn()
    const popups: string[] = []
    const pipe = `\\\\.\\pipe\\vidownpro-test-${Math.random().toString(36).slice(2)}`
    capture = await startCapture({
      engine: engine as unknown as Engine,
      dataDir: dir,
      pipe,
      openPopup: (id) => popups.push(id),
      closePopup: () => {},
      showVideo,
      log: () => {}
    })
    await new Promise((r) => setTimeout(r, 50)) // let the pipe start listening
    const s = (socket = connect(pipe))
    await new Promise<void>((r, e) => s.once('connect', r).once('error', e))
    const lines: Record<string, unknown>[] = []
    const waiting: ((m: Record<string, unknown>) => void)[] = []
    createInterface({ input: s }).on('line', (l) => {
      const m = JSON.parse(l) as Record<string, unknown>
      const w = waiting.shift()
      if (w) w(m)
      else lines.push(m)
    })
    return {
      send: (o) => void s.write((typeof o === 'string' ? o : JSON.stringify(o)) + '\n'),
      next: () => new Promise((r) => (lines.length ? r(lines.shift()!) : waiting.push(r))),
      engine,
      popups,
      showVideo
    }
  }
  const download = (id: string): object => ({
    type: 'download',
    id,
    url: 'https://x.com/a.zip',
    cookies: [cookie],
    referrer: 'https://x.com/',
    userAgent: 'UA'
  })

  it('answers a ping and says whether it is catching', async () => {
    const t = await start()
    t.send({ type: 'ping' })
    expect(await t.next()).toEqual({ type: 'pong', capture: true })
  })

  it('opens a popup, probes with the browser headers, and on Download queues the file', async () => {
    const t = await start()
    t.send(download('d1'))
    await vi.waitFor(() => expect(t.popups).toHaveLength(1))
    expect(t.engine.probeFile).toHaveBeenCalledWith('https://x.com/a.zip', {
      cookies: [{ ...cookie, expires: 1900000000 }],
      referer: 'https://x.com/',
      userAgent: 'UA'
    })
    const id = t.popups[0]
    expect(await capture!.info(id)).toEqual({
      url: 'https://x.com/a.zip',
      probe,
      folder: 'D:\\Files'
    })
    await capture!.decide(id, { action: 'download', name: 'mine.zip', outDir: 'D:\\Other' })
    // the probe and the browser's cookies are handed over directly, not looked up by link
    expect(t.engine.addFile).toHaveBeenCalledWith(
      { url: 'https://x.com/a.zip', name: 'mine.zip', outDir: 'D:\\Other' },
      {
        probe,
        headers: {
          cookies: [{ ...cookie, expires: 1900000000 }],
          referer: 'https://x.com/',
          userAgent: 'UA'
        }
      }
    )
    expect(await t.next()).toEqual({ type: 'decision', id: 'd1', action: 'download' })
    expect(await capture!.info(id)).toBeNull() // decided: gone
  })

  it('"Use browser" hands the download back and queues nothing', async () => {
    const t = await start()
    t.send(download('d2'))
    await vi.waitFor(() => expect(t.popups).toHaveLength(1))
    await capture!.decide(t.popups[0], { action: 'browser' })
    expect(await t.next()).toEqual({ type: 'decision', id: 'd2', action: 'browser' })
    expect(t.engine.addFile).not.toHaveBeenCalled()
  })

  it('closing the popup without a choice cancels', async () => {
    const t = await start()
    t.send(download('d3'))
    await vi.waitFor(() => expect(t.popups).toHaveLength(1))
    capture!.closed(t.popups[0])
    expect(await t.next()).toEqual({ type: 'decision', id: 'd3', action: 'cancel' })
  })

  it('with catching switched off the browser keeps the download and no popup opens', async () => {
    const t = await start(false)
    t.send(download('d4'))
    expect(await t.next()).toEqual({ type: 'decision', id: 'd4', action: 'browser' })
    expect(t.popups).toHaveLength(0)
  })

  it('a message the app cannot use still gets the download handed back', async () => {
    const t = await start()
    t.send({ type: 'download', id: 'd5', url: 'file:///C:/secret.txt' })
    expect(await t.next()).toEqual({ type: 'decision', id: 'd5', action: 'browser' })
    expect(t.popups).toHaveLength(0)
  })

  it('a failed add leaves the popup open so the user can try again or use the browser', async () => {
    const t = await start()
    t.engine.addFile.mockRejectedValueOnce(new Error('Link expired'))
    t.send(download('d6'))
    await vi.waitFor(() => expect(t.popups).toHaveLength(1))
    await expect(
      capture!.decide(t.popups[0], { action: 'download', name: 'a.zip', outDir: 'D:\\F' })
    ).rejects.toThrow('Link expired')
    expect(await capture!.info(t.popups[0])).not.toBeNull()
    await capture!.decide(t.popups[0], { action: 'browser' })
    expect(await t.next()).toEqual({ type: 'decision', id: 'd6', action: 'browser' })
  })

  it("shows the browser's file name in the popup, without any folder it came with", async () => {
    const t = await start()
    t.send({ ...download('d8'), filename: 'C:\\Users\\x\\Downloads\\عطلة.jpg' })
    await vi.waitFor(() => expect(t.popups).toHaveLength(1))
    expect((await capture!.info(t.popups[0]))!.probe.name).toBe('عطلة.jpg')
  })

  it('a video from the player button shows the app, even with catching switched off', async () => {
    const t = await start(false)
    t.send({ type: 'video', url: 'https://x.com/watch/1', referrer: 'https://blog.com/' })
    expect(await t.next()).toEqual({ type: 'video-ack' })
    expect(t.engine.rememberPage).toHaveBeenCalledWith('https://x.com/watch/1', {
      headers: { referer: 'https://blog.com/' },
      streams: []
    })
    expect(t.showVideo).toHaveBeenCalledOnce()
    expect(t.popups).toHaveLength(0)
    expect(capture!.takeVideo()).toBe('https://x.com/watch/1')
    expect(capture!.takeVideo()).toBeNull() // given once
  })

  it('quitting the app hands every open download back to the browser', async () => {
    const t = await start()
    t.send(download('d7'))
    await vi.waitFor(() => expect(t.popups).toHaveLength(1))
    capture!.stop()
    expect(await t.next()).toEqual({ type: 'decision', id: 'd7', action: 'browser' })
  })
})
