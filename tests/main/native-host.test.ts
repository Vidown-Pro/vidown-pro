// The browser helper (src/main/capture/native-host.cjs), run for real against a fake app on a named pipe.
// It copies messages between the browser (4-byte length + JSON on stdin/stdout) and the app (one JSON
// line per message on the pipe), so framing mistakes would corrupt messages, Arabic text above all.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createServer, type Server, type Socket } from 'node:net'
import { userInfo } from 'node:os'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { afterEach, describe, expect, it } from 'vitest'

const HOST = resolve('src/main/capture/native-host.cjs')
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
const frame = (body: string | Buffer): Buffer => {
  const b = Buffer.isBuffer(body) ? body : Buffer.from(body, 'utf8')
  const head = Buffer.alloc(4)
  head.writeUInt32LE(b.length)
  return Buffer.concat([head, b])
}

let child: ChildProcessWithoutNullStreams | undefined
let server: Server | undefined
let socket: Socket | undefined

afterEach(() => {
  child?.kill()
  socket?.destroy()
  server?.close()
  child = socket = server = undefined
})

/** Starts a fake app (a pipe server) and the real helper pointed at it. */
async function start(): Promise<{
  lines: string[]
  nextLine(): Promise<string>
  frames(): Promise<Record<string, unknown>>
  app(): Socket
  host: ChildProcessWithoutNullStreams
}> {
  const suffix = `-nh-${Math.random().toString(36).slice(2)}`
  const pipe = `\\\\.\\pipe\\vidownpro-${userInfo().username.replace(/[^\w.-]/g, '_')}${suffix}`
  const lines: string[] = []
  const lineWaiters: ((l: string) => void)[] = []
  const connected = new Promise<Socket>((resolveSocket) => {
    server = createServer((s) => {
      socket = s
      createInterface({ input: s }).on('line', (l) => {
        const w = lineWaiters.shift()
        if (w) w(l)
        else lines.push(l)
      })
      resolveSocket(s)
    })
  })
  await new Promise<void>((r) => server!.listen(pipe, r))

  const host = spawn(process.execPath, [HOST], {
    env: { ...process.env, VIDOWN_PIPE_SUFFIX: suffix }
  })
  child = host
  // what the browser would read: frames on stdout
  let out = Buffer.alloc(0)
  const frameWaiters: ((m: Record<string, unknown>) => void)[] = []
  const ready: Record<string, unknown>[] = []
  host.stdout.on('data', (d: Buffer) => {
    out = Buffer.concat([out, d])
    while (out.length >= 4 && out.length >= 4 + out.readUInt32LE(0)) {
      const n = out.readUInt32LE(0)
      const msg = JSON.parse(out.subarray(4, 4 + n).toString('utf8')) as Record<string, unknown>
      out = out.subarray(4 + n)
      const w = frameWaiters.shift()
      if (w) w(msg)
      else ready.push(msg)
    }
  })
  return {
    lines,
    nextLine: () => new Promise((r) => (lines.length ? r(lines.shift()!) : lineWaiters.push(r))),
    frames: () => new Promise((r) => (ready.length ? r(ready.shift()!) : frameWaiters.push(r))),
    app: () => socket ?? (undefined as never),
    host: Object.assign(host, { connected })
  }
}

describe('native host', () => {
  it('passes a browser message to the app as one line, even if sent before the pipe is connected', async () => {
    const t = await start()
    t.host.stdin.write(frame('{"type":"ping"}')) // straight away: the helper queues it until it is connected
    expect(await t.nextLine()).toBe('{"type":"ping"}')
  })

  it('puts a message back together from small pieces, even cut in the middle of an Arabic letter', async () => {
    const t = await start()
    const message = JSON.stringify({
      type: 'download',
      id: '1',
      url: 'https://x.com/a',
      note: 'مرحبا بالعالم 😀'
    })
    const bytes = frame(message)
    for (let i = 0; i < bytes.length; i += 3) {
      t.host.stdin.write(bytes.subarray(i, i + 3)) // 3 bytes at a time cuts 2- and 4-byte characters apart
      await sleep(4)
    }
    const line = await t.nextLine()
    expect(line).toBe(message)
    expect(JSON.parse(line).note).toBe('مرحبا بالعالم 😀')
  })

  it('splits two messages that arrive in one chunk', async () => {
    const t = await start()
    t.host.stdin.write(Buffer.concat([frame('{"n":1}'), frame('{"n":2}')]))
    expect(await t.nextLine()).toBe('{"n":1}')
    expect(await t.nextLine()).toBe('{"n":2}')
  })

  it("gives the app's answer to the browser with a length header", async () => {
    const t = await start()
    t.host.stdin.write(frame('{"type":"ping"}'))
    await t.nextLine() // the helper is connected
    t.app().write('{"type":"pong","capture":true}\n')
    expect(await t.frames()).toEqual({ type: 'pong', capture: true })
  })

  it('reads an answer that reaches it in two pieces, cut in the middle of an Arabic letter', async () => {
    const t = await start()
    t.host.stdin.write(frame('{"type":"ping"}'))
    await t.nextLine()
    const bytes = Buffer.from(
      JSON.stringify({ type: 'decision', id: '1', action: 'browser', note: 'ملف' }) + '\n',
      'utf8'
    )
    const cut = bytes.indexOf(Buffer.from('ملف', 'utf8')) + 1 // between the two bytes of the first letter
    t.app().write(bytes.subarray(0, cut))
    await sleep(30)
    t.app().write(bytes.subarray(cut))
    expect(await t.frames()).toEqual({ type: 'decision', id: '1', action: 'browser', note: 'ملف' })
  })

  it('exits when the browser closes its end', async () => {
    const t = await start()
    t.host.stdin.write(frame('{"type":"ping"}'))
    await t.nextLine()
    const code = new Promise<number | null>((r) => t.host.once('exit', (c) => r(c)))
    t.host.stdin.end()
    expect(await code).toBe(0)
  })
})
