import { copyFile, mkdir, open, rename, unlink, writeFile } from 'node:fs/promises'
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

/**
 * Creates an empty file at `name`, or `name (1).ext`, `name (2).ext`… — the first that doesn't exist yet,
 * and returns its path. Creating it is the check ("wx" fails if it exists), so two downloads finishing
 * together can never get the same name.
 */
export async function claimPath(dir: string, name: string): Promise<string> {
  const ext = extname(name)
  const base = name.slice(0, name.length - ext.length)
  for (let i = 0; ; i++) {
    const p = join(dir, i ? `${base} (${i})${ext}` : name)
    try {
      await (await open(p, 'wx')).close()
      return p
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
    }
  }
}

/** The link as the URL parser reads it: no stray line breaks (they would let a link write its own lines). */
const clean = (u?: string): string | undefined => {
  try {
    return u ? new URL(u).href : undefined
  } catch {
    return undefined
  }
}

/**
 * Tags a downloaded file as "from the internet", the way a browser does (a hidden NTFS stream named
 * Zone.Identifier). Windows then warns before running a program and opens Office documents in Protected
 * View. A drive that can't hold streams (FAT, some network shares) simply goes without.
 */
export async function markFromInternet(
  path: string,
  url: string,
  referrer?: string
): Promise<void> {
  const lines = ['[ZoneTransfer]', 'ZoneId=3']
  const from = clean(referrer)
  if (from) lines.push(`ReferrerUrl=${from}`)
  const host = clean(url)
  if (host) lines.push(`HostUrl=${host}`)
  await writeFile(`${path}:Zone.Identifier`, lines.join('\r\n') + '\r\n').catch(() => {})
}

/** Moves a finished download from its temp folder into `outDir`; returns where it ended up. */
export async function moveIntoPlace(
  tempFile: string,
  outDir: string,
  name: string
): Promise<string> {
  await mkdir(outDir, { recursive: true })
  const target = await claimPath(outDir, name)
  try {
    // replaces the empty placeholder we just made (rename replaces an existing file on Windows)
    await rename(tempFile, target)
  } catch (e) {
    try {
      if ((e as NodeJS.ErrnoException).code !== 'EXDEV') throw e
      await copyFile(tempFile, target) // another drive
      await unlink(tempFile)
    } catch (e2) {
      await unlink(target).catch(() => {}) // don't leave an empty file behind
      throw e2
    }
  }
  return target
}
