// Downloads the tools the app bundles into resources/bin (skips files that already exist).
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const bin = join(dirname(fileURLToPath(import.meta.url)), '..', 'resources', 'bin')
mkdirSync(bin, { recursive: true })

const sources = [
  { files: ['yt-dlp.exe'], url: 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe' },
  { files: ['deno.exe'], url: 'https://github.com/denoland/deno/releases/latest/download/deno-x86_64-pc-windows-msvc.zip' },
  {
    files: ['ffmpeg.exe', 'ffprobe.exe'],
    url: 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip'
  }
]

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

for (const { files, url } of sources) {
  if (files.every((f) => existsSync(join(bin, f)))) {
    console.log(`ok      ${files.join(', ')}`)
    continue
  }
  console.log(`fetch   ${url}`)
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`)
  const data = Buffer.from(await res.arrayBuffer())
  if (!url.endsWith('.zip')) {
    writeFileSync(join(bin, files[0]), data)
    continue
  }
  const work = mkdtempSync(join(tmpdir(), 'ytd-bin-'))
  try {
    const zip = join(work, 'download.zip')
    writeFileSync(zip, data)
    // Windows' own bsdtar reads zips; Git Bash's GNU tar would treat "C:" as a remote host
    execFileSync(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', zip, '-C', work])
    for (const f of files) {
      const found = findFile(work, f)
      if (!found) throw new Error(`${f} not found in ${url}`)
      copyFileSync(found, join(bin, f))
    }
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}
console.log('done')
