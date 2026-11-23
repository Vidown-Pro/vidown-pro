# VIDown Pro

A Windows desktop app for downloading **YouTube videos and whole playlists**, and **any file from the web**, with a clean interface and a browser extension that hands the downloads you start in your browser over to the app.

It is a friendly front end for two proven open-source tools: [yt-dlp](https://github.com/yt-dlp/yt-dlp) (YouTube) and [aria2](https://github.com/aria2/aria2) (files), with [FFmpeg](https://ffmpeg.org/) for merging and converting.

## What it does

### YouTube videos and playlists
- **Preview before you download:** paste a link and see the video or the whole playlist with a checkbox list, quality options with honest size estimates, and subtitles.
- **Formats:** video as MKV, MP4 or WebM at the quality you pick; audio as M4A, Opus or MP3 (with cover art and tags). Presets remember your favourite setups.
- **Playlists:** pick which videos to download, number the files in playlist order, and use "Check for new videos" to fetch only what was added since last time. Videos you already downloaded start unchecked.
- **Extras:** chapters and cover image embedded, optional SponsorBlock (mark or cut sponsor segments), speed limit.

### Any file, any link
- Paste, drop or copy a link to a file (an installer, a zip, an image, a PDF…). A dialog shows the name, size and a **Save to** folder before anything downloads.
- Files download over several connections at once, so they are usually faster, and they can be paused and resumed.
- A file is never overwritten: a second copy is saved as `name (1).ext`.

### Browser downloads (Chrome and Edge)
- A small browser extension catches downloads you start in the browser. A popup from VIDown Pro appears with the file name, size and a **Save to** folder.
  - **Download:** VIDown Pro fetches the file, using your browser's login cookies, so links behind a login work.
  - **Use browser:** the browser carries on as normal.
  - **Cancel:** nothing is downloaded.
- If anything goes wrong, the browser finishes the download itself, so a download is never lost.
- The toolbar button turns catching off in one browser; a Settings switch turns it off everywhere.

### Built to be reliable
- Downloads are saved jobs. They survive pausing, network drops, closing the app, crashes and restarts, and resume from the partial file.
- Automatic retries on network problems; nothing starts while you are offline.
- A download is only marked **completed** when the file is really there.
- Pause, resume, retry, cancel, reorder, and run in the system tray with a small always-on-top mini window.
- Update yt-dlp from inside the app when YouTube changes something.
- English and Arabic (right-to-left) interface; light and dark themes.

## Install

1. Download the latest `VIDown Pro-<version>-setup.exe` from the [Releases page](https://github.com/cl0ny070/vidown-pro/releases) and run it. It installs for your user account only, with no admin prompt. (No installer there yet? Build it yourself, see below.)
2. Installing a newer version over an old one keeps your settings and download list. They live in `%APPDATA%\VIDown Pro`, not in the install folder.
3. To catch browser downloads, open **Settings → Browser → Set up Chrome** (or **Edge**) and follow the four steps. You add the extension once per browser.

Windows 11 is the supported system. The installer is not code-signed, so Windows SmartScreen may show "Windows protected your PC" the first time. Choose **More info → Run anyway**.

## Build from source

Requires Windows, [Node.js](https://nodejs.org/) (developed with v24), and an internet connection for the first setup.

```bash
npm install
npm run fetch-bin     # downloads yt-dlp, Deno, FFmpeg and aria2c into resources/bin (versions pinned, checksums verified)
npm run dev           # run the app in development
npm run build:win     # build the installer into dist/
```

Other commands:

| Command | What it does |
|---|---|
| `npm test` | Unit tests |
| `npm run test:smoke` | Real-download tests: yt-dlp needs internet; the file tests use a local server |
| `npm run typecheck` | Type-check the main process and the interface |
| `npm run lint` | Lint |
| `npm run make-icons` | Rebuild the app and extension icons from `resources/logo.png` |

To upgrade a bundled tool, change its URL and SHA-256 in [scripts/fetch-binaries.mjs](scripts/fetch-binaries.mjs).

## How it is built

- **Electron + React 19 + TypeScript**, bundled with electron-vite; Tailwind v4 and shadcn/ui for the interface.
- **The download engine runs in Electron's main process.** One yt-dlp or aria2c process per download, with job state saved to JSON files using atomic writes. The interface only mirrors that state, so downloads never depend on the window being open.
- **The browser extension** (`extension/`, Manifest V3, plain JavaScript) talks to the app through Chrome's native messaging: a small host script relays to a named pipe in the app, and starts the app in the tray if it is closed.

```
src/main/        download engine, job scheduler, IPC, tray, browser capture
src/renderer/    the React interface
src/shared/      types and helpers used by both
extension/       the Chrome / Edge extension
resources/bin/   bundled tools (downloaded by `npm run fetch-bin`, not committed)
tests/           unit tests and smoke tests
```

## A note on use

yt-dlp and aria2 are legal open-source tools, but YouTube's Terms of Service only allow downloading content you own or have permission to download. Use VIDown Pro for your own content, content you have permission for, or content that is freely licensed. Respect the rights of creators and the terms of the sites you download from.

## Credits

Built on [yt-dlp](https://github.com/yt-dlp/yt-dlp), [aria2](https://github.com/aria2/aria2), [FFmpeg](https://ffmpeg.org/) (LGPL build) and [Deno](https://deno.com/). These tools are downloaded at build time and keep their own licenses; the installer ships their license texts and source links in [THIRD-PARTY-NOTICES.txt](build/THIRD-PARTY-NOTICES.txt).

## License

[MIT](LICENSE)
