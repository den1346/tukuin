export type SqlValue = string | number | null

export type SqlStatement =
  | { kind: 'run'; sql: string; params: SqlValue[] }
  | { kind: 'query'; sql: string; params: SqlValue[] }

export type DbRequestPayload =
  | { type: 'init' }
  | { type: 'query'; sql: string; params: SqlValue[] }
  | { type: 'run'; sql: string; params: SqlValue[] }
  | { type: 'tx'; statements: SqlStatement[] }
  | { type: 'export' }
  | { type: 'import'; bytes: ArrayBuffer }

export type DbRequest = DbRequestPayload & { id: number }

export type ImportErrorCode = 'invalid_file' | 'newer_version' | 'failed'

export type ImportResult = { ok: true; info: DbInfo } | { ok: false; code: ImportErrorCode }

export type RunResult = {
  changes: number
  lastInsertRowid: number
}

export type TxResult = (RunResult | Record<string, SqlValue>[])[]

export type DbInfo = {
  sqliteVersion: string
  schemaVersion: number
  journalMode: string
  vfs: string
  filename: string
}

export type DbResponse =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: string }
