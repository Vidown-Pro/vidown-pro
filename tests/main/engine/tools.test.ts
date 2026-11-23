import { describe, expect, it } from 'vitest'
import { compareVersions, updateYtDlp } from '../../../src/main/engine/tools'

describe('updateYtDlp', () => {
  it('a second click while an update runs joins it instead of starting another', async () => {
    // review minor #8: two `yt-dlp -U` runs at once fight over the same exe
    const t = {
      ytdlp: 'Z:\\missing\\yt-dlp.exe',
      binDir: 'Z:\\missing',
      deno: 'Z:\\missing\\deno.exe'
    }
    const a = updateYtDlp(t)
    expect(updateYtDlp(t)).toBe(a)
    await a
    expect(updateYtDlp(t)).not.toBe(a)
  })
})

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
