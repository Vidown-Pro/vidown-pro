import { join } from 'node:path'
import { readJson, writeJsonAtomic } from './json-file'

const KEEP_DAYS = 62
const SAVE_MS = 5000

/** The local calendar day, "YYYY-MM-DD". */
export const dayOf = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Bytes downloaded per day, as the download tools report them (previews and lookups aren't counted). */
export class UsageStore {
  private timer?: ReturnType<typeof setTimeout>

  private constructor(
    private file: string,
    private days: Record<string, number>
  ) {}

  static async load(dataDir: string): Promise<UsageStore> {
    const file = join(dataDir, 'usage.json')
    const saved = await readJson<{ days?: Record<string, number> }>(file, {})
    return new UsageStore(file, saved.days ?? {})
  }

  add(bytes: number, now = new Date()): void {
    if (!(bytes > 0)) return
    const day = dayOf(now)
    this.days[day] = (this.days[day] ?? 0) + bytes
    this.timer ??= setTimeout(() => void this.flush().catch(() => {}), SAVE_MS)
  }

  totals(now = new Date()): { today: number; month: number } {
    const today = dayOf(now)
    const month = Object.entries(this.days)
      .filter(([d]) => d.startsWith(today.slice(0, 7)))
      .reduce((sum, [, n]) => sum + n, 0)
    return { today: this.days[today] ?? 0, month }
  }

  async flush(): Promise<void> {
    clearTimeout(this.timer)
    this.timer = undefined
    this.days = Object.fromEntries(Object.entries(this.days).sort().slice(-KEEP_DAYS))
    await writeJsonAtomic(this.file, { days: this.days })
  }
}
