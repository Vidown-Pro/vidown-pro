import { describe, expect, it } from 'vitest'
import { selectionState, withSelection } from '@/lib/selection'
import { ownsFile } from '@shared/jobs'
import { mkJob } from '../../helpers/jobs'

describe('selection', () => {
  it('ticks and unticks without touching the old set', () => {
    const a = withSelection(new Set(['x']), ['y', 'z'], true)
    expect([...a]).toEqual(['x', 'y', 'z'])
    expect([...withSelection(a, ['x', 'z'], false)]).toEqual(['y'])
    expect(a.size).toBe(3)
  })
  it('shows none, some or all', () => {
    const s = new Set(['a', 'b'])
    expect(selectionState(['a', 'b'], s)).toBe(true)
    expect(selectionState(['a', 'c'], s)).toBe('indeterminate')
    expect(selectionState(['c'], s)).toBe(false)
    expect(selectionState([], s)).toBe(false)
  })
})

describe('ownsFile', () => {
  const done = mkJob(1, { status: 'completed', filePath: 'D:\\a.mp4' })
  it('is only a finished file the download made', () => {
    expect(ownsFile(done)).toBe(true)
    expect(ownsFile({ ...done, alreadyExisted: true })).toBe(false)
    expect(ownsFile({ ...done, fileMissing: true })).toBe(false)
    expect(ownsFile({ ...done, status: 'failed' })).toBe(false)
    expect(ownsFile({ ...done, filePath: undefined })).toBe(false)
  })
})
