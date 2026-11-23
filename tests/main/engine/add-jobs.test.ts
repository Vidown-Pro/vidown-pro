import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildJobs, newPlaylistKeys, sanitizeFolderName } from '../../../src/main/engine/add-jobs'
import { DEFAULT_OPTIONS, defaultSettings } from '@shared/presets'
import type { PlaylistPreview, VideoPreview } from '@shared/types'
import { mkJob } from '../../helpers/jobs'

const settings = defaultSettings('D:\\V')
let n = 0
const newId = (): string => `id${++n}`

const video: VideoPreview = {
  kind: 'video',
  url: 'https://youtu.be/v1',
  key: 'Youtube:v1',
  title: 'Me at the zoo',
  uploader: 'jawed',
  durationSec: 19,
  thumbnail: 'th',
  heights: [],
  audioSizes: {},
  subtitleLangs: []
}
const playlist: PlaylistPreview = {
  kind: 'playlist',
  url: 'https://www.youtube.com/playlist?list=PL1',
  title: 'My: list?',
  uploader: 'chan',
  thumbnail: 'pt',
  entries: [
    { key: 'Youtube:a', url: 'https://www.youtube.com/watch?v=a', title: 'A', durationSec: 1 },
    { key: 'Youtube:b', url: 'https://www.youtube.com/watch?v=b', title: 'B', durationSec: 2 },
    { key: 'Youtube:c', url: 'https://www.youtube.com/watch?v=c', title: 'C', durationSec: 3 }
  ]
}

describe('buildJobs', () => {
  it('makes one queued job for a single video', () => {
    const r = buildJobs(
      video,
      { url: video.url, options: DEFAULT_OPTIONS },
      settings,
      [mkJob(7, { queueOrder: 7 })],
      123,
      () => 'J'
    )
    expect(r.duplicates).toBe(0)
    expect(r.group).toBeUndefined()
    expect(r.jobs).toEqual([
      {
        id: 'J',
        key: 'Youtube:v1',
        url: 'https://youtu.be/v1',
        title: 'Me at the zoo',
        uploader: 'jawed',
        durationSec: 19,
        thumbnail: 'th',
        options: DEFAULT_OPTIONS,
        outDir: 'D:\\V',
        tempDir: join('D:\\V', '.yt-downloader-temp', 'J'),
        status: 'queued',
        queueOrder: 8,
        attempts: 0,
        createdAt: 123
      }
    ])
  })

  it('makes grouped jobs for selected playlist items, in playlist order', () => {
    const r = buildJobs(
      playlist,
      { url: playlist.url, selectedKeys: ['Youtube:c', 'Youtube:a'], options: DEFAULT_OPTIONS },
      settings,
      [],
      5,
      newId
    )
    expect(r.group).toMatchObject({
      url: playlist.url,
      title: 'My: list?',
      uploader: 'chan',
      thumbnail: 'pt',
      createdAt: 5
    })
    expect(r.jobs.map((j) => j.key)).toEqual(['Youtube:a', 'Youtube:c'])
    expect(r.jobs.map((j) => j.queueOrder)).toEqual([1, 2])
    expect(r.jobs.every((j) => j.groupId === r.group!.id)).toBe(true)
    expect(r.jobs[0].outDir).toBe(join('D:\\V', 'My_ list_'))
  })

  it('downloads the whole playlist when no selection is given', () => {
    expect(
      buildJobs(playlist, { url: playlist.url, options: DEFAULT_OPTIONS }, settings, [], 5, newId)
        .jobs
    ).toHaveLength(3)
  })

  it('skips the playlist subfolder when disabled', () => {
    const r = buildJobs(
      playlist,
      { url: playlist.url, options: DEFAULT_OPTIONS },
      { ...settings, playlistSubfolder: false },
      [],
      5,
      newId
    )
    expect(r.jobs[0].outDir).toBe('D:\\V')
  })

  it('skips duplicates that are queued or active', () => {
    const existing = [
      mkJob(1, { key: 'Youtube:a', status: 'queued', options: DEFAULT_OPTIONS }),
      mkJob(2, { key: 'Youtube:b', status: 'downloading', options: DEFAULT_OPTIONS }),
      mkJob(3, { key: 'Youtube:c', status: 'completed', options: DEFAULT_OPTIONS })
    ]
    const r = buildJobs(
      playlist,
      { url: playlist.url, options: DEFAULT_OPTIONS },
      settings,
      existing,
      5,
      newId
    )
    expect(r.duplicates).toBe(2)
    expect(r.jobs.map((j) => j.key)).toEqual(['Youtube:c'])
  })

  it('a paused or interrupted copy counts as a duplicate too', () => {
    // review minor #2: re-adding a playlist while some items were paused created second jobs
    const existing = [
      mkJob(1, { key: 'Youtube:a', status: 'paused', options: DEFAULT_OPTIONS }),
      mkJob(2, { key: 'Youtube:b', status: 'interrupted', options: DEFAULT_OPTIONS })
    ]
    const r = buildJobs(
      playlist,
      { url: playlist.url, options: DEFAULT_OPTIONS },
      settings,
      existing,
      5,
      newId
    )
    expect(r.duplicates).toBe(2)
    expect(r.jobs.map((j) => j.key)).toEqual(['Youtube:c'])
  })

  it('does not count the same video with different options as a duplicate', () => {
    const existing = [mkJob(1, { key: 'Youtube:v1', status: 'queued', options: DEFAULT_OPTIONS })]
    const mp3 = { ...DEFAULT_OPTIONS, mode: 'audio' as const }
    expect(
      buildJobs(video, { url: video.url, options: mp3 }, settings, existing, 5, newId).jobs
    ).toHaveLength(1)
  })
})

describe('same-title protection (review: Critical #1)', () => {
  const ID = '%(title)s [%(id)s].%(ext)s'
  it('adds the video id when a different video with the same title goes to the same folder', () => {
    const existing = [
      mkJob(1, {
        key: 'Youtube:other',
        title: 'Me at the zoo',
        status: 'completed',
        outDir: 'D:\\V'
      })
    ]
    expect(
      buildJobs(video, { url: video.url, options: DEFAULT_OPTIONS }, settings, existing, 5, newId)
        .jobs[0].outputTemplate
    ).toBe(ID)
  })
  it('adds the video id for the same video at different options (720 vs 1080 MKV)', () => {
    const existing = [
      mkJob(1, {
        key: 'Youtube:v1',
        title: 'Me at the zoo',
        status: 'completed',
        outDir: 'D:\\V',
        options: DEFAULT_OPTIONS
      })
    ]
    const r = buildJobs(
      video,
      { url: video.url, options: { ...DEFAULT_OPTIONS, maxHeight: 1080 } },
      settings,
      existing,
      5,
      newId
    )
    expect(r.jobs[0].outputTemplate).toBe(ID)
  })
  it('keeps the plain name for the same video and options (the Replace flow) and for other folders', () => {
    const same = [
      mkJob(1, {
        key: 'Youtube:v1',
        title: 'Me at the zoo',
        status: 'completed',
        outDir: 'D:\\V',
        options: DEFAULT_OPTIONS
      })
    ]
    expect(
      buildJobs(video, { url: video.url, options: DEFAULT_OPTIONS }, settings, same, 5, newId)
        .jobs[0].outputTemplate
    ).toBeUndefined()
    const elsewhere = [
      mkJob(1, {
        key: 'Youtube:other',
        title: 'Me at the zoo',
        status: 'completed',
        outDir: 'E:\\Music'
      })
    ]
    expect(
      buildJobs(video, { url: video.url, options: DEFAULT_OPTIONS }, settings, elsewhere, 5, newId)
        .jobs[0].outputTemplate
    ).toBeUndefined()
  })
  it('within one playlist, only the later same-title videos get the id', () => {
    const twins: PlaylistPreview = {
      ...playlist,
      entries: [
        { key: 'Youtube:a', url: 'https://www.youtube.com/watch?v=a', title: 'Intro' },
        { key: 'Youtube:b', url: 'https://www.youtube.com/watch?v=b', title: 'intro ' }
      ]
    }
    const r = buildJobs(
      twins,
      { url: twins.url, options: DEFAULT_OPTIONS },
      { ...settings, numberPlaylistFiles: false },
      [],
      5,
      newId
    )
    expect(r.jobs.map((j) => j.outputTemplate)).toEqual([undefined, ID])
  })
})

describe('numbered playlist files (#4)', () => {
  it('numbers by position in the whole playlist, not among the selected', () => {
    const r = buildJobs(
      playlist,
      { url: playlist.url, selectedKeys: ['Youtube:c', 'Youtube:a'], options: DEFAULT_OPTIONS },
      settings,
      [],
      5,
      newId
    )
    expect(r.jobs.map((j) => j.outputTemplate)).toEqual([
      '01 - %(title)s.%(ext)s',
      '03 - %(title)s.%(ext)s'
    ])
  })
  it('pads to the playlist size', () => {
    const big: PlaylistPreview = {
      ...playlist,
      entries: Array.from({ length: 120 }, (_, i) => ({
        key: `Youtube:x${i}`,
        url: `u${i}`,
        title: `T${i}`
      }))
    }
    const r = buildJobs(
      big,
      { url: big.url, selectedKeys: ['Youtube:x6'], options: DEFAULT_OPTIONS },
      settings,
      [],
      5,
      newId
    )
    expect(r.jobs[0].outputTemplate).toBe('007 - %(title)s.%(ext)s')
  })
  it('leaves names alone when the setting is off, and never numbers single videos', () => {
    const off = buildJobs(
      playlist,
      { url: playlist.url, options: DEFAULT_OPTIONS },
      { ...settings, numberPlaylistFiles: false },
      [],
      5,
      newId
    )
    expect(off.jobs.every((j) => j.outputTemplate === undefined)).toBe(true)
    expect(
      buildJobs(video, { url: video.url, options: DEFAULT_OPTIONS }, settings, [], 5, newId).jobs[0]
        .outputTemplate
    ).toBeUndefined()
  })
  it('numbered same-title videos need no id: their numbers already differ', () => {
    const twins: PlaylistPreview = {
      ...playlist,
      entries: [
        { key: 'Youtube:a', url: 'a', title: 'Intro' },
        { key: 'Youtube:b', url: 'b', title: 'Intro' }
      ]
    }
    const r = buildJobs(twins, { url: twins.url, options: DEFAULT_OPTIONS }, settings, [], 5, newId)
    expect(r.jobs.map((j) => j.outputTemplate)).toEqual([
      '01 - %(title)s.%(ext)s',
      '02 - %(title)s.%(ext)s'
    ])
  })
})

describe('check for new videos (#3)', () => {
  const groupJobs = [
    mkJob(1, { key: 'Youtube:a', groupId: 'g', status: 'completed', outDir: 'D:\\V\\My_ list_' }),
    mkJob(2, { key: 'Youtube:b', groupId: 'g', status: 'failed', outDir: 'D:\\V\\My_ list_' })
  ]
  it('a video is new if it is not in the playlist group (any status) and not downloaded elsewhere', () => {
    const elsewhere = mkJob(9, { key: 'Youtube:c', status: 'completed' })
    expect(newPlaylistKeys(playlist, groupJobs, [...groupJobs, elsewhere])).toEqual([])
    expect(newPlaylistKeys(playlist, groupJobs, groupJobs)).toEqual(['Youtube:c'])
  })
  it('adds new videos to the existing playlist, its folder and numbering, without a new group', () => {
    const r = buildJobs(
      playlist,
      { url: playlist.url, selectedKeys: ['Youtube:c'], options: DEFAULT_OPTIONS },
      settings,
      groupJobs,
      5,
      newId,
      {
        groupId: 'g',
        outDir: 'D:\\V\\My_ list_'
      }
    )
    expect(r.group).toBeUndefined()
    expect(r.jobs).toHaveLength(1)
    expect(r.jobs[0]).toMatchObject({
      key: 'Youtube:c',
      groupId: 'g',
      outDir: 'D:\\V\\My_ list_',
      outputTemplate: '03 - %(title)s.%(ext)s'
    })
  })
})

describe('sanitizeFolderName', () => {
  it('sanitizes playlist folder names', () => {
    expect(sanitizeFolderName('a/b:c?*. ')).toBe('a_b_c__')
    expect(sanitizeFolderName('قائمة 🎵')).toBe('قائمة 🎵')
    expect(sanitizeFolderName('...')).toBe('Playlist')
    expect(sanitizeFolderName('x'.repeat(200))).toHaveLength(120)
    expect(sanitizeFolderName('tab\there')).toBe('tab_here')
  })
})
