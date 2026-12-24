import { formatMoneyCents } from './money'

export type NumberFormat = 'id' | 'intl'

export type FormatSettings = {
  numberFormat: NumberFormat | null
  currencyPrefix: string
}

export type Formatter = {
  numberFormat: NumberFormat
  currencyPrefix: string
  locale: string
  money: (amount: number) => string
  count: (value: number) => string
}

export const DEFAULT_CURRENCY_PREFIX = 'Rp'
export const MAX_CURRENCY_PREFIX_LENGTH = 6

export const DEFAULT_FORMAT_SETTINGS: FormatSettings = {
  numberFormat: null,
  currencyPrefix: DEFAULT_CURRENCY_PREFIX,
}

const NUMBER_LOCALES: Record<NumberFormat, string> = {
  id: 'id-ID',
  intl: 'en-US',
}

export function resolveNumberFormat(
  lang: 'id' | 'en',
  setting: NumberFormat | null,
): NumberFormat {
  if (setting) return setting
  return lang === 'en' ? 'intl' : 'id'
}

export function normalizeCurrencyPrefix(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_CURRENCY_PREFIX_LENGTH)
}

// `amount` is integer cents; whole amounts stay compact, fractional show 2 decimals.
export function formatMoney(amount: number, locale: string, currencyPrefix: string) {
  return formatMoneyCents(amount, locale, currencyPrefix)
}

export function formatCount(value: number, locale: string) {
  return new Intl.NumberFormat(locale).format(value)
}

export function groupDigits(raw: string, locale: string) {
  if (!raw) return ''
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(Number(raw))
}

export function createFormatter(lang: 'id' | 'en', settings: FormatSettings): Formatter {
  const numberFormat = resolveNumberFormat(lang, settings.numberFormat)
  const locale = NUMBER_LOCALES[numberFormat]
  const currencyPrefix = normalizeCurrencyPrefix(settings.currencyPrefix)
  return {
    numberFormat,
    currencyPrefix,
    locale,
    money: (amount) => formatMoney(amount, locale, currencyPrefix),
    count: (value) => formatCount(value, locale),
  }
}
