import { createContext, useContext } from 'react'
import type { FormatSettings, Formatter } from '../lib/format'
import en from '../locales/en.json'
import id from '../locales/id.json'

export type Lang = 'id' | 'en'
export type TranslationKey = keyof typeof id
export type TranslationVars = Record<string, string | number>

const MESSAGES: Record<Lang, Record<TranslationKey, string>> = { id, en }

export const LOCALE_TAGS: Record<Lang, string> = { id: 'id-ID', en: 'en-US' }
export const LANG_STORAGE_KEY = 'tukuin:lang'

function interpolate(template: string, vars?: TranslationVars) {
  if (!vars) return template
  return template.replace(/\{(\w+)\}/g, (match, name) =>
    name in vars ? String(vars[name]) : match,
  )
}

export function translate(lang: Lang, key: TranslationKey, vars?: TranslationVars) {
  return interpolate(MESSAGES[lang][key] ?? MESSAGES.id[key] ?? key, vars)
}

export type I18nValue = {
  lang: Lang
  locale: string
  setLang: (lang: Lang) => void
  t: (key: TranslationKey, vars?: TranslationVars) => string
  format: Formatter
  formatSettings: FormatSettings
  setFormatSettings: (settings: FormatSettings) => void
}

export const I18nContext = createContext<I18nValue | null>(null)

export function useI18n() {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider')
  return ctx
}
