import { copyFile, readFile, rename, writeFile } from 'node:fs/promises'

// Windows rename() fails with EPERM when two writes race on one file, so writes per file run one at a time.
const chains = new Map<string, Promise<void>>()

async function parse<T>(file: string): Promise<T | undefined> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T
  } catch {
    return undefined
  }
}

export async function readJson<T>(file: string, fallback: T): Promise<T> {
  return (await parse<T>(file)) ?? (await parse<T>(file + '.bak')) ?? fallback
}

export function writeJsonAtomic(file: string, data: unknown): Promise<void> {
  const text = JSON.stringify(data)
  const next = (chains.get(file) ?? Promise.resolve()).then(async () => {
    await writeFile(file + '.tmp', text, 'utf8')
    if ((await parse(file)) !== undefined) await copyFile(file, file + '.bak')
    await rename(file + '.tmp', file)
  })
  const settled = next.catch(() => {})
  chains.set(file, settled)
  void settled.then(() => {
    if (chains.get(file) === settled) chains.delete(file)
  })
  return next
}
