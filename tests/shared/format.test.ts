import { describe, expect, it } from 'vitest'
import { formatBytes } from '@shared/format'

describe('formatBytes (shared)', () => {
  it('formats sizes', () => {
    expect(formatBytes(1536)).toBe('1.5 KB')
  })
})
