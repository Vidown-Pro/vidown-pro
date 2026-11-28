import { describe, expect, it } from 'vitest'
import {
  fileExt,
  hostOf,
  isHttpUrl,
  isYouTubeUrl,
  looksLikeFileUrl,
  needsPlaylistChoice,
  withExtension
} from '@shared/url'

describe('withExtension', () => {
  it('gives a name without an extension the one its type calls for', () => {
    expect(withExtension('images', 'image/jpeg')).toBe('images.jpg')
    expect(withExtension('images', 'image/png')).toBe('images.png')
    expect(withExtension('report', 'application/pdf')).toBe('report.pdf')
  })

  it('does the same for media behind an unknown ending', () => {
    expect(withExtension('photo-1523.456', 'image/jpeg')).toBe('photo-1523.456.jpg')
  })

  it("replaces a server script's ending, and the wrong picture type's", () => {
    expect(withExtension('photo.php', 'image/webp')).toBe('photo.webp')
    expect(withExtension('download.php', 'application/zip')).toBe('download.zip')
    expect(withExtension('cat.png', 'image/jpeg')).toBe('cat.jpg')
  })

  it('knows the other names servers give the common types', () => {
    for (const [mime, ext] of [
      ['image/jpg', 'jpg'],
      ['video/x-msvideo', 'avi'],
      ['video/3gpp', '3gp'],
      ['video/mp2t', 'ts'],
      ['audio/x-m4a', 'm4a'],
      ['audio/webm', 'weba'],
      ['application/x-zip-compressed', 'zip'],
      ['application/x-rar-compressed', 'rar']
    ])
      expect(withExtension('file', mime)).toBe(`file.${ext}`)
  })

  it('leaves good names and unknown types alone', () => {
    expect(withExtension('cat.jpeg', 'image/jpeg')).toBe('cat.jpeg')
    expect(withExtension('drawing.psd', 'image/png')).toBe('drawing.psd')
    expect(withExtension('script.php', 'application/octet-stream')).toBe('script.php')
    expect(withExtension('setup.log', 'text/plain')).toBe('setup.log')
    expect(withExtension('data', 'application/octet-stream')).toBe('data')
    expect(withExtension('data', undefined)).toBe('data')
  })
})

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
    for (const u of [
      'https://example.com/watch?v=abc',
      'https://www.youtube.com/',
      'https://youtube.com.evil.io/watch?v=a',
      'not a url',
      'https://notyoutube.com/x'
    ])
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

describe('looksLikeFileUrl', () => {
  it('spots links to common file types, ignoring the query', () => {
    expect(looksLikeFileUrl('https://example.com/dl/setup.exe')).toBe(true)
    expect(looksLikeFileUrl('https://cdn.example.com/a/Photo.JPG?w=200')).toBe(true)
    expect(looksLikeFileUrl('https://example.com/files/report.pdf#page=2')).toBe(true)
  })
  it('ignores pages, YouTube and unknown endings', () => {
    expect(looksLikeFileUrl('https://example.com/')).toBe(false)
    expect(looksLikeFileUrl('https://example.com/page.html')).toBe(false)
    expect(looksLikeFileUrl('https://example.com/download')).toBe(false)
    expect(looksLikeFileUrl('https://www.youtube.com/watch?v=a.mp4')).toBe(false)
    expect(looksLikeFileUrl('not a link.zip')).toBe(false)
  })
})

describe('fileExt', () => {
  it('returns the lowercase extension', () => {
    expect(fileExt('My App.EXE')).toBe('exe')
    expect(fileExt('archive.tar.gz')).toBe('gz')
    expect(fileExt('README')).toBe('')
    expect(fileExt('.hidden')).toBe('')
  })
})

describe('hostOf', () => {
  it('keeps only the site, never the path or the one-time key in the query', () => {
    expect(hostOf('https://files.example.com/dl/report.pdf?token=SECRET&sig=abc#frag')).toBe(
      'files.example.com'
    )
    expect(hostOf('http://127.0.0.1:5873/a')).toBe('127.0.0.1')
  })
  it('gives an empty text for something that is not a link', () => {
    expect(hostOf('not a link')).toBe('')
    expect(hostOf('')).toBe('')
  })
})
