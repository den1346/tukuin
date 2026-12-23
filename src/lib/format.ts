export function formatMoney(amount: number, locale: string) {
  return `Rp ${new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(amount)}`
}

export function formatCount(value: number, locale: string) {
  return new Intl.NumberFormat(locale).format(value)
}
