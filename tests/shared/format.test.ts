import { describe, expect, it } from 'vitest'
import { formatBytes, trayTooltip } from '@shared/format'

describe('trayTooltip', () => {
  it('is just the app name when idle', () => {
    expect(trayTooltip({ active: 0, queued: 0, speed: 0 })).toBe('VIDown Pro')
  })
  it('summarises active and queued downloads with the total speed', () => {
    expect(trayTooltip({ active: 2, queued: 3, speed: 1_258_291 })).toBe('VIDown Pro — 2 downloading · 1.2 MB/s · 3 queued')
    expect(trayTooltip({ active: 1, queued: 0, speed: 0 })).toBe('VIDown Pro — 1 downloading · 0 B/s')
    expect(trayTooltip({ active: 0, queued: 4, speed: 0 })).toBe('VIDown Pro — 4 queued')
  })
  it('formatBytes lives here now', () => {
    expect(formatBytes(1536)).toBe('1.5 KB')
  })
})
