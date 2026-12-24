// Money is stored and calculated as integer cents (1 = 0.01). Only display and
// text inputs convert between cents and decimal strings; never use floats for math.

export const CENTS_PER_UNIT = 100

function isIdLocale(locale: string) {
  return locale.toLowerCase().startsWith('id')
}

export function moneyDecimalSeparator(locale: string) {
  return isIdLocale(locale) ? ',' : '.'
}

export function clampCents(value: number): number {
  if (!Number.isFinite(value)) return 0
  const rounded = Math.round(value)
  if (rounded <= 0) return 0
  return Math.min(rounded, Number.MAX_SAFE_INTEGER)
}

export function formatMoneyCents(
  cents: number,
  locale: string,
  currencyPrefix: string,
): string {
  const safe = Number.isFinite(cents) ? Math.round(cents) : 0
  if (safe < 0) return `-${formatMoneyCents(-safe, locale, currencyPrefix)}`
  const hasFraction = safe % CENTS_PER_UNIT !== 0
  const value = new Intl.NumberFormat(locale, {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  }).format(hasFraction ? safe / CENTS_PER_UNIT : Math.trunc(safe / CENTS_PER_UNIT))
  return currencyPrefix ? `${currencyPrefix} ${value}` : value
}

// Sanitizes typed text using the active number format into a canonical string
// with "." as the decimal separator and no grouping. Cents are limited to 2 digits.
export function sanitizeMoneyInput(raw: string, locale: string, maxIntDigits = 9): string {
  const decimal = moneyDecimalSeparator(locale)
  const kept = raw
    .split('')
    .filter((char) => /\d/.test(char) || char === decimal)
    .join('')
  if (kept === '') return ''
  const pieces = kept.split(decimal)
  const intRaw = pieces[0].replace(/^0+(?=\d)/, '').slice(0, maxIntDigits)
  if (pieces.length === 1) return intRaw
  const frac = pieces.slice(1).join('').slice(0, 2)
  return `${intRaw || '0'}.${frac}`
}

// Formats a canonical money input string for display with locale grouping.
export function formatMoneyInputValue(canonical: string, locale: string): string {
  if (!canonical) return ''
  const [intRaw = '', frac] = canonical.split('.')
  const grouped =
    intRaw === ''
      ? ''
      : new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(Number(intRaw))
  if (!canonical.includes('.')) return grouped
  return `${grouped || '0'}${moneyDecimalSeparator(locale)}${frac ?? ''}`
}

export function centsToMoneyInput(cents: number): string {
  const safe = clampCents(cents)
  const whole = Math.floor(safe / CENTS_PER_UNIT)
  const frac = safe % CENTS_PER_UNIT
  if (frac === 0) return String(whole)
  return `${whole}.${String(frac).padStart(2, '0')}`
}

export function formatMoneyInputCents(cents: number, locale: string): string {
  return formatMoneyInputValue(centsToMoneyInput(cents), locale)
}

export function parseMoneyInput(canonical: string): number {
  const trimmed = canonical.trim()
  if (trimmed === '') return 0
  const [intRaw = '', ...fracParts] = trimmed.split('.')
  const intDigits = intRaw.replace(/\D/g, '')
  const fracDigits = fracParts
    .join('')
    .replace(/\D/g, '')
    .slice(0, 2)
    .padEnd(2, '0')
  const whole = intDigits === '' ? 0 : Number(intDigits)
  if (!Number.isFinite(whole) || !Number.isSafeInteger(whole)) return 0
  if (whole > Math.floor(Number.MAX_SAFE_INTEGER / CENTS_PER_UNIT)) return Number.MAX_SAFE_INTEGER
  const value = whole * CENTS_PER_UNIT + Number(fracDigits)
  return Number.isSafeInteger(value) ? value : Number.MAX_SAFE_INTEGER
}

export function roundPercentDiscount(subtotalCents: number, percent: number): number {
  if (!Number.isFinite(percent) || !Number.isFinite(subtotalCents)) return 0
  if (percent <= 0 || subtotalCents <= 0) return 0
  const clamped = Math.min(100, percent)
  return Math.round((subtotalCents * clamped) / 100)
}
