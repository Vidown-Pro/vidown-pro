import { afterEach, describe, expect, it } from 'vitest'
import { en } from '@/i18n/en'
import { ar } from '@/i18n/ar'
import i18n, { jobErrorText } from '@/i18n'
import { formatEta, optionsLabel } from '@/lib/format'
import { DEFAULT_OPTIONS } from '@shared/presets'

const PLURALS = /_(zero|one|two|few|many|other)$/
function keys(o: object, prefix = ''): string[] {
  return Object.entries(o).flatMap(([k, v]) =>
    typeof v === 'object' ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`]
  )
}
const bases = (o: object): Set<string> => new Set(keys(o).map((k) => k.replace(PLURALS, '')))

afterEach(() => i18n.changeLanguage('en'))

describe('dictionaries', () => {
  it('Arabic and English have exactly the same strings', () => {
    expect([...bases(ar)].sort()).toEqual([...bases(en)].sort())
  })
  it('every Arabic plural has all six forms and every English plural has one/other', () => {
    const arKeys = new Set(keys(ar))
    for (const base of new Set(
      keys(ar)
        .filter((k) => PLURALS.test(k))
        .map((k) => k.replace(PLURALS, ''))
    ))
      for (const f of ['zero', 'one', 'two', 'few', 'many', 'other'])
        expect(arKeys.has(`${base}_${f}`), `${base}_${f}`).toBe(true)
    const enKeys = new Set(keys(en))
    for (const base of new Set(
      keys(en)
        .filter((k) => PLURALS.test(k))
        .map((k) => k.replace(PLURALS, ''))
    ))
      for (const f of ['one', 'other'])
        expect(enKeys.has(`${base}_${f}`), `${base}_${f}`).toBe(true)
  })
  it('uses the right Arabic plural form', async () => {
    await i18n.changeLanguage('ar')
    expect(i18n.t('playlist.videos', { count: 1 })).toBe('مقطع واحد')
    expect(i18n.t('playlist.videos', { count: 2 })).toBe('مقطعان')
    expect(i18n.t('playlist.videos', { count: 5 })).toBe('5 مقاطع')
    expect(i18n.t('playlist.videos', { count: 35 })).toBe('35 مقطعًا')
    expect(i18n.t('playlist.videos', { count: 100 })).toBe('100 مقطع')
  })
})

describe('translated helpers', () => {
  it('error messages follow the language by kind; unknown keeps the engine text', async () => {
    expect(jobErrorText({ kind: 'network', message: 'x', details: '' })).toBe(
      'Network problem — retrying automatically.'
    )
    await i18n.changeLanguage('ar')
    expect(jobErrorText({ kind: 'unavailable', message: 'x', details: '' })).toBe(
      'هذا الفيديو غير متاح (خاص أو محذوف أو مقيّد).'
    )
    expect(jobErrorText({ kind: 'unknown', message: 'something odd', details: '' })).toBe(
      'something odd'
    )
  })
  it('options labels and time left', async () => {
    expect(optionsLabel({ ...DEFAULT_OPTIONS, maxHeight: null })).toBe('Best · MKV')
    expect(formatEta(43)).toBe('0:43 left')
    await i18n.changeLanguage('ar')
    expect(optionsLabel({ ...DEFAULT_OPTIONS, mode: 'audio', audioFormat: 'opus' })).toBe(
      'Opus · أصلي'
    )
    expect(formatEta(43)).toBe('متبقٍ 0:43')
  })
})
