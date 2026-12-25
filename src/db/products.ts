import { dbQuery, dbRun, dbTx } from './client'
import type { SqlStatement } from './protocol'
import type { ProductType } from '../lib/product'
import { clampCents } from '../lib/money'
import { DEFAULT_UNIT, unitsFromRow } from '../lib/units'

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
  tampil_di_kasir: number
  unit: string
  package_name: string | null
  package_factor: number | null
  sell_by_package: number
}

export type ComboComponent = {
  component_id: number
  name: string
  portion: number
  stock: number | null
  unit: string
  package_name: string | null
  package_factor: number | null
  sell_by_package: number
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
  tampilDiKasir: boolean
  unit: string
  packageName: string | null
  packageFactor: number | null
  sellByPackage: boolean
  components: { component_id: number; portion: number }[]
}

export type SaveProductResult =
  | { ok: true; id: number }
  | {
      ok: false
      code: 'barcode_taken' | 'component_type' | 'invalid_component' | 'invalid_unit'
      detail: string
    }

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

function isBarcodeConflict(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  return /UNIQUE constraint failed/i.test(message) && /barcode/i.test(message)
}

export async function listAdminProducts() {
  return dbQuery<AdminProduct>(
    `SELECT
       p.id, p.name, p.type, p.price, p.cost, p.stock, p.barcode,
       p.category_id, p.tampil_di_kasir,
       p.unit, p.package_name, p.package_factor, p.sell_by_package,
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
    `SELECT ci.component_id, p.name, ci.portion, p.stock,
            p.unit, p.package_name, p.package_factor, p.sell_by_package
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
      merged.set(
        item.component_id,
        Math.max(1, Math.min(9_999_999, Math.floor(item.portion))),
      )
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
    const findCategory = async () => {
      const existing = await dbQuery<{ id: number }>(
        `SELECT id FROM categories WHERE lower(name) = lower(?) LIMIT 1`,
        [categoryName],
      )
      return existing[0]?.id ?? null
    }
    const existingId = await findCategory()
    if (existingId !== null) {
      categoryId = existingId
    } else {
      const order = await dbQuery<{ next: number }>(
        `SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM categories`,
      )
      try {
        const inserted = await dbRun(`INSERT INTO categories (name, sort_order) VALUES (?, ?)`, [
          categoryName,
          order[0]?.next ?? 1,
        ])
        categoryId = inserted.lastInsertRowid
      } catch (error) {
        const racedId = await findCategory()
        if (racedId === null) throw error
        categoryId = racedId
      }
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

  const price = clampCents(input.price)
  const cost = clampCents(input.cost)
  const stock = input.type === 'standar' ? input.stock : null
  let resolvedUnit = DEFAULT_UNIT
  if (!isCombo) {
    const unitName = input.unit.trim()
    const unitRows = unitName
      ? await dbQuery<{ name: string }>('SELECT name FROM units WHERE name = ?', [unitName])
      : []
    if (!unitRows[0]) return { ok: false, code: 'invalid_unit', detail: '' }
    resolvedUnit = unitRows[0].name
  }
  const units = unitsFromRow(
    isCombo
      ? { unit: DEFAULT_UNIT, package_name: null, package_factor: null, sell_by_package: 0 }
      : {
          unit: resolvedUnit,
          package_name: input.packageName,
          package_factor: input.packageFactor,
          sell_by_package: input.sellByPackage ? 1 : 0,
        },
  )

  const statements: SqlStatement[] = []
  if (input.id === null) {
    statements.push({
      kind: 'run',
      sql: `INSERT INTO products
              (name, category_id, type, price, cost, stock, barcode, tampil_di_kasir,
               unit, package_name, package_factor, sell_by_package)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        name,
        categoryId,
        input.type,
        price,
        cost,
        stock,
        barcode,
        input.tampilDiKasir ? 1 : 0,
        units.unit,
        units.packageName,
        units.packageFactor,
        units.sellByPackage ? 1 : 0,
      ],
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
                   barcode = ?, tampil_di_kasir = ?,
                   unit = ?, package_name = ?, package_factor = ?, sell_by_package = ?,
                   updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
             WHERE id = ?`,
      params: [
        name,
        categoryId,
        input.type,
        price,
        cost,
        stock,
        barcode,
        input.tampilDiKasir ? 1 : 0,
        units.unit,
        units.packageName,
        units.packageFactor,
        units.sellByPackage ? 1 : 0,
        input.id,
      ],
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

  const newlyAdded = [
    ...new Set(components.map((item) => item.component_id)),
  ].filter((id) => id !== input.id && !previousComponentIds.includes(id))
  if (newlyAdded.length > 0) {
    statements.push({
      kind: 'run',
      sql: `UPDATE products SET tampil_di_kasir = 0 WHERE id IN (${newlyAdded.map(() => '?').join(',')})`,
      params: newlyAdded,
    })
  }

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

  await dbRun(`DELETE FROM products WHERE id = ?`, [id])
  return { ok: true }
}
