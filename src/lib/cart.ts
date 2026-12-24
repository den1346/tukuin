import { clampCents, roundPercentDiscount } from './money'

export type DiscountType = 'nominal' | 'persen'

// Amounts are integer cents; nominal `value` is cents, percent `value` is 0-100.
export function computeDiscount(
  subtotal: number,
  type: DiscountType,
  value: number,
): number {
  if (!Number.isFinite(value) || value <= 0 || subtotal <= 0) return 0
  if (type === 'persen') return roundPercentDiscount(subtotal, value)
  return Math.min(subtotal, clampCents(value))
}
