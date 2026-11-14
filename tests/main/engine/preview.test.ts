import { describe, expect, it } from 'vitest'
import { mapPreview } from '../../../src/main/engine/preview'

// Trimmed from real `yt-dlp -J --flat-playlist` output (2026-11-14).
const zoo = {
  _type: 'video',
  id: 'jNQXAC9IVRw',
  title: 'Me at the zoo',
  uploader: 'jawed',
  channel: 'jawed',
  duration: 19,
  upload_date: '20050424',
  thumbnail: 'https://i.ytimg.com/vi/jNQXAC9IVRw/hqdefault.jpg',
  extractor: 'youtube',
  extractor_key: 'Youtube',
  webpage_url: 'https://www.youtube.com/watch?v=jNQXAC9IVRw',
  subtitles: { en: [], de: [] },
  automatic_captions: { en: [], fr: [] },
  formats: [
    { format_id: '140', ext: 'm4a', vcodec: 'none', acodec: 'mp4a.40.2', filesize: 309288, protocol: 'https' },
    { format_id: '140-drc', ext: 'm4a', vcodec: 'none', acodec: 'mp4a.40.2', filesize: 309197, protocol: 'https' },
    { format_id: '251', ext: 'webm', vcodec: 'none', acodec: 'opus', filesize: 252182, protocol: 'https' },
    { format_id: '251-drc', ext: 'webm', vcodec: 'none', acodec: 'opus', filesize: 255427, protocol: 'https' },
    { format_id: '160', ext: 'mp4', height: 144, vcodec: 'avc1.4D400B', acodec: 'none', filesize: 195278, protocol: 'https' },
    { format_id: '133', ext: 'mp4', height: 240, vcodec: 'avc1.4D400C', acodec: 'none', filesize: 433081, protocol: 'https' },
    { format_id: '229', ext: 'mp4', height: 240, vcodec: 'avc1.4D400C', acodec: 'none', protocol: 'm3u8_native' },
    { format_id: '18', ext: 'mp4', height: 240, vcodec: 'avc1.42001E', acodec: 'mp4a.40.2', filesize_approx: 635110, protocol: 'https' },
    { format_id: '233', ext: 'mp4', vcodec: 'none', protocol: 'm3u8_native' }
  ]
}

const channel = {
  _type: 'playlist',
  id: 'UC4QobU6STFB0P71PMvOGN5A',
  title: 'jawed - Videos',
  uploader: 'jawed',
  extractor_key: 'YoutubeTab',
  webpage_url: 'https://www.youtube.com/@jawed/videos',
  thumbnails: [{ url: 'a' }, { url: 'b' }],
  entries: [
    {
      _type: 'url',
      ie_key: 'Youtube',
      id: 'jNQXAC9IVRw',
      url: 'https://www.youtube.com/watch?v=jNQXAC9IVRw',
      title: 'Me at the zoo',
      duration: 19,
      thumbnails: [
        { url: 't1', width: 168 },
        { url: 't2', width: 480 }
      ]
    },
    { _type: 'url', ie_key: 'Youtube', id: 'gone1234567', url: 'https://www.youtube.com/watch?v=gone1234567', title: null, duration: null }
  ]
}

describe('mapPreview video', () => {
  const p = mapPreview(zoo, 'https://youtu.be/jNQXAC9IVRw')
  it('maps the basic fields', () => {
    expect(p).toMatchObject({
      kind: 'video',
      url: 'https://youtu.be/jNQXAC9IVRw',
      key: 'Youtube:jNQXAC9IVRw',
      title: 'Me at the zoo',
      uploader: 'jawed',
      durationSec: 19,
      uploadDate: '2005-04-24',
      thumbnail: 'https://i.ytimg.com/vi/jNQXAC9IVRw/hqdefault.jpg',
      subtitleLangs: ['en', 'de']
    })
    expect(p).not.toHaveProperty('downloadedAt')
  })
  it('sizes heights from video-only streams plus the best non-drc audio', () => {
    if (p.kind !== 'video') throw new Error('expected video')
    expect(p.heights).toEqual([
      { height: 240, size: 433081 + 309288 },
      { height: 144, size: 195278 + 309288 }
    ])
    expect(p.audioSizes).toEqual({ m4a: 309288, opus: 252182 })
  })
  it('leaves size undefined when no stream at a height has a size', () => {
    const m = mapPreview({ ...zoo, formats: [{ format_id: '229', height: 240, vcodec: 'avc1', acodec: 'none' }] }, 'u')
    if (m.kind !== 'video') throw new Error('expected video')
    expect(m.heights).toEqual([{ height: 240, size: undefined }])
    expect(m.audioSizes).toEqual({})
  })
})

describe('mapPreview playlist', () => {
  const p = mapPreview(channel, 'https://www.youtube.com/@jawed/videos')
  it('maps header and entries', () => {
    expect(p).toMatchObject({ kind: 'playlist', title: 'jawed - Videos', uploader: 'jawed', thumbnail: 'b' })
    if (p.kind !== 'playlist') throw new Error('expected playlist')
    expect(p.entries[0]).toEqual({
      key: 'Youtube:jNQXAC9IVRw',
      url: 'https://www.youtube.com/watch?v=jNQXAC9IVRw',
      title: 'Me at the zoo',
      durationSec: 19,
      thumbnail: 't2'
    })
  })
  it('keeps entries without a title', () => {
    if (p.kind !== 'playlist') throw new Error('expected playlist')
    expect(p.entries[1]).toMatchObject({ key: 'Youtube:gone1234567', title: '[Unavailable video]', durationSec: undefined })
  })
})
