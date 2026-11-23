// VIDown Pro native messaging host. Chrome/Edge start it (through vidown-host.bat, which runs the
// app's own exe as plain Node) when the extension connects. It relays messages between the browser
// (stdin/stdout, 4-byte length + JSON) and the running app (a named pipe, one JSON object per line),
// and starts the app in the tray if it isn't running. The app copies this file into its data folder.
'use strict'
/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/explicit-function-return-type -- plain CommonJS run by Node, not bundled */
const net = require('net')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawn } = require('child_process')

// VIDOWN_PIPE_SUFFIX: test runs use their own pipe (the app builds the same name)
const PIPE =
  '\\\\.\\pipe\\vidownpro-' +
  os.userInfo().username.replace(/[^\w.-]/g, '_') +
  (process.env.VIDOWN_PIPE_SUFFIX || '')
const GIVE_UP_MS = 20000
let sock = null
const queue = []

function toBrowser(obj) {
  const body = Buffer.from(JSON.stringify(obj), 'utf8')
  const head = Buffer.alloc(4)
  head.writeUInt32LE(body.length, 0)
  process.stdout.write(Buffer.concat([head, body]))
}

function toApp(json) {
  if (sock) sock.write(json + '\n')
  else queue.push(json)
}

let buf = Buffer.alloc(0)
process.stdin.on('data', (chunk) => {
  buf = Buffer.concat([buf, chunk])
  while (buf.length >= 4) {
    const n = buf.readUInt32LE(0)
    if (buf.length < 4 + n) break
    // JSON.stringify never leaves a raw newline in the text, so one message is one line
    toApp(buf.subarray(4, 4 + n).toString('utf8'))
    buf = buf.subarray(4 + n)
  }
})
process.stdin.on('end', () => process.exit(0))

function launchApp() {
  try {
    const l = JSON.parse(fs.readFileSync(path.join(__dirname, 'launch.json'), 'utf8'))
    const env = Object.assign({}, process.env)
    delete env.ELECTRON_RUN_AS_NODE
    spawn(l.exe, l.args, { detached: true, stdio: 'ignore', env }).unref()
  } catch (e) {
    toBrowser({ type: 'error', message: 'Could not start VIDown Pro: ' + e.message })
    process.exit(1)
  }
}

function connect(started, launched) {
  const s = net.connect(PIPE)
  s.on('connect', () => {
    sock = s
    for (const m of queue.splice(0)) toApp(m)
    s.setEncoding('utf8')
    let rest = ''
    s.on('data', (d) => {
      rest += d
      let i
      while ((i = rest.indexOf('\n')) >= 0) {
        const line = rest.slice(0, i)
        rest = rest.slice(i + 1)
        try {
          toBrowser(JSON.parse(line))
        } catch {
          // ignore a broken line
        }
      }
    })
    s.on('close', () => process.exit(0))
  })
  s.on('error', () => {
    if (sock) return process.exit(0)
    if (!launched) launchApp()
    if (Date.now() - started > GIVE_UP_MS) {
      toBrowser({ type: 'error', message: 'VIDown Pro did not answer.' })
      return process.exit(1)
    }
    setTimeout(() => connect(started, true), 400)
  })
}

connect(Date.now(), false)
