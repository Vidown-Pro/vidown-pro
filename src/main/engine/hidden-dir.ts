import { execFile } from 'node:child_process'
import { mkdir } from 'node:fs/promises'

const done = new Set<string>()

/** Creates the partial-downloads folder hidden, so it doesn't clutter the user's Videos folder. */
export async function ensureHiddenDir(dir: string): Promise<void> {
  if (done.has(dir.toLowerCase())) return
  await mkdir(dir, { recursive: true })
  if (process.platform === 'win32')
    await new Promise((r) => execFile('attrib', ['+h', dir], { windowsHide: true }, r))
  done.add(dir.toLowerCase())
}
