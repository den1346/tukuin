import { dbQuery, dbTx } from './client'
import type { SqlStatement } from './protocol'
import { computeDiscount, type DiscountType } from '../lib/cart'
import type { ProductType } from '../lib/product'
import { stockDeductions, type ComboPart, type StockProduct } from '../lib/stock'
import { itemNameWithUnit, sellFactor, unitsFromRow } from '../lib/units'

export type OrderType = 'dinein' | 'takeaway'
export type OrderLabelType = OrderType | 'custom'

export type SaleInput = {
  items: { productId: number; qty: number }[]
  discountType: DiscountType | null
  discountValue: number
  paymentMethodId: number | null
  paymentMethodName: string
  paid: number
  orderLabelType: OrderType | null
  orderLabel: string | null
}

export type SaleResult =
  | {
      ok: true
      id: number
      code: string
      subtotal: number
      discountAmount: number
      total: number
      change: number
    }
  | {
      ok: false
      code: 'empty_cart' | 'invalid_item' | 'invalid_payment' | 'insufficient_stock'
      detail: string
    }

type SaleProductRow = {
  id: number
  name: string
  type: ProductType
  price: number
  cost: number
  stock: number | null
  active: number
  unit: string
  package_name: string | null
  package_factor: number | null
  sell_by_package: number
}

function placeholders(count: number) {
  return Array.from({ length: count }, () => '?').join(',')
}

function saleCodePrefix(now: Date) {
  const yy = String(now.getFullYear()).slice(2)
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const dd = String(now.getDate()).padStart(2, '0')
  return `TRX-${yy}${mm}${dd}-`
}

async function findShortStockName(
  usage: Map<number, number>,
  nameById: Map<number, string>,
): Promise<string | null> {
  const ids = [...usage.keys()]
  if (ids.length === 0) return null
  const rows = await dbQuery<{ id: number; stock: number | null }>(
    `SELECT id, stock FROM products WHERE id IN (${placeholders(ids.length)})`,
    ids,
  )
  const stockById = new Map(rows.map((row) => [row.id, row.stock]))
  for (const [id, need] of usage) {
    const stock = stockById.get(id)
    if (stock !== null && stock !== undefined && stock < need) {
      return nameById.get(id) ?? ''
    }
  }
  return null
}

export async function createSale(input: SaleInput): Promise<SaleResult> {
  const merged = new Map<number, number>()
  for (const item of input.items) {
    const qty = Math.floor(item.qty)
    if (!Number.isFinite(qty) || qty < 1) return { ok: false, code: 'invalid_item', detail: '' }
    merged.set(item.productId, (merged.get(item.productId) ?? 0) + qty)
  }
  if (merged.size === 0) return { ok: false, code: 'empty_cart', detail: '' }
  const ids = [...merged.keys()]

  const productRows = await dbQuery<SaleProductRow>(
    `SELECT id, name, type, price, cost, stock, active,
            unit, package_name, package_factor, sell_by_package
       FROM products
      WHERE id IN (${placeholders(ids.length)})`,
    ids,
  )
  const productById = new Map(productRows.map((row) => [row.id, row]))
  for (const id of ids) {
    const product = productById.get(id)
    if (!product || product.active !== 1) {
      return { ok: false, code: 'invalid_item', detail: product?.name ?? '' }
    }
  }

  const stockById = new Map<number, number | null>()
  const nameById = new Map<number, string>()
  const factorById = new Map<number, number>()
  const itemNameById = new Map<number, string>()
  for (const row of productRows) {
    stockById.set(row.id, row.stock)
    nameById.set(row.id, row.name)
    const units = unitsFromRow(row)
    factorById.set(row.id, sellFactor(units))
    itemNameById.set(row.id, itemNameWithUnit(row.name, units))
  }

  const partsByCombo = new Map<number, ComboPart[]>()
  const existingComponents = new Set<number>()
  const comboIds = productRows.filter((row) => row.type === 'combo').map((row) => row.id)
  if (comboIds.length > 0) {
    const partRows = await dbQuery<{ combo_id: number; component_id: number; portion: number }>(
      `SELECT combo_id, component_id, portion
         FROM combo_items
        WHERE combo_id IN (${placeholders(comboIds.length)})`,
      comboIds,
    )
    const componentIds = [...new Set(partRows.map((row) => row.component_id))]
    if (componentIds.length > 0) {
      const componentRows = await dbQuery<{ id: number; name: string; stock: number | null }>(
        `SELECT id, name, stock FROM products WHERE id IN (${placeholders(componentIds.length)})`,
        componentIds,
      )
      for (const row of componentRows) {
        existingComponents.add(row.id)
        stockById.set(row.id, row.stock)
        nameById.set(row.id, row.name)
      }
    }
    for (const row of partRows) {
      const parts = partsByCombo.get(row.combo_id) ?? []
      parts.push({
        componentId: row.component_id,
        name: nameById.get(row.component_id) ?? '',
        portion: row.portion,
        stock: stockById.get(row.component_id) ?? null,
      })
      partsByCombo.set(row.combo_id, parts)
    }
  }
  for (const id of ids) {
    if (productById.get(id)!.type !== 'combo') continue
    const parts = partsByCombo.get(id) ?? []
    if (parts.length === 0 || parts.some((part) => !existingComponents.has(part.componentId))) {
      return { ok: false, code: 'invalid_item', detail: productById.get(id)?.name ?? '' }
    }
  }

  const lines: { product: StockProduct; qty: number }[] = ids.map((id) => {
    const product = productById.get(id)!
    return {
      product: {
        id: product.id,
        type: product.type,
        stock: product.stock,
        unitFactor: factorById.get(id) ?? 1,
        parts: partsByCombo.get(product.id) ?? [],
      },
      qty: merged.get(id)!,
    }
  })

  const usage = stockDeductions(lines)
  for (const [productId, need] of usage) {
    const stock = stockById.get(productId)
    if (stock === null || stock === undefined) continue
    if (need > stock) {
      return { ok: false, code: 'insufficient_stock', detail: nameById.get(productId) ?? '' }
    }
  }

  const subtotal = ids.reduce(
    (sum, id) => sum + productById.get(id)!.price * merged.get(id)!,
    0,
  )
  const discountType = input.discountType
  const discountValue = discountType ? Math.max(0, Math.floor(input.discountValue)) : 0
  const discountAmount = discountType
    ? computeDiscount(subtotal, discountType, discountValue)
    : 0
  const total = subtotal - discountAmount
  const paid = Math.max(0, Math.floor(input.paid))
  if (!Number.isSafeInteger(subtotal) || !Number.isSafeInteger(total)) {
    return { ok: false, code: 'invalid_item', detail: '' }
  }
  if (paid < total) return { ok: false, code: 'invalid_payment', detail: '' }
  const change = paid - total

  const prefix = saleCodePrefix(new Date())
  let attempt = 0
  while (true) {
    const last = await dbQuery<{ code: string | null }>(
      `SELECT MAX(code) AS code FROM transactions WHERE code LIKE ?`,
      [`${prefix}%`],
    )
    const lastCode = last[0]?.code ?? null
    const prevSeq = lastCode ? Number.parseInt(lastCode.slice(prefix.length), 10) : 0
    const seq = (Number.isFinite(prevSeq) ? prevSeq : 0) + 1
    const code = `${prefix}${String(seq).padStart(4, '0')}`

    const statements: SqlStatement[] = [
      {
        kind: 'run',
        sql: `INSERT INTO transactions
                (code, subtotal, discount_type, discount_value, discount_amount, total,
                 payment_method_id, payment_method_name, paid, change, order_label_type, order_label,
                 deductions_recorded)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        params: [
          code,
          subtotal,
          discountType,
          discountValue,
          discountAmount,
          total,
          input.paymentMethodId,
          input.paymentMethodName,
          paid,
          change,
          input.orderLabelType,
          input.orderLabel,
        ],
      },
    ]
    for (const id of ids) {
      const product = productById.get(id)!
      const qty = merged.get(id)!
      statements.push({
        kind: 'run',
        sql: `INSERT INTO transaction_items
                (transaction_id, product_id, name, type, price, cost, qty, subtotal)
              VALUES ((SELECT MAX(id) FROM transactions), ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          product.id,
          itemNameById.get(id) ?? product.name,
          product.type,
          product.price,
          product.cost,
          qty,
          product.price * qty,
        ],
      })
    }
    for (const [productId, amount] of usage) {
      statements.push({
        kind: 'run',
        sql: `INSERT INTO transaction_deductions (transaction_id, product_id, qty)
              VALUES ((SELECT MAX(id) FROM transactions), ?, ?)`,
        params: [productId, amount],
      })
      statements.push({
        kind: 'run',
        sql: `UPDATE products
                 SET stock = stock - ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
               WHERE id = ? AND stock IS NOT NULL`,
        params: [amount, productId],
      })
    }

    try {
      const results = await dbTx(statements)
      const first = results[0]
      if (!first || Array.isArray(first)) throw new Error('Missing insert result')
      return {
        ok: true,
        id: first.lastInsertRowid,
        code,
        subtotal,
        discountAmount,
        total,
        change,
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (/UNIQUE constraint failed: transactions\.code/i.test(message) && attempt < 4) {
        attempt += 1
        continue
      }
      if (/CHECK constraint failed/i.test(message)) {
        const shortName = await findShortStockName(usage, nameById)
        if (shortName !== null) {
          return { ok: false, code: 'insufficient_stock', detail: shortName }
        }
      }
      throw error
    }
  }
}

export type TransactionStatus = 'paid' | 'void'

export type DailySummary = {
  trx: number
  revenue: number
  profit: number
  itemsSold: number
}

export type PaymentTotal = { name: string; trx: number; total: number; isCash: number }
export type TopProduct = { name: string; qty: number; revenue: number }

export type TransactionSummary = {
  id: number
  code: string
  createdAt: string
  total: number
  paymentMethodName: string
  isCash: number
  status: TransactionStatus
  itemCount: number
  orderLabelType: OrderLabelType | null
  orderLabel: string | null
}

export type TransactionItem = {
  id: number
  name: string
  type: ProductType
  price: number
  cost: number
  qty: number
  subtotal: number
}

export type TransactionDetail = TransactionSummary & {
  subtotal: number
  discountType: DiscountType | null
  discountValue: number
  discountAmount: number
  paid: number
  change: number
  voidedAt: string | null
  items: TransactionItem[]
}

export type DailyReport = {
  summary: DailySummary
  payments: PaymentTotal[]
  topProducts: TopProduct[]
  history: TransactionSummary[]
}

export async function loadDailyReport(rangeStart: string, rangeEnd: string): Promise<DailyReport> {
  const range = [rangeStart, rangeEnd]
  const [totalRows, costRows, payments, topProducts, history] = await Promise.all([
    dbQuery<{ trx: number; revenue: number }>(
      `SELECT COUNT(*) AS trx, COALESCE(SUM(total), 0) AS revenue
         FROM transactions
        WHERE status = 'paid' AND created_at >= ? AND created_at < ?`,
      range,
    ),
    dbQuery<{ cost: number; items: number }>(
      `SELECT COALESCE(SUM(ti.cost * ti.qty), 0) AS cost, COALESCE(SUM(ti.qty), 0) AS items
         FROM transaction_items ti
         JOIN transactions t ON t.id = ti.transaction_id
        WHERE t.status = 'paid' AND t.created_at >= ? AND t.created_at < ?`,
      range,
    ),
    dbQuery<PaymentTotal>(
      `SELECT t.payment_method_name AS name, COUNT(*) AS trx,
              COALESCE(SUM(t.total), 0) AS total,
              COALESCE(MAX(pm.is_cash), 0) AS isCash
         FROM transactions t
         LEFT JOIN payment_methods pm ON pm.id = t.payment_method_id
        WHERE t.status = 'paid' AND t.created_at >= ? AND t.created_at < ?
        GROUP BY t.payment_method_name
        ORDER BY total DESC, name COLLATE NOCASE`,
      range,
    ),
    dbQuery<TopProduct>(
      `SELECT ti.name AS name, SUM(ti.qty) AS qty, COALESCE(SUM(ti.subtotal), 0) AS revenue
         FROM transaction_items ti
         JOIN transactions t ON t.id = ti.transaction_id
        WHERE t.status = 'paid' AND t.created_at >= ? AND t.created_at < ?
        GROUP BY ti.name
        ORDER BY qty DESC, revenue DESC, ti.name COLLATE NOCASE
        LIMIT 5`,
      range,
    ),
    dbQuery<TransactionSummary>(
      `SELECT t.id, t.code, t.created_at AS createdAt, t.total,
              t.payment_method_name AS paymentMethodName,
              COALESCE(pm.is_cash, 0) AS isCash, t.status,
              t.order_label_type AS orderLabelType, t.order_label AS orderLabel,
              (SELECT COALESCE(SUM(ti.qty), 0) FROM transaction_items ti
                WHERE ti.transaction_id = t.id) AS itemCount
         FROM transactions t
         LEFT JOIN payment_methods pm ON pm.id = t.payment_method_id
        WHERE t.created_at >= ? AND t.created_at < ?
        ORDER BY t.created_at DESC, t.id DESC`,
      range,
    ),
  ])
  const trx = Number(totalRows[0]?.trx ?? 0)
  const revenue = Number(totalRows[0]?.revenue ?? 0)
  const cost = Number(costRows[0]?.cost ?? 0)
  const itemsSold = Number(costRows[0]?.items ?? 0)
  return {
    summary: { trx, revenue, profit: revenue - cost, itemsSold },
    payments: payments.map((row) => ({
      ...row,
      trx: Number(row.trx),
      total: Number(row.total),
      isCash: Number(row.isCash ?? 0),
    })),
    topProducts: topProducts.map((row) => ({
      ...row,
      qty: Number(row.qty),
      revenue: Number(row.revenue),
    })),
    history: history.map((row) => ({
      ...row,
      isCash: Number(row.isCash ?? 0),
      itemCount: Number(row.itemCount),
    })),
  }
}

export async function loadTransactionDetail(id: number): Promise<TransactionDetail | null> {
  const rows = await dbQuery<Omit<TransactionDetail, 'items' | 'itemCount'>>(
    `SELECT t.id, t.code, t.created_at AS createdAt, t.subtotal,
            t.discount_type AS discountType, t.discount_value AS discountValue,
            t.discount_amount AS discountAmount, t.total,
            t.payment_method_name AS paymentMethodName,
            COALESCE(pm.is_cash, 0) AS isCash, t.paid, t.change,
            t.order_label_type AS orderLabelType, t.order_label AS orderLabel,
            t.status, t.voided_at AS voidedAt
       FROM transactions t
       LEFT JOIN payment_methods pm ON pm.id = t.payment_method_id
      WHERE t.id = ?`,
    [id],
  )
  const tx = rows[0]
  if (!tx) return null
  const items = await dbQuery<TransactionItem>(
    `SELECT id, name, type, price, cost, qty, subtotal
       FROM transaction_items
      WHERE transaction_id = ?
      ORDER BY id`,
    [id],
  )
  return {
    ...tx,
    itemCount: items.reduce((sum, item) => sum + item.qty, 0),
    items,
  }
}

export type VoidResult =
  | { ok: true }
  | { ok: false; code: 'not_found' | 'already_void' }

export async function voidSale(id: number): Promise<VoidResult> {
  const rows = await dbQuery<{ id: number; status: string; deductions_recorded: number }>(
    `SELECT id, status, deductions_recorded FROM transactions WHERE id = ?`,
    [id],
  )
  const tx = rows[0]
  if (!tx) return { ok: false, code: 'not_found' }
  if (tx.status !== 'paid') return { ok: false, code: 'already_void' }

  const statements: SqlStatement[] = []

  if (tx.deductions_recorded === 1) {
    const deductionRows = await dbQuery<{ productId: number; qty: number }>(
      `SELECT product_id AS productId, qty
         FROM transaction_deductions
        WHERE transaction_id = ?`,
      [id],
    )
    for (const row of deductionRows) {
      statements.push({
        kind: 'run',
        sql: `UPDATE products
                 SET stock = stock + ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
               WHERE id = ? AND stock IS NOT NULL
                 AND EXISTS (SELECT 1 FROM transactions WHERE id = ? AND status = 'paid')`,
        params: [row.qty, row.productId, id],
      })
    }
  } else {
    const items = await dbQuery<{ productId: number | null; type: ProductType; qty: number }>(
      `SELECT product_id AS productId, type, qty
         FROM transaction_items
        WHERE transaction_id = ?`,
      [id],
    )
    const productIds = [
      ...new Set(
        items
          .map((item) => item.productId)
          .filter((value): value is number => value !== null),
      ),
    ]
    const existing = new Set<number>()
    const stockById = new Map<number, number | null>()
    if (productIds.length > 0) {
      const productRows = await dbQuery<{ id: number; stock: number | null }>(
        `SELECT id, stock FROM products WHERE id IN (${placeholders(productIds.length)})`,
        productIds,
      )
      for (const row of productRows) {
        existing.add(row.id)
        stockById.set(row.id, row.stock)
      }
    }

    const comboIds = [
      ...new Set(
        items
          .filter(
            (item) => item.type === 'combo' && item.productId !== null && existing.has(item.productId),
          )
          .map((item) => item.productId as number),
      ),
    ]
    const partsByCombo = new Map<number, ComboPart[]>()
    if (comboIds.length > 0) {
      const partRows = await dbQuery<{ combo_id: number; component_id: number; portion: number }>(
        `SELECT combo_id, component_id, portion
           FROM combo_items
          WHERE combo_id IN (${placeholders(comboIds.length)})`,
        comboIds,
      )
      const componentIds = [...new Set(partRows.map((row) => row.component_id))]
      if (componentIds.length > 0) {
        const componentRows = await dbQuery<{ id: number; stock: number | null }>(
          `SELECT id, stock FROM products WHERE id IN (${placeholders(componentIds.length)})`,
          componentIds,
        )
        for (const row of componentRows) stockById.set(row.id, row.stock)
      }
      for (const row of partRows) {
        const parts = partsByCombo.get(row.combo_id) ?? []
        parts.push({
          componentId: row.component_id,
          portion: row.portion,
          stock: stockById.get(row.component_id) ?? null,
        })
        partsByCombo.set(row.combo_id, parts)
      }
    }

    const lines: { product: StockProduct; qty: number }[] = []
    for (const item of items) {
      if (item.productId === null || !existing.has(item.productId)) continue
      lines.push({
        product: {
          id: item.productId,
          type: item.type,
          stock: stockById.get(item.productId) ?? null,
          parts: partsByCombo.get(item.productId) ?? [],
        },
        qty: item.qty,
      })
    }
    const usage = stockDeductions(lines)
    for (const [productId, amount] of usage) {
      statements.push({
        kind: 'run',
        sql: `UPDATE products
                 SET stock = stock + ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
               WHERE id = ? AND stock IS NOT NULL
                 AND EXISTS (SELECT 1 FROM transactions WHERE id = ? AND status = 'paid')`,
        params: [amount, productId, id],
      })
    }
  }

  statements.push({
    kind: 'run',
    sql: `UPDATE transactions
             SET status = 'void', voided_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ? AND status = 'paid'`,
    params: [id],
  })
  const results = await dbTx(statements)
  const flip = results[results.length - 1]
  if (flip && !Array.isArray(flip) && flip.changes > 0) return { ok: true }
  const remaining = await dbQuery<{ id: number }>(
    `SELECT id FROM transactions WHERE id = ?`,
    [id],
  )
  return remaining.length > 0 ? { ok: false, code: 'already_void' } : { ok: false, code: 'not_found' }
}
