import { dbQuery, dbRun } from './client'
import { SETTING_KEYS } from './settings'

const BACKUP_INTERVAL_DAYS = 7
const DAY_MS = 24 * 60 * 60 * 1000

export type BackupStatus = {
  lastBackupAt: string | null
  hasSales: boolean
  due: boolean
}

export function backupFileName(date = new Date()) {
  const pad = (value: number) => String(value).padStart(2, '0')
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  return `tukuin-backup-${stamp}.sqlite`
}

export function isBackupDue(
  lastBackupAt: string | null,
  hasSales: boolean,
  now = Date.now(),
): boolean {
  if (!hasSales) return false
  const lastMs = lastBackupAt ? Date.parse(lastBackupAt) : NaN
  if (!Number.isFinite(lastMs)) return true
  return now - lastMs >= BACKUP_INTERVAL_DAYS * DAY_MS
}

export async function loadBackupStatus(now = Date.now()): Promise<BackupStatus> {
  const [rows, counts] = await Promise.all([
    dbQuery<{ value: string }>('SELECT value FROM settings WHERE key = ?', [
      SETTING_KEYS.lastBackupAt,
    ]),
    dbQuery<{ total: number }>('SELECT COUNT(*) AS total FROM transactions'),
  ])
  const lastBackupAt = rows[0]?.value ?? null
  const hasSales = Number(counts[0]?.total ?? 0) > 0
  return { lastBackupAt, hasSales, due: isBackupDue(lastBackupAt, hasSales, now) }
}

export async function markBackupDone(): Promise<string> {
  const at = new Date().toISOString()
  await dbRun(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [SETTING_KEYS.lastBackupAt, at],
  )
  return at
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false
    if (await navigator.storage.persisted()) return true
    return await navigator.storage.persist()
  } catch {
    return false
  }
}
