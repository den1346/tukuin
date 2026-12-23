import { hashPin, verifyPin } from '../lib/pin'
import { dbQuery, dbRun, dbTx } from './client'
import type { SqlStatement } from './protocol'

export const SETTING_KEYS = {
  setupDone: 'setup_done',
  storeName: 'store_name',
  storeAddress: 'store_address',
  storeWa: 'store_wa',
  receiptFooter: 'receipt_footer',
  pinHash: 'pin_hash',
  lastBackupAt: 'last_backup_at',
} as const

export type StoreProfile = {
  name: string
  address: string
  wa: string
  receiptFooter: string
}

export type SetupState = {
  done: boolean
  profile: StoreProfile
  hasPin: boolean
}

type SettingRow = { key: string; value: string }

export async function loadSetupState(): Promise<SetupState> {
  const rows = await dbQuery<SettingRow>('SELECT key, value FROM settings')
  const data: Record<string, string> = {}
  for (const row of rows) data[row.key] = row.value
  return {
    done: data[SETTING_KEYS.setupDone] === '1',
    hasPin: Boolean(data[SETTING_KEYS.pinHash]),
    profile: {
      name: data[SETTING_KEYS.storeName] ?? '',
      address: data[SETTING_KEYS.storeAddress] ?? '',
      wa: data[SETTING_KEYS.storeWa] ?? '',
      receiptFooter: data[SETTING_KEYS.receiptFooter] ?? '',
    },
  }
}

function upsertSetting(key: string, value: string): SqlStatement {
  return {
    kind: 'run',
    sql: 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    params: [key, value],
  }
}

function normalizeProfile(profile: StoreProfile): StoreProfile {
  return {
    name: profile.name.trim(),
    address: profile.address.trim(),
    wa: profile.wa.replace(/\D/g, ''),
    receiptFooter: profile.receiptFooter.trim(),
  }
}

function profileStatements(profile: StoreProfile): SqlStatement[] {
  return [
    upsertSetting(SETTING_KEYS.storeName, profile.name),
    upsertSetting(SETTING_KEYS.storeAddress, profile.address),
    upsertSetting(SETTING_KEYS.storeWa, profile.wa),
    upsertSetting(SETTING_KEYS.receiptFooter, profile.receiptFooter),
  ]
}

export async function saveInitialSetup(profile: StoreProfile, pin: string | null): Promise<void> {
  const normalized = normalizeProfile(profile)
  const statements = profileStatements(normalized)
  if (pin) statements.push(upsertSetting(SETTING_KEYS.pinHash, await hashPin(pin)))
  statements.push(upsertSetting(SETTING_KEYS.setupDone, '1'))
  await dbTx(statements)
}

export async function saveProfile(profile: StoreProfile): Promise<StoreProfile> {
  const normalized = normalizeProfile(profile)
  await dbTx(profileStatements(normalized))
  return normalized
}

export async function savePin(pin: string): Promise<void> {
  await dbTx([upsertSetting(SETTING_KEYS.pinHash, await hashPin(pin))])
}

export async function removePin(): Promise<void> {
  await dbRun('DELETE FROM settings WHERE key = ?', [SETTING_KEYS.pinHash])
}

export async function verifyStoredPin(pin: string): Promise<boolean> {
  const rows = await dbQuery<Pick<SettingRow, 'value'>>(
    'SELECT value FROM settings WHERE key = ?',
    [SETTING_KEYS.pinHash],
  )
  const stored = rows[0]?.value
  if (!stored) return false
  return verifyPin(pin, stored)
}
