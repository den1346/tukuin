import { dbQuery, dbRun, dbTx } from './client'
import type { SqlStatement } from './protocol'
import type { ProductType } from '../lib/product'

export type AdminProduct = {
  id: number
  name: string
  type: ProductType
  price: number
  cost: number
  stock: number | null
  barcode: string | null
  category_id: number | null
  category_name: string | null
  combo_count: number
  used_combos: string | null
}

export type ComboComponent = {
  component_id: number
  name: string
  portion: number
  stock: number | null
}

export type ProductInput = {
  id: number | null
  name: string
  type: ProductType
  categoryName: string
  price: number
  cost: number
  stock: number | null
  barcode: string | null
  components: { component_id: number; portion: number }[]
}

export type SaveProductResult =
  | { ok: true; id: number }
  | { ok: false; code: 'barcode_taken' | 'component_type' | 'invalid_component'; detail: string }

export type DeleteProductResult =
  | { ok: true }
  | { ok: false; code: 'used_in_combo'; detail: string }

const COMPONENT_USERS_SQL = `
  SELECT group_concat(cp.name, ', ') AS names
  FROM combo_items ci
  JOIN products cp ON cp.id = ci.combo_id
  WHERE ci.component_id = ?`

const COMPONENT_USERS_OF_ROW_SQL = `
  SELECT group_concat(cp.name, ', ') AS names
  FROM combo_items ci
  JOIN products cp ON cp.id = ci.combo_id
  WHERE ci.component_id = p.id`

function visibilityStatement(ids: number[]): SqlStatement {
  return {
    kind: 'run',
    sql: `UPDATE products
             SET tampil_di_kasir = CASE
               WHEN EXISTS (SELECT 1 FROM combo_items ci WHERE ci.component_id = products.id) THEN 0
               ELSE 1
             END
           WHERE id IN (${ids.map(() => '?').join(',')})`,
    params: ids,
  }
}

function isBarcodeConflict(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  return /UNIQUE constraint failed/i.test(message) && /barcode/i.test(message)
}

export async function listAdminProducts() {
  return dbQuery<AdminProduct>(
    `SELECT
       p.id, p.name, p.type, p.price, p.cost, p.stock, p.barcode,
       p.category_id,
       c.name AS category_name,
       (SELECT COUNT(*) FROM combo_items ci WHERE ci.combo_id = p.id) AS combo_count,
       (${COMPONENT_USERS_OF_ROW_SQL}) AS used_combos
     FROM products p
     LEFT JOIN categories c ON c.id = p.category_id
     WHERE p.active = 1
     ORDER BY p.name COLLATE NOCASE, p.id`,
  )
}

export async function listComboItems(comboId: number) {
  return dbQuery<ComboComponent>(
    `SELECT ci.component_id, p.name, ci.portion, p.stock
       FROM combo_items ci
       JOIN products p ON p.id = ci.component_id
      WHERE ci.combo_id = ?
      ORDER BY p.name COLLATE NOCASE`,
    [comboId],
  )
}

export async function saveProduct(input: ProductInput): Promise<SaveProductResult> {
  const name = input.name.trim()
  const barcode = input.barcode?.trim() || null
  const categoryName = input.categoryName.trim()
  const isCombo = input.type === 'combo'

  if (input.id !== null && input.type !== 'standar') {
    const used = await dbQuery<{ names: string | null }>(COMPONENT_USERS_SQL, [input.id])
    const names = used[0]?.names
    if (names) return { ok: false, code: 'component_type', detail: names }
  }

  if (barcode) {
    const clash = await dbQuery<{ name: string }>(
      `SELECT name FROM products WHERE barcode = ? AND id <> ? LIMIT 1`,
      [barcode, input.id ?? 0],
    )
    if (clash.length > 0) return { ok: false, code: 'barcode_taken', detail: clash[0].name }
  }

  const components: { component_id: number; portion: number }[] = []
  if (isCombo) {
    const merged = new Map<number, number>()
    for (const item of input.components) {
      if (item.component_id === input.id) return { ok: false, code: 'invalid_component', detail: '' }
      merged.set(item.component_id, Math.max(1, Math.floor(item.portion)))
    }
    for (const [component_id, portion] of merged) components.push({ component_id, portion })
  }
  if (components.length > 0) {
    const ids = components.map((item) => item.component_id)
    const rows = await dbQuery<{ id: number; type: string }>(
      `SELECT id, type FROM products WHERE active = 1 AND id IN (${ids.map(() => '?').join(',')})`,
      ids,
    )
    const valid = new Set(rows.filter((row) => row.type === 'standar').map((row) => row.id))
    if (components.some((item) => !valid.has(item.component_id))) {
      return { ok: false, code: 'invalid_component', detail: '' }
    }
  }

  let categoryId: number | null = null
  if (categoryName) {
    const existing = await dbQuery<{ id: number }>(
      `SELECT id FROM categories WHERE lower(name) = lower(?) LIMIT 1`,
      [categoryName],
    )
    if (existing.length > 0) {
      categoryId = existing[0].id
    } else {
      const order = await dbQuery<{ next: number }>(
        `SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM categories`,
      )
      const inserted = await dbRun(`INSERT INTO categories (name, sort_order) VALUES (?, ?)`, [
        categoryName,
        order[0]?.next ?? 1,
      ])
      categoryId = inserted.lastInsertRowid
    }
  }

  let previousComponentIds: number[] = []
  if (input.id !== null) {
    const rows = await dbQuery<{ component_id: number }>(
      `SELECT component_id FROM combo_items WHERE combo_id = ?`,
      [input.id],
    )
    previousComponentIds = rows.map((row) => row.component_id)
  }

  const price = Math.max(0, Math.round(input.price))
  const cost = Math.max(0, Math.round(input.cost))
  const stock = input.type === 'standar' ? input.stock : null

  const statements: SqlStatement[] = []
  if (input.id === null) {
    statements.push({
      kind: 'run',
      sql: `INSERT INTO products (name, category_id, type, price, cost, stock, barcode)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
      params: [name, categoryId, input.type, price, cost, stock, barcode],
    })
    for (const item of components) {
      statements.push({
        kind: 'run',
        sql: `INSERT INTO combo_items (combo_id, component_id, portion)
              VALUES ((SELECT MAX(id) FROM products), ?, ?)`,
        params: [item.component_id, item.portion],
      })
    }
  } else {
    statements.push({
      kind: 'run',
      sql: `UPDATE products
               SET name = ?, category_id = ?, type = ?, price = ?, cost = ?, stock = ?,
                   barcode = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
             WHERE id = ?`,
      params: [name, categoryId, input.type, price, cost, stock, barcode, input.id],
    })
    statements.push({
      kind: 'run',
      sql: `DELETE FROM combo_items WHERE combo_id = ?`,
      params: [input.id],
    })
    for (const item of components) {
      statements.push({
        kind: 'run',
        sql: `INSERT INTO combo_items (combo_id, component_id, portion) VALUES (?, ?, ?)`,
        params: [input.id, item.component_id, item.portion],
      })
    }
  }

  const affected = [
    ...new Set([...previousComponentIds, ...components.map((item) => item.component_id)]),
  ].filter((id) => id !== input.id)
  if (affected.length > 0) statements.push(visibilityStatement(affected))

  try {
    const results = await dbTx(statements)
    let savedId = input.id
    if (savedId === null) {
      const first = results[0]
      if (!first || Array.isArray(first)) throw new Error('Missing insert result')
      savedId = first.lastInsertRowid
    }
    return { ok: true, id: savedId }
  } catch (error) {
    if (isBarcodeConflict(error)) return { ok: false, code: 'barcode_taken', detail: '' }
    throw error
  }
}

export async function deleteProduct(id: number): Promise<DeleteProductResult> {
  const used = await dbQuery<{ names: string | null }>(COMPONENT_USERS_SQL, [id])
  const names = used[0]?.names
  if (names) return { ok: false, code: 'used_in_combo', detail: names }

  const oldComponents = await dbQuery<{ component_id: number }>(
    `SELECT component_id FROM combo_items WHERE combo_id = ?`,
    [id],
  )
  const affected = oldComponents.map((row) => row.component_id).filter((cid) => cid !== id)

  const statements: SqlStatement[] = [
    { kind: 'run', sql: `DELETE FROM products WHERE id = ?`, params: [id] },
  ]
  if (affected.length > 0) statements.push(visibilityStatement(affected))

  await dbTx(statements)
  return { ok: true }
}
