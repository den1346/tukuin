import { backupFileName, loadBackupStatus, markBackupDone } from '../db/backup'
import { exportDatabase } from '../db/client'

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() ?? ''

export const DRIVE_ENABLED = CLIENT_ID.length > 0
export const DRIVE_EVENT = 'tukuin:drive'

const GIS_SRC = 'https://accounts.google.com/gsi/client'
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file'
const DRIVE_API = 'https://www.googleapis.com/drive/v3'
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3'
const FOLDER_NAME = 'Tukuin Backup'
const FILE_PREFIX = 'tukuin-backup-'
const SQLITE_MIME = 'application/x-sqlite3'
const KEEP_BACKUPS = 10
const DRIVE_META_KEY = 'tukuin:drive'
const TOKEN_MARGIN_MS = 60_000
const SILENT_TIMEOUT_MS = 8000

export type DriveErrorCode = 'offline' | 'auth' | 'cancelled' | 'failed'
export type DriveError = { ok: false; code: DriveErrorCode }

export type DriveMeta = {
  lastBackupAt: string | null
  lastFileName: string | null
  needsAuth: boolean
}

export type DriveBackupFile = {
  id: string
  name: string
  size: number
  createdAt: string
}

export type DriveBackupOutcome = { ok: true; at: string; name: string } | DriveError
export type DriveListOutcome = { ok: true; files: DriveBackupFile[] } | DriveError
export type DriveDownloadOutcome = { ok: true; bytes: ArrayBuffer } | DriveError

type GoogleTokenResponse = {
  access_token?: string
  expires_in?: string | number
  error?: string
}

type GoogleTokenError = { type?: string }

type GoogleTokenClient = {
  requestAccessToken: (overrides?: { prompt?: string }) => void
}

type GoogleOauth2 = {
  initTokenClient: (config: {
    client_id: string
    scope: string
    callback: (response: GoogleTokenResponse) => void
    error_callback?: (error: GoogleTokenError) => void
  }) => GoogleTokenClient
  revoke: (accessToken: string, callback?: () => void) => void
}

declare global {
  interface Window {
    google?: { accounts?: { oauth2?: GoogleOauth2 } }
  }
}

class DriveFailure extends Error {
  code: DriveErrorCode

  constructor(code: DriveErrorCode) {
    super(code)
    this.name = 'DriveFailure'
    this.code = code
  }
}

type TokenMode = 'interactive' | 'silent'
type TokenResult = { ok: true; token: string; expiresAt: number } | DriveError

let cachedToken: { value: string; expiresAt: number } | null = null
let gisLoader: Promise<boolean> | null = null
let tokenQueue: Promise<unknown> = Promise.resolve()
let backupInFlight: Promise<DriveBackupOutcome> | null = null
let autoAttempted = false
const BACKUP_LOCK = 'tukuin-drive-backup'

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === DRIVE_META_KEY || event.key === null) emitDriveChange()
  })
}

export function readDriveMeta(): DriveMeta | null {
  try {
    const raw = localStorage.getItem(DRIVE_META_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<DriveMeta> | null
    if (!parsed || typeof parsed !== 'object') return null
    return {
      lastBackupAt: typeof parsed.lastBackupAt === 'string' ? parsed.lastBackupAt : null,
      lastFileName: typeof parsed.lastFileName === 'string' ? parsed.lastFileName : null,
      needsAuth: parsed.needsAuth === true,
    }
  } catch {
    return null
  }
}

function writeDriveMeta(meta: DriveMeta) {
  try {
    localStorage.setItem(DRIVE_META_KEY, JSON.stringify(meta))
  } catch {
    // storage unavailable; the in-memory token still lasts for this session
  }
}

function clearDriveMeta() {
  try {
    localStorage.removeItem(DRIVE_META_KEY)
  } catch {
    // ignore
  }
}

function emitDriveChange() {
  try {
    window.dispatchEvent(new Event(DRIVE_EVENT))
  } catch {
    // ignore
  }
}

function errorCode(error: unknown): DriveErrorCode {
  return error instanceof DriveFailure ? error.code : 'failed'
}

function loadGis(): Promise<boolean> {
  if (window.google?.accounts?.oauth2) return Promise.resolve(true)
  if (gisLoader) return gisLoader
  let loader: Promise<boolean>
  loader = new Promise<boolean>((resolve) => {
    const script = document.createElement('script')
    script.src = GIS_SRC
    script.async = true
    script.defer = true
    script.onload = () => resolve(Boolean(window.google?.accounts?.oauth2))
    script.onerror = () => resolve(false)
    document.head.appendChild(script)
  }).then((ready) => {
    if (!ready && gisLoader === loader) gisLoader = null
    return ready
  })
  gisLoader = loader
  return loader
}

function tokenErrorCode(error: string | undefined, mode: TokenMode): DriveErrorCode {
  if (mode === 'silent') return 'auth'
  if (error === 'access_denied') return 'cancelled'
  return 'failed'
}

async function runTokenRequest(mode: TokenMode): Promise<TokenResult> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + TOKEN_MARGIN_MS) {
    return { ok: true, token: cachedToken.value, expiresAt: cachedToken.expiresAt }
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, code: 'offline' }
  }
  const ready = await loadGis()
  const oauth2 = window.google?.accounts?.oauth2
  if (!ready || !oauth2) return { ok: false, code: 'offline' }

  return new Promise<TokenResult>((resolve) => {
    let settled = false
    let timer: ReturnType<typeof setTimeout> | null = null
    const finish = (result: TokenResult) => {
      if (settled) return
      settled = true
      if (timer !== null) clearTimeout(timer)
      if (result.ok) cachedToken = { value: result.token, expiresAt: result.expiresAt }
      resolve(result)
    }
    try {
      const client = oauth2.initTokenClient({
        client_id: CLIENT_ID,
        scope: DRIVE_SCOPE,
        callback: (response) => {
          if (response.error || !response.access_token) {
            finish({ ok: false, code: tokenErrorCode(response.error, mode) })
            return
          }
          const expiresIn = Number(response.expires_in)
          const lifetime = Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 3000
          finish({
            ok: true,
            token: response.access_token,
            expiresAt: Date.now() + lifetime * 1000,
          })
        },
        error_callback: (error) => {
          const type = error?.type ?? ''
          if (mode === 'silent') {
            finish({ ok: false, code: 'auth' })
            return
          }
          finish({
            ok: false,
            code: type.includes('popup_closed') || type === 'access_denied' ? 'cancelled' : 'failed',
          })
        },
      })
      if (mode === 'silent') {
        timer = setTimeout(() => finish({ ok: false, code: 'auth' }), SILENT_TIMEOUT_MS)
      }
      // Prompt 'none' asks GIS for a token without UI; it fails when Google needs interaction.
      client.requestAccessToken({ prompt: mode === 'silent' ? 'none' : '' })
    } catch {
      finish({ ok: false, code: 'failed' })
    }
  })
}

function requestToken(mode: TokenMode): Promise<TokenResult> {
  const next = tokenQueue.then(
    () => runTokenRequest(mode),
    () => runTokenRequest(mode),
  )
  tokenQueue = next.catch(() => {})
  return next
}

async function authorizedFetch(url: string, init: RequestInit, accessToken: string) {
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${accessToken}`)
  try {
    return await fetch(url, { ...init, headers })
  } catch {
    throw new DriveFailure('offline')
  }
}

async function apiFetch(url: string, init: RequestInit, interactive: boolean): Promise<Response> {
  const mode: TokenMode = interactive ? 'interactive' : 'silent'
  const first = await requestToken(mode)
  if (!first.ok) throw new DriveFailure(first.code)
  let response = await authorizedFetch(url, init, first.token)
  if (response.status === 401) {
    cachedToken = null
    const second = await requestToken(mode)
    if (!second.ok) throw new DriveFailure(second.code)
    response = await authorizedFetch(url, init, second.token)
  }
  return response
}

function responseFailure(response: Response): DriveFailure {
  return new DriveFailure(response.status === 401 ? 'auth' : 'failed')
}

function filesUrl(params: Record<string, string>) {
  return `${DRIVE_API}/files?${new URLSearchParams(params).toString()}`
}

type RawDriveFile = { id: string; name: string; size?: string; createdTime?: string }

async function findFolder(interactive: boolean): Promise<string | null> {
  const q = `name = '${FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  const url = filesUrl({ q, fields: 'files(id,name)', pageSize: '10', spaces: 'drive' })
  const response = await apiFetch(url, { method: 'GET' }, interactive)
  if (!response.ok) throw responseFailure(response)
  const data = (await response.json()) as { files?: { id: string }[] }
  return data.files?.[0]?.id ?? null
}

async function ensureFolder(interactive: boolean): Promise<string> {
  const existing = await findFolder(interactive)
  if (existing) return existing
  const response = await apiFetch(
    `${DRIVE_API}/files?fields=id`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }),
    },
    interactive,
  )
  if (!response.ok) throw responseFailure(response)
  const data = (await response.json()) as { id?: string }
  if (!data.id) throw new DriveFailure('failed')
  return data.id
}

async function listFolderFiles(
  interactive: boolean,
  folderId: string,
  pageSize: number,
): Promise<DriveBackupFile[]> {
  const parent = folderId.replace(/'/g, "\\'")
  const q = `'${parent}' in parents and trashed = false and name contains '${FILE_PREFIX}'`
  const url = filesUrl({
    q,
    fields: 'files(id,name,size,createdTime)',
    orderBy: 'createdTime desc',
    pageSize: String(pageSize),
  })
  const response = await apiFetch(url, { method: 'GET' }, interactive)
  if (!response.ok) throw responseFailure(response)
  const data = (await response.json()) as { files?: RawDriveFile[] }
  return (data.files ?? []).map((file) => ({
    id: file.id,
    name: file.name,
    size: Number(file.size ?? 0),
    createdAt: file.createdTime ?? '',
  }))
}

async function uploadBackup(
  interactive: boolean,
  folderId: string,
  name: string,
  bytes: ArrayBuffer,
): Promise<void> {
  const boundary = `tukuin-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`
  const metadata = JSON.stringify({ name, parents: [folderId], mimeType: SQLITE_MIME })
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n`,
    `--${boundary}\r\nContent-Type: ${SQLITE_MIME}\r\n\r\n`,
    bytes,
    `\r\n--${boundary}--`,
  ])
  const response = await apiFetch(
    `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id`,
    {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    },
    interactive,
  )
  if (!response.ok) throw responseFailure(response)
}

async function rotateBackups(interactive: boolean, folderId: string) {
  const files = await listFolderFiles(interactive, folderId, 100)
  const ordered = [...files].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  for (const file of ordered.slice(KEEP_BACKUPS)) {
    try {
      await apiFetch(`${DRIVE_API}/files/${encodeURIComponent(file.id)}`, { method: 'DELETE' }, interactive)
    } catch {
      // rotation is best-effort; the new backup is already stored
    }
  }
}

async function runBackup(mode: 'manual' | 'auto'): Promise<DriveBackupOutcome> {
  const interactive = mode === 'manual'
  try {
    const folderId = await ensureFolder(interactive)
    const bytes = await exportDatabase()
    const name = backupFileName()
    await uploadBackup(interactive, folderId, name, bytes)
    try {
      await rotateBackups(interactive, folderId)
    } catch {
      // keep the backup even if old files couldn't be pruned
    }
    const at = await markBackupDone()
    writeDriveMeta({ lastBackupAt: at, lastFileName: name, needsAuth: false })
    emitDriveChange()
    return { ok: true, at, name }
  } catch (error) {
    const code = errorCode(error)
    if (mode === 'auto' && code === 'auth') {
      const meta = readDriveMeta()
      if (meta && !meta.needsAuth) {
        writeDriveMeta({ ...meta, needsAuth: true })
        emitDriveChange()
      }
    }
    return { ok: false, code }
  }
}

export function driveBackupNow(mode: 'manual' | 'auto' = 'manual'): Promise<DriveBackupOutcome> {
  if (backupInFlight) return backupInFlight
  const run = async (): Promise<DriveBackupOutcome> => {
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
    if (!locks) return runBackup(mode)
    const outcome = await locks.request(
      BACKUP_LOCK,
      { ifAvailable: true },
      async (lock) => (lock ? runBackup(mode) : null),
    )
    return outcome ?? { ok: false, code: 'failed' }
  }
  const task = run().finally(() => {
    backupInFlight = null
  })
  backupInFlight = task
  return task
}

export async function driveListBackups(): Promise<DriveListOutcome> {
  if (!DRIVE_ENABLED) return { ok: false, code: 'failed' }
  try {
    const folderId = await findFolder(true)
    if (!folderId) return { ok: true, files: [] }
    const files = await listFolderFiles(true, folderId, 50)
    return { ok: true, files }
  } catch (error) {
    return { ok: false, code: errorCode(error) }
  }
}

export async function driveDownloadBackup(fileId: string): Promise<DriveDownloadOutcome> {
  if (!DRIVE_ENABLED) return { ok: false, code: 'failed' }
  try {
    const url = `${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`
    const response = await apiFetch(url, { method: 'GET' }, true)
    if (!response.ok) throw responseFailure(response)
    const bytes = await response.arrayBuffer()
    return { ok: true, bytes }
  } catch (error) {
    return { ok: false, code: errorCode(error) }
  }
}

export function driveDisconnect() {
  const current = cachedToken
  cachedToken = null
  clearDriveMeta()
  if (current) {
    try {
      window.google?.accounts?.oauth2?.revoke(current.value, () => {})
    } catch {
      // best-effort revoke; the user can also remove access from their Google account
    }
  }
  emitDriveChange()
}

export async function tryAutoDriveBackup(): Promise<void> {
  if (!DRIVE_ENABLED || autoAttempted) return
  autoAttempted = true
  if (!readDriveMeta()) return
  try {
    const status = await loadBackupStatus()
    if (!status.due) return
    await driveBackupNow('auto')
  } catch {
    // silent best-effort; manual actions report their own errors
  }
}
