import { mkdirSync, readdirSync, unlinkSync } from 'node:fs'
import { appendFile } from 'node:fs/promises'
import { join } from 'node:path'

export type Logger = (level: 'info' | 'warn' | 'error', msg: string, data?: unknown) => void

const KEEP_DAYS = 14

/** Deletes day files (YYYY-MM-DD.log) older than KEEP_DAYS, so the folder doesn't grow for ever. */
export function pruneLogs(dir: string, nowMs = Date.now()): void {
  const oldest = new Date(nowMs - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10)
  for (const name of readdirSync(dir)) {
    if (!/^\d{4}-\d{2}-\d{2}[.]log$/.test(name) || name.slice(0, 10) >= oldest) continue
    try {
      unlinkSync(join(dir, name))
    } catch {
      // in use or already gone: try again next start
    }
  }
}

/** One JSON object per line, one file per day; files older than two weeks are removed at start. */
export function createLogger(dir: string): Logger {
  mkdirSync(dir, { recursive: true })
  pruneLogs(dir)
  return (level, msg, data) => {
    const now = new Date().toISOString()
    const line = JSON.stringify({ t: now, level, msg, ...(data !== undefined && { data }) }) + '\n'
    appendFile(join(dir, `${now.slice(0, 10)}.log`), line).catch(() => {})
  }
}
