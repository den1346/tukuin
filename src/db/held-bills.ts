import { dbQuery, dbRun, dbTx } from './client'
import type { SqlStatement } from './protocol'
import type { DiscountType } from '../lib/cart'
import type { OrderType } from './sales'

export type HeldBillItem = {
  productId: number
  qty: number
}

export type HeldBill = {
  id: number
  labelType: OrderType | null
  label: string | null
  discountType: DiscountType | null
  discountValue: number
  createdAt: string
  items: HeldBillItem[]
}

type HeldBillRow = {
  id: number
  label_type: OrderType | null
  label: string | null
  discount_type: DiscountType | null
  discount_value: number
  created_at: string
}

type HeldBillItemRow = {
  bill_id: number
  product_id: number
  qty: number
}

export async function saveHeldBill(input: {
  items: HeldBillItem[]
  labelType: OrderType | null
  label: string | null
  discountType: DiscountType | null
  discountValue: number
}): Promise<{ ok: true; id: number } | { ok: false; code: 'empty' }> {
  const merged = new Map<number, number>()
  for (const item of input.items) {
    const qty = Math.floor(item.qty)
    if (!Number.isFinite(qty) || qty < 1 || !Number.isSafeInteger(item.productId)) continue
    merged.set(item.productId, (merged.get(item.productId) ?? 0) + qty)
  }
  if (merged.size === 0) return { ok: false, code: 'empty' }

  const label = input.label?.trim() || null
  const discountValue = Math.max(0, Math.floor(input.discountValue))
  const discountType =
    input.discountType && discountValue > 0 ? input.discountType : null

  const statements: SqlStatement[] = [
    {
      kind: 'run',
      sql: `INSERT INTO held_bills
              (label_type, label, discount_type, discount_value)
            VALUES (?, ?, ?, ?)`,
      params: [input.labelType, label, discountType, discountType ? discountValue : 0],
    },
  ]
  for (const [productId, qty] of merged) {
    statements.push({
      kind: 'run',
      sql: `INSERT INTO held_bill_items (bill_id, product_id, qty)
            VALUES ((SELECT MAX(id) FROM held_bills), ?, ?)`,
      params: [productId, qty],
    })
  }
  const results = await dbTx(statements)
  const first = results[0]
  if (!first || Array.isArray(first)) throw new Error('Missing held bill insert result')
  return { ok: true, id: first.lastInsertRowid }
}

export async function listHeldBills(): Promise<HeldBill[]> {
  const [rows, itemRows] = await Promise.all([
    dbQuery<HeldBillRow>(
      `SELECT hb.id, hb.label_type, hb.label, hb.discount_type, hb.discount_value,
              hb.created_at
         FROM held_bills hb
        WHERE EXISTS (
          SELECT 1 FROM held_bill_items hbi WHERE hbi.bill_id = hb.id
        )
        ORDER BY hb.created_at DESC, hb.id DESC`,
    ),
    dbQuery<HeldBillItemRow>(
      `SELECT bill_id, product_id, qty
         FROM held_bill_items
        ORDER BY bill_id, product_id`,
    ),
  ])
  const itemsByBill = new Map<number, HeldBillItem[]>()
  for (const row of itemRows) {
    const list = itemsByBill.get(row.bill_id) ?? []
    list.push({ productId: row.product_id, qty: row.qty })
    itemsByBill.set(row.bill_id, list)
  }
  return rows.map((row) => ({
    id: row.id,
    labelType: row.label_type,
    label: row.label,
    discountType: row.discount_type,
    discountValue: row.discount_value,
    createdAt: row.created_at,
    items: itemsByBill.get(row.id) ?? [],
  }))
}

export async function deleteHeldBill(id: number): Promise<boolean> {
  const result = await dbRun('DELETE FROM held_bills WHERE id = ?', [id])
  return result.changes > 0
}
