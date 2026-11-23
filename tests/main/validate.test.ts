import { describe, expect, it } from 'vitest'
import { isFolder, isId, validateSettingsPatch } from '../../src/main/validate'
import { DEFAULT_OPTIONS } from '@shared/presets'

describe('validateSettingsPatch', () => {
  it('accepts valid values', () => {
    expect(validateSettingsPatch({ maxConcurrent: 3 })).toEqual({ maxConcurrent: 3 })
    expect(validateSettingsPatch({ theme: 'dark', notifications: false, autoRetries: 0 })).toEqual({
      theme: 'dark',
      notifications: false,
      autoRetries: 0
    })
    expect(
      validateSettingsPatch({ downloadDir: 'D:\\Videos', lastOptions: DEFAULT_OPTIONS })
    ).toMatchObject({ downloadDir: 'D:\\Videos' })
  })

  it('accepts only absolute folders for both download folders', () => {
    for (const key of ['downloadDir', 'fileDownloadDir']) {
      expect(validateSettingsPatch({ [key]: 'D:\\Videos' })).toEqual({ [key]: 'D:\\Videos' })
      expect(validateSettingsPatch({ [key]: '\\\\server\\share' })).toBeTruthy()
      for (const bad of ['Videos', '..\\x', '', '/tmp', 5])
        expect(() => validateSettingsPatch({ [key]: bad }), `${key}=${String(bad)}`).toThrow()
    }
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
    expect(() =>
      validateSettingsPatch({
        presets: [{ ...good, options: { ...DEFAULT_OPTIONS, container: 'avi' } }]
      })
    ).toThrow()
    expect(() =>
      validateSettingsPatch({ lastOptions: { ...DEFAULT_OPTIONS, mp3Kbps: 320 } })
    ).toThrow()
    expect(() =>
      validateSettingsPatch({ lastOptions: { ...DEFAULT_OPTIONS, sponsorBlock: 'cut-everything' } })
    ).toThrow()
    expect(
      validateSettingsPatch({ lastOptions: { ...DEFAULT_OPTIONS, sponsorBlock: 'remove' } })
    ).toBeTruthy()
    const older: Partial<typeof DEFAULT_OPTIONS> = { ...DEFAULT_OPTIONS, sponsorBlock: 'off' }
    delete older.sponsorBlock // options saved before v1.1 have no such field
    expect(validateSettingsPatch({ lastOptions: older })).toBeTruthy()
  })
})

describe('isFolder / isId (checks on what the renderer sends)', () => {
  it('accepts absolute Windows folders and network shares only', () => {
    expect(isFolder(String.raw`D:\Downloads`)).toBe(true)
    expect(isFolder(String.raw`c:\Users\me\My Files`)).toBe(true)
    expect(isFolder(String.raw`\\server\share\dir`)).toBe(true)
    const tooLong = 'D:' + String.fromCharCode(92) + 'a'.repeat(1030)
    const bad = [
      '',
      'Downloads',
      String.raw`..\x`,
      String.raw`.\x`,
      '/etc',
      String.raw`\x`,
      'D:',
      'http://x',
      5,
      null,
      undefined,
      tooLong
    ]
    for (const b of bad) expect(isFolder(b), String(b).slice(0, 20)).toBe(false)
  })

  it('accepts short non-empty text ids', () => {
    expect(isId('d1')).toBe(true)
    expect(isId('6fdbbc0f-b913-4e34-a1d4-68c6785d9632')).toBe(true)
    for (const bad of ['', 'a'.repeat(65), 5, null, {}]) expect(isId(bad)).toBe(false)
  })
})
