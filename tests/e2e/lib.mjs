// Shared pieces of the end-to-end tests: the real built app, driven in a scratch profile, against a
// local server. Nothing here touches the internet or the installed app.
import { _electron as electron } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const APP = resolve(fileURLToPath(import.meta.url), '..', '..', '..')
export const BIN = join(APP, 'resources', 'bin')
// its own pipe, no registry changes, and sleep/shut down are never carried out
export const ENV = { ...process.env, VIDOWN_PIPE_SUFFIX: '-test' }
delete ENV.ELECTRON_RUN_AS_NODE

export function workDir() {
  const dir = process.argv[2]
  if (!dir) throw new Error('usage: node <test>.mjs <empty work dir>')
  const dirs = { S: dir, ud: join(dir, 'ud'), dl: join(dir, 'Videos'), fl: join(dir, 'Files') }
  for (const d of Object.values(dirs)) mkdirSync(d, { recursive: true })
  return dirs
}

export function makeClip(path, seconds = 20) {
  const source = ['-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=25', '-f', 'lavfi', '-i', 'sine']
  const encode = ['-t', String(seconds), '-c:v', 'libvpx', '-b:v', '1M', '-c:a', 'libopus']
  execFileSync(join(BIN, 'ffmpeg.exe'), ['-y', '-loglevel', 'error', ...source, ...encode, path])
  return readFileSync(path)
}

export const streams = (file) =>
  JSON.parse(
    execFileSync(join(BIN, 'ffprobe.exe'), ['-v', 'error', '-show_streams', '-of', 'json', file])
  ).streams

/** Serves a body with range support; "slow" in the path trickles it. */
export function sendBytes(req, res, body, type) {
  const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '')
  const start = m ? Number(m[1]) : 0
  const end = m && m[2] ? Number(m[2]) : body.length - 1
  const head = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1 }
  res.writeHead(
    m ? 206 : 200,
    m ? { ...head, 'Content-Range': `bytes ${start}-${end}/${body.length}` } : head
  )
  if (req.method === 'HEAD') return res.end()
  if (!req.url.includes('slow')) return res.end(body.subarray(start, end + 1))
  let pos = start
  const step = () => {
    if (res.destroyed) return
    if (pos > end) return res.end()
    const n = Math.min(16384, end - pos + 1)
    res.write(body.subarray(pos, pos + n))
    pos += n
    setTimeout(step, 100)
  }
  step()
}

export const serve = (handler, port) => createServer(handler).listen(port, '127.0.0.1')

export function writeSettings(ud, settings) {
  writeFileSync(join(ud, 'settings.json'), JSON.stringify(settings))
}

export async function launch(ud, args = []) {
  const app = await electron.launch({
    executablePath: join(APP, 'node_modules', 'electron', 'dist', 'electron.exe'),
    args: [
      APP,
      `--user-data-dir=${ud}`,
      // a window covered by another program must keep drawing, or screenshots and clicks stall
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      ...args
    ],
    env: ENV,
    timeout: 60_000
  })
  return app
}

let failed = 0
export function check(name, ok, extra = '') {
  if (!ok) failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  -> ' + extra : ''}`)
}
/** Call last: a failed check fails the run. */
export function finish() {
  console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed')
  process.exit(failed ? 1 : 0)
}
