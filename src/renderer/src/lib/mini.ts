import type { Job, JobStatus } from '@shared/types'

const ACTIVE: JobStatus[] = ['starting', 'downloading', 'processing', 'pausing']
const MAX_ROWS = 4

/** What the mini window shows: up to 4 active downloads (oldest first) plus totals. */
export function miniSummary(jobs: Job[]): {
  rows: Job[]
  active: number
  queued: number
  more: number
  speed: number
} {
  const active = jobs
    .filter((j) => ACTIVE.includes(j.status))
    .sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0))
  return {
    rows: active.slice(0, MAX_ROWS),
    active: active.length,
    queued: jobs.filter((j) => j.status === 'queued').length,
    more: Math.max(0, active.length - MAX_ROWS),
    speed: active.reduce((n, j) => n + (j.progress?.speed ?? 0), 0)
  }
}
