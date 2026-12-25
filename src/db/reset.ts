import { dbTx } from './client'
import type { SqlStatement } from './protocol'

export async function clearTransactionHistory(): Promise<void> {
  const statements: SqlStatement[] = [
    { kind: 'run', sql: 'DELETE FROM held_bill_items', params: [] },
    { kind: 'run', sql: 'DELETE FROM held_bills', params: [] },
    { kind: 'run', sql: 'DELETE FROM transaction_deductions', params: [] },
    { kind: 'run', sql: 'DELETE FROM transaction_items', params: [] },
    { kind: 'run', sql: 'DELETE FROM transactions', params: [] },
    { kind: 'run', sql: 'DELETE FROM stock_adjustments', params: [] },
  ]
  await dbTx(statements)
}

export async function resetAllData(): Promise<void> {
  const statements: SqlStatement[] = [
    { kind: 'run', sql: 'DELETE FROM held_bill_items', params: [] },
    { kind: 'run', sql: 'DELETE FROM held_bills', params: [] },
    { kind: 'run', sql: 'DELETE FROM transaction_deductions', params: [] },
    { kind: 'run', sql: 'DELETE FROM transaction_items', params: [] },
    { kind: 'run', sql: 'DELETE FROM transactions', params: [] },
    { kind: 'run', sql: 'DELETE FROM stock_adjustments', params: [] },
    { kind: 'run', sql: 'DELETE FROM combo_items', params: [] },
    { kind: 'run', sql: 'DELETE FROM products', params: [] },
    { kind: 'run', sql: 'DELETE FROM categories', params: [] },
    { kind: 'run', sql: 'DELETE FROM payment_methods', params: [] },
    { kind: 'run', sql: 'DELETE FROM units', params: [] },
    { kind: 'run', sql: 'DELETE FROM settings', params: [] },
    { kind: 'run', sql: 'DELETE FROM sqlite_sequence', params: [] },
    {
      kind: 'run',
      sql: `INSERT INTO units (name, sort_order, is_default) VALUES
        ('pcs', 0, 1),
        ('g', 1, 0),
        ('ml', 2, 0)`,
      params: [],
    },
    {
      kind: 'run',
      sql: `INSERT INTO payment_methods (name, is_cash, sort_order) VALUES ('Tunai', 1, 0)`,
      params: [],
    },
  ]
  await dbTx(statements)
}
