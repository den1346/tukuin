import type { ProductType } from './product'

export type ComboPart = {
  componentId: number
  portion: number
  stock: number | null
}

export type StockProduct = {
  id: number
  type: ProductType
  stock: number | null
  parts?: ComboPart[]
}

// Availability shown on the till: stock for Standard, min(stock / portion) for Combo.
// null means unlimited (Standard unlimited, Service, Digital, or a Combo whose parts are all unlimited).
export function availableStock(product: StockProduct): number | null {
  if (product.type === 'standar') return product.stock
  if (product.type === 'combo') {
    const parts = product.parts ?? []
    if (parts.length === 0) return 0
    let min: number | null = null
    for (const part of parts) {
      if (part.stock === null) continue
      const qty = Math.floor(part.stock / part.portion)
      if (min === null || qty < min) min = qty
    }
    return min
  }
  return null
}

function comboDemand(
  componentId: number,
  cart: Record<number, number>,
  byId: Map<number, StockProduct>,
  excludeComboId?: number,
) {
  let demand = 0
  for (const product of byId.values()) {
    if (product.type !== 'combo' || product.id === excludeComboId) continue
    const qty = cart[product.id] ?? 0
    if (qty <= 0) continue
    const part = product.parts?.find((item) => item.componentId === componentId)
    if (part) demand += qty * part.portion
  }
  return demand
}

// Maximum quantity of `product` that may sit in the cart, accounting for shared combo components.
export function cartMaxQty(
  product: StockProduct,
  cart: Record<number, number>,
  byId: Map<number, StockProduct>,
): number {
  if (product.type === 'jasa' || product.type === 'digital') return Number.POSITIVE_INFINITY
  if (product.type === 'standar') {
    if (product.stock === null) return Number.POSITIVE_INFINITY
    return Math.max(0, product.stock - comboDemand(product.id, cart, byId))
  }
  const parts = product.parts ?? []
  if (parts.length === 0) return 0
  let max = Number.POSITIVE_INFINITY
  for (const part of parts) {
    if (part.stock === null) continue
    const other =
      (cart[part.componentId] ?? 0) + comboDemand(part.componentId, cart, byId, product.id)
    const allowed = Math.floor(Math.max(0, part.stock - other) / part.portion)
    if (allowed < max) max = allowed
  }
  return max
}

// How much to subtract from each tracked product when `lines` are sold:
// Standard qty for itself, Combo qty * portion for each tracked component.
export function stockDeductions(lines: { product: StockProduct; qty: number }[]) {
  const usage = new Map<number, number>()
  const add = (id: number, amount: number) => usage.set(id, (usage.get(id) ?? 0) + amount)
  for (const { product, qty } of lines) {
    if (product.type === 'standar') {
      if (product.stock !== null) add(product.id, qty)
    } else if (product.type === 'combo') {
      for (const part of product.parts ?? []) {
        if (part.stock !== null) add(part.componentId, qty * part.portion)
      }
    }
  }
  return usage
}
