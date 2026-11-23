import type { Job, JobStatus } from '@shared/types'

export type Filter = 'all' | 'active' | 'queued' | 'paused' | 'completed' | 'failed'

const TABS: Record<Exclude<Filter, 'all'>, JobStatus[]> = {
  active: ['starting', 'downloading', 'processing', 'pausing'],
  queued: ['queued'],
  paused: ['paused', 'interrupted'],
  completed: ['completed'],
  failed: ['failed', 'cancelled']
}

const inTab = (j: Job, f: Filter): boolean => f === 'all' || TABS[f].includes(j.status)

export function filterJobs(jobs: Job[], f: Filter, query: string): Job[] {
  const q = query.trim().toLocaleLowerCase()
  return jobs.filter(
    (j) =>
      inTab(j, f) &&
      (!q ||
        j.title.toLocaleLowerCase().includes(q) ||
        (j.uploader ?? '').toLocaleLowerCase().includes(q))
  )
}

export function filterCounts(jobs: Job[]): Record<Filter, number> {
  const counts = { all: jobs.length, active: 0, queued: 0, paused: 0, completed: 0, failed: 0 }
  for (const j of jobs)
    for (const f of Object.keys(TABS) as Exclude<Filter, 'all'>[]) if (inTab(j, f)) counts[f]++
  return counts
}
