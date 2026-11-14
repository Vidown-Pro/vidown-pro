import { useEffect } from 'react'
import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import type { JobError } from '@shared/types'
import { ar } from './ar'
import { en } from './en'

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, ar: { translation: ar } },
  lng: 'en',
  fallbackLng: 'en',
  interpolation: { escapeValue: false }, // React already escapes
  initAsync: false
})

export default i18n

/** Follows the language setting: switches strings and sets <html lang/dir> (Arabic is right-to-left). */
export function useAppLanguage(lang: 'en' | 'ar' | undefined): 'ltr' | 'rtl' {
  const target = lang ?? 'en'
  useEffect(() => {
    if (i18n.language !== target) void i18n.changeLanguage(target)
    document.documentElement.lang = target
    document.documentElement.dir = i18n.dir(target)
  }, [target])
  return i18n.dir(target)
}

/** Known error kinds follow the UI language; "unknown" keeps yt-dlp's own text, which is the useful part. */
export function jobErrorText(e: JobError): string {
  return e.kind === 'unknown' ? e.message : i18n.t(`errors.${e.kind}`)
}

/** Stage labels come from the engine in English ("Video", "Merging"…). */
export function stageText(stage: string): string {
  return i18n.exists(`stage.${stage}`) ? i18n.t(`stage.${stage}`) : stage
}

/** Built-in presets are translated by id; custom ones keep the name the user gave them. */
export function presetName(p: { id: string; name: string; builtIn: boolean }): string {
  return p.builtIn && i18n.exists(`presets.${p.id}`) ? i18n.t(`presets.${p.id}`) : p.name
}
