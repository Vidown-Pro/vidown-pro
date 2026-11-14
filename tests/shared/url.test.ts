import { describe, expect, it } from 'vitest'
import { isHttpUrl, isYouTubeUrl, needsPlaylistChoice } from '@shared/url'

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

describe('isYouTubeUrl', () => {
  it('recognises YouTube video, playlist, shorts and channel links', () => {
    for (const u of [
      'https://www.youtube.com/watch?v=abc',
      'https://youtu.be/abc',
      'https://m.youtube.com/watch?v=abc',
      'https://music.youtube.com/watch?v=abc',
      'https://www.youtube.com/playlist?list=PL1',
      'https://www.youtube.com/shorts/abc',
      'https://www.youtube.com/@Blender'
    ])
      expect(isYouTubeUrl(u), u).toBe(true)
  })
  it('ignores other sites, the bare home page and look-alike domains', () => {
    for (const u of ['https://example.com/watch?v=abc', 'https://www.youtube.com/', 'https://youtube.com.evil.io/watch?v=a', 'not a url', 'https://notyoutube.com/x'])
      expect(isYouTubeUrl(u), u).toBe(false)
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
