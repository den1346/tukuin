import {
  DEFAULT_CURRENCY_PREFIX,
  normalizeCurrencyPrefix,
  type FormatSettings,
} from '../lib/format'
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
  numberFormat: 'number_format',
  currencyPrefix: 'currency_prefix',
  printerWidth: 'printer_width',
  printerDeviceId: 'printer_device_id',
  printerDeviceName: 'printer_device_name',
} as const

export type PrinterSettings = {
  paperWidth: 58 | 80
  deviceId: string | null
  deviceName: string | null
}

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
  format: FormatSettings
}

type SettingRow = { key: string; value: string }

export async function loadSetupState(): Promise<SetupState> {
  const rows = await dbQuery<SettingRow>('SELECT key, value FROM settings')
  const data: Record<string, string> = {}
  for (const row of rows) data[row.key] = row.value
  const rawNumberFormat = data[SETTING_KEYS.numberFormat]
  const numberFormat =
    rawNumberFormat === 'id' || rawNumberFormat === 'intl' ? rawNumberFormat : null
  return {
    done: data[SETTING_KEYS.setupDone] === '1',
    hasPin: Boolean(data[SETTING_KEYS.pinHash]),
    profile: {
      name: data[SETTING_KEYS.storeName] ?? '',
      address: data[SETTING_KEYS.storeAddress] ?? '',
      wa: data[SETTING_KEYS.storeWa] ?? '',
      receiptFooter: data[SETTING_KEYS.receiptFooter] ?? '',
    },
    format: {
      numberFormat,
      currencyPrefix: normalizeCurrencyPrefix(
        data[SETTING_KEYS.currencyPrefix] ?? DEFAULT_CURRENCY_PREFIX,
      ),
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

export async function saveFormatSettings(settings: FormatSettings): Promise<FormatSettings> {
  const numberFormat =
    settings.numberFormat === 'id' || settings.numberFormat === 'intl'
      ? settings.numberFormat
      : null
  const normalized: FormatSettings = {
    numberFormat,
    currencyPrefix: normalizeCurrencyPrefix(settings.currencyPrefix),
  }
  const statements: SqlStatement[] = [
    upsertSetting(SETTING_KEYS.currencyPrefix, normalized.currencyPrefix),
  ]
  if (normalized.numberFormat) {
    statements.push(upsertSetting(SETTING_KEYS.numberFormat, normalized.numberFormat))
  } else {
    statements.push({
      kind: 'run',
      sql: 'DELETE FROM settings WHERE key = ?',
      params: [SETTING_KEYS.numberFormat],
    })
  }
  await dbTx(statements)
  return normalized
}

export async function loadPrinterSettings(): Promise<PrinterSettings> {
  const rows = await dbQuery<SettingRow>(
    'SELECT key, value FROM settings WHERE key IN (?, ?, ?)',
    [
      SETTING_KEYS.printerWidth,
      SETTING_KEYS.printerDeviceId,
      SETTING_KEYS.printerDeviceName,
    ],
  )
  const data: Record<string, string> = {}
  for (const row of rows) data[row.key] = row.value
  return {
    paperWidth: data[SETTING_KEYS.printerWidth] === '80' ? 80 : 58,
    deviceId: data[SETTING_KEYS.printerDeviceId] || null,
    deviceName: data[SETTING_KEYS.printerDeviceName] || null,
  }
}

export async function savePrinterWidth(width: 58 | 80): Promise<void> {
  await dbTx([upsertSetting(SETTING_KEYS.printerWidth, String(width))])
}

export async function savePrinterDevice(
  device: { id: string; name: string } | null,
): Promise<void> {
  if (device) {
    await dbTx([
      upsertSetting(SETTING_KEYS.printerDeviceId, device.id),
      upsertSetting(SETTING_KEYS.printerDeviceName, device.name),
    ])
    return
  }
  await dbTx([
    { kind: 'run', sql: 'DELETE FROM settings WHERE key = ?', params: [SETTING_KEYS.printerDeviceId] },
    { kind: 'run', sql: 'DELETE FROM settings WHERE key = ?', params: [SETTING_KEYS.printerDeviceName] },
  ])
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
