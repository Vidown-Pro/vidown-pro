// The whole app, feature by feature. ONLY=<regex> runs matching sections.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  check,
  finish,
  launch,
  makeClip,
  sendBytes,
  serve,
  streams,
  workDir,
  writeSettings
} from './lib.mjs'

const { S, ud, dl, fl } = workDir()
const media = makeClip(join(S, 'clip.webm'))
const blob = Buffer.alloc(12 * 1024 * 1024, 7)
let listSize = 3
let refuse = false
const PORT = 5877
const B = `http://127.0.0.1:${PORT}`
const server = serve((req, res) => {
  const path = req.url.split('?')[0]
  const name = path.split('/').pop()
  const page = (title, body) =>
    res
      .writeHead(200, { 'Content-Type': 'text/html' })
      .end(`<!doctype html><title>${title}</title><body>${body}`)
  if (path === '/one') return page('Single clip', '<video src="/m/one.webm"></video>')
  if (path.startsWith('/q'))
    return page('Queue ' + name, `<video src="/m/slow-${name}.webm"></video>`)
  if (path === '/many')
    return page(
      'My series',
      Array.from({ length: listSize }, (_, i) => `<video src="/m/ep${i + 1}.webm"></video>`).join(
        ''
      )
    )
  if (path === '/gone') return page('Gone clip', '<video src="/m/gone.webm"></video>')
  if (path === '/nothing') return page('No video', 'hello')
  if (path.includes('gone') && refuse) return res.writeHead(403).end()
  const file = path.startsWith('/f/')
  sendBytes(req, res, file ? blob : media, file ? 'application/zip' : 'video/webm')
}, PORT)

writeSettings(ud, {
  downloadDir: dl,
  fileDownloadDir: fl,
  theme: 'light',
  watchClipboard: false,
  notifications: false
})
let app
let w
const errors = []
const open = async () => {
  app = await launch(ud)
  w = await app.firstWindow()
  w.on('pageerror', (e) => errors.push(e.message))
  w.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  w.setDefaultTimeout(12_000)
  await w.locator('main').waitFor({ timeout: 60_000 })
  await w.waitForTimeout(800)
}
const close = async () => {
  await app.evaluate(({ app }) => app.exit(0)).catch(() => {})
  await new Promise((r) => setTimeout(r, 800))
}
/** A key pressed the way a person does it: held for a moment. */
const arrow = async () => {
  await w.keyboard.press('ArrowRight', { delay: 120 })
  await w.waitForTimeout(200)
}
const shot = (n) => w.screenshot({ path: join(S, `${n}.png`) })
const section = async (title, fn) => {
  if (process.env.ONLY && !new RegExp(process.env.ONLY).test(title)) return
  console.log(`\n== ${title}`)
  try {
    await fn()
  } catch (e) {
    check(`${title} (stopped)`, false, e.message.split('\n').slice(0, 3).join(' '))
    await shot(`fail-${title.replace(/\W+/g, '-')}`).catch(() => {})
    await w.keyboard.press('Escape').catch(() => {})
    await w.keyboard.press('Escape').catch(() => {})
  }
}
const state = () => w.evaluate(() => window.api.getState())
const until = async (ok, ms = 40_000) => {
  const end = Date.now() + ms
  for (;;) {
    const s = await state()
    if (ok(s.jobs, s)) return s
    if (Date.now() > end)
      throw new Error(
        'timeout; jobs: ' +
          s.jobs.map((j) => `${j.title}:${j.status}:${j.error?.message ?? ''}`).join(', ')
      )
    await w.waitForTimeout(250)
  }
}
const finished = (n) => (j) =>
  j.length === n && j.every((x) => ['completed', 'failed'].includes(x.status))
const btn = (name, root = w) => root.getByRole('button', { name, exact: true })
const nav = (name) => btn(name, w.getByRole('navigation')).click()
const urlBox = () => w.getByLabel('Video, playlist or file link')
const openLink = async (u) => {
  await urlBox().fill(u)
  await urlBox().press('Enter')
}
const dialog = () => w.getByRole('dialog')
const preview = async (path, title) => {
  await openLink(B + path)
  await dialog().getByText(title).first().waitFor({ timeout: 30_000 })
}
const addFile = async (path) => {
  await openLink(B + path)
  await dialog().getByRole('textbox').waitFor()
  await btn('Download', dialog()).click()
  await dialog().waitFor({ state: 'hidden' })
}
const row = (title) => w.locator('main li').filter({ hasText: title }).last()
const settings = (patch) => w.evaluate((p) => window.api.updateSettings(p), patch)
const act = (action, ids) => w.evaluate(([a, i]) => window.api.bulkAction(a, i), [action, ids])
const wipe = async () => {
  await act('pauseAll')
  const ids = (await state()).jobs.map((j) => j.id)
  if (ids.length) await act('deleteSelected', ids)
  await w.evaluate(() => window.api.removeHistory())
  await w.waitForTimeout(600)
}
const hhmm = (offsetHours) => {
  const d = new Date(Date.now() + offsetHours * 3_600_000)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

await open()

await section('URL bar', async () => {
  await openLink('not a link')
  check('bad text shows an error', await w.getByText("That doesn't look like a link").isVisible())
  await app.evaluate(({ clipboard }, u) => clipboard.writeText(u), B + '/nothing')
  await btn('Paste').click()
  await dialog().getByText("Couldn't load this link").waitFor({ timeout: 30_000 })
  check('Paste opens the link; a page without video fails clearly', true)
  check('no YouTube wording for another site', !(await dialog().innerText()).includes('YouTube'))
  await w.keyboard.press('Escape')
})

await section('Audio and format choices on a single-file site', async () => {
  await preview('/one', 'Single clip')
  await dialog().getByRole('tab', { name: 'Audio only' }).click()
  await dialog()
    .getByRole('radio', { name: /MP3 192/ })
    .click()
  await btn('Download', dialog()).click()
  let s = await until(finished(1))
  const a = s.jobs[0]
  check('"Audio only" MP3 completes', a.status === 'completed', a.error?.message)
  check(
    'the file really is MP3',
    !!a.filePath && streams(a.filePath).some((x) => x.codec_name === 'mp3'),
    a.filePath
  )
  await preview('/one', 'Single clip')
  check(
    'preview says it was downloaded',
    await dialog()
      .getByText(/Downloaded on/i)
      .isVisible()
  )
  await dialog().getByRole('tab', { name: 'Video', exact: true }).click()
  await dialog().getByRole('radio', { name: 'MKV' }).click()
  await arrow()
  check(
    'arrow keys move between formats',
    (await dialog().getByRole('radio', { name: 'MP4' }).getAttribute('aria-checked')) === 'true'
  )
  await btn('Download', dialog()).click()
  s = await until(finished(2))
  const v = s.jobs.find((x) => x.id !== a.id)
  check('MP4 choice completes', v.status === 'completed', v.error?.message)
  check('WebM that cannot go into MP4 is saved as MKV', !!v.filePath?.endsWith('.mkv'), v.filePath)
  // the window hears about it a moment after the app does
  await w.getByText(/can.t be saved as MP4/).waitFor()
  check('the row says it could not be saved as MP4', true)
  await shot('format-note')
  await wipe()
})

await section('Playlists, history and "Check for new videos"', async () => {
  await preview('/many', 'My series')
  const boxes = dialog().getByRole('list').getByRole('checkbox')
  check('playlist preview lists 3 videos', (await boxes.count()) === 3)
  await boxes.nth(2).click()
  await dialog()
    .getByRole('button', { name: /Download 2 videos/ })
    .click()
  let s = await until(finished(2))
  check(
    '2 picked videos finish',
    s.jobs.every((j) => j.status === 'completed')
  )
  const folder = join(dl, 'My series')
  check('saved in a playlist folder', readdirSync(folder).length === 2, readdirSync(folder).join())
  listSize = 4
  const gid = s.groups[0].id
  const added = (await w.evaluate((g) => window.api.checkPlaylist(g), gid)).added
  check('check adds the unpicked and the new one', added === 2, String(added))
  s = await until(finished(4))
  const first = s.jobs.sort((a, b) => a.queueOrder - b.queueOrder)[0]
  await act('clearCompleted', [first.id])
  let again = (await w.evaluate((g) => window.api.checkPlaylist(g), gid)).added
  check('a cleared video is not queued again', again === 0, String(again))
  await btn('Clear completed').click()
  await until((j) => j.length === 0)
  check('cleared files stay on disk', readdirSync(folder).length === 4)
  listSize = 5
  await nav('History')
  await w.getByRole('heading', { name: 'History' }).waitFor()
  await shot('history')
  check('history lists the 4 downloads', await w.getByText('Downloads: 4').isVisible())
  await btn('Check for new videos').click()
  s = await until(finished(1))
  check(
    'a cleared playlist can still be checked, and only the new video comes',
    s.jobs[0].status === 'completed' && s.jobs[0].url.endsWith('ep5.webm'),
    s.jobs.map((j) => j.url).join()
  )
  check('the playlist is back in the list', s.groups.length === 1)
  await w.getByText('Downloads: 5').waitFor()
  await w.getByLabel('Search history').fill('ep3')
  check('history search narrows', await w.getByText('Downloads: 1').isVisible())
  await w.getByLabel('Search history').fill('')
  await btn('Remove from history').first().click()
  await w.getByText('Downloads: 4').waitFor()
  check('one entry can be removed', true)
  await btn('Download again').first().click()
  await dialog().waitFor()
  check('"Download again" opens the link', true)
  await w.keyboard.press('Escape')
  await btn('Clear history').click()
  await btn('Cancel', dialog()).click()
  check('Cancel keeps the history', await w.getByText('Downloads: 4').isVisible())
  await btn('Clear history').click()
  await btn('Clear history', dialog()).click()
  await w.getByText('Nothing downloaded yet').waitFor()
  check('clearing history leaves the files', readdirSync(folder).length === 5)
  await nav('Downloads')
  await btn('Pause all')
    .click({ trial: true })
    .catch(() => {})
  await wipe()
  listSize = 3
})

await section('Delete removes an empty playlist folder', async () => {
  rmSync(join(dl, 'My series'), { recursive: true, force: true }) // left by the section above
  await preview('/many', 'My series')
  await dialog()
    .getByRole('button', { name: /Download 3 videos/ })
    .click()
  const s = await until(finished(3))
  await act(
    'deleteSelected',
    s.jobs.map((j) => j.id)
  )
  await w.waitForTimeout(800)
  check('files and the empty folder are gone', !existsSync(join(dl, 'My series')))
  check(
    'deleted videos are forgotten',
    (await w.evaluate(() => window.api.getHistory())).entries.length === 0
  )
})

await section('Video queue: limit, pause, resume, reorder, cancel, retry', async () => {
  await settings({ maxConcurrent: 1 })
  for (const n of [1, 2, 3]) {
    await preview(`/q${n}`, `Queue q${n}`)
    await btn('Download', dialog()).click()
    await dialog().waitFor({ state: 'hidden' })
  }
  let s = await until((j) => j.some((x) => x.status === 'downloading'))
  const by = (n) => s.jobs.find((j) => j.title.startsWith(`Queue q${n}`))
  check('only 1 runs at a time', s.jobs.filter((j) => j.status === 'queued').length === 2)
  await row('Queue q3').getByRole('button', { name: 'More actions' }).click()
  await w.getByRole('menuitem', { name: 'Move to top' }).click()
  await row('Queue q1').getByRole('button', { name: 'Pause', exact: true }).click()
  s = await until(
    (j) =>
      j.find((x) => x.title.startsWith('Queue q1')).status === 'paused' &&
      j.some((x) => ['starting', 'downloading'].includes(x.status))
  )
  check('pause frees the slot for the moved-up one', by(3).status !== 'queued')
  await btn('Pause all').click()
  s = await until((j) => j.every((x) => x.status === 'paused'))
  check('Pause all', true)
  await btn('Resume all').click()
  s = await until((j) => j.some((x) => x.status === 'downloading' && x.progress?.downloaded > 0))
  check('Resume all', true)
  const running = s.jobs.find((x) => x.status === 'downloading')
  const cancel = () => row(running.title).getByRole('button', { name: 'Cancel', exact: true })
  await cancel().click()
  await dialog().getByText('Cancel this download?').waitFor()
  await btn('Keep it', dialog()).click()
  check(
    'cancel asks first; "Keep it" changes nothing',
    (await state()).jobs.find((x) => x.id === running.id).status !== 'cancelled'
  )
  await cancel().click()
  await btn('Cancel download', dialog()).click()
  await until((j) => j.find((x) => x.id === running.id).status === 'cancelled')
  check('confirmed cancel erases partial files', !existsSync(running.tempDir))
  await row(running.title).getByRole('button', { name: 'Retry' }).click()
  await until((j) =>
    ['queued', 'starting', 'downloading'].includes(j.find((x) => x.id === running.id).status)
  )
  check('retry queues it again', true)
  await wipe()
  await settings({ maxConcurrent: 2 })
})

await section('File downloads: 3 slots', async () => {
  for (const n of [1, 2, 3, 4]) await addFile(`/f/slow-${n}.zip`)
  const s = await until((j) => j.filter((x) => x.status === 'downloading').length === 3)
  check('files run 3 at a time', s.jobs.filter((j) => j.status === 'queued').length === 1)
  await wipe()
  check('delete removed unfinished files', !readdirSync(fl).some((f) => f.endsWith('.zip')))
})

await section('Download hours', async () => {
  await addFile('/f/slow-night.zip')
  await until((j) => j[0]?.progress?.downloaded > 100_000)
  await settings({ scheduleFrom: hhmm(2), scheduleTo: hhmm(3), scheduleEnabled: true })
  await until((j) => j[0].status === 'queued')
  check('outside the hours a running download goes back to the queue', true)
  check('a banner says why', await w.getByText(/Downloads wait until/).isVisible())
  await shot('hold')
  check(
    'the row does not say it waits for a free slot',
    await w.getByText('Waiting to be allowed to download').isVisible()
  )
  await w.waitForTimeout(4000)
  check('and stays there', (await state()).jobs[0].status === 'queued')
  await btn('Turn off schedule').click()
  await until((j) => j[0].status === 'downloading')
  check('"Turn off schedule" starts it again', true)
  const had = (await state()).jobs[0].progress.downloaded
  check('it continued, not restarted', !(await state()).jobs[0].restartedFromZero, String(had))
  await wipe()
})

await section('Data used', async () => {
  const before = (await state()).status.usage.today
  await addFile('/f/meter.zip')
  await until(finished(1))
  await w.waitForTimeout(4000)
  const used = (await state()).status.usage.today - before
  check('a 12 MB file counts about 12 MB', used > 11e6 && used < 14e6, String(used))
  check('the status bar shows it', /Today: .*MB/.test(await w.locator('footer').innerText()))
  await wipe()
})

await section('When downloads finish', async () => {
  await app.evaluate(({ dialog }) => {
    globalThis.asked = []
    globalThis.answer = 0
    dialog.showMessageBox = async (_w, o) => (
      globalThis.asked.push(o.message),
      { response: globalThis.answer }
    )
  })
  const choose = async (name) => {
    await w.getByTitle('When downloads finish').click()
    await w.getByRole('menuitemradio', { name }).click()
  }
  await choose('Sleep')
  check('the choice is shown', await w.getByText('Sleep when done').isVisible())
  await addFile('/f/sleep.zip')
  await until(finished(1))
  await w.waitForTimeout(1000)
  const asked = await app.evaluate(() => globalThis.asked)
  check('asks before sleeping', asked.length === 1 && /sleep/i.test(asked[0]), asked.join())
  check('works once, then off', (await state()).status.whenDone === 'none')
  await addFile('/f/again.zip')
  await until(finished(2))
  check('not asked again', (await app.evaluate(() => globalThis.asked.length)) === 1)
  await app.evaluate(() => (globalThis.answer = 1))
  await choose('Shut down')
  await addFile('/f/off.zip')
  await until(finished(3))
  await w.waitForTimeout(1500)
  const logs = readdirSync(join(ud, 'logs'))
    .map((f) => readFileSync(join(ud, 'logs', f), 'utf8'))
    .join('')
  check('confirmed shut down is skipped in tests', logs.includes('power action skipped'))
  await wipe()
})

await section('Expired video link', async () => {
  refuse = false
  await preview('/gone', 'Gone clip')
  refuse = true
  await btn('Download', dialog()).click()
  const s = await until((j) => j[0]?.error, 60_000)
  const e = s.jobs[0].error
  check('says the link expired, not that YouTube changed', e.kind === 'expired', e.message)
  await wipe()
  refuse = false
})

await section('Offline', async () => {
  await app.evaluate(({ net }) => {
    globalThis.real = net.isOnline
    net.isOnline = () => false
  })
  await w.getByText(/Offline/).waitFor({ timeout: 8000 })
  await addFile('/f/offline.zip')
  await w.waitForTimeout(2500)
  check('offline: nothing starts', (await state()).jobs[0].status === 'queued')
  await app.evaluate(({ net }) => (net.isOnline = globalThis.real))
  await until((j) => j[0].status === 'completed')
  check('back online: it starts', true)
  await wipe()
})

await section('Row actions: open, show in folder, remove', async () => {
  await app.evaluate(({ shell }) => {
    globalThis.calls = []
    shell.openPath = async (p) => (globalThis.calls.push(p), '')
    shell.showItemInFolder = (p) => globalThis.calls.push(p)
  })
  await addFile('/f/doc.zip')
  const s = await until((j) => j[0]?.status === 'completed')
  await row('doc.zip').getByRole('button', { name: 'Open', exact: true }).click()
  await row('doc.zip').getByRole('button', { name: 'Show in folder' }).click()
  await w.waitForTimeout(400)
  const calls = await app.evaluate(() => globalThis.calls)
  check(
    'both get the saved path',
    calls.length === 2 && calls.every((c) => c === s.jobs[0].filePath)
  )
  await row('doc.zip').getByRole('button', { name: 'More actions' }).click()
  await w.getByRole('menuitem', { name: 'Remove from list' }).click()
  await w.waitForTimeout(500)
  check(
    'remove keeps the file',
    (await state()).jobs.length === 0 && existsSync(s.jobs[0].filePath)
  )
  await wipe()
})

await section('Selection, delete dialog, filters and search', async () => {
  for (const n of ['alpha', 'beta']) await addFile(`/f/${n}.zip`)
  await until(finished(2))
  const all = w.getByRole('group', { name: 'Download actions' }).getByRole('checkbox')
  check('Delete is off with nothing selected', await btn('Delete').isDisabled())
  await w.getByRole('checkbox', { name: 'Select alpha.zip' }).click()
  check('some selected', (await all.getAttribute('data-state')) === 'indeterminate')
  await btn('Delete').click()
  await dialog().waitFor()
  await w.keyboard.press('Enter')
  check('Enter by habit deletes nothing', (await state()).jobs.length === 2)
  await w.getByLabel('Search downloads').fill('alp')
  await w.waitForTimeout(300)
  check('search narrows the list', (await w.locator('main ul li').count()) === 1)
  await w.getByLabel('Search downloads').fill('zzz')
  check('no match shows an empty state', await w.getByText('Nothing here').isVisible())
  await w.getByLabel('Search downloads').fill('')
  await w.getByRole('tab', { name: /All/ }).click()
  await arrow()
  check(
    'arrow keys move between filter tabs',
    (await w.getByRole('tab', { name: /Active/ }).getAttribute('aria-selected')) === 'true'
  )
  await w.getByRole('tab', { name: /Completed/ }).click()
  check('Completed tab shows 2', (await w.locator('main ul li').count()) === 2)
  await w.getByRole('tab', { name: /All/ }).click()
  await shot('list')
  await wipe()
})

await section('Mini window', async () => {
  const opened = app.waitForEvent('window')
  await btn('Mini window').click()
  const m = await opened
  await addFile('/f/slow-mini.zip')
  await m.getByText('slow-mini.zip').waitFor({ timeout: 10_000 })
  check('mini window shows the live download', true)
  await m
    .getByRole('button', { name: /close/i })
    .click()
    .catch(() => {})
  await w.waitForTimeout(500)
  check('mini window closes', app.windows().length === 1)
  await wipe()
})

await section('Settings are saved and survive a restart', async () => {
  const picked = join(S, 'Picked')
  mkdirSync(picked, { recursive: true })
  await app.evaluate(
    ({ dialog }, p) => (dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] })),
    picked
  )
  await nav('Settings')
  await btn('Change…').first().click()
  await w
    .getByRole('radiogroup', { name: /Simultaneous/ })
    .getByRole('radio', { name: '4' })
    .click()
  await arrow()
  await w
    .getByRole('radiogroup', { name: /onnections/ })
    .getByRole('radio', { name: '16' })
    .click()
  const switches = w.getByRole('switch')
  for (let i = 0; i < (await switches.count()); i++) await switches.nth(i).click()
  await w.getByLabel('From', { exact: true }).fill('22:15')
  await w.getByLabel('To', { exact: true }).fill('05:45')
  for (const [label, option] of [
    [/Speed/, '512 KB/s'],
    [/etries/, '5'],
    [/preset/i, 'MP3 192']
  ]) {
    await w.getByRole('combobox', { name: label }).click()
    await w.getByRole('option', { name: option, exact: true }).click()
  }
  await w.getByRole('radio', { name: 'Dark' }).click()
  await w.waitForTimeout(800)
  await w.screenshot({ path: join(S, 'settings.png'), fullPage: true })
  const before = (await state()).settings
  await close()
  await open()
  const after = (await state()).settings
  check('settings survive a restart', JSON.stringify(before) === JSON.stringify(after))
  const wanted = {
    downloadDir: picked,
    maxConcurrent: 5,
    fileConnections: 16,
    speedLimitKBps: 512,
    autoRetries: 5,
    defaultPresetId: 'mp3-192',
    theme: 'dark',
    scheduleEnabled: true,
    scheduleFrom: '22:15',
    scheduleTo: '05:45',
    pauseOnMetered: true
  }
  const wrong = Object.entries(wanted).filter(([k, v]) => after[k] !== v)
  check(
    'every change is in place',
    !wrong.length,
    JSON.stringify(wrong.map(([k]) => [k, after[k]]))
  )
  await settings({
    downloadDir: dl,
    speedLimitKBps: 0,
    theme: 'light',
    watchClipboard: false,
    notifications: false,
    closeToTray: true,
    captureBrowserDownloads: true,
    scheduleEnabled: false,
    pauseOnMetered: false,
    maxConcurrent: 2
  })
  const bad = await w.evaluate(() =>
    window.api.updateSettings({ scheduleFrom: '25:99' }).then(
      () => 'accepted',
      (e) => e.message
    )
  )
  check('a bad value is refused', bad !== 'accepted')
  await nav('Downloads')
})

await section('Crash mid-download, then resume', async () => {
  await addFile('/f/slow-crash.zip')
  let s = await until((j) => j[0]?.progress?.downloaded > 1_000_000, 30_000)
  const had = s.jobs[0].progress.downloaded
  // the app's own main process, killed hard as a crash would
  const pid = await app.evaluate(() => process.pid)
  execFileSync('taskkill', ['/PID', String(pid), '/F'])
  await new Promise((r) => setTimeout(r, 3000))
  await open()
  s = await state()
  const j = s.jobs[0]
  check(
    'after a crash it is "interrupted" with a banner',
    j.status === 'interrupted' && (await w.getByText(/was interrupted/).isVisible())
  )
  check(
    '"can resume from" matches what was fetched',
    j.resumeBytes < had * 2,
    `had ${had}, says ${j.resumeBytes}`
  )
  await w.getByRole('status').getByRole('button', { name: 'Resume all' }).click()
  await until((x) => x[0].status === 'downloading')
  await w.waitForTimeout(1500)
  s = await state()
  check(
    'resumes from the partial file',
    !s.jobs[0].restartedFromZero && s.jobs[0].progress.downloaded >= had * 0.8
  )
  await wipe()
})

await section('Accessibility: every control has a name', async () => {
  for (const view of ['Downloads', 'History', 'Settings']) {
    await nav(view)
    await w.waitForTimeout(300)
    const unnamed = await w.evaluate(() =>
      [
        ...document.querySelectorAll(
          'button, input, [role=switch], [role=checkbox], [role=combobox]'
        )
      ]
        .filter(
          (e) =>
            e.offsetParent &&
            !(
              e.getAttribute('aria-label') ||
              e.getAttribute('aria-labelledby') ||
              e.innerText?.trim() ||
              e.closest('label')?.innerText.trim() ||
              e.getAttribute('title')
            )
        )
        .map((e) => e.outerHTML.slice(0, 90))
    )
    check(`${view}: no unnamed controls`, !unnamed.length, unnamed.join(' || '))
  }
  await nav('Downloads')
})

await section('Arabic', async () => {
  await addFile('/f/arabic.zip')
  await until(finished(1))
  await settings({ language: 'ar' })
  await w.setViewportSize({ width: 1100, height: 700 })
  await w.waitForTimeout(800)
  await shot('arabic-downloads')
  const bar = await w.getByRole('group', { name: 'إجراءات التنزيلات' }).boundingBox()
  check('the action bar is one row', bar.height < 70, String(bar.height))
  await btn('السجل', w.getByRole('navigation')).click()
  await w.waitForTimeout(500)
  await shot('arabic-history')
  await btn('الإعدادات', w.getByRole('navigation')).click()
  await w.waitForTimeout(500)
  await w.screenshot({ path: join(S, 'arabic-settings.png'), fullPage: true })
  check('right to left', (await w.evaluate(() => document.documentElement.dir)) === 'rtl')
  await settings({ language: 'en' })
  await btn('Downloads', w.getByRole('navigation')).click()
  await wipe()
})

await section('A big list (1,000 downloads)', async () => {
  await close()
  const options = {
    mode: 'video',
    maxHeight: 720,
    container: 'mkv',
    audioFormat: 'mp3',
    mp3Kbps: 192,
    subtitles: { enabled: false, langs: ['en'], includeAuto: false, embed: true }
  }
  const jobs = Array.from({ length: 1000 }, (_, i) => ({
    id: `b${i}`,
    key: `b${i}`,
    url: `${B}/f/${i}.zip`,
    title: `Video number ${i}`,
    options,
    outDir: dl,
    tempDir: join(dl, '.t', `b${i}`),
    status: 'completed',
    queueOrder: i,
    attempts: 0,
    createdAt: i,
    finishedAt: i + 1
  }))
  writeFileSync(join(ud, 'jobs.json'), JSON.stringify({ jobs, groups: [] }))
  // as on the first start after an update: no history yet, so the list is taken into it
  for (const f of ['history.json', 'history.json.bak']) rmSync(join(ud, f), { force: true })
  let t = Date.now()
  await open()
  await w.getByText('Video number 999', { exact: true }).waitFor({ timeout: 60_000 })
  const opened = Date.now() - t - 800
  check('opens in under 5 s', opened < 5000, `${opened} ms`)
  const box = w.getByRole('group', { name: 'Download actions' }).getByRole('checkbox')
  t = Date.now()
  await box.click()
  await w.getByText('1000 selected').waitFor({ timeout: 30_000 })
  check('select all answers in under 1 s', Date.now() - t < 1000, `${Date.now() - t} ms`)
  await box.click()
  t = Date.now()
  await btn('Clear completed').click()
  await until((j) => j.length === 0, 60_000)
  check('clearing 1,000 takes under 5 s', Date.now() - t < 5000, `${Date.now() - t} ms`)
  t = Date.now()
  await nav('History')
  await w.getByText('Downloads: 1000').waitFor()
  check('history with 1,000 opens in under 2 s', Date.now() - t < 2000, `${Date.now() - t} ms`)
})

check('no errors in the page', !errors.length, errors.slice(0, 5).join(' | '))
await close()
server.close()
finish()
