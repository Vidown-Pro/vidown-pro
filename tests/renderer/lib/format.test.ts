import { describe, expect, it } from 'vitest'
import {
  estimateMp3Size,
  formatBytes,
  formatDuration,
  formatEta,
  optionsLabel,
  percent
} from '@/lib/format'
import { DEFAULT_OPTIONS } from '@shared/presets'

describe('format helpers', () => {
  it('formatBytes', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(1536)).toBe('1.5 KB')
    expect(formatBytes(1_073_741_824)).toBe('1.0 GB')
  })
  it('formatDuration', () => {
    expect(formatDuration(3725)).toBe('1:02:05')
    expect(formatDuration(59)).toBe('0:59')
    expect(formatDuration(600)).toBe('10:00')
  })
  it('formatEta', () => {
    expect(formatEta(undefined)).toBe('')
    expect(formatEta(43)).toBe('0:43 left')
  })
  it('percent', () => {
    expect(percent({ downloaded: 50, total: 200, totalIsEstimate: false })).toBe(25)
    expect(percent({ downloaded: 300, total: 200, totalIsEstimate: true })).toBe(100)
    expect(percent(undefined)).toBeUndefined()
  })
  it('percent returns undefined without total', () => {
    expect(percent({ downloaded: 5, totalIsEstimate: false })).toBeUndefined()
    expect(percent({ downloaded: 5, total: 0, totalIsEstimate: false })).toBeUndefined()
  })
  it('optionsLabel', () => {
    expect(optionsLabel(DEFAULT_OPTIONS)).toBe('720p · MKV')
    expect(optionsLabel({ ...DEFAULT_OPTIONS, maxHeight: null, container: 'mp4' })).toBe(
      'Best · MP4'
    )
    expect(
      optionsLabel({ ...DEFAULT_OPTIONS, mode: 'audio', audioFormat: 'mp3', mp3Kbps: 192 })
    ).toBe('MP3 · 192 kbps')
    expect(optionsLabel({ ...DEFAULT_OPTIONS, mode: 'audio', audioFormat: 'opus' })).toBe(
      'Opus · original'
    )
    expect(optionsLabel({ ...DEFAULT_OPTIONS, mode: 'audio', audioFormat: 'm4a' })).toBe(
      'M4A · original'
    )
  })
  it('estimateMp3Size', () => {
    expect(estimateMp3Size(60, 192)).toBe(1_440_000)
  })
})
