// VIDown Pro browser extension. When the browser starts a download, pause it and ask the app
// (through its native messaging host). The app answers with the user's choice in its popup:
//   download -> the app took it: cancel and erase the browser's copy
//   browser  -> resume the browser's own download
//   cancel   -> cancel it
// Anything going wrong (app missing, no answer) resumes the browser's download, so nothing is lost.

const HOST = 'com.vidownpro.app'
const GIVE_UP_MS = 10 * 60 * 1000 // the popup waits for the user; after this the browser takes over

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
      ? 'VIDown Pro is catching downloads. Click to turn off.'
      : 'VIDown Pro is off. Click to catch downloads again.'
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

chrome.downloads.onCreated.addListener(async (item) => {
  const url = item.finalUrl || item.url
  // blob:/data: links only exist inside the page; the app can't fetch them
  if (!/^https?:/i.test(url) || item.state !== 'in_progress' || !(await isOn())) return
  try {
    await chrome.downloads.pause(item.id) // paused, not cancelled: it can still be handed back intact
  } catch {
    return // already finished (a tiny file) or not pausable: leave it to the browser
  }
  const id = String(item.id)
  waiting.set(id, { downloadId: item.id, timer: setTimeout(() => giveBack(id), GIVE_UP_MS) })
  // the app keeps each cookie tied to its own site, so a redirect elsewhere never gets your login
  const cookies = await chrome.cookies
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
  try {
    connect().postMessage({
      type: 'download',
      id,
      url,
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
