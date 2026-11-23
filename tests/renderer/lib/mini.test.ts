import { describe, expect, it } from 'vitest'
import { miniSummary } from '@/lib/mini'
import { mkJob } from '../../helpers/jobs'

describe('miniSummary', () => {
  it('lists active downloads, oldest first, at most 4, with totals', () => {
    const jobs = [
      mkJob(1, {
        status: 'downloading',
        startedAt: 30,
        progress: { downloaded: 1, totalIsEstimate: false, speed: 100 }
      }),
      mkJob(2, { status: 'starting', startedAt: 10 }),
      mkJob(3, {
        status: 'processing',
        startedAt: 20,
        progress: { downloaded: 1, totalIsEstimate: false, speed: 50 }
      }),
      mkJob(4, { status: 'downloading', startedAt: 40 }),
      mkJob(5, { status: 'downloading', startedAt: 50 }),
      mkJob(6, { status: 'queued' }),
      mkJob(7, { status: 'completed' })
    ]
    const s = miniSummary(jobs)
    expect(s.rows.map((j) => j.id)).toEqual(['j2', 'j3', 'j1', 'j4'])
    expect(s).toMatchObject({ active: 5, queued: 1, more: 1, speed: 150 })
  })
  it('is empty when nothing runs', () => {
    expect(miniSummary([mkJob(1, { status: 'completed' })])).toEqual({
      rows: [],
      active: 0,
      queued: 0,
      more: 0,
      speed: 0
    })
  })
})
