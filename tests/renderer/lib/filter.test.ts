import { describe, expect, it } from 'vitest'
import { filterCounts, filterJobs } from '@/lib/filter'
import { mkJob } from '../../helpers/jobs'
import type { JobStatus } from '@shared/types'

const statuses: JobStatus[] = [
  'queued',
  'starting',
  'downloading',
  'processing',
  'pausing',
  'paused',
  'interrupted',
  'completed',
  'failed',
  'cancelled'
]
const jobs = statuses.map((status, i) => mkJob(i, { status }))
const ids = (f: Parameters<typeof filterJobs>[1]): JobStatus[] =>
  filterJobs(jobs, f, '').map((j) => j.status)

describe('filterJobs', () => {
  it('groups statuses into tabs', () => {
    expect(ids('all')).toHaveLength(10)
    expect(ids('active')).toEqual(['starting', 'downloading', 'processing', 'pausing'])
    expect(ids('queued')).toEqual(['queued'])
    expect(ids('paused')).toEqual(['paused', 'interrupted'])
    expect(ids('completed')).toEqual(['completed'])
    expect(ids('failed')).toEqual(['failed', 'cancelled'])
  })

  it('searches title and uploader, ignoring case and spaces', () => {
    const list = [
      mkJob(1, { title: 'Me at the zoo', uploader: 'jawed' }),
      mkJob(2, { title: 'فيديو جديد', uploader: 'قناة' }),
      mkJob(3, { title: 'Other', uploader: 'Blender' })
    ]
    expect(filterJobs(list, 'all', 'ZOO').map((j) => j.id)).toEqual(['j1'])
    expect(filterJobs(list, 'all', ' فيديو ').map((j) => j.id)).toEqual(['j2'])
    expect(filterJobs(list, 'all', 'blender').map((j) => j.id)).toEqual(['j3'])
    expect(filterJobs(list, 'all', '')).toHaveLength(3)
  })
})

describe('filterCounts', () => {
  it('counts each tab', () => {
    expect(filterCounts(jobs)).toEqual({
      all: 10,
      active: 4,
      queued: 1,
      paused: 2,
      completed: 1,
      failed: 2
    })
  })
})
