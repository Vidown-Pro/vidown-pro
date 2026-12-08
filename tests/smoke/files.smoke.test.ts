// Real aria2c against a local HTTP server: needs resources/bin (npm run fetch-bin), no internet.
import { createServer, type Server } from 'node:http'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createEngine, type Engine } from '../../src/main/engine'
import type { FileProbe, Job } from '../../src/shared/types'

const SIZE = 3 * 1024 * 1024
const pattern = (n: number): Buffer =>
  Buffer.from(Array.from({ length: n }, (_, i) => (i * 31) & 0xff))
const data = pattern(SIZE)
// big enough that a restart from zero is obvious: ~1.3 MB/s throttled, so a few seconds in is several MB
const big = pattern(12 * 1024 * 1024)
let server: Server
let base = ''
let dir = ''
let engine: Engine
let slow = false
const seen: { host: string; path: string; cookie: string }[] = []
const logs: string[] = [] // everything the engine logs
const trashed: string[] = []
const login = {
  name: 'login',
  value: 'secret42',
  domain: '127.0.0.1',
  path: '/',
  secure: false,
  hostOnly: true
}

beforeAll(async () => {
  server = createServer((req, res) => {
    const path = req.url ?? '/'
    const route = path.split('?')[0] // the error routes ignore the query
    seen.push({
      host: (req.headers.host ?? '').split(':')[0],
      path,
      cookie: req.headers.cookie ?? ''
    })
    // a "login" link: only served with the cookie; another one redirects to a different host name
    if (path === '/login.zip' && !(req.headers.cookie ?? '').includes('login=secret42'))
      return void res.writeHead(403).end()
    if (path === '/redir.zip')
      return void res
        .writeHead(302, { Location: `${base.replace('127.0.0.1', 'localhost')}/other-site.zip` })
        .end()
    if (route === '/404') return void res.writeHead(404).end()
    if (route === '/403') return void res.writeHead(403).end()
    // like an image host: no extension in the link and no file name, only the type
    if (route === '/images')
      return void res
        .writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': 4 })
        .end('jpg!')
    if (route === '/page')
      return void res.writeHead(200, { 'Content-Type': 'text/html' }).end('<html></html>')
    const body = path === '/resume.zip' ? big : data
    const ranged = path !== '/norange'
    const m = ranged ? /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '') : null
    const start = m ? Number(m[1]) : 0
    const end = m && m[2] ? Number(m[2]) : body.length - 1
    const headers: Record<string, string | number> = {
      'Content-Type': 'application/zip',
      'Content-Disposition': 'attachment; filename="report final.zip"',
      'Content-Length': end - start + 1,
      ...(ranged && { 'Accept-Ranges': 'bytes' })
    }
    if (m)
      res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${body.length}` })
    else res.writeHead(200, headers)
    let pos = start
    const step = (): void => {
      if (res.destroyed) return
      if (pos > end) return void res.end()
      const n = Math.min(slow ? 8 * 1024 : 32 * 1024, end - pos + 1)
      res.write(body.subarray(pos, pos + n))
      pos += n
      setTimeout(step, slow ? 50 : 0)
    }
    step()
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  dir = await mkdtemp(join(tmpdir(), 'ytd-files-'))
  engine = await createEngine({
    dataDir: join(dir, 'data'),
    bundledBinDir: resolve('resources/bin'),
    defaultDownloadDir: join(dir, 'Videos'),
    defaultFileDir: join(dir, 'Downloads'),
    isOnline: () => true,
    // stands in for the Recycle Bin
    trash: async (path) => {
      if (path.includes('locked')) throw new Error('in use')
      trashed.push(path)
      await rm(path)
    },
    notify: () => {},
    log: (level, msg, data) => void logs.push(JSON.stringify({ level, msg, data }))
  })
})

afterAll(async () => {
  await engine?.shutdown()
  server?.close()
  if (dir) await rm(dir, { recursive: true, force: true })
})

async function waitFor(id: string, ok: (j: Job) => boolean, ms = 20_000): Promise<Job> {
  const end = Date.now() + ms
  for (;;) {
    const j = (await engine.getState()).jobs.find((x) => x.id === id)!
    if (ok(j)) return j
    if (Date.now() > end)
      throw new Error(`timed out; job is ${j.status} ${JSON.stringify(j.error ?? j.progress)}`)
    await new Promise((r) => setTimeout(r, 100))
  }
}

async function add(path: string, name?: string): Promise<Job> {
  const url = base + path
  const probe = await engine.probeFile(url)
  await engine.addFile({ url, name: name ?? probe.name, outDir: join(dir, 'Downloads') })
  return (await engine.getState()).jobs
    .filter((j) => j.url === url)
    .sort((a, b) => b.createdAt - a.createdAt || b.queueOrder - a.queueOrder)[0]
}

describe('file downloads (local server)', { timeout: 60_000 }, () => {
  it('probes name, size, type and resume support', async () => {
    expect(await engine.probeFile(base + '/f.zip')).toMatchObject({
      name: 'report final.zip',
      size: SIZE,
      resumable: true,
      mime: 'application/zip',
      isPage: false
    })
    expect(await engine.probeFile(base + '/norange')).toMatchObject({
      size: SIZE,
      resumable: false
    })
    expect(await engine.probeFile(base + '/page')).toMatchObject({ isPage: true })
    expect(await engine.probeFile(base + '/404')).toMatchObject({
      name: '404',
      error: 'The server answered 404.'
    })
  })

  it('downloads with several connections and gets every byte right', async () => {
    const job = await add('/f.zip')
    const done = await waitFor(job.id, (j) => j.status === 'completed' || j.status === 'failed')
    expect(done.status).toBe('completed')
    expect(done.filePath).toBe(join(dir, 'Downloads', 'report final.zip'))
    expect((await readFile(done.filePath!)).equals(data)).toBe(true)
    // saved like a browser would: tagged as from the internet, so Windows warns before running it
    const zone = await readFile(`${done.filePath}:Zone.Identifier`, 'utf8')
    expect(zone).toContain('ZoneId=3')
    expect(zone).toContain(`HostUrl=${base}/f.zip`)
  })

  it('never overwrites: the same name again becomes "(1)"', async () => {
    const job = await add('/f.zip')
    const done = await waitFor(job.id, (j) => j.status === 'completed' || j.status === 'failed')
    expect(done.filePath).toBe(join(dir, 'Downloads', 'report final (1).zip'))
  })

  it('pauses and resumes from where it stopped', async () => {
    slow = true
    const job = await add('/resume.zip', 'resume.zip')
    await waitFor(job.id, (j) => (j.progress?.downloaded ?? 0) > 4 * 1024 * 1024)
    await engine.jobAction(job.id, 'pause')
    const paused = await waitFor(job.id, (j) => j.status === 'paused')
    const before = paused.progress!.downloaded
    expect(await readdir(job.tempDir)).toEqual(expect.arrayContaining(['resume.zip.aria2']))
    await engine.jobAction(job.id, 'resume') // still throttled, so the first progress line is seen
    // either it carries on past where it stopped, or the app notices it went back to the start
    const resumed = await waitFor(
      job.id,
      (j) => !!j.restartedFromZero || (j.progress?.downloaded ?? 0) > before + 512 * 1024
    )
    expect(resumed.restartedFromZero, `stopped at ${before} bytes, then restarted`).toBeFalsy()
    slow = false
    const done = await waitFor(job.id, (j) => j.status === 'completed' || j.status === 'failed')
    expect(done.status).toBe('completed')
    expect((await readFile(done.filePath!)).equals(big)).toBe(true)
  })

  it('downloads from a server without resume support (one connection)', async () => {
    const job = await add('/norange', 'norange.bin')
    const done = await waitFor(job.id, (j) => j.status === 'completed' || j.status === 'failed')
    expect(done.status).toBe('completed')
    expect((await readFile(done.filePath!)).equals(data)).toBe(true)
  })

  it("never writes a download link's one-time key to the log", async () => {
    // a failed probe and a failed download, each with a secret in the link
    await engine.probeFile(`${base}/403?key=SECRET-ONE`)
    const job = await add('/404?key=SECRET-TWO', 'leak.bin')
    await waitFor(job.id, (j) => j.status === 'failed')
    expect(logs.some((l) => l.includes('probe failed'))).toBe(true) // it did log the failures...
    expect(logs.some((l) => l.includes('job failed'))).toBe(true)
    expect(logs.join('\n')).not.toMatch(/SECRET/) // ...without the keys
    expect(logs.join('\n')).toContain('127.0.0.1') // only the site
  })

  it('names a picture from an extension-less link properly, again after it was deleted', async () => {
    const first = await add('/images?q=1')
    const a = await waitFor(first.id, (j) => j.status === 'completed' || j.status === 'failed')
    expect(a.filePath).toBe(join(dir, 'Downloads', 'images.jpg'))
    await rm(a.filePath!)
    const second = await add('/images?q=2') // the same name is free again
    const b = await waitFor(second.id, (j) => j.status === 'completed' || j.status === 'failed')
    expect(b).toMatchObject({ status: 'completed', filePath: a.filePath })
  })

  it('reports a missing file and an expired link', async () => {
    const a = await add('/404', 'x.bin')
    expect((await waitFor(a.id, (j) => j.status === 'failed')).error).toMatchObject({
      kind: 'expired'
    })
    const b = await add('/403', 'y.bin')
    expect((await waitFor(b.id, (j) => j.status === 'failed')).error?.message).toMatch(/expired/)
  })

  it('a link behind a login downloads with the browser cookies, which never reach jobs.json', async () => {
    const url = base + '/login.zip'
    expect((await engine.probeFile(url)).error).toBeTruthy() // without the cookie the server says 403
    const probe = await engine.probeFile(url, { cookies: [login] })
    expect(probe.error).toBeUndefined()
    slow = true
    await engine.addFile({ url, name: 'login.zip', outDir: join(dir, 'Downloads') })
    const job = (await engine.getState()).jobs.find((j) => j.url === url)!
    expect(JSON.stringify(job)).not.toContain('secret42') // not on the job the app saves and shows
    await waitFor(job.id, (j) => j.status === 'downloading')
    // the cookie file is in the app's own data folder, never in the folder the user saves to
    const cookiesDir = join(dir, 'data', 'cookies')
    expect(await readdir(cookiesDir)).toContain(`${job.id}.txt`)
    expect(await readFile(join(cookiesDir, `${job.id}.txt`), 'utf8')).toContain('secret42')
    expect(await readdir(job.tempDir)).not.toContain('cookies.txt')
    slow = false
    const done = await waitFor(job.id, (j) => j.status === 'completed' || j.status === 'failed')
    expect(done.status).toBe('completed')
    expect((await readFile(done.filePath!)).equals(data)).toBe(true)
    // the cookie reached the server on the download requests too
    expect(
      seen.filter((s) => s.path === '/login.zip' && s.cookie.includes('login=secret42')).length
    ).toBeGreaterThan(1)
    // and the cookie file went away with the download
    await expect(readdir(job.tempDir)).rejects.toThrow()
    expect(await readdir(cookiesDir)).not.toContain(`${job.id}.txt`)
  })

  it('a cookie with Arabic text goes out as UTF-8, like the browser sends it (it used to fail the probe)', async () => {
    const url = base + '/login.zip?utf8'
    const cookies = [login, { ...login, name: 'lang', value: 'عربي' }]
    expect((await engine.probeFile(url, { cookies })).error).toBeUndefined()
    await engine.addFile({ url, name: 'utf8.zip', outDir: join(dir, 'Downloads') })
    const job = (await engine.getState()).jobs.find((j) => j.url === url)!
    expect((await waitFor(job.id, (j) => j.status === 'completed')).status).toBe('completed')
    // the probe (fetch) and the download (aria2c) both sent the same bytes the browser would
    const sent = seen.filter((s) => s.path === '/login.zip?utf8').map((s) => s.cookie)
    expect(sent.length).toBeGreaterThan(1)
    for (const c of sent.map((s) => Buffer.from(s, 'latin1').toString('utf8').split(/;\s*/)))
      expect(c).toEqual(expect.arrayContaining(['login=secret42', 'lang=عربي']))
  })

  it('cancelling a login download deletes its cookie file', async () => {
    const url = base + '/login.zip?again'
    await engine.probeFile(url, { cookies: [login] })
    slow = true
    await engine.addFile({ url, name: 'cancel-me.zip', outDir: join(dir, 'Downloads') })
    const job = (await engine.getState()).jobs.find((j) => j.url === url)!
    await waitFor(job.id, (j) => j.status === 'downloading')
    const file = join(dir, 'data', 'cookies', `${job.id}.txt`)
    expect(await readFile(file, 'utf8')).toContain('secret42')
    await engine.jobAction(job.id, 'cancel')
    await waitFor(job.id, (j) => j.status === 'cancelled')
    slow = false
    await expect(readFile(file)).rejects.toThrow()
  })

  it("a download handed over with its probe does not depend on the app's probe cache", async () => {
    const outDir = join(dir, 'Downloads')
    const first = base + '/f.zip?n=0'
    const probes: FileProbe[] = []
    for (let i = 0; i < 60; i++) probes.push(await engine.probeFile(`${base}/f.zip?n=${i}`))
    // the app remembers only the latest links, so looking the first one up by link finds nothing
    await expect(engine.addFile({ url: first, name: 'cache.zip', outDir })).rejects.toThrow(
      /expired/
    )
    await engine.addFile({ url: first, name: 'cache.zip', outDir }, { probe: probes[0] })
    const job = (await engine.getState()).jobs.find((j) => j.url === first)!
    const done = await waitFor(job.id, (j) => j.status === 'completed' || j.status === 'failed')
    expect(done.status).toBe('completed')
  })

  it('a redirect to another site does not get the login cookie', async () => {
    const url = base + '/redir.zip'
    await engine.probeFile(url, { cookies: [login] })
    await engine.addFile({ url, name: 'redir.zip', outDir: join(dir, 'Downloads') })
    const job = (await engine.getState()).jobs.find((j) => j.url === url)!
    const done = await waitFor(job.id, (j) => j.status === 'completed' || j.status === 'failed')
    expect(done.status).toBe('completed')
    const elsewhere = seen.filter((s) => s.path === '/other-site.zip')
    expect(elsewhere.length).toBeGreaterThan(0) // it really did follow the redirect
    expect(elsewhere.every((s) => s.host === 'localhost' && s.cookie === '')).toBe(true)
    // while the first site still got it
    expect(seen.some((s) => s.path === '/redir.zip' && s.cookie.includes('login=secret42'))).toBe(
      true
    )
  })

  it('"Clear completed" empties the history and leaves every file on disk', async () => {
    const before = (await engine.getState()).jobs
    const done = before.filter((j) => j.status === 'completed')
    const kept = before.filter((j) => j.status !== 'completed').map((j) => j.id)
    expect(done.length).toBeGreaterThan(0)
    expect(kept.length).toBeGreaterThan(0) // the failed and cancelled ones from above
    const files = await readdir(join(dir, 'Downloads'))
    await engine.bulkAction('clearCompleted')
    expect((await engine.getState()).jobs.map((j) => j.id)).toEqual(kept)
    expect(await readdir(join(dir, 'Downloads'))).toEqual(files)
    for (const j of done.slice(-1)) expect((await readFile(j.filePath!)).length).toBeGreaterThan(0)
  })

  it('actions with a selection leave every other download alone', async () => {
    slow = true
    const a = await add('/resume.zip', 'sel-a.zip')
    const b = await add('/resume.zip?b', 'sel-b.zip')
    await waitFor(a.id, (j) => j.status === 'downloading')
    await waitFor(b.id, (j) => j.status === 'downloading')
    await engine.bulkAction('pauseAll', [a.id])
    await waitFor(a.id, (j) => j.status === 'paused')
    expect((await waitFor(b.id, () => true)).status).toBe('downloading')
    await engine.bulkAction('deleteSelected') // no selection: must do nothing
    expect((await engine.getState()).jobs.map((j) => j.id)).toContain(b.id)
    await engine.bulkAction('deleteSelected', [a.id, b.id])
    slow = false
    const ids = (await engine.getState()).jobs.map((j) => j.id)
    expect(ids).not.toContain(a.id)
    expect(ids).not.toContain(b.id)
    await expect(readdir(a.tempDir)).rejects.toThrow()
    await expect(readdir(b.tempDir)).rejects.toThrow()
    expect(trashed).toEqual([]) // neither had finished
  })

  it('"Delete" takes finished files with it, and keeps the row of one that cannot go', async () => {
    const finish = async (name: string): Promise<Job> => {
      const job = await add(`/f.zip?${name}`, name)
      return waitFor(job.id, (j) => j.status === 'completed')
    }
    const gone = await finish('gone.zip')
    const locked = await finish('locked.zip')
    const other = await finish('other.zip')
    await expect(engine.bulkAction('deleteSelected', [gone.id, locked.id])).rejects.toThrow(
      /Could not delete 1 file/
    )
    expect(trashed).toEqual([gone.filePath])
    const ids = (await engine.getState()).jobs.map((j) => j.id)
    expect(ids).not.toContain(gone.id)
    expect(ids).toEqual(expect.arrayContaining([locked.id, other.id]))
    expect((await readFile(other.filePath!)).length).toBe(SIZE)
    expect((await readFile(locked.filePath!)).length).toBe(SIZE)
  })

  it('keeps a file name the user typed', async () => {
    await writeFile(join(dir, 'Downloads', 'mine.zip'), 'x')
    const job = await add('/f.zip', 'mine.zip')
    const done = await waitFor(job.id, (j) => j.status === 'completed' || j.status === 'failed')
    expect(done.filePath).toBe(join(dir, 'Downloads', 'mine (1).zip'))
  })
})
