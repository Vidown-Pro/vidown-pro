import { describe, expect, it } from 'vitest'
import { linkFromDrop, shouldOfferClipboard } from '@/lib/links'

describe('shouldOfferClipboard', () => {
  const U = 'https://www.youtube.com/watch?v=abc'
  it('offers a new YouTube link', () => {
    expect(shouldOfferClipboard(U, undefined, [])).toBe(true)
  })
  it('does not repeat the last offer, or offer links already in the list', () => {
    expect(shouldOfferClipboard(U, U, [])).toBe(false)
    expect(shouldOfferClipboard(U, undefined, [U])).toBe(false)
  })
  it('offers a link to a file', () => {
    expect(shouldOfferClipboard('https://example.com/setup.exe', undefined, [])).toBe(true)
  })
  it('ignores other text and web pages', () => {
    expect(shouldOfferClipboard('hello', undefined, [])).toBe(false)
    expect(shouldOfferClipboard('https://example.com/a', undefined, [])).toBe(false)
  })
})

describe('linkFromDrop', () => {
  const drop = (data: Record<string, string>): { getData: (t: string) => string } => ({
    getData: (t) => data[t] ?? ''
  })
  it('takes the first link from a uri-list, skipping comments', () => {
    expect(
      linkFromDrop(
        drop({ 'text/uri-list': '# comment\r\nhttps://youtu.be/abc\r\nhttps://youtu.be/def' })
      )
    ).toBe('https://youtu.be/abc')
  })
  it('falls back to plain text', () => {
    expect(linkFromDrop(drop({ 'text/plain': '  https://www.youtube.com/watch?v=x  ' }))).toBe(
      'https://www.youtube.com/watch?v=x'
    )
  })
  it('returns null for anything that is not a web link', () => {
    expect(linkFromDrop(drop({ 'text/plain': 'just words' }))).toBeNull()
    expect(linkFromDrop(drop({ 'text/uri-list': 'file:///C:/video.mp4' }))).toBeNull()
  })
})
