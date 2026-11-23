import { copyFile, mkdir, rename, stat, unlink } from 'node:fs/promises'
import { extname, join } from 'node:path'

const ILLEGAL = /[<>:"/\\|?*\x00-\x1f]/g // eslint-disable-line no-control-regex
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i

/** A name Windows accepts as a file name. */
export function safeFileName(name: string): string {
  const s = name
    .replace(ILLEGAL, '_')
    .trim()
    .slice(0, 200)
    .replace(/[. ]+$/, '')
  if (!s) return 'download'
  return RESERVED.test(s) ? `_${s}` : s
}

/** `name`, or `name (1).ext`, `name (2).ext`… — the first that doesn't exist yet. Never overwrites. */
export async function freePath(
  dir: string,
  name: string,
  exists: (p: string) => Promise<boolean>
): Promise<string> {
  const ext = extname(name)
  const base = name.slice(0, name.length - ext.length)
  for (let i = 0; ; i++) {
    const p = join(dir, i ? `${base} (${i})${ext}` : name)
    if (!(await exists(p))) return p
  }
}

const exists = (p: string): Promise<boolean> =>
  stat(p).then(
    () => true,
    () => false
  )

/** Moves a finished download from its temp folder into `outDir`; returns where it ended up. */
export async function moveIntoPlace(
  tempFile: string,
  outDir: string,
  name: string
): Promise<string> {
  await mkdir(outDir, { recursive: true })
  const target = await freePath(outDir, name, exists)
  try {
    await rename(tempFile, target)
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EXDEV') throw e
    await copyFile(tempFile, target) // another drive
    await unlink(tempFile)
  }
  return target
}
