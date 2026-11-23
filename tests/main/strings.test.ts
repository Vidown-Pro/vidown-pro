import { describe, expect, it } from 'vitest'
import { strings } from '../../src/main/strings'

describe('main-process strings', () => {
  it('tray tooltip summarises downloads in English', () => {
    const en = strings('en')
    expect(en.tooltip({ active: 0, queued: 0, speed: 0 })).toBe('VIDown Pro')
    expect(en.tooltip({ active: 2, queued: 3, speed: 1_258_291 })).toBe(
      'VIDown Pro — 2 downloading · 1.2 MB/s · 3 queued'
    )
    expect(en.tooltip({ active: 0, queued: 4, speed: 0 })).toBe('VIDown Pro — 4 queued')
  })
  it('and in Arabic', () => {
    expect(strings('ar').tooltip({ active: 1, queued: 2, speed: 0 })).toBe(
      'VIDown Pro — 1 قيد التنزيل · 0 B/s · 2 في الانتظار'
    )
  })
  it('quit question uses the right plural', () => {
    expect(strings('en').quitTitle(1)).toBe('Quit and pause 1 download?')
    expect(strings('en').quitTitle(3)).toBe('Quit and pause 3 downloads?')
    expect(strings('ar').quitTitle(1)).toBe('إنهاء التطبيق وإيقاف تنزيل واحد مؤقتًا؟')
    expect(strings('ar').quitTitle(2)).toBe('إنهاء التطبيق وإيقاف تنزيلين مؤقتًا؟')
    expect(strings('ar').quitTitle(5)).toBe('إنهاء التطبيق وإيقاف 5 تنزيلات مؤقتًا؟')
    expect(strings('ar').quitTitle(12)).toBe('إنهاء التطبيق وإيقاف 12 تنزيلًا مؤقتًا؟')
  })
  it('error text by kind, unknown keeps the original message', () => {
    expect(strings('ar').error({ kind: 'network', message: 'x', details: '' })).toBe(
      'مشكلة في الشبكة — ستتم إعادة المحاولة تلقائيًا.'
    )
    expect(strings('en').error({ kind: 'unknown', message: 'boom', details: '' })).toBe('boom')
  })
  it('falls back to English for anything else', () => {
    expect(strings('fr').trayQuit).toBe('Quit')
  })
})
