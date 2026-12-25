import { savePrinterDevice, type PrinterSettings } from '../db/settings'
import type { TranslationKey, TranslationVars } from '../i18n/context'
import {
  printWithSavedOrChooser,
  PrinterError,
  type PrinterDeviceInfo,
} from './bluetooth-printer'
import { buildOrderEscPos, buildReceiptEscPos, type OrderTicketData } from './escpos'
import type { Formatter } from './format'
import { isAndroidDevice } from './platform'
import { openRawbtPrint } from './rawbt-printer'
import type { ReceiptData } from './receipt'

type Translate = (key: TranslationKey, vars?: TranslationVars) => string

export function printerErrorKey(error: unknown): TranslationKey {
  const code = error instanceof PrinterError ? error.code : null
  if (code === 'unsupported') return 'printer.unsupported'
  if (code === 'cancelled') return 'printer.cancelled'
  if (code === 'not_compatible') return 'printer.sppOnly'
  if (code === 'connect_failed') return 'printer.connectFailed'
  if (code === 'write_failed') return 'printer.writeFailed'
  return 'printer.genericError'
}

async function sendEscPos(
  bytes: Uint8Array,
  printer: PrinterSettings,
  bleSuccessKey: TranslationKey,
): Promise<{ noteKey: TranslationKey; device: PrinterDeviceInfo | null }> {
  if (printer.mode === 'rawbt' && isAndroidDevice()) {
    openRawbtPrint(bytes)
    return { noteKey: 'kasir.printSentRawbt', device: null }
  }
  const info = await printWithSavedOrChooser(bytes, {
    deviceId: printer.deviceId,
    deviceName: printer.deviceName,
  })
  const changed = info.id !== printer.deviceId || info.name !== printer.deviceName
  if (changed) {
    try {
      await savePrinterDevice({ id: info.id, name: info.name })
    } catch {
      // printing succeeded; saving the chosen printer is best-effort
    }
  }
  return { noteKey: bleSuccessKey, device: changed ? info : null }
}

export async function printReceipt(
  receipt: ReceiptData,
  options: { printer: PrinterSettings; locale: string; format: Formatter; t: Translate },
): Promise<{ noteKey: TranslationKey; device: PrinterDeviceInfo | null }> {
  const { printer, locale, format, t } = options
  const bytes = buildReceiptEscPos(receipt, {
    width: printer.paperWidth,
    locale,
    format,
    t,
  })
  return sendEscPos(bytes, printer, 'kasir.printSent')
}

export async function printOrderTicket(
  order: OrderTicketData,
  options: { printer: PrinterSettings; locale: string; t: Translate },
): Promise<{ noteKey: TranslationKey; device: PrinterDeviceInfo | null }> {
  const { printer, locale, t } = options
  const bytes = buildOrderEscPos(order, {
    width: printer.paperWidth,
    locale,
    t,
  })
  return sendEscPos(bytes, printer, 'kasir.printOrderSent')
}
