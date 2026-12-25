import { useEffect, useState } from 'react'
import { Icon } from '../components/Icon'
import { Button, Chip, IconButton } from '../components/ui'
import { dbQuery } from '../db/client'
import { loadPrinterSettings, savePrinterDevice, type PrinterSettings } from '../db/settings'
import { useI18n, type TranslationKey } from '../i18n/context'
import { printWithSavedOrChooser, PrinterError } from '../lib/bluetooth-printer'
import { buildReceiptEscPos } from '../lib/escpos'
import { openRawbtPrint } from '../lib/rawbt-printer'
import {
  buildReceiptText,
  discountLabel,
  formatDateTime,
  orderLabelText,
  paymentMethodLabel,
  type ReceiptData,
} from '../lib/receipt'
import {
  centsToMoneyInput,
  formatMoneyInputValue,
  parseMoneyInput,
  sanitizeMoneyInput,
} from '../lib/money'

export type PaymentMethod = { id: number | null; name: string; is_cash: number }
export type PayOutcome = { ok: true } | { ok: false; message: string }

type MethodRow = { id: number; name: string; is_cash: number }

const SHEET =
  'sheet-enter flex max-h-[92dvh] w-full max-w-[430px] flex-col overflow-hidden rounded-t-[22px] border-[1.5px] border-b-0 border-ink bg-bg'
const SHEET_BODY =
  'min-h-0 flex-1 overflow-y-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
const SHEET_FOOTER =
  'flex-none border-t-[1.5px] border-ink bg-bg px-4 pt-3 pb-[max(14px,env(safe-area-inset-bottom))]'
const GHOST_LINK =
  'inline-flex h-[46px] w-full items-center justify-center gap-2 rounded-[16px] border-[1.5px] border-ink bg-surface px-3 text-[13px] font-bold whitespace-nowrap text-ink shadow-ghost transition-transform active:translate-x-px active:translate-y-px active:shadow-none'

function printErrorKey(error: unknown): TranslationKey {
  const code = error instanceof PrinterError ? error.code : null
  if (code === 'unsupported') return 'printer.unsupported'
  if (code === 'cancelled') return 'printer.cancelled'
  if (code === 'not_compatible') return 'printer.sppOnly'
  if (code === 'connect_failed') return 'printer.connectFailed'
  if (code === 'write_failed') return 'printer.writeFailed'
  return 'printer.genericError'
}

function cashSuggestions(total: number) {
  if (total <= 0) return []
  const out: number[] = []
  for (const step of [500000, 1000000, 5000000, 10000000]) {
    const value = Math.ceil((total + 1) / step) * step
    if (value > total && !out.includes(value)) out.push(value)
  }
  return out.slice(0, 3)
}

export function PaymentSheet({
  total,
  onClose,
  onPay,
}: {
  total: number
  onClose: () => void
  onPay: (method: PaymentMethod, paid: number) => Promise<PayOutcome>
}) {
  const { format, t } = useI18n()
  const [methods, setMethods] = useState<MethodRow[] | null>(null)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [paidInput, setPaidInput] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    dbQuery<MethodRow>(
      `SELECT id, name, is_cash
         FROM payment_methods
        WHERE active = 1
        ORDER BY sort_order, id`,
    ).then(
      (rows) => {
        if (!cancelled) setMethods(rows)
      },
      () => {
        if (!cancelled) setMethods([])
      },
    )
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, saving])

  const options: PaymentMethod[] =
    methods && methods.length > 0
      ? methods
      : [{ id: null, name: t('kasir.cashName'), is_cash: 1 }]
  const selected =
    options.find((item) => item.id === selectedId) ??
    options.find((item) => item.is_cash === 1) ??
    options[0]
  const isCash = selected.is_cash === 1
  const paid = isCash ? parseMoneyInput(paidInput) : total
  const shortfall = isCash ? Math.max(0, total - paid) : 0
  const change = isCash ? Math.max(0, paid - total) : 0
  const ready = methods !== null && !saving && shortfall === 0
  const suggestions = isCash ? cashSuggestions(total) : []

  const choosePaid = (value: number) => {
    setPaidInput(centsToMoneyInput(value))
    setError(null)
  }

  const submit = async () => {
    if (!ready) return
    setSaving(true)
    setError(null)
    try {
      const outcome = await onPay(selected, paid)
      if (outcome.ok) return
      setError(outcome.message)
    } catch {
      setError(t('kasir.payError'))
    }
    setSaving(false)
  }

  return (
    <div
      role="presentation"
      onClick={() => {
        if (!saving) onClose()
      }}
      className="fixed inset-0 z-40 flex items-end justify-center bg-[rgba(20,13,8,.5)]"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('kasir.payTitle')}
        onClick={(event) => event.stopPropagation()}
        className={SHEET}
      >
        <div className="flex flex-none items-center gap-2 px-4 pt-3.5 pb-2">
          <h3 className="font-display text-[17px] font-extrabold">{t('kasir.payTitle')}</h3>
          <span className="flex-1" />
          <IconButton
            icon="x"
            label={t('common.close')}
            size="sm"
            onClick={onClose}
            disabled={saving}
          />
        </div>

        <div className={`${SHEET_BODY} pb-4`}>
          <div className="flex items-center justify-between gap-2 rounded-[16px] border-[1.5px] border-ink bg-ink px-4 py-3 text-on-primary">
            <span className="text-[12px] opacity-75">{t('kasir.payTotal')}</span>
            <span className="num text-[20px] font-extrabold tracking-[-.01em]">
              {format.money(total)}
            </span>
          </div>

          {methods === null ? (
            <p className="mt-4 text-center text-[12px] text-muted">{t('kasir.payLoading')}</p>
          ) : (
            <>
              <div className="mt-3.5 text-[10.5px] font-bold tracking-[.08em] text-muted uppercase">
                {t('kasir.payMethod')}
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {options.map((item, index) => (
                  <Chip
                    key={item.id ?? `cash-fallback-${index}`}
                    active={item === selected}
                    onClick={() => {
                      setSelectedId(item.id)
                      setError(null)
                    }}
                  >
                    {paymentMethodLabel(item.name, item.is_cash, t)}
                  </Chip>
                ))}
              </div>

              {isCash ? (
                <>
                  <label
                    className="mt-3.5 block text-[11.5px] font-bold text-ink"
                    htmlFor="pay-cash-input"
                  >
                    {t('kasir.payCashLabel')}
                  </label>
                  <div className="mt-1.5 flex h-[46px] items-center gap-1.5 rounded-[12px] border-[1.5px] border-ink bg-surface px-3">
                    {format.currencyPrefix && (
                      <span className="text-[12px] font-bold text-muted">
                        {format.currencyPrefix}
                      </span>
                    )}
                    <input
                      id="pay-cash-input"
                      value={formatMoneyInputValue(paidInput, format.locale)}
                      onChange={(event) => {
                        setPaidInput(sanitizeMoneyInput(event.target.value, format.locale, 12))
                        setError(null)
                      }}
                      inputMode="decimal"
                      placeholder="0"
                      aria-label={t('kasir.payCashLabel')}
                      className="num min-w-0 flex-1 bg-transparent text-right text-[16px] font-bold text-ink outline-none placeholder:text-muted/70"
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Chip
                      active={paidInput !== '' && paid === total}
                      onClick={() => choosePaid(total)}
                    >
                      {t('kasir.payExact')}
                    </Chip>
                    {suggestions.map((value) => (
                      <Chip
                        key={value}
                        active={paidInput !== '' && paid === value && value !== total}
                        onClick={() => choosePaid(value)}
                      >
                        {format.money(value)}
                      </Chip>
                    ))}
                  </div>
                  <div
                    className={`mt-3 flex items-center justify-between rounded-[12px] border-[1.5px] px-3 py-2.5 text-[12.5px] font-bold ${
                      shortfall > 0
                        ? 'border-danger/40 bg-primary-soft text-danger'
                        : 'border-ink bg-surface-2 text-ink'
                    }`}
                  >
                    <span>{shortfall > 0 ? t('kasir.shortfall') : t('kasir.change')}</span>
                    <span className="num text-[14px]">
                      {format.money(shortfall > 0 ? shortfall : change)}
                    </span>
                  </div>
                </>
              ) : (
                <p className="mt-3 rounded-[12px] border-[1.5px] border-line-soft bg-surface-2 px-3 py-2.5 text-[12px] text-muted">
                  {t('kasir.payNonCashHint')}
                </p>
              )}

              {error && (
                <p
                  role="alert"
                  className="mt-3 rounded-[12px] border-[1.5px] border-ink bg-primary-soft px-3 py-2 text-xs font-semibold text-danger"
                >
                  {error}
                </p>
              )}
            </>
          )}
        </div>

        <div className={SHEET_FOOTER}>
          <Button icon="check" disabled={!ready} onClick={submit}>
            {saving ? t('kasir.paySaving') : t('kasir.payConfirm')}
          </Button>
        </div>
      </div>
    </div>
  )
}

async function copyToClipboard(text: string) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // fall through to the legacy path
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  } catch {
    return false
  }
}

export function ReceiptSheet({
  receipt,
  onClose,
}: {
  receipt: ReceiptData
  onClose: () => void
}) {
  const { format, locale, t } = useI18n()
  const [copyNote, setCopyNote] = useState<'ok' | 'fail' | null>(null)
  const [printer, setPrinter] = useState<PrinterSettings>({
    paperWidth: 58,
    deviceId: null,
    deviceName: null,
    mode: 'ble',
  })
  const [printing, setPrinting] = useState(false)
  const [printNote, setPrintNote] = useState<{ kind: 'ok' | 'fail'; key: TranslationKey } | null>(
    null,
  )

  useEffect(() => {
    let cancelled = false
    loadPrinterSettings().then(
      (settings) => {
        if (!cancelled) setPrinter(settings)
      },
      () => {
        // keep defaults; the printer chooser can still be used
      },
    )
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    if (!copyNote) return
    const timer = setTimeout(() => setCopyNote(null), 2200)
    return () => clearTimeout(timer)
  }, [copyNote])

  useEffect(() => {
    if (!printNote) return
    const timer = setTimeout(() => setPrintNote(null), 2600)
    return () => clearTimeout(timer)
  }, [printNote])

  const handlePrint = async () => {
    if (printing) return
    setPrinting(true)
    setPrintNote(null)
    try {
      const bytes = buildReceiptEscPos(receipt, {
        width: printer.paperWidth,
        locale,
        format,
        t,
      })
      if (printer.mode === 'rawbt') {
        openRawbtPrint(bytes)
        setPrintNote({ kind: 'ok', key: 'kasir.printSentRawbt' })
        return
      }
      const info = await printWithSavedOrChooser(bytes, {
        deviceId: printer.deviceId,
        deviceName: printer.deviceName,
      })
      if (info.id !== printer.deviceId || info.name !== printer.deviceName) {
        try {
          await savePrinterDevice({ id: info.id, name: info.name })
          setPrinter((prev) => ({ ...prev, deviceId: info.id, deviceName: info.name }))
        } catch {
          // printing succeeded; saving the chosen printer is best-effort
        }
      }
      setPrintNote({ kind: 'ok', key: 'kasir.printSent' })
    } catch (error) {
      setPrintNote({ kind: 'fail', key: printErrorKey(error) })
    } finally {
      setPrinting(false)
    }
  }

  const text = buildReceiptText(receipt, locale, format, t)
  const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`
  const order = orderLabelText(receipt.orderLabelType, receipt.orderLabel, t)
  const footer = receipt.footer || t('kasir.receiptThanks')

  return (
    <div
      role="presentation"
      onClick={onClose}
      className="fixed inset-0 z-40 flex items-end justify-center bg-[rgba(20,13,8,.5)]"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('kasir.receiptTitle')}
        onClick={(event) => event.stopPropagation()}
        className={SHEET}
      >
        <div className="flex flex-none items-center gap-2 px-4 pt-3.5 pb-2">
          <h3 className="font-display text-[17px] font-extrabold">{t('kasir.receiptTitle')}</h3>
          <span className="flex-1" />
          <IconButton icon="x" label={t('common.close')} size="sm" onClick={onClose} />
        </div>

        <div className={`${SHEET_BODY} pb-3`}>
          <div className="flex items-center gap-2.5 rounded-[14px] border-[1.5px] border-ink bg-primary-soft px-3 py-2.5">
            <span className="grid size-[34px] flex-none place-items-center rounded-full border-[1.5px] border-ink bg-primary text-on-primary">
              <Icon name="check" className="size-[18px]" />
            </span>
            <div className="min-w-0">
              <p className="text-[13px] font-extrabold">{t('kasir.paySuccess')}</p>
              <p className="num text-[11px] text-muted">{receipt.code}</p>
            </div>
          </div>

          <div className="mt-3 rounded-[16px] border-[1.5px] border-ink bg-surface p-4 shadow-card">
            <div className="text-center">
              <p className="font-display text-[17px] leading-tight font-extrabold">
                {receipt.storeName}
              </p>
              {receipt.storeAddress && (
                <p className="mt-1 text-[11px] leading-snug whitespace-pre-line text-muted">
                  {receipt.storeAddress}
                </p>
              )}
              {receipt.storeWa && (
                <p className="num mt-0.5 text-[11px] text-muted">WA {receipt.storeWa}</p>
              )}
            </div>
            <div className="my-3 border-t border-dashed border-muted/50" />
            <div className="flex flex-wrap items-center justify-between gap-x-2 text-[11px] text-muted">
              <span className="num font-semibold">{receipt.code}</span>
              <span>{formatDateTime(receipt.createdAt, locale)}</span>
            </div>
            {order && (
              <p className="mt-1 text-[11px] text-muted">
                {t('kasir.orderLabel')}: <span className="font-semibold text-ink">{order}</span>
              </p>
            )}
            <div className="my-3 border-t border-dashed border-muted/50" />
            <ul className="space-y-2">
              {receipt.items.map((item, index) => (
                <li
                  key={index}
                  className="flex items-start justify-between gap-2 text-[12px]"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block leading-snug font-semibold">{item.name}</span>
                    {item.qty > 1 && (
                      <span className="num block text-[10.5px] text-muted">
                        {format.money(item.price)} × {format.count(item.qty)}
                      </span>
                    )}
                  </span>
                  <span className="num font-bold whitespace-nowrap">
                    {format.money(item.subtotal)}
                  </span>
                </li>
              ))}
            </ul>
            <div className="my-3 border-t border-dashed border-muted/50" />
            <div className="space-y-0.5 text-[12px]">
              <div className="flex justify-between text-muted">
                <span>{t('kasir.subtotal')}</span>
                <span className="num font-semibold text-ink">
                  {format.money(receipt.subtotal)}
                </span>
              </div>
              {receipt.discountAmount > 0 && (
                <div className="flex justify-between text-muted">
                  <span>{discountLabel(receipt, t)}</span>
                  <span className="num">−{format.money(receipt.discountAmount)}</span>
                </div>
              )}
              <div className="flex items-baseline justify-between pt-1 text-[15px] font-extrabold">
                <span>{t('kasir.total')}</span>
                <span className="num">{format.money(receipt.total)}</span>
              </div>
              <div className="flex justify-between pt-1 text-muted">
                <span>
                  {t('kasir.paidVia', {
                    method: paymentMethodLabel(receipt.paymentMethodName, receipt.isCash, t),
                  })}
                </span>
                <span className="num font-semibold text-ink">
                  {format.money(receipt.paid)}
                </span>
              </div>
              {receipt.isCash && receipt.change > 0 && (
                <div className="flex justify-between font-semibold text-ink">
                  <span>{t('kasir.change')}</span>
                  <span className="num">{format.money(receipt.change)}</span>
                </div>
              )}
            </div>
            {footer && (
              <>
                <div className="my-3 border-t border-dashed border-muted/50" />
                <p className="text-center text-[11px] leading-snug text-muted">{footer}</p>
              </>
            )}
          </div>

          {copyNote && (
            <p
              role="status"
              className={`mt-2 text-center text-[11.5px] font-semibold ${
                copyNote === 'ok' ? 'text-primary' : 'text-danger'
              }`}
            >
              {copyNote === 'ok' ? t('kasir.receiptCopied') : t('kasir.copyFailed')}
            </p>
          )}
        </div>

        <div className={`${SHEET_FOOTER} space-y-2`}>
          {printNote && (
            <p
              role="status"
              className={`text-center text-[11.5px] font-semibold ${
                printNote.kind === 'ok' ? 'text-primary' : 'text-danger'
              }`}
            >
              {t(printNote.key)}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <a href={waUrl} target="_blank" rel="noopener noreferrer" className={GHOST_LINK}>
              <Icon name="share" className="size-[17px]" />
              {t('kasir.shareWa')}
            </a>
            <Button
              variant="ghost"
              icon="copy"
              onClick={async () => setCopyNote((await copyToClipboard(text)) ? 'ok' : 'fail')}
            >
              {t('kasir.copyReceipt')}
            </Button>
          </div>
          <Button
            variant="ghost"
            icon="printer"
            disabled={printing}
            onClick={() => {
              void handlePrint()
            }}
          >
            {printing ? t('kasir.printing') : t('kasir.printReceipt')}
          </Button>
          <Button icon="check" onClick={onClose}>
            {t('kasir.receiptDone')}
          </Button>
        </div>
      </div>
    </div>
  )
}
