import { join } from 'node:path'
import type { Group, History, HistoryEntry, Job, SavedPlaylist } from '@shared/types'
import { readJson, writeJsonAtomic } from './json-file'

const MAX = 5000

/**
 * What has been downloaded, kept apart from the download list: clearing the list must not make the app
 * forget a video (or a playlist it can check for new ones).
 */
export class HistoryStore {
  private constructor(
    private file: string,
    private data: History,
    /** there was no history file yet */
    readonly fresh: boolean
  ) {}

  static async load(dataDir: string): Promise<HistoryStore> {
    const file = join(dataDir, 'history.json')
    const saved = await readJson<Partial<History>>(file, {})
    const data = { entries: saved.entries ?? [], playlists: saved.playlists ?? [] }
    return new HistoryStore(file, data, !saved.entries)
  }

  all(): History {
    return this.data
  }

  playlist(groupId: string): SavedPlaylist | undefined {
    return this.data.playlists.find((p) => p.group.id === groupId)
  }

  /** Records finished downloads; a repeat of the same video into the same file replaces its entry. */
  record(jobs: Job[], group: (id: string) => Group | undefined): void {
    let changed = false
    for (const j of jobs) {
      const finishedAt = j.finishedAt ?? j.createdAt
      const same = (e: HistoryEntry): boolean => e.key === j.key && e.filePath === j.filePath
      if (this.data.entries.some((e) => same(e) && e.finishedAt === finishedAt)) continue
      this.data.entries = this.data.entries.filter((e) => !same(e))
      this.data.entries.push({
        id: j.id,
        key: j.key,
        // a stream's own address expires: "download again" goes back to the page it came from
        url: j.key.startsWith('Stream:') ? j.key.slice('Stream:'.length) : j.url,
        title: j.title,
        ...(j.filePath && { filePath: j.filePath }),
        ...(j.groupId && { groupId: j.groupId }),
        finishedAt
      })
      const g = j.groupId ? group(j.groupId) : undefined
      if (g) {
        const rest = this.data.playlists.filter((p) => p.group.id !== g.id)
        this.data.playlists = [...rest, { group: g, outDir: j.outDir, options: j.options }]
      }
      changed = true
    }
    if (changed) this.save()
  }

  remove(ids: ReadonlySet<string>): void {
    this.data.entries = this.data.entries.filter((e) => !ids.has(e.id))
    this.save()
  }

  clear(): void {
    this.data.entries = []
    this.save()
  }

  flush(): Promise<void> {
    return writeJsonAtomic(this.file, this.data)
  }

  private save(): void {
    if (this.data.entries.length > MAX) this.data.entries = this.data.entries.slice(-MAX)
    const used = new Set(this.data.entries.map((e) => e.groupId))
    this.data.playlists = this.data.playlists.filter((p) => used.has(p.group.id))
    void this.flush().catch((e) => console.error('history.json write failed', e))
  }
}
