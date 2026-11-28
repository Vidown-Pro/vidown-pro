// VIDown Pro browser extension. When the browser starts a download, pause it and ask the app
// (through its native messaging host). The app answers with the user's choice in its popup:
//   download -> the app took it: cancel and erase the browser's copy
//   browser  -> resume the browser's own download
//   cancel   -> cancel it
// Anything going wrong (app missing, no answer) resumes the browser's download, so nothing is lost.

const HOST = 'com.vidownpro.app'
const GIVE_UP_MS = 10 * 60 * 1000 // the popup waits for the user; after this the browser takes over
const NAME_WAIT_MS = 3000

let port = null
/** our message id -> { downloadId, timer } */
const waiting = new Map()

async function isOn() {
  const { on = true } = await chrome.storage.local.get('on')
  return on
}

async function showState() {
  const on = await isOn()
  await chrome.action.setBadgeText({ text: on ? '' : 'OFF' })
  await chrome.action.setBadgeBackgroundColor({ color: '#6b7280' })
  await chrome.action.setTitle({
    title: on
      ? 'VIDown Pro is catching downloads and videos. Click to turn off.'
      : 'VIDown Pro is off. Click to turn it on again.'
  })
}

function settle(id, fn) {
  const w = waiting.get(id)
  if (!w) return
  waiting.delete(id)
  clearTimeout(w.timer)
  fn(w.downloadId).catch(() => {})
  // nothing left to wait for: let the helper process exit
  if (!waiting.size && port) {
    port.disconnect()
    port = null
  }
}

const giveBack = (id) => settle(id, (d) => chrome.downloads.resume(d))

function connect() {
  if (port) return port
  port = chrome.runtime.connectNative(HOST)
  port.onMessage.addListener((m) => {
    if (m.type === 'error') return [...waiting.keys()].forEach(giveBack)
    if (m.type !== 'decision') return
    if (m.action === 'download')
      settle(m.id, async (d) => {
        await chrome.downloads.cancel(d)
        await chrome.downloads.erase({ id: d })
      })
    else if (m.action === 'cancel') settle(m.id, (d) => chrome.downloads.cancel(d))
    else giveBack(m.id)
  })
  port.onDisconnect.addListener(() => {
    // the app isn't installed, or quit: the browser finishes what it started
    port = null
    for (const id of [...waiting.keys()]) giveBack(id)
  })
  return port
}

// The name the browser is going to save a download as: it knows the page's download="..." name and
// the file's type, which the app can't always work out from the link.
const names = new Map() // download id -> { name: Promise, set }

function nameSlot(id) {
  let slot = names.get(id)
  if (!slot) {
    let set
    const name = new Promise((resolve) => (set = resolve))
    slot = { name, set }
    names.set(id, slot)
    setTimeout(() => {
      set(undefined) // no name in time: the app works one out itself
      names.delete(id)
    }, NAME_WAIT_MS)
  }
  return slot
}

// the app keeps each cookie tied to its own site, so a redirect elsewhere never gets your login
function cookiesFor(url) {
  return chrome.cookies
    .getAll({ url })
    .then((cs) =>
      cs.map((c) => ({
        name: c.name,
        value: c.value,
        domain: c.domain,
        path: c.path,
        secure: c.secure,
        hostOnly: c.hostOnly,
        expires: c.expirationDate
      }))
    )
    .catch(() => [])
}

// The button on a video player (video.js) and the right-click menu.
const APP_WAIT_MS = 25000 // the helper may have to start the app first
const QUALITIES_WAIT_MS = 90000 // yt-dlp reads the page before it can list anything

/** One question to the app on its own connection; resolves with its answer, or null. */
function ask(message, waitMs = APP_WAIT_MS) {
  return new Promise((resolve) => {
    let p
    try {
      p = chrome.runtime.connectNative(HOST)
    } catch {
      return resolve(null) // the app isn't installed
    }
    const done = (answer) => {
      clearTimeout(timer)
      p.disconnect()
      resolve(answer)
    }
    const timer = setTimeout(() => done(null), waitMs)
    p.onMessage.addListener(done)
    p.onDisconnect.addListener(() => {
      void chrome.runtime.lastError
      done(null)
    })
    p.postMessage(message)
  })
}

// The video streams each tab has loaded, for pages the app can't read from their address alone.
// Kept in session storage: this worker sleeps between events.
const MAX_KEPT = 30
const MAX_SENT = 5
const streamsKey = (tabId) => `streams:${tabId}`
let streamQueue = Promise.resolve() // one storage change at a time
const inTurn = (fn) => (streamQueue = streamQueue.then(fn).catch(() => {}))

/** 'list' = a stream's playlist (.m3u8 / .mpd); 'file' = a whole video the player loads. */
function streamKind(d) {
  if (d.statusCode >= 400) return
  const type = d.responseHeaders?.find((h) => h.name.toLowerCase() === 'content-type')?.value ?? ''
  if (/mpegurl|dash\+xml/i.test(type) || /\.(m3u8|mpd)$/i.test(new URL(d.url).pathname))
    return 'list'
  // pieces of a stream are fetched by scripts, so they aren't of the player's own 'media' type
  if (d.type === 'media' && /^video\/(mp4|webm)/i.test(type)) return 'file'
}

chrome.webRequest.onHeadersReceived.addListener(
  (d) => {
    const kind = d.tabId >= 0 && streamKind(d)
    if (!kind) return
    inTurn(async () => {
      if (!(await isOn())) return
      const key = streamsKey(d.tabId)
      const { [key]: seen = [] } = await chrome.storage.session.get(key)
      // shortcut: past the limit new ones are ignored, which keeps the first (the quality list); a player
      // that swaps videos without changing the address keeps offering the earlier one
      if (seen.length >= MAX_KEPT || seen.some((s) => s.url === d.url)) return
      seen.push({ url: d.url, origin: d.initiator, frameId: d.frameId, kind })
      await chrome.storage.session.set({ [key]: seen })
    })
  },
  { urls: ['http://*/*', 'https://*/*'], types: ['media', 'xmlhttprequest', 'other'] },
  ['responseHeaders']
)

// a new page in the tab starts a new list
const forgetStreams = (tabId) => inTurn(() => chrome.storage.session.remove(streamsKey(tabId)))
chrome.webRequest.onBeforeRequest.addListener((d) => void forgetStreams(d.tabId), {
  urls: ['http://*/*', 'https://*/*'],
  types: ['main_frame']
})
chrome.tabs.onUpdated.addListener((tabId, change) => change.url && forgetStreams(tabId))
chrome.tabs.onRemoved.addListener(forgetStreams)

/** The streams to try for the player in this frame, likeliest first, with the cookies for each. */
async function streamsFor(tabId, frameId) {
  await streamQueue
  const key = streamsKey(tabId)
  const { [key]: seen = [] } = await chrome.storage.session.get(key)
  const mine = seen.filter((s) => s.frameId === frameId)
  const pool = mine.length ? mine : seen
  // playlists in the order the player asked (the full quality list comes first), then whole files,
  // newest first (adverts load before the video)
  const ordered = [
    ...pool.filter((s) => s.kind === 'list'),
    ...pool.filter((s) => s.kind === 'file').reverse()
  ]
  return Promise.all(
    ordered
      .slice(0, MAX_SENT)
      .map(async (s) => ({ url: s.url, origin: s.origin, cookies: await cookiesFor(s.url) }))
  )
}

/** Everything the app needs to read the page in this frame. */
async function pageMessage(type, url, referrer, tab, frameId) {
  const streams = tab ? await streamsFor(tab.id, frameId).catch(() => []) : []
  return {
    type,
    url,
    referrer: referrer || undefined,
    cookies: await cookiesFor(url),
    userAgent: navigator.userAgent,
    title: tab?.title,
    streams
  }
}

async function fromPlayer(msg, sender) {
  // a player built in a blank or blob: frame has no address of its own: use the tab's
  const url = /^https?:/i.test(msg.url) ? msg.url : sender.tab?.url
  if (msg.type === 'queue') {
    const r = await ask({ type: 'queue', url, quality: msg.quality })
    return r?.type === 'queued' ? r : { ok: false }
  }
  const message = await pageMessage(msg.type, url, msg.referrer, sender.tab, sender.frameId)
  if (msg.type === 'qualities') {
    const r = await ask(message, QUALITIES_WAIT_MS)
    return r?.type === 'qualities' ? { ...r, url } : { ok: false }
  }
  return { ok: (await ask(message))?.type === 'video-ack' }
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!['video', 'qualities', 'queue'].includes(msg?.type)) return
  fromPlayer(msg, sender).then(reply, () => reply({ ok: false }))
  return true // the reply comes later
})

// right-click -> "Download with VIDown Pro"
const MENU = 'vidown-download'
// "Use browser" links this extension is about to download itself: catching them would go round again
const handedBack = new Set()

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU) return
  // a link wins over the picture inside it; a blob: video has no address, so the page stands in
  const target = [info.linkUrl, info.srcUrl].find((u) => /^https?:/i.test(u ?? ''))
  const page = info.frameUrl || info.pageUrl
  if (!target) return void ask(await pageMessage('video', page, undefined, tab, info.frameId))
  const answer = await ask(
    {
      type: 'link',
      id: `menu-${Date.now()}`,
      url: target,
      referrer: page,
      cookies: await cookiesFor(target),
      userAgent: navigator.userAgent
    },
    GIVE_UP_MS
  )
  if (answer?.action !== 'browser') return
  handedBack.add(target)
  await chrome.downloads.download({ url: target }).catch(() => handedBack.delete(target))
})

chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
  nameSlot(item.id).set(item.filename)
  suggest() // keep the browser's choice
})

chrome.downloads.onCreated.addListener(async (item) => {
  const named = nameSlot(item.id).name // before any await, so the name can't be missed
  const url = item.finalUrl || item.url
  // blob:/data: links only exist inside the page; the app can't fetch them.
  // byExtensionId isn't always filled in yet at this point, so the link is remembered too.
  if (handedBack.delete(item.url) || item.byExtensionId === chrome.runtime.id) return
  if (!/^https?:/i.test(url) || item.state !== 'in_progress' || !(await isOn())) return
  try {
    await chrome.downloads.pause(item.id) // paused, not cancelled: it can still be handed back intact
  } catch {
    return // already finished (a tiny file) or not pausable: leave it to the browser
  }
  const id = String(item.id)
  waiting.set(id, { downloadId: item.id, timer: setTimeout(() => giveBack(id), GIVE_UP_MS) })
  const cookies = await cookiesFor(url)
  try {
    connect().postMessage({
      type: 'download',
      id,
      url,
      filename: await named,
      referrer: item.referrer || undefined,
      cookies,
      userAgent: navigator.userAgent
    })
  } catch {
    giveBack(id)
  }
})

// toolbar button: on/off for this browser
chrome.action.onClicked.addListener(async () => {
  await chrome.storage.local.set({ on: !(await isOn()) })
  await showState()
})

chrome.runtime.onStartup.addListener(showState)
chrome.runtime.onInstalled.addListener(async () => {
  chrome.contextMenus.removeAll(() =>
    chrome.contextMenus.create({
      id: MENU,
      title: 'Download with VIDown Pro',
      contexts: ['link', 'image', 'video', 'audio', 'page']
    })
  )
  await showState()
  // say hello once so the app's Settings can show "connected"
  try {
    const p = chrome.runtime.connectNative(HOST)
    p.onMessage.addListener(() => p.disconnect())
    p.onDisconnect.addListener(() => void chrome.runtime.lastError)
    p.postMessage({ type: 'ping' })
  } catch {
    // the app isn't installed yet
  }
})
