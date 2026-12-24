import { dbQuery, dbRun } from './client'

export const MAX_UNIT_NAME_LENGTH = 12

export type UnitRow = {
  id: number
  name: string
  sort_order: number
  is_default: number
}

export type SaveUnitResult =
  | { ok: true }
  | { ok: false; code: 'empty' | 'duplicate' | 'too_long' | 'not_found' }

export type DeleteUnitResult =
  | { ok: true }
  | { ok: false; code: 'not_found' | 'protected' | 'in_use'; count?: number }

export async function listUnits(): Promise<UnitRow[]> {
  return dbQuery<UnitRow>(
    `SELECT id, name, sort_order, is_default
       FROM units
      ORDER BY is_default DESC, sort_order, id`,
  )
}

export async function saveUnit(input: { id?: number; name: string }): Promise<SaveUnitResult> {
  const name = input.name.trim().replace(/\s+/g, ' ')
  if (!name) return { ok: false, code: 'empty' }
  if (name.length > MAX_UNIT_NAME_LENGTH) return { ok: false, code: 'too_long' }

  if (input.id !== undefined) {
    const existing = await dbQuery<{ is_default: number }>(
      'SELECT is_default FROM units WHERE id = ?',
      [input.id],
    )
    if (!existing[0] || existing[0].is_default === 1) return { ok: false, code: 'not_found' }
  }

  const duplicate = await dbQuery<{ id: number }>(
    'SELECT id FROM units WHERE lower(name) = lower(?) AND id <> ? LIMIT 1',
    [name, input.id ?? 0],
  )
  if (duplicate.length > 0) return { ok: false, code: 'duplicate' }

  if (input.id !== undefined) {
    const result = await dbRun('UPDATE units SET name = ? WHERE id = ? AND is_default = 0', [
      name,
      input.id,
    ])
    if (result.changes === 0) return { ok: false, code: 'not_found' }
    return { ok: true }
  }

  const next = await dbQuery<{ next: number }>(
    'SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM units',
  )
  await dbRun('INSERT INTO units (name, sort_order, is_default) VALUES (?, ?, 0)', [
    name,
    Number(next[0]?.next ?? 1),
  ])
  return { ok: true }
}

export async function deleteUnit(id: number): Promise<DeleteUnitResult> {
  const rows = await dbQuery<{ name: string; is_default: number }>(
    'SELECT name, is_default FROM units WHERE id = ?',
    [id],
  )
  const unit = rows[0]
  if (!unit) return { ok: false, code: 'not_found' }
  if (unit.is_default === 1) return { ok: false, code: 'protected' }

  const used = await dbQuery<{ count: number }>(
    'SELECT COUNT(*) AS count FROM products WHERE unit = ?',
    [unit.name],
  )
  const count = Number(used[0]?.count ?? 0)
  if (count > 0) return { ok: false, code: 'in_use', count }

  try {
    const result = await dbRun('DELETE FROM units WHERE id = ? AND is_default = 0', [id])
    if (result.changes === 0) return { ok: false, code: 'not_found' }
    return { ok: true }
  } catch {
    return { ok: false, code: 'in_use', count: count || 1 }
  }
}
