// VIDown Pro: a "Download with VIDown Pro" button on the page's video player. A click lists the
// qualities right there; picking one adds the video to the app. Runs in every frame, so embedded
// players get it too.
;(() => {
  const MIN_WIDTH = 200 // smaller videos are thumbnails and little ads
  const MIN_HEIGHT = 150
  const ar = navigator.language.startsWith('ar')
  const TEXT = ar
    ? {
        download: 'تنزيل عبر VIDown Pro',
        reading: 'جارٍ قراءة الجودات…',
        opening: 'جارٍ فتح VIDown Pro…',
        best: 'أفضل جودة',
        audio: 'الصوت فقط (MP3)',
        more: 'خيارات أخرى في VIDown Pro…',
        added: 'أُضيف إلى VIDown Pro ✓',
        already: 'موجود في القائمة بالفعل',
        failed: 'تعذّر الوصول إلى VIDown Pro',
        reload: 'أعد تحميل الصفحة ثم حاول مجددًا',
        hide: 'إخفاء'
      }
    : {
        download: 'Download with VIDown Pro',
        reading: 'Reading qualities…',
        opening: 'Opening VIDown Pro…',
        best: 'Best quality',
        audio: 'Audio only (MP3)',
        more: 'More options in VIDown Pro…',
        added: 'Added to VIDown Pro ✓',
        already: 'Already in the list',
        failed: "Couldn't reach VIDown Pro",
        reload: 'Reload the page, then try again',
        hide: 'Hide'
      }

  let on = true // the toolbar button turns the extension off
  let hiddenOn = null // the address the user pressed ✕ on; the button comes back on the next page
  let target = null // the video the button sits on
  let ui = null
  let menuOn = null // the address the open quality list belongs to
  const protectedVideos = new WeakSet() // DRM: these can't be downloaded, so no button

  chrome.storage.local.get('on').then((s) => (on = s.on ?? true))
  chrome.storage.onChanged.addListener((c) => {
    if (c.on) on = c.on.newValue
  })
  document.addEventListener('encrypted', (e) => protectedVideos.add(e.target), true)

  /** On YouTube only these pages are one video; elsewhere a playing preview would send the wrong page. */
  function pageHasVideo() {
    if (!/(^|\.)youtube\.com$/.test(location.hostname)) return true
    return /^\/(watch|shorts\/|embed\/|live\/)/.test(location.pathname)
  }

  function usable(v) {
    if (!v.currentSrc || v.mediaKeys || protectedVideos.has(v)) return null
    if (v.muted && v.loop && !v.controls) return null // decoration, e.g. a moving page background
    if (!v.checkVisibility({ checkVisibilityCSS: true })) return null
    const r = v.getBoundingClientRect()
    if (r.width < MIN_WIDTH || r.height < MIN_HEIGHT) return null
    if (r.bottom <= 0 || r.right <= 0 || r.top >= innerHeight || r.left >= innerWidth) return null
    return r
  }

  /** One button per frame: on the video that's playing, otherwise on the biggest one. */
  function pick() {
    let best = null
    for (const v of document.getElementsByTagName('video')) {
      const rect = usable(v)
      if (!rect) continue
      const score = (v.paused ? 0 : 1e9) + rect.width * rect.height
      if (!best || score > best.score) best = { video: v, rect, score }
    }
    return best
  }

  const css = (el, name, value) => el.style.setProperty(name, value, 'important')
  const size = (bytes) => (bytes ? `~${Math.max(1, Math.round(bytes / 1048576))} MB` : '')

  function build() {
    const host = document.createElement('div')
    // inline and !important: the page's stylesheet must not move, hide or restyle it
    css(host, 'all', 'initial')
    css(host, 'position', 'fixed')
    css(host, 'z-index', '2147483647')
    css(host, 'display', 'none')
    // closed: page scripts can't reach the button
    const root = host.attachShadow({ mode: 'closed' })
    root.innerHTML = `<style>
      .box { font:600 13px/1 system-ui,sans-serif; background:#111827; color:#fff;
        border:1px solid #374151; border-radius:8px; box-shadow:0 4px 14px rgb(0 0 0 / .35) }
      .bar { display:flex; gap:2px; padding:3px; white-space:nowrap }
      button { all:unset; cursor:pointer; border-radius:6px; padding:8px 10px }
      button:hover { background:#374151 }
      button:focus-visible { outline:2px solid #60a5fa }
      .go { flex:1 }
      .go::before { content:'▼'; color:#34d399; margin-inline-end:7px; font-size:11px }
      .menu { display:flex; flex-direction:column; padding:3px; border-top:1px solid #374151;
        max-height:min(260px, 60vh); overflow-y:auto }
      .menu[hidden] { display:none }
      .menu button { display:flex; justify-content:space-between; gap:16px; font-weight:500 }
      .menu span { color:#9ca3af; font-variant-numeric:tabular-nums }
    </style>
    <div class="box" dir="${ar ? 'rtl' : 'ltr'}">
      <div class="bar">
        <button class="go" type="button" aria-expanded="false" aria-live="polite"></button>
        <button class="x" type="button">✕</button>
      </div>
      <div class="menu" hidden></div>
    </div>`
    const go = root.querySelector('.go')
    const x = root.querySelector('.x')
    const menu = root.querySelector('.menu')
    go.textContent = TEXT.download
    x.title = TEXT.hide
    x.setAttribute('aria-label', TEXT.hide)
    // the page must not treat these clicks as its own (players pause, some sites open ad tabs)
    for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick'])
      host.addEventListener(type, (e) => e.stopPropagation())

    let busy = false
    const closeMenu = () => {
      menu.hidden = true
      menu.replaceChildren()
      go.setAttribute('aria-expanded', 'false')
      menuOn = null
    }
    /** Shows a result on the button for a moment. */
    const say = (text) => {
      go.textContent = text
      busy = true
      setTimeout(() => {
        go.textContent = TEXT.download
        busy = false
      }, 3000)
    }
    const send = async (message) => {
      try {
        return await chrome.runtime.sendMessage({
          ...message,
          url: location.href,
          // in an embedded player: the page it sits on, which some sites require
          referrer: window === top ? undefined : document.referrer
        })
      } catch {
        return { reload: true } // the extension was reloaded after this page opened
      }
    }
    /** The app's own window, with every option. */
    const openApp = async () => {
      closeMenu()
      busy = true
      go.textContent = TEXT.opening
      const r = await send({ type: 'video' })
      say(r?.ok ? TEXT.download : r?.reload ? TEXT.reload : TEXT.failed)
    }
    const add = async (quality) => {
      closeMenu()
      busy = true
      const r = await send({ type: 'queue', quality })
      if (r?.ok) say(r.added ? TEXT.added : TEXT.already)
      else await openApp() // the app no longer remembers the page: let it read it again
    }
    const item = (label, detail, onClick) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.append(label)
      const s = document.createElement('span')
      s.textContent = detail
      b.append(s)
      b.addEventListener('click', (e) => e.isTrusted && void onClick())
      menu.append(b)
    }
    const showQualities = async () => {
      busy = true
      go.textContent = TEXT.reading
      const address = location.href
      const r = await send({ type: 'qualities' })
      if (location.href !== address) return say(TEXT.download)
      // a playlist, or the page couldn't be read here: the app explains it better
      if (!r?.ok) return r?.reload ? say(TEXT.reload) : openApp()
      busy = false
      go.textContent = TEXT.download
      menuOn = address
      item(TEXT.best, size(r.heights[0]?.size), () => add('best'))
      for (const h of r.heights) item(`${h.height}p`, size(h.size), () => add(h.height))
      item(TEXT.audio, '', () => add('mp3'))
      item(TEXT.more, '', openApp)
      menu.hidden = false
      go.setAttribute('aria-expanded', 'true')
      update()
    }
    x.addEventListener('click', () => {
      closeMenu()
      hiddenOn = location.href
      css(host, 'display', 'none')
    })
    go.addEventListener('click', (e) => {
      if (!e.isTrusted || busy) return // only a real click by the user
      if (menu.hidden) void showQualities()
      else closeMenu()
    })
    host.addEventListener('keydown', (e) => {
      e.stopPropagation()
      if (e.key !== 'Escape') return
      closeMenu()
      go.focus()
    })
    document.addEventListener('pointerdown', (e) => e.target !== host && closeMenu(), true)
    return { host, closeMenu }
  }

  /** Above the player's right corner like a tab; inside it when there's no room above. */
  function place(rect) {
    const { host } = ui
    css(host, 'display', 'block')
    const w = host.offsetWidth
    // placed by the bar alone, so opening the list doesn't move the button
    const h = 36
    const above = rect.top >= h + 4
    const top = above ? rect.top - h - 4 : Math.max(rect.top, 0) + 8
    // clientWidth leaves out the scrollbar, which would otherwise cover the ✕
    const edge = Math.min(innerWidth, document.documentElement.clientWidth || innerWidth)
    const left = Math.max(4, Math.min(rect.right, edge) - w - (above ? 0 : 8))
    css(host, 'top', `${top}px`)
    css(host, 'left', `${left}px`)
  }

  function update() {
    if (menuOn && menuOn !== location.href) ui.closeMenu()
    const show = on && !document.hidden && !document.fullscreenElement && hiddenOn !== location.href
    const found = show && pageHasVideo() ? pick() : null
    // an open list stays put while the player rearranges itself
    if (!found && show && menuOn) return
    target = found
    if (!target) {
      if (ui) css(ui.host, 'display', 'none')
      return
    }
    ui ??= build()
    if (!ui.host.isConnected) document.documentElement.append(ui.host)
    place(target.rect)
  }

  // a timer rather than watching the whole page: players appear, move and resize in too many ways
  setInterval(update, 500)
  addEventListener('scroll', () => target && update(), { capture: true, passive: true })
  addEventListener('resize', () => target && update(), { passive: true })
})()
