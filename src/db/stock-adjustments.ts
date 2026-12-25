import { dbQuery, dbTx } from './client'

export type StockAdjustMode = 'tambah' | 'kurang' | 'set'

export type StockAdjustment = {
  id: number
  product_id: number | null
  product_name: string
  mode: StockAdjustMode
  qty: number
  before_stock: number
  after_stock: number
  note: string | null
  created_at: string
}

export type AdjustStockInput = {
  productId: number
  mode: StockAdjustMode
  qty: number
  note: string
}

export type AdjustStockResult =
  | { ok: true; before: number; after: number }
  | {
      ok: false
      code: 'not_found' | 'not_tracked' | 'invalid_qty' | 'insufficient' | 'no_change' | 'conflict'
      current?: number
    }

export async function adjustStock(input: AdjustStockInput): Promise<AdjustStockResult> {
  const rows = await dbQuery<{
    id: number
    name: string
    type: string
    stock: number | null
    active: number
  }>(`SELECT id, name, type, stock, active FROM products WHERE id = ?`, [input.productId])
  const product = rows[0]
  if (!product || product.active !== 1) return { ok: false, code: 'not_found' }
  if (product.type !== 'standar' || product.stock === null) return { ok: false, code: 'not_tracked' }

  const qty = Math.floor(input.qty)
  if (!Number.isFinite(qty) || qty < 0) return { ok: false, code: 'invalid_qty' }
  const before = product.stock
  let after = before
  if (input.mode === 'tambah') {
    if (qty < 1) return { ok: false, code: 'invalid_qty' }
    after = before + qty
    if (after < 0) return { ok: false, code: 'invalid_qty' }
  } else if (input.mode === 'kurang') {
    if (qty < 1) return { ok: false, code: 'invalid_qty' }
    if (before < 0 || qty > before) return { ok: false, code: 'insufficient', current: before }
    after = before - qty
  } else if (input.mode === 'set') {
    if (qty === before) return { ok: false, code: 'no_change', current: before }
    after = qty
  } else {
    return { ok: false, code: 'invalid_qty' }
  }

  const note = input.note.trim() || null
  const results = await dbTx([
    {
      kind: 'run',
      sql: `INSERT INTO stock_adjustments
              (product_id, product_name, mode, qty, before_stock, after_stock, note)
            SELECT id, name, ?, ?, ?, ?, ?
              FROM products
             WHERE id = ? AND stock = ? AND active = 1 AND type = 'standar'
               AND stock IS NOT NULL`,
      params: [input.mode, qty, before, after, note, product.id, before],
    },
    {
      kind: 'run',
      sql: `UPDATE products
               SET stock = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
             WHERE id = ? AND stock = ? AND active = 1 AND type = 'standar'
               AND stock IS NOT NULL`,
      params: [after, product.id, before],
    },
  ])
  const updated = results[1]
  if (!updated || Array.isArray(updated) || updated.changes === 0) {
    const fresh = await dbQuery<{ stock: number | null }>(
      `SELECT stock FROM products WHERE id = ?`,
      [product.id],
    )
    return { ok: false, code: 'conflict', current: fresh[0]?.stock ?? before }
  }
  return { ok: true, before, after }
}

export async function listStockAdjustments(productId: number, limit = 20) {
  return dbQuery<StockAdjustment>(
    `SELECT id, product_id, product_name, mode, qty, before_stock, after_stock, note, created_at
       FROM stock_adjustments
      WHERE product_id = ?
      ORDER BY id DESC
      LIMIT ?`,
    [productId, limit],
  )
}
