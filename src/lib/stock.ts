import type { ProductType } from './product'

export type ComboPart = {
  componentId: number
  name?: string
  portion: number
  stock: number | null
}

export type StockProduct = {
  id: number
  type: ProductType
  stock: number | null
  unitFactor?: number
  parts?: ComboPart[]
}

function factorOf(product: StockProduct) {
  const factor = product.unitFactor ?? 1
  return Number.isFinite(factor) && factor >= 1 ? factor : 1
}

// Availability shown on the till: sellable Standard units, min(stock / portion) for Combo.
// null means unlimited (Standard unlimited, or a Combo whose parts are all unlimited).
export function availableStock(product: StockProduct): number | null {
  if (product.type === 'standar') {
    if (product.stock === null) return null
    return Math.floor(product.stock / factorOf(product))
  }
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

// Maximum selling units of `product` that may sit in the cart, accounting for shared combo
// components (tracked in base units).
export function cartMaxQty(
  product: StockProduct,
  cart: Record<number, number>,
  byId: Map<number, StockProduct>,
): number {
  if (product.type === 'standar') {
    if (product.stock === null) return Number.POSITIVE_INFINITY
    const baseLeft = Math.max(0, product.stock - comboDemand(product.id, cart, byId))
    return Math.floor(baseLeft / factorOf(product))
  }
  const parts = product.parts ?? []
  if (parts.length === 0) return 0
  let max = Number.POSITIVE_INFINITY
  for (const part of parts) {
    if (part.stock === null) continue
    const component = byId.get(part.componentId)
    const cartBase = (cart[part.componentId] ?? 0) * (component ? factorOf(component) : 1)
    const other = cartBase + comboDemand(part.componentId, cart, byId, product.id)
    const allowed = Math.floor(Math.max(0, part.stock - other) / part.portion)
    if (allowed < max) max = allowed
  }
  return max
}

export function negativeComboParts(product: StockProduct): ComboPart[] {
  if (product.type !== 'combo') return []
  return (product.parts ?? []).filter((part) => part.stock !== null && part.stock < 0)
}

// Base-unit amounts to subtract from each tracked product when `lines` are sold:
// Standard qty * sell factor for itself, Combo qty * portion for each tracked component.
export function stockDeductions(lines: { product: StockProduct; qty: number }[]) {
  const usage = new Map<number, number>()
  const add = (id: number, amount: number) => usage.set(id, (usage.get(id) ?? 0) + amount)
  for (const { product, qty } of lines) {
    if (product.type === 'standar') {
      if (product.stock !== null) add(product.id, qty * factorOf(product))
    } else if (product.type === 'combo') {
      for (const part of product.parts ?? []) {
        if (part.stock !== null) add(part.componentId, qty * part.portion)
      }
    }
  }
  return usage
}
