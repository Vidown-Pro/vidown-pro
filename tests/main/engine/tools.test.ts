import { describe, expect, it } from 'vitest'
import { compareVersions } from '../../../src/main/engine/tools'

describe('compareVersions', () => {
  it('compares yt-dlp date versions numerically', () => {
    expect(compareVersions('2026.10.26', '2026.09.01')).toBeGreaterThan(0)
    expect(compareVersions('2026.9.1', '2026.10.26')).toBeLessThan(0)
    expect(compareVersions('2026.10.26', '2026.10.26')).toBe(0)
  })
  it('treats an extra nightly build part as newer', () => {
    expect(compareVersions('2026.10.26', '2026.10.26.1')).toBeLessThan(0)
    expect(compareVersions('2026.10.26.233', '2026.10.26')).toBeGreaterThan(0)
  })
})
