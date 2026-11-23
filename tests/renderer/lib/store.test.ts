import { describe, expect, it } from 'vitest'
import { applyPatch } from '@/lib/store'
import { defaultSettings } from '@shared/presets'
import type { AppState } from '@shared/types'
import { mkJob } from '../../helpers/jobs'

const base = (): AppState => ({
  jobs: [mkJob(1), mkJob(2)],
  groups: [{ id: 'g', url: 'u', title: 'G', createdAt: 1 }],
  settings: defaultSettings('D:\\V'),
  status: { online: true, tools: {}, interruptedOnStartup: 0 }
})

describe('applyPatch', () => {
  it('replaces upserted jobs, adds new ones and drops removed ones', () => {
    const next = applyPatch(base(), {
      upsert: [mkJob(2, { status: 'downloading' }), mkJob(3)],
      remove: ['j1']
    })
    expect(next.jobs.map((j) => [j.id, j.status])).toEqual([
      ['j2', 'downloading'],
      ['j3', 'queued']
    ])
  })
  it('keeps groups unless the patch carries them', () => {
    expect(applyPatch(base(), { upsert: [], remove: [] }).groups).toHaveLength(1)
    expect(applyPatch(base(), { upsert: [], remove: [], groups: [] }).groups).toEqual([])
  })
  it('does not mutate the previous state', () => {
    const s = base()
    applyPatch(s, { upsert: [mkJob(1, { status: 'failed' })], remove: ['j2'] })
    expect(s.jobs.map((j) => j.status)).toEqual(['queued', 'queued'])
  })
})
