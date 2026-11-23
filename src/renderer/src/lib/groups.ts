import type { Group, Job, JobStatus } from '@shared/types'
import { percent } from './format'

const ACTIVE: JobStatus[] = ['starting', 'downloading', 'processing', 'pausing']
const FINISHED: JobStatus[] = ['completed', 'cancelled']

export function groupProgress(jobs: Job[]): {
  total: number
  done: number
  failed: number
  active: number
  percent: number
} {
  let done = 0
  let failed = 0
  let active = 0
  let partial = 0
  for (const j of jobs) {
    if (j.status === 'completed') done++
    else if (j.status === 'failed' || j.status === 'cancelled') failed++
    else if (ACTIVE.includes(j.status)) {
      active++
      partial += (percent(j.progress) ?? 0) / 100
    }
  }
  const total = jobs.length
  return {
    total,
    done,
    failed,
    active,
    percent: total ? Math.round((100 * (done + partial)) / total) : 0
  }
}

export type Row = { kind: 'job'; job: Job } | { kind: 'group'; group: Group; jobs: Job[] }

const rowJobs = (r: Row): Job[] => (r.kind === 'job' ? [r.job] : r.jobs)
const isFinished = (r: Row): boolean => rowJobs(r).every((j) => FINISHED.includes(j.status))
const order = (r: Row): number => Math.min(...rowJobs(r).map((j) => j.queueOrder))
const finishedAt = (r: Row): number =>
  Math.max(...rowJobs(r).map((j) => j.finishedAt ?? j.createdAt))

/** One row per single video or playlist; unfinished in queue order on top, finished newest-first below. */
export function buildRows(jobs: Job[], groups: Group[]): Row[] {
  const byGroup = new Map(
    groups.map((g) => [g.id, { kind: 'group' as const, group: g, jobs: [] as Job[] }])
  )
  const rows: Row[] = []
  for (const job of [...jobs].sort((a, b) => a.queueOrder - b.queueOrder)) {
    const group = job.groupId ? byGroup.get(job.groupId) : undefined
    if (group) group.jobs.push(job)
    else rows.push({ kind: 'job', job })
  }
  for (const g of byGroup.values()) if (g.jobs.length) rows.push(g)
  const open = rows.filter((r) => !isFinished(r)).sort((a, b) => order(a) - order(b))
  const done = rows.filter(isFinished).sort((a, b) => finishedAt(b) - finishedAt(a))
  return [...open, ...done]
}
