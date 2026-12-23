import type {
  DbInfo,
  DbRequest,
  DbRequestPayload,
  DbResponse,
  ImportResult,
  RunResult,
  SqlStatement,
  SqlValue,
  TxResult,
} from './protocol'

export type DbBootState =
  | { status: 'loading' }
  | { status: 'ready'; info: DbInfo }
  | { status: 'error'; message: string }

let worker: Worker | null = null
let nextId = 1
let initPromise: Promise<DbInfo> | null = null

const pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>()

function rejectAll(error: Error) {
  for (const entry of pending.values()) entry.reject(error)
  pending.clear()
}

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (event: MessageEvent<DbResponse>) => {
      const response = event.data
      const entry = pending.get(response.id)
      if (!entry) return
      pending.delete(response.id)
      if (response.ok) entry.resolve(response.result)
      else entry.reject(new Error(response.error))
    }
    worker.onerror = (event) => {
      rejectAll(new Error(event.message || 'Database worker failed'))
      worker?.terminate()
      worker = null
      initPromise = null
    }
  }
  return worker
}

function request<T>(payload: DbRequestPayload): Promise<T> {
  const activeWorker = getWorker()
  return new Promise<T>((resolve, reject) => {
    const id = nextId++
    pending.set(id, { resolve: resolve as (value: unknown) => void, reject })
    activeWorker.postMessage({ ...payload, id } satisfies DbRequest)
  })
}

export function initDb(): Promise<DbInfo> {
  if (!initPromise) {
    initPromise = request<DbInfo>({ type: 'init' }).catch((error) => {
      initPromise = null
      throw error
    })
  }
  return initPromise
}

export async function dbQuery<T = Record<string, SqlValue>>(
  sql: string,
  params: SqlValue[] = [],
): Promise<T[]> {
  await initDb()
  return request<T[]>({ type: 'query', sql, params })
}

export async function dbRun(sql: string, params: SqlValue[] = []): Promise<RunResult> {
  await initDb()
  return request<RunResult>({ type: 'run', sql, params })
}

export async function dbTx(statements: SqlStatement[]): Promise<TxResult> {
  await initDb()
  return request<TxResult>({ type: 'tx', statements })
}

export async function exportDatabase(): Promise<ArrayBuffer> {
  await initDb()
  return request<ArrayBuffer>({ type: 'export' })
}

export async function importDatabase(bytes: ArrayBuffer): Promise<ImportResult> {
  await initDb()
  const result = await request<ImportResult>({ type: 'import', bytes })
  if (result.ok) initPromise = Promise.resolve(result.info)
  return result
}

if (import.meta.env.DEV) {
  ;(globalThis as unknown as { __tukuinDb?: unknown }).__tukuinDb = {
    init: initDb,
    query: dbQuery,
    run: dbRun,
    tx: dbTx,
  }
}
