import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { createFormatter, DEFAULT_FORMAT_SETTINGS, type FormatSettings } from '../lib/format'
import {
  I18nContext,
  LANG_STORAGE_KEY,
  LOCALE_TAGS,
  translate,
  type I18nValue,
  type Lang,
} from './context'

function readSavedLang(): Lang {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY)
    if (saved === 'id' || saved === 'en') return saved
  } catch {
    // storage can be unavailable (e.g. private mode); fall back to default
  }
  return 'id'
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(readSavedLang)
  const [formatSettings, setFormatSettings] = useState<FormatSettings>(DEFAULT_FORMAT_SETTINGS)

  useEffect(() => {
    document.documentElement.lang = lang
    document.title = translate(lang, 'app.title')
  }, [lang])

  const format = useMemo(() => createFormatter(lang, formatSettings), [lang, formatSettings])

  const value = useMemo<I18nValue>(
    () => ({
      lang,
      locale: LOCALE_TAGS[lang],
      t: (key, vars) => translate(lang, key, vars),
      setLang: (next) => {
        setLangState(next)
        try {
          localStorage.setItem(LANG_STORAGE_KEY, next)
        } catch {
          // best-effort until settings are stored in SQLite
        }
      },
      format,
      formatSettings,
      setFormatSettings,
    }),
    [lang, format, formatSettings],
  )

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}
