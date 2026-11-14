import { describe, expect, it } from 'vitest'
import { validateSettingsPatch } from '../../src/main/validate'
import { DEFAULT_OPTIONS } from '@shared/presets'

describe('validateSettingsPatch', () => {
  it('accepts valid values', () => {
    expect(validateSettingsPatch({ maxConcurrent: 3 })).toEqual({ maxConcurrent: 3 })
    expect(validateSettingsPatch({ theme: 'dark', notifications: false, autoRetries: 0 })).toEqual({
      theme: 'dark',
      notifications: false,
      autoRetries: 0
    })
    expect(validateSettingsPatch({ downloadDir: 'D:\\Videos', lastOptions: DEFAULT_OPTIONS })).toMatchObject({ downloadDir: 'D:\\Videos' })
  })

  it('rejects out-of-range numbers', () => {
    expect(() => validateSettingsPatch({ maxConcurrent: 9 })).toThrow()
    expect(() => validateSettingsPatch({ maxConcurrent: 0 })).toThrow()
    expect(() => validateSettingsPatch({ maxConcurrent: 2.5 })).toThrow()
    expect(() => validateSettingsPatch({ autoRetries: 11 })).toThrow()
    expect(() => validateSettingsPatch({ speedLimitKBps: -1 })).toThrow()
    expect(() => validateSettingsPatch({ speedLimitKBps: 2.5 })).toThrow()
    expect(validateSettingsPatch({ speedLimitKBps: 1024 })).toEqual({ speedLimitKBps: 1024 })
  })

  it('rejects bad enums, empty folders, unknown keys and non-objects', () => {
    expect(() => validateSettingsPatch({ theme: 'neon' })).toThrow()
    expect(() => validateSettingsPatch({ downloadDir: '' })).toThrow()
    expect(() => validateSettingsPatch({ foo: 1 })).toThrow()
    expect(() => validateSettingsPatch(null)).toThrow()
    expect(() => validateSettingsPatch({ notifications: 'yes' })).toThrow()
  })

  it('rejects presets without a name or with bad options', () => {
    const good = { id: 'p1', name: 'Mine', builtIn: false, options: DEFAULT_OPTIONS }
    expect(validateSettingsPatch({ presets: [good] })).toEqual({ presets: [good] })
    expect(() => validateSettingsPatch({ presets: [{ ...good, name: '' }] })).toThrow()
    expect(() => validateSettingsPatch({ presets: [{ ...good, options: { ...DEFAULT_OPTIONS, container: 'avi' } }] })).toThrow()
    expect(() => validateSettingsPatch({ lastOptions: { ...DEFAULT_OPTIONS, mp3Kbps: 320 } })).toThrow()
    expect(() => validateSettingsPatch({ lastOptions: { ...DEFAULT_OPTIONS, sponsorBlock: 'cut-everything' } })).toThrow()
    expect(validateSettingsPatch({ lastOptions: { ...DEFAULT_OPTIONS, sponsorBlock: 'remove' } })).toBeTruthy()
    const { sponsorBlock: _, ...older } = { ...DEFAULT_OPTIONS, sponsorBlock: 'off' }
    expect(validateSettingsPatch({ lastOptions: older })).toBeTruthy()
  })
})
