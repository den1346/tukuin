import sqlite3InitModule, {
  type Database,
  type SAHPoolUtil,
  type Sqlite3Static,
} from '@sqlite.org/sqlite-wasm'
import wasmUrl from '@sqlite.org/sqlite-wasm/sqlite3.wasm?url'
import { MIGRATIONS } from './migrations'
import type {
  DbInfo,
  DbRequest,
  DbResponse,
  ImportErrorCode,
  ImportResult,
  RunResult,
  SqlStatement,
  SqlValue,
  TxResult,
} from './protocol'

const DB_FILE = 'tukuin.sqlite3'
const DB_PATH = '/tukuin.sqlite3'
const PROBE_PATH = '/tukuin-restore-probe.sqlite3'
const POOL_NAME = 'tukuin'
const LATEST_SCHEMA_VERSION = Math.max(...MIGRATIONS.map((migration) => migration.version))
const CORE_TABLES = [
  'settings',
  'categories',
  'products',
  'combo_items',
  'payment_methods',
  'transactions',
  'transaction_items',
]

type InitOptions = { locateFile?: (path: string) => string }

type WorkerScope = {
  onmessage: ((event: MessageEvent<DbRequest>) => void) | null
  postMessage: (message: DbResponse) => void
}

type Session = {
  db: Database
  pool: SAHPoolUtil
  info: DbInfo
}

const scope = self as unknown as WorkerScope

let openPromise: Promise<Session> | null = null

function runMigrations(db: Database): number {
  const current = Number(db.selectValue('PRAGMA user_version')) || 0
  const pending = MIGRATIONS.filter((migration) => migration.version > current)
  if (pending.length === 0) return current
  // Table rebuilds (DROP/RENAME) must not trigger ON DELETE actions on rows
  // referenced by other tables. PRAGMA foreign_keys is a no-op inside a
  // transaction, so it is toggled around the whole batch.
  db.exec('PRAGMA foreign_keys = OFF')
  try {
    for (const migration of pending) {
      db.exec('BEGIN')
      try {
        db.exec(migration.sql)
        db.exec(`PRAGMA user_version = ${migration.version}`)
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    }
  } finally {
    db.exec('PRAGMA foreign_keys = ON')
  }
  return Number(db.selectValue('PRAGMA user_version')) || 0
}

function buildInfo(db: Database): DbInfo {
  return {
    sqliteVersion: String(db.selectValue('SELECT sqlite_version()')),
    schemaVersion: Number(db.selectValue('PRAGMA user_version')) || 0,
    journalMode: String(db.selectValue('PRAGMA journal_mode')),
    vfs: 'opfs-sahpool',
    filename: DB_FILE,
  }
}

function openPoolDb(pool: SAHPoolUtil): Database {
  const db = new pool.OpfsSAHPoolDb(DB_FILE)
  db.exec('PRAGMA foreign_keys = ON')
  return db
}

async function openDatabase(): Promise<Session> {
  const init = sqlite3InitModule as (options?: InitOptions) => Promise<Sqlite3Static>
  const sqlite3 = await init({ locateFile: () => wasmUrl })
  let pool: SAHPoolUtil | null = null
  for (let attempt = 0; !pool; attempt += 1) {
    try {
      // forceReinitIfPreviouslyFailed and verbosity are supported at runtime
      // but missing from the typings. Pool logging is silenced because the
      // first attempt of a reload race logs via console.error before the retry.
      const options: Parameters<Sqlite3Static['installOpfsSAHPoolVfs']>[0] & {
        forceReinitIfPreviouslyFailed?: boolean
        verbosity?: number
      } = {
        name: POOL_NAME,
        initialCapacity: 8,
        preserveOnInitFailure: true,
        forceReinitIfPreviouslyFailed: true,
        verbosity: 0,
      }
      pool = await sqlite3.installOpfsSAHPoolVfs(options)
    } catch (error) {
      // A reload during boot can race the previous page's still-closing OPFS access
      // handles. preserveOnInitFailure keeps the database files intact while we
      // wait for the old handles to be released.
      const message = (error as { message?: string } | null)?.message ?? ''
      if (attempt >= 9 || !message.includes('Access Handles cannot be created')) throw error
      await new Promise((resolve) => setTimeout(resolve, 100 + attempt * 100))
    }
  }
  const db = openPoolDb(pool)
  runMigrations(db)
  return { db, pool, info: buildInfo(db) }
}

function getSession() {
  if (!openPromise) {
    openPromise = openDatabase().catch((error) => {
      openPromise = null
      throw error
    })
  }
  return openPromise
}

function toSqlValue(value: unknown): SqlValue {
  if (value === null || typeof value === 'string' || typeof value === 'number') return value
  if (typeof value === 'bigint') return Number(value)
  return String(value)
}

function queryRows(db: Database, sql: string, params: SqlValue[]): Record<string, SqlValue>[] {
  const rows = db.selectObjects(sql, params.length > 0 ? params : undefined) as Record<
    string,
    unknown
  >[]
  return rows.map((row) => {
    const normalized: Record<string, SqlValue> = {}
    for (const [key, value] of Object.entries(row)) normalized[key] = toSqlValue(value)
    return normalized
  })
}

function runStatement(db: Database, sql: string, params: SqlValue[]): RunResult {
  const stmt = db.prepare(sql)
  try {
    if (params.length > 0) stmt.bind(params)
    stmt.step()
  } finally {
    stmt.finalize()
  }
  return {
    changes: db.changes(),
    lastInsertRowid: Number(db.selectValue('SELECT last_insert_rowid()')),
  }
}

function runTransaction(db: Database, statements: SqlStatement[]): TxResult {
  return db.transaction((tx) =>
    statements.map((statement) =>
      statement.kind === 'query'
        ? queryRows(tx, statement.sql, statement.params)
        : runStatement(tx, statement.sql, statement.params),
    ),
  )
}

function exportBytes(pool: SAHPoolUtil): ArrayBuffer {
  const data = pool.exportFile(DB_PATH)
  const out = new ArrayBuffer(data.byteLength)
  new Uint8Array(out).set(data)
  return out
}

function looksLikeSqlite(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 512 || bytes.byteLength % 512 !== 0) return false
  let magic = ''
  for (let i = 0; i < 16; i += 1) magic += String.fromCharCode(bytes[i])
  return magic === 'SQLite format 3\u0000'
}

async function validateBackup(
  pool: SAHPoolUtil,
  bytes: Uint8Array,
): Promise<ImportErrorCode | null> {
  if (!looksLikeSqlite(bytes)) return 'invalid_file'
  let probe: Database | null = null
  try {
    await pool.importDb(PROBE_PATH, bytes)
    probe = new pool.OpfsSAHPoolDb(PROBE_PATH)
    const integrity = String(probe.selectValue('PRAGMA integrity_check'))
    if (integrity !== 'ok') return 'invalid_file'
    const version = Number(probe.selectValue('PRAGMA user_version')) || 0
    if (version > LATEST_SCHEMA_VERSION) return 'newer_version'
    if (version < 1) return 'invalid_file'
    const rows = probe.selectObjects("SELECT name FROM sqlite_master WHERE type = 'table'") as {
      name: string
    }[]
    const names = new Set(rows.map((row) => row.name))
    for (const table of CORE_TABLES) {
      if (!names.has(table)) return 'invalid_file'
    }
    return null
  } catch {
    return 'invalid_file'
  } finally {
    if (probe) {
      try {
        probe.close()
      } catch {
        // ignore probe close failures
      }
    }
    try {
      pool.unlink(PROBE_PATH)
    } catch {
      // ignore probe cleanup failures
    }
  }
}

async function importDatabase(session: Session, bytes: ArrayBuffer): Promise<ImportResult> {
  const incoming = new Uint8Array(bytes)
  const verdict = await validateBackup(session.pool, incoming)
  if (verdict) return { ok: false, code: verdict }

  const previous = session.pool.exportFile(DB_PATH)
  let nextDb: Database | null = null
  try {
    session.db.close()
    await session.pool.importDb(DB_PATH, incoming)
    nextDb = openPoolDb(session.pool)
    runMigrations(nextDb)
    const info = buildInfo(nextDb)
    session.db = nextDb
    session.info = info
    return { ok: true, info }
  } catch {
    if (nextDb) {
      try {
        nextDb.close()
      } catch {
        // ignore
      }
    }
    try {
      await session.pool.importDb(DB_PATH, previous)
      const restored = openPoolDb(session.pool)
      session.db = restored
      session.info = buildInfo(restored)
    } catch {
      // keep the closed handle; the next request will surface the failure
    }
    return { ok: false, code: 'failed' }
  }
}

async function handle(request: DbRequest): Promise<unknown> {
  const session = await getSession()
  switch (request.type) {
    case 'init':
      return session.info
    case 'query':
      return queryRows(session.db, request.sql, request.params)
    case 'run':
      return runStatement(session.db, request.sql, request.params)
    case 'tx':
      return runTransaction(session.db, request.statements)
    case 'export':
      return exportBytes(session.pool)
    case 'import':
      return importDatabase(session, request.bytes)
  }
}

let requestQueue: Promise<void> = Promise.resolve()

scope.onmessage = (event) => {
  const request = event.data
  requestQueue = requestQueue.then(() =>
    handle(request).then(
      (result) => scope.postMessage({ id: request.id, ok: true, result }),
      (error: unknown) =>
        scope.postMessage({
          id: request.id,
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        }),
    ),
  )
}
