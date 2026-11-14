import { describe, expect, it } from 'vitest'
import { isHttpUrl, needsPlaylistChoice } from '@shared/url'

describe('isHttpUrl', () => {
  it('accepts http(s) links', () => {
    expect(isHttpUrl('https://www.youtube.com/watch?v=x')).toBe(true)
    expect(isHttpUrl('http://youtu.be/x')).toBe(true)
  })
  it('rejects other schemes, option-like text, overlong and non-strings', () => {
    expect(isHttpUrl('file:///C:/x')).toBe(false)
    expect(isHttpUrl('-o evil')).toBe(false)
    expect(isHttpUrl('https://a.com/' + 'x'.repeat(2100))).toBe(false)
    expect(isHttpUrl(42)).toBe(false)
    expect(isHttpUrl('')).toBe(false)
  })
})

describe('needsPlaylistChoice', () => {
  it('is true when a link has both a video and a list', () => {
    expect(needsPlaylistChoice('https://www.youtube.com/watch?v=abc&list=PL1')).toBe(true)
    expect(needsPlaylistChoice('https://youtu.be/abc?list=PL1')).toBe(true)
  })
  it('is false for pure playlist or pure video links', () => {
    expect(needsPlaylistChoice('https://www.youtube.com/playlist?list=PL1')).toBe(false)
    expect(needsPlaylistChoice('https://www.youtube.com/watch?v=abc')).toBe(false)
    expect(needsPlaylistChoice('not a url')).toBe(false)
  })
})
