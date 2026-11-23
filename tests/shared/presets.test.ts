import { describe, expect, it } from 'vitest'
import { BUILT_IN_PRESETS, DEFAULT_OPTIONS, defaultSettings } from '@shared/presets'

describe('presets', () => {
  it('ships the five built-in presets in order', () => {
    expect(BUILT_IN_PRESETS.map((p) => p.id)).toEqual([
      'best-mkv',
      '1080-mp4',
      '720-mkv',
      'mp3-192',
      'best-audio'
    ])
    expect(BUILT_IN_PRESETS.every((p) => p.builtIn)).toBe(true)
  })
  it('maps each preset to the right options', () => {
    const byId = Object.fromEntries(BUILT_IN_PRESETS.map((p) => [p.id, p.options]))
    expect(byId['best-mkv']).toMatchObject({ mode: 'video', maxHeight: null, container: 'mkv' })
    expect(byId['1080-mp4']).toMatchObject({ mode: 'video', maxHeight: 1080, container: 'mp4' })
    expect(byId['mp3-192']).toMatchObject({ mode: 'audio', audioFormat: 'mp3', mp3Kbps: 192 })
    expect(byId['best-audio']).toMatchObject({ mode: 'audio', audioFormat: 'opus' })
  })
  it('defaults to 720p MKV with subtitles off', () => {
    expect(DEFAULT_OPTIONS).toMatchObject({ mode: 'video', maxHeight: 720, container: 'mkv' })
    expect(DEFAULT_OPTIONS.subtitles).toEqual({
      enabled: false,
      langs: ['en'],
      includeAuto: false,
      embed: true
    })
  })
  it('builds default settings around the given folder', () => {
    expect(defaultSettings('D:\\V')).toMatchObject({
      downloadDir: 'D:\\V',
      defaultPresetId: '720-mkv',
      maxConcurrent: 2,
      autoRetries: 3,
      playlistSubfolder: true,
      theme: 'system',
      notifications: true,
      numberPlaylistFiles: true,
      speedLimitKBps: 0,
      watchClipboard: true,
      closeToTray: true,
      language: 'en'
    })
    expect(defaultSettings('D:\\V').presets).toHaveLength(5)
  })
})
