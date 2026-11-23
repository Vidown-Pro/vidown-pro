// Downloads the tools the app bundles into resources/bin: pinned versions, checked by SHA-256.
// A tool is fetched again only when its pinned URL changes (recorded in resources/bin/sources.json).
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const bin = join(dirname(fileURLToPath(import.meta.url)), '..', 'resources', 'bin')
mkdirSync(bin, { recursive: true })

// To upgrade: change url + sha256 (GitHub shows the digest next to each release asset).
const sources = [
  {
    files: ['yt-dlp.exe'],
    url: 'https://github.com/yt-dlp/yt-dlp/releases/download/2026.10.26/yt-dlp.exe',
    sha256: 'f5389d3698ecde4ef06f4e6b1ce0294fe9ac1396228c8990b8d3416d6d177a7d'
  },
  {
    files: ['deno.exe'],
    url: 'https://github.com/denoland/deno/releases/download/v2.9.8/deno-x86_64-pc-windows-msvc.zip',
    sha256: 'cba84b26e0df5ae7f74fc66b86a95b866872a86292ebd84fa1e959927edd93bf'
  },
  {
    // "shared" build: ffmpeg.exe and ffprobe.exe share their DLLs instead of each carrying a full copy.
    // LGPL: leaves out the GPL video encoders (x264/x265); yt-dlp only copies video streams, and
    // MP3 (lame), AAC and Opus are all included. A month-end build, which FFmpeg-Builds keeps long-term.
    files: ['ffmpeg.exe', 'ffprobe.exe'],
    dlls: true,
    url: 'https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/autobuild-2026-10-31-12-59/ffmpeg-n8.1.3-27-g8dca1586f4-win64-lgpl-shared-8.1.zip',
    sha256: '5cef7bc48e513f3cee7c881e8b2999d835541edb1846c3e89443a67f8f8556ab'
  },
  {
    // file downloads (several connections per file, resume). The release has no published digest;
    // this hash was taken from the first download (2026-11-24).
    files: ['aria2c.exe'],
    url: 'https://github.com/aria2/aria2/releases/download/release-1.37.0/aria2-1.37.0-win-64bit-build1.zip',
    sha256: '67d015301eef0b612191212d564c5bb0a14b5b9c4796b76454276a4d28d9b288'
  }
]

const manifestPath = join(bin, 'sources.json')
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {}

function findFile(dir, name) {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry)
    if (statSync(p).isDirectory()) {
      const hit = findFile(p, name)
      if (hit) return hit
    } else if (entry.toLowerCase() === name) return p
  }
  return null
}

for (const { files, url, sha256, dlls } of sources) {
  if (manifest[files[0]] === url && files.every((f) => existsSync(join(bin, f)))) {
    console.log(`ok      ${files.join(', ')}`)
    continue
  }
  console.log(`fetch   ${url}`)
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`)
  const data = Buffer.from(await res.arrayBuffer())
  const got = createHash('sha256').update(data).digest('hex')
  if (got !== sha256) throw new Error(`${url}: SHA-256 is ${got}, expected ${sha256}`)
  if (!url.endsWith('.zip')) writeFileSync(join(bin, files[0]), data)
  else {
    const work = mkdtempSync(join(tmpdir(), 'ytd-bin-'))
    try {
      const zip = join(work, 'download.zip')
      writeFileSync(zip, data)
      // Windows' own bsdtar reads zips; Git Bash's GNU tar would treat "C:" as a remote host
      execFileSync(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), [
        '-xf',
        zip,
        '-C',
        work
      ])
      for (const f of files) {
        const found = findFile(work, f)
        if (!found) throw new Error(`${f} not found in ${url}`)
        copyFileSync(found, join(bin, f))
      }
      if (dlls) {
        // DLLs from an older build would sit unused next to the new ones
        for (const f of readdirSync(bin)) if (f.toLowerCase().endsWith('.dll')) rmSync(join(bin, f))
        const dir = dirname(findFile(work, files[0]))
        for (const f of readdirSync(dir))
          if (f.toLowerCase().endsWith('.dll')) copyFileSync(join(dir, f), join(bin, f))
      }
    } finally {
      rmSync(work, { recursive: true, force: true })
    }
  }
  manifest[files[0]] = url
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
}
console.log('done')
