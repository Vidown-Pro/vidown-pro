import { describe, expect, it } from 'vitest'
import { classifyError } from '../../../../src/main/engine/ytdlp/errors'

const kind = (line: string): string => classifyError([line]).kind

describe('classifyError', () => {
  it('detects unavailable videos (real yt-dlp text)', () => {
    const e = classifyError(['ERROR: [youtube] aaaaaaaaaaa: This video is unavailable'])
    expect(e.kind).toBe('unavailable')
    expect(e.message).toBe('This video is unavailable (private, removed, or restricted).')
    expect(
      kind("ERROR: [youtube] x: Private video. Sign in if you've been granted access to this video")
    ).toBe('unavailable')
    expect(
      kind(
        'ERROR: [youtube] x: Sign in to confirm your age. This video may be inappropriate for some users.'
      )
    ).toBe('unavailable')
  })

  it('detects the bot check, including a curly apostrophe', () => {
    const e = classifyError([
      'ERROR: [youtube] x: Sign in to confirm you’re not a bot. Use --cookies-from-browser'
    ])
    expect(e.kind).toBe('botcheck')
    expect(e.message).toBe(
      "YouTube wants to confirm you're not a bot. Wait a while, or lower simultaneous downloads in Settings."
    )
  })

  it('suggests an update when YouTube changed', () => {
    const e = classifyError(['ERROR: unable to download video data: HTTP Error 403: Forbidden'])
    expect(e.kind).toBe('outdated')
    expect(e.message).toBe('The site may have changed — update yt-dlp in Settings.')
    expect(kind('ERROR: [youtube] x: nsig extraction failed: Some formats may be missing')).toBe(
      'outdated'
    )
  })

  it('calls a refused link on another site expired, not a YouTube change', () => {
    const line = ['ERROR: unable to download video data: HTTP Error 403: Forbidden']
    expect(classifyError(line, 'https://cdn.example.com/v.mp4').kind).toBe('expired')
    expect(classifyError(line, 'https://www.youtube.com/watch?v=x').kind).toBe('outdated')
    expect(classifyError(['ERROR: HTTP Error 503: x'], 'https://cdn.example.com/v.mp4').kind).toBe(
      'network'
    )
  })

  it('detects network failures', () => {
    const e = classifyError([
      'ERROR: Unable to download webpage: <urlopen error [Errno 11001] getaddrinfo failed>'
    ])
    expect(e.kind).toBe('network')
    expect(e.message).toBe('Network problem.')
    expect(kind('ERROR: [download] Got error: The read operation timed out')).toBe('network')
    expect(
      kind(
        'ERROR: [download] Got error: [WinError 10054] An existing connection was forcibly closed'
      )
    ).toBe('network')
  })

  it('treats "too many requests" (HTTP 429) as a network problem, so it retries later', () => {
    expect(kind('ERROR: unable to download video data: HTTP Error 429: Too Many Requests')).toBe(
      'network'
    )
  })

  it('detects a full disk', () => {
    const e = classifyError(['ERROR: unable to write data: [Errno 28] No space left on device'])
    expect(e.kind).toBe('disk')
    expect(e.message).toBe('Not enough disk space.')
  })

  it('falls back to the last ERROR line, or a generic message', () => {
    const e = classifyError(['[youtube] x: Downloading webpage', 'ERROR: something odd'])
    expect(e).toEqual({
      kind: 'unknown',
      message: 'something odd',
      details: '[youtube] x: Downloading webpage\nERROR: something odd'
    })
    expect(classifyError([])).toEqual({ kind: 'unknown', message: 'Download failed.', details: '' })
  })
})
