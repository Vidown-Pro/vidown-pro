# VIDown Pro

A free Windows app for downloading **videos, whole playlists and any file from the web**. It comes with a Chrome and Edge extension that sends your browser's downloads and videos straight to the app.

## Features

### YouTube videos and playlists

- See the video or the whole playlist before downloading, and tick only the videos you want.
- Pick the quality, with estimated sizes. Save video as MKV, MP4 or WebM, or audio only as M4A, Opus or MP3.
- Save your favourite choices as presets.
- Subtitles, inside the video or as separate `.srt` files.
- Chapters and cover image saved with the file.
- Mark or cut sponsor segments (SponsorBlock).
- Playlists get their own folder, with optional numbering in playlist order.
- **Check for new videos** fetches only what was added since last time.

### Videos on other websites

- A **Download with VIDown Pro** button appears on video players. Choose a quality or **Audio only (MP3)** without leaving the page.
- Right-click a link, picture, video or page and choose **Download with VIDown Pro**.
- For videos behind a login, the app uses your browser's session.

### Any file

- Installers, archives, documents, images and more: paste, drop or copy the link.
- Check the name, size and folder before anything downloads.
- Several connections per file for faster downloads, with pause and resume.
- Existing files are never overwritten.

### Browser downloads

- Downloads you start in Chrome or Edge open in a small VIDown Pro window first. Choose **Download**, **Use browser** or **Cancel**.
- If the app can't take a download, the browser finishes it as usual.

### Managing downloads

- Pause, resume, retry, cancel and reorder, one at a time or many together.
- Downloads continue where they stopped after a network drop, a restart or a crash, whenever the server allows it.
- Search and filter the list. **History** remembers what you downloaded, even after the list is cleared.
- Speed limit and a choice of how many downloads run at once.
- **Download hours:** download only during the times you set, for example at night.
- **Mobile data friendly:** wait on metered connections, and see how much data your downloads used.
- **When downloads finish:** put the PC to sleep or shut it down.
- Keeps working in the system tray, with a mini window and notifications.
- English and Arabic, light and dark themes.

## Get started

You need Windows 11. Everything the app uses is included in the installer, so there is nothing else to install.

### 1. Install the app

1. Download `VIDown Pro-<version>-setup.exe` from the [Releases page](https://github.com/cl0ny070/vidown-pro/releases).
2. Run it. It installs for your user account, without asking for an administrator password.
3. The installer is not code-signed yet, so Windows may show **"Windows protected your PC"**. Click **More info → Run anyway**.

### 2. Add the browser extension

Needed for the video button, the right-click menu and catching browser downloads. Do it once in each browser you use.

1. Open VIDown Pro and go to **Settings → Browser**.
2. Click **Set up Chrome** or **Set up Edge**. The extension's folder opens.
3. In your browser, type `chrome://extensions` (or `edge://extensions`) in the address bar and press Enter.
4. Turn on **Developer mode**: top right in Chrome, on the left in Edge.
5. Click **Load unpacked** and choose the folder that opened in step 2. The app shows its location if you need it again.
6. Reload any web pages that were already open.

To check it, download any file in the browser: the VIDown Pro window should appear. **Settings → Browser** then shows **Connected**.

Good to know:

- Your browser may warn you about developer-mode extensions when it starts. This is expected for an extension added this way: choose to keep it.
- The extension's toolbar button turns it off and on in that browser.
- You don't have to open the app first. The extension starts it when needed.

### 3. Start downloading

- Paste a link into the box at the top of the app, or
- use the button on a video player, or
- just download something in your browser.

Your folders, language, theme and everything else are in **Settings**.

## Keeping it working

- **YouTube downloads started failing?** Go to **Settings → Tools → Update yt-dlp**.
- **YouTube asks whether you're a bot?** Wait a while, or lower **Simultaneous downloads** in Settings.
- **Using a phone hotspot?** Mark it as a metered connection in Windows, then turn on **Wait on metered connections**.
- **New version of the app?** Run the new installer. Your settings and downloads are kept. Then click the reload icon on the extension in your browser's extensions page.

## Limitations

- Copy-protected (DRM) video, such as Netflix, can't be downloaded.
- YouTube videos that need you to sign in (private, members-only or age-restricted) can't be downloaded.
- On social feeds, open the video's own page first.
- Not every website is supported.

## Build it yourself

With [Node.js](https://nodejs.org/) 24 on Windows:

```bash
npm install
npm run fetch-bin     # downloads the bundled tools
npm run build:win     # creates the installer in the dist folder
```

## Fair use

Download only your own content, content you have permission for, or freely licensed content. Respect creators' rights and each website's terms, including YouTube's Terms of Service.

## Credits and license

Built on [yt-dlp](https://github.com/yt-dlp/yt-dlp), [aria2](https://github.com/aria2/aria2), [FFmpeg](https://ffmpeg.org/) and [Deno](https://deno.com/), which keep their own [licenses](build/THIRD-PARTY-NOTICES.txt). VIDown Pro is released under the [MIT License](LICENSE).
