import { describe, expect, it } from 'vitest'
import { matchPreset } from '@/lib/presets'
import { BUILT_IN_PRESETS, DEFAULT_OPTIONS } from '@shared/presets'

describe('matchPreset', () => {
  it('finds the preset whose options produce the same file', () => {
    expect(matchPreset(DEFAULT_OPTIONS, BUILT_IN_PRESETS)?.id).toBe('720-mkv')
    expect(
      matchPreset(
        { ...DEFAULT_OPTIONS, mode: 'audio', audioFormat: 'mp3', mp3Kbps: 192 },
        BUILT_IN_PRESETS
      )?.id
    ).toBe('mp3-192')
  })
  it('ignores fields that do not matter for the chosen mode', () => {
    // audio preset with a different (unused) video height still matches
    expect(
      matchPreset(
        { ...DEFAULT_OPTIONS, mode: 'audio', audioFormat: 'opus', maxHeight: 1080 },
        BUILT_IN_PRESETS
      )?.id
    ).toBe('best-audio')
  })
  it('treats options saved before SponsorBlock existed as "off"', () => {
    expect(matchPreset({ ...DEFAULT_OPTIONS, sponsorBlock: undefined }, BUILT_IN_PRESETS)?.id).toBe(
      '720-mkv'
    )
    expect(
      matchPreset({ ...DEFAULT_OPTIONS, sponsorBlock: 'mark' }, BUILT_IN_PRESETS)
    ).toBeUndefined()
  })
  it('returns undefined for custom combinations', () => {
    expect(matchPreset({ ...DEFAULT_OPTIONS, container: 'webm' }, BUILT_IN_PRESETS)).toBeUndefined()
    expect(
      matchPreset(
        { ...DEFAULT_OPTIONS, subtitles: { ...DEFAULT_OPTIONS.subtitles, enabled: true } },
        BUILT_IN_PRESETS
      )
    ).toBeUndefined()
  })
})
