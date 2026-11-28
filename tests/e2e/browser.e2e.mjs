// Plays the browser: starts the app's own native helper (.bat) like Chrome does and sends the
// extension's messages (downloads, the player button, the quality list, the right-click menu).
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  check,
  ENV,
  finish,
  launch,
  makeClip,
  sendBytes,
  serve,
  workDir,
  writeSettings
} from './lib.mjs'

const { S, ud, dl, fl } = workDir()
const media = makeClip(join(S, 'clip.webm'), 5)
const zip = Buffer.alloc(2 * 1024 * 1024, 2)
const cookies = []
const PORT = 5874
const B = `http://127.0.0.1:${PORT}`
const server = serve((req, res) => {
  const path = req.url.split('?')[0]
  cookies.push([path, req.headers.cookie ?? ''])
  if (path === '/watch')
    return res
      .writeHead(200, { 'Content-Type': 'text/html' })
      .end('<!doctype html><title>Browser clip</title><video src="/m/clip.webm"></video>')
  if (path.startsWith('/m/')) return sendBytes(req, res, media, 'video/webm')
  res.setHeader('Content-Disposition', 'attachment; filename="from-browser.zip"')
  sendBytes(req, res, zip, 'application/zip')
}, PORT)
writeSettings(ud, { downloadDir: dl, fileDownloadDir: fl, theme: 'light', watchClipboard: false })

const app = await launch(ud, ['--background'])
const bat = join(ud, 'native-host', 'vidown-host.bat')
for (let i = 0; i < 200 && !existsSync(bat); i++) await new Promise((r) => setTimeout(r, 100))
check('helper files written', existsSync(bat))
check(
  'only our extension may connect',
  readFileSync(join(ud, 'native-host', 'com.vidownpro.app.json'), 'utf8').includes(
    'chrome-extension://ffhdepmgenfjjbihckdmclmfhbapiiki/'
  )
)
check('started in the tray: no window', app.windows().length === 0)

const host = spawn('cmd.exe', ['/d', '/s', '/c', `"${bat}" chrome-extension://x/`], {
  windowsVerbatimArguments: true,
  env: ENV
})
let input = Buffer.alloc(0)
const replies = []
host.stdout.on('data', (d) => {
  input = Buffer.concat([input, d])
  while (input.length >= 4) {
    const n = input.readUInt32LE(0)
    if (input.length < 4 + n) break
    replies.push(JSON.parse(input.subarray(4, 4 + n).toString()))
    input = input.subarray(4 + n)
  }
})
const send = (o) => {
  const body = Buffer.from(JSON.stringify(o))
  const head = Buffer.alloc(4)
  head.writeUInt32LE(body.length)
  host.stdin.write(Buffer.concat([head, body]))
}
const reply = async (match, ms = 40_000) => {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const i = replies.findIndex(match)
    if (i >= 0) return replies.splice(i, 1)[0]
    await new Promise((r) => setTimeout(r, 100))
  }
  return null
}
const type = (t) => (r) => r.type === t
const decision = (id) => (r) => r.id === id
const popup = async () => {
  for (let i = 0; i < 100; i++) {
    const w = app.windows().find((w) => w.url().includes('#capture/') && !w.isClosed())
    if (w) {
      await w.getByRole('textbox').or(w.getByRole('alert')).first().waitFor({ timeout: 15_000 })
      return w
    }
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error('no popup')
}
const mainWindow = () => app.windows().find((w) => !w.url().includes('#capture/') && !w.isClosed())

try {
  send({ type: 'ping' })
  check('ping is answered', (await reply(type('pong')))?.capture === true)

  // the quality list on the player button, with the app still in the tray
  const cookie = {
    name: 'login',
    value: 'secret42',
    domain: '127.0.0.1',
    path: '/',
    hostOnly: true
  }
  send({ type: 'qualities', url: `${B}/watch`, cookies: [cookie], userAgent: 'TestBrowser/1.0' })
  const q = await reply(type('qualities'))
  check('quality list answered', q?.ok === true && Array.isArray(q.heights), JSON.stringify(q))
  check('still no window', app.windows().length === 0)
  send({ type: 'queue', url: `${B}/watch`, quality: 'best' })
  const queued = await reply(type('queued'))
  check('picking a quality queues it', queued?.ok && queued.added === 1, JSON.stringify(queued))
  send({ type: 'queue', url: `${B}/watch`, quality: 'best' })
  const twice = await reply(type('queued'))
  check('picking it again says it is already there', twice?.added === 0 || twice?.duplicates === 1)
  send({ type: 'queue', url: `${B}/never-read`, quality: 'best' })
  check('a page never listed is refused', (await reply(type('queued')))?.ok === false)
  check(
    'the page was read with the browser login',
    cookies.some(([p, c]) => p === '/watch' && c.includes('secret42'))
  )

  send({
    type: 'download',
    id: 'd1',
    url: `${B}/get?id=1`,
    cookies: [cookie],
    userAgent: 'TestBrowser/1.0'
  })
  let p = await popup()
  check('popup shows the name', (await p.getByRole('textbox').inputValue()) === 'from-browser.zip')
  await p.getByRole('button', { name: 'Download', exact: true }).click()
  check('Download is reported', (await reply(decision('d1')))?.action === 'download')

  send({ type: 'download', id: 'd2', url: `${B}/get?id=2` })
  p = await popup()
  await p
    .getByRole('button', { name: 'Use browser' })
    .click()
    .catch(() => {})
  check('"Use browser" is reported', (await reply(decision('d2')))?.action === 'browser')

  send({ type: 'download', id: 'd3', url: `${B}/get?id=3` })
  p = await popup()
  await p.keyboard.press('Escape').catch(() => {})
  check('Esc cancels', (await reply(decision('d3')))?.action === 'cancel')

  // right-click on a file link
  send({ type: 'link', id: 'menu-1', url: `${B}/get?id=4` })
  p = await popup()
  check('right-click on a file opens the popup', true)
  await p.getByRole('button', { name: 'Download', exact: true }).click()
  check('and downloads it', (await reply(decision('menu-1')))?.action === 'download')

  // right-click on a link to a page: the app's preview
  send({ type: 'link', id: 'menu-2', url: `${B}/watch?from=menu` })
  check('a page link is acknowledged', !!(await reply(type('video-ack'))))
  let main
  for (let i = 0; i < 100 && !(main = mainWindow()); i++)
    await new Promise((r) => setTimeout(r, 100))
  await main.getByRole('dialog').getByText('Browser clip').first().waitFor({ timeout: 30_000 })
  check('and opens the preview', true)
  await main.keyboard.press('Escape')

  send({ type: 'video', url: `${B}/watch?more` })
  check('"More options" is acknowledged', !!(await reply(type('video-ack'))))
  await main.getByRole('dialog').getByText('?more').waitFor({ timeout: 20_000 })
  check('and shows that page', true)

  await main.evaluate(() => window.api.updateSettings({ captureBrowserDownloads: false }))
  send({ type: 'download', id: 'd5', url: `${B}/get?id=5` })
  check('catching off: the browser keeps it', (await reply(decision('d5')))?.action === 'browser')

  let jobs = []
  for (let i = 0; i < 100; i++) {
    jobs = (await main.evaluate(() => window.api.getState())).jobs
    if (jobs.length === 3 && jobs.every((j) => j.status === 'completed')) break
    await new Promise((r) => setTimeout(r, 300))
  }
  check(
    'the video and both files finished',
    jobs.length === 3 && jobs.every((j) => j.status === 'completed'),
    jobs.map((j) => `${j.title} ${j.status} ${j.error?.message ?? ''}`).join('; ')
  )
  check(
    'no login value in jobs.json',
    !readFileSync(join(ud, 'jobs.json'), 'utf8').includes('secret42')
  )
} catch (e) {
  check('stopped', false, e.message)
}
host.stdin.end()
await app.evaluate(({ app }) => app.exit(0)).catch(() => {})
server.close()
finish()
