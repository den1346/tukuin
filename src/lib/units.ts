export const DEFAULT_UNIT = 'pcs'

export type ProductUnits = {
  unit: string
  packageName: string | null
  packageFactor: number | null
  sellByPackage: boolean
}

type UnitRow = {
  unit?: string | null
  package_name?: string | null
  package_factor?: number | null
  sell_by_package?: number | boolean | null
}

export function normalizeUnit(value: string | null | undefined): string {
  const trimmed = (value ?? '').trim()
  return trimmed || DEFAULT_UNIT
}

export function isDefaultUnit(unit: string): boolean {
  return unit === DEFAULT_UNIT
}

export function unitsFromRow(row: UnitRow): ProductUnits {
  const unit = normalizeUnit(row.unit)
  const packageName = (row.package_name ?? '').trim()
  const rawFactor = Number(row.package_factor ?? 0)
  const hasPackage = packageName !== '' && Number.isFinite(rawFactor) && rawFactor >= 2
  return {
    unit,
    packageName: hasPackage ? packageName : null,
    packageFactor: hasPackage ? Math.floor(rawFactor) : null,
    sellByPackage: hasPackage && Boolean(row.sell_by_package),
  }
}

// Base units consumed per sold unit (1 unless the product is sold by its package).
export function sellFactor(units: ProductUnits): number {
  return units.sellByPackage && units.packageFactor ? units.packageFactor : 1
}

export function sellUnitLabel(units: ProductUnits): string {
  return units.sellByPackage && units.packageName ? units.packageName : units.unit
}

export function formatQty(value: number, locale: string, maxFractionDigits = 3): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: maxFractionDigits }).format(value)
}

// Smart stock label: 1000 g with a 1000 g package shows "1 kg", 990 g stays "990 g".
export function formatStockQty(stock: number, units: ProductUnits, locale: string): string {
  if (units.packageName && units.packageFactor && stock >= units.packageFactor) {
    return `${formatQty(stock / units.packageFactor, locale)} ${units.packageName}`
  }
  return `${formatQty(stock, locale, 0)} ${units.unit}`
}

export function itemNameWithUnit(name: string, units: ProductUnits): string {
  const label = sellUnitLabel(units)
  return isDefaultUnit(label) ? name : `${name} (${label})`
}

export function hasPackage(units: ProductUnits): boolean {
  return units.packageName !== null && units.packageFactor !== null
}

export function sanitizeDecimalInput(
  raw: string,
  maxIntDigits = 7,
  maxFractionDigits = 4,
): string {
  const normalized = raw.replace(/,/g, '.').replace(/[^\d.]/g, '')
  const [intRaw = '', ...fracParts] = normalized.split('.')
  const intPart = intRaw.replace(/^0+(?=\d)/, '').slice(0, maxIntDigits)
  if (fracParts.length === 0) return intPart
  const fracPart = fracParts.join('').slice(0, maxFractionDigits)
  return `${intPart || '0'}.${fracPart}`
}

// Converts a quantity string to an integer base amount; null when the result is fractional.
export function toBaseQty(raw: string, multiplier: number): number | null {
  const trimmed = raw.trim()
  if (trimmed === '') return null
  const normalized = trimmed.replace(',', '.')
  if (!/^\d*(?:\.\d*)?$/.test(normalized)) return null
  const value = Number(normalized)
  if (!Number.isFinite(value)) return null
  const scaled = value * multiplier
  const rounded = Math.round(scaled)
  if (!Number.isSafeInteger(rounded)) return null
  return Math.abs(scaled - rounded) <= 1e-6 ? rounded : null
}
