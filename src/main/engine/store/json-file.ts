import { access, copyFile, open, readFile, rename } from 'node:fs/promises'

async function parse<T>(file: string): Promise<T | undefined> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T
  } catch {
    return undefined
  }
}

const exists = (file: string): Promise<boolean> =>
  access(file).then(
    () => true,
    () => false
  )

export async function readJson<T>(file: string, fallback: T): Promise<T> {
  const value = (await parse<T>(file)) ?? (await parse<T>(file + '.bak'))
  if (value !== undefined) return value
  // both unreadable (e.g. after a power cut): keep a copy so the next save can't destroy what's left
  if (await exists(file)) await copyFile(file, `${file}.corrupt-${Date.now()}`).catch(() => {})
  return fallback
}

/**
 * Crash-safe write: the new data is flushed to disk before it replaces the file, and the previous
 * file (already on disk) becomes the .bak. A rename never leaves a half-written main file.
 */
async function writeOnce(file: string, data: unknown): Promise<void> {
  const fh = await open(file + '.tmp', 'w')
  try {
    await fh.writeFile(JSON.stringify(data), 'utf8')
    await fh.sync()
  } finally {
    await fh.close()
  }
  if (await exists(file)) await rename(file, file + '.bak')
  await rename(file + '.tmp', file)
}

// One write in flight per file; newer data waiting behind it replaces older (latest wins).
// Also avoids Windows' EPERM when two renames race on the same file.
const latest = new Map<string, { data: unknown }>()
const inflight = new Map<string, Promise<void>>()

async function drain(file: string): Promise<void> {
  try {
    for (let next = latest.get(file); next; next = latest.get(file)) {
      latest.delete(file)
      await writeOnce(file, next.data)
    }
  } finally {
    inflight.delete(file)
  }
}

/** Resolves once this data, or newer data for the same file, is on disk. */
export function writeJsonAtomic(file: string, data: unknown): Promise<void> {
  latest.set(file, { data })
  let p = inflight.get(file)
  if (!p) {
    p = drain(file)
    inflight.set(file, p)
  }
  return p
}
