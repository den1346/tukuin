export type DiscountType = 'nominal' | 'persen'

export function computeDiscount(
  subtotal: number,
  type: DiscountType,
  value: number,
): number {
  if (!Number.isFinite(value) || value <= 0 || subtotal <= 0) return 0
  if (type === 'persen') return Math.floor((subtotal * Math.min(100, value)) / 100)
  return Math.min(subtotal, Math.floor(value))
}
