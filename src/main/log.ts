import { mkdirSync } from 'node:fs'
import { appendFile } from 'node:fs/promises'
import { join } from 'node:path'

export type Logger = (level: 'info' | 'warn' | 'error', msg: string, data?: unknown) => void

/** One JSON object per line, one file per day. */
export function createLogger(dir: string): Logger {
  mkdirSync(dir, { recursive: true })
  return (level, msg, data) => {
    const now = new Date().toISOString()
    const line = JSON.stringify({ t: now, level, msg, ...(data !== undefined && { data }) }) + '\n'
    appendFile(join(dir, `${now.slice(0, 10)}.log`), line).catch(() => {})
  }
}
