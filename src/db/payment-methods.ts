import { dbQuery, dbRun, dbTx } from './client'

export type PaymentMethodRow = {
  id: number
  name: string
  is_cash: number
  sort_order: number
  active: number
}

export type SaveMethodResult = { ok: true } | { ok: false; code: 'empty' | 'duplicate' | 'not_found' }

export async function listPaymentMethods(): Promise<PaymentMethodRow[]> {
  return dbQuery<PaymentMethodRow>(
    `SELECT id, name, is_cash, sort_order, active
       FROM payment_methods
      ORDER BY is_cash DESC, sort_order, id`,
  )
}

export async function savePaymentMethod(input: {
  id?: number
  name: string
}): Promise<SaveMethodResult> {
  const name = input.name.trim()
  if (!name) return { ok: false, code: 'empty' }

  if (input.id !== undefined) {
    const existing = await dbQuery<{ is_cash: number }>(
      'SELECT is_cash FROM payment_methods WHERE id = ?',
      [input.id],
    )
    if (!existing[0] || existing[0].is_cash === 1) return { ok: false, code: 'not_found' }
  }

  const duplicate = await dbQuery<{ id: number }>(
    'SELECT id FROM payment_methods WHERE lower(name) = lower(?) AND id <> ? LIMIT 1',
    [name, input.id ?? 0],
  )
  if (duplicate.length > 0) return { ok: false, code: 'duplicate' }

  if (input.id !== undefined) {
    const result = await dbTx([
      {
        kind: 'run',
        sql: 'UPDATE payment_methods SET name = ? WHERE id = ? AND is_cash = 0',
        params: [name, input.id],
      },
    ])
    const first = result[0] as { changes?: number } | undefined
    if (!first || !first.changes) return { ok: false, code: 'not_found' }
    return { ok: true }
  }

  const next = await dbQuery<{ next: number }>(
    'SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM payment_methods WHERE is_cash = 0',
  )
  await dbTx([
    {
      kind: 'run',
      sql: 'INSERT INTO payment_methods (name, is_cash, sort_order, active) VALUES (?, 0, ?, 1)',
      params: [name, Number(next[0]?.next ?? 1)],
    },
  ])
  return { ok: true }
}

export async function deletePaymentMethod(id: number): Promise<boolean> {
  const result = await dbRun('DELETE FROM payment_methods WHERE id = ? AND is_cash = 0', [id])
  return result.changes > 0
}
