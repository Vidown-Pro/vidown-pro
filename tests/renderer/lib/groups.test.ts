import { describe, expect, it } from 'vitest'
import { buildRows, groupProgress } from '@/lib/groups'
import type { Group } from '@shared/types'
import { mkJob } from '../../helpers/jobs'

const g = (id: string): Group => ({ id, url: `u-${id}`, title: id, createdAt: 1 })

describe('buildRows', () => {
  it('folds a playlist into one row whose jobs keep queue order', () => {
    const rows = buildRows(
      [mkJob(3, { groupId: 'g' }), mkJob(1), mkJob(2, { groupId: 'g' })],
      [g('g')]
    )
    expect(
      rows.map((r) => (r.kind === 'job' ? r.job.id : `group:${r.jobs.map((j) => j.id).join(',')}`))
    ).toEqual(['j1', 'group:j2,j3'])
  })
  it('puts finished items below unfinished ones, newest first', () => {
    const rows = buildRows(
      [
        mkJob(1, { status: 'completed', finishedAt: 10 }),
        mkJob(2, { status: 'failed' }),
        mkJob(3, { status: 'completed', finishedAt: 30, groupId: 'g' }),
        mkJob(4, { status: 'cancelled', finishedAt: 20, groupId: 'g' })
      ],
      [g('g')]
    )
    expect(rows.map((r) => (r.kind === 'job' ? r.job.id : r.group.id))).toEqual(['j2', 'g', 'j1'])
  })
  it('shows jobs whose playlist record is missing as single rows', () => {
    expect(buildRows([mkJob(1, { groupId: 'gone' })], []).map((r) => r.kind)).toEqual(['job'])
  })
})

describe('groupProgress', () => {
  it('counts done, active and partial progress', () => {
    const jobs = [
      mkJob(1, { status: 'completed' }),
      mkJob(2, { status: 'completed' }),
      mkJob(3, {
        status: 'downloading',
        progress: { downloaded: 50, total: 100, totalIsEstimate: false }
      }),
      mkJob(4, { status: 'queued' })
    ]
    expect(groupProgress(jobs)).toEqual({ total: 4, done: 2, failed: 0, active: 1, percent: 63 })
  })
  it('counts failed and cancelled jobs as failed', () => {
    const jobs = [
      mkJob(1, { status: 'failed' }),
      mkJob(2, { status: 'cancelled' }),
      mkJob(3, { status: 'completed' })
    ]
    expect(groupProgress(jobs)).toMatchObject({
      total: 3,
      done: 1,
      failed: 2,
      active: 0,
      percent: 33
    })
  })
  it('handles an empty group', () => {
    expect(groupProgress([])).toEqual({ total: 0, done: 0, failed: 0, active: 0, percent: 0 })
  })
})
