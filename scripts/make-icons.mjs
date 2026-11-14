// Builds the app icons from resources/logo.png using the bundled ffmpeg (`npm run make-icons`).
// The logo is an opaque square with a black margin around a rounded tile, so we crop the tile
// and cut its corners to transparent. CROP/RADIUS were measured for the current logo.png.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const ffmpeg = join(root, 'resources', 'bin', 'ffmpeg.exe')
const SRC = join(root, 'resources', 'logo.png')
const CROP = { x: 76, y: 70, size: 1100 }
const RADIUS = 230 // a bit larger than the tile's own corner so no black survives

const work = mkdtempSync(join(tmpdir(), 'ytd-icons-'))
const run = (args) => execFileSync(ffmpeg, ['-v', 'error', '-y', ...args])
try {
  const S = CROP.size
  const far = S - 1 - RADIUS
  const inside = `lte(pow(max(max(${RADIUS}-X,X-${far}),0),2)+pow(max(max(${RADIUS}-Y,Y-${far}),0),2),${RADIUS * RADIUS})`
  const master = join(work, 'master.png')
  run(['-i', SRC, '-vf', `crop=${S}:${S}:${CROP.x}:${CROP.y},format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(${inside},255,0)'`, master])

  const png = (size) => {
    const out = join(work, `${size}.png`)
    run(['-i', master, '-vf', `scale=${size}:${size}:flags=lanczos`, out])
    return readFileSync(out)
  }

  const targets = [
    [join(root, 'build', 'icon.png'), 512], // electron-builder / installer
    [join(root, 'resources', 'icon.png'), 256], // window + taskbar icon
    [join(root, 'src', 'renderer', 'src', 'assets', 'logo.png'), 128] // sidebar
  ]
  for (const [file, size] of targets) {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, png(size))
  }

  // Multi-size .ico with PNG-compressed entries (supported since Windows Vista).
  const sizes = [16, 24, 32, 48, 64, 128, 256]
  const images = sizes.map(png)
  const header = Buffer.alloc(6 + 16 * sizes.length)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(sizes.length, 4)
  let offset = header.length
  sizes.forEach((s, i) => {
    const e = 6 + 16 * i
    header.writeUInt8(s === 256 ? 0 : s, e)
    header.writeUInt8(s === 256 ? 0 : s, e + 1)
    header.writeUInt16LE(1, e + 4) // planes
    header.writeUInt16LE(32, e + 6) // bits per pixel
    header.writeUInt32LE(images[i].length, e + 8)
    header.writeUInt32LE(offset, e + 12)
    offset += images[i].length
  })
  writeFileSync(join(root, 'build', 'icon.ico'), Buffer.concat([header, ...images]))
  console.log('icons written')
} finally {
  rmSync(work, { recursive: true, force: true })
}
