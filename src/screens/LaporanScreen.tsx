import { useEffect, useState } from 'react'
import { Icon } from '../components/Icon'
import { Button, Card, Chip, EmptyState, IconButton, PageHeader } from '../components/ui'
import {
  loadDailyReport,
  loadTransactionDetail,
  voidSale,
  type DailyReport,
  type TransactionDetail,
  type TransactionSummary,
} from '../db/sales'
import { loadPrinterSettings, type StoreProfile } from '../db/settings'
import { useI18n, type TranslationKey } from '../i18n/context'
import {
  discountLabel,
  formatDateTime,
  orderLabelText,
  paymentMethodLabel,
  type ReceiptData,
} from '../lib/receipt'
import { printReceipt, printerErrorKey } from '../lib/receipt-print'

const SHEET =
  'sheet-enter flex max-h-[92dvh] w-full max-w-[430px] flex-col overflow-hidden rounded-t-[22px] border-[1.5px] border-b-0 border-ink bg-bg'
const SHEET_BODY =
  'min-h-0 flex-1 overflow-y-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
const SHEET_FOOTER =
  'flex-none border-t-[1.5px] border-ink bg-bg px-4 pt-3 pb-[max(14px,env(safe-area-inset-bottom))]'

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function shiftDay(day: Date, delta: number) {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + delta)
}

function formatTime(iso: string, locale: string) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(date)
}

function dayRange(day: Date) {
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate())
  const end = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)
  return { start, end, key: `${start.getTime()}..${end.getTime()}` }
}

const EMPTY_REPORT: DailyReport = {
  summary: { trx: 0, revenue: 0, profit: 0, itemsSold: 0 },
  payments: [],
  topProducts: [],
  history: [],
}

function HistoryRow({ row, onOpen }: { row: TransactionSummary; onOpen: () => void }) {
  const { format, locale, t } = useI18n()
  const isVoid = row.status === 'void'
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center gap-2.5 rounded-[14px] border-[1.5px] border-ink bg-surface px-3 py-2.5 text-left shadow-ghost transition-transform active:translate-x-px active:translate-y-px active:shadow-none"
    >
      <span className="grid size-9 flex-none place-items-center rounded-[11px] border-[1.5px] border-ink bg-icon-bg text-ink">
        <Icon name="receipt" className="size-[17px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="num text-[11.5px] font-bold">{row.code}</span>
          {isVoid && (
            <span className="rounded-full border border-danger/40 bg-primary-soft px-1.5 py-px text-[9.5px] font-bold text-danger">
              {t('laporan.voidBadge')}
            </span>
          )}
        </span>
        <span className="mt-0.5 block truncate text-[11px] text-muted">
          {formatTime(row.createdAt, locale)} ·{' '}
          {paymentMethodLabel(row.paymentMethodName, row.isCash, t)} ·{' '}
          {t('laporan.itemCount', { count: format.count(row.itemCount) })}
        </span>
      </span>
      <span
        className={`num text-[13px] font-bold whitespace-nowrap ${
          isVoid ? 'text-muted line-through' : ''
        }`}
      >
        {format.money(row.total)}
      </span>
      <Icon name="chev" className="size-4 flex-none text-muted" />
    </button>
  )
}

function receiptFromDetail(detail: TransactionDetail, profile: StoreProfile): ReceiptData {
  return {
    code: detail.code,
    createdAt: detail.createdAt,
    storeName: profile.name.trim() || 'Tukuin',
    storeAddress: profile.address,
    storeWa: profile.wa,
    footer: profile.receiptFooter,
    items: detail.items.map((item) => ({
      name: item.name,
      qty: item.qty,
      price: item.price,
      subtotal: item.subtotal,
    })),
    subtotal: detail.subtotal,
    discountType: detail.discountType,
    discountValue: detail.discountValue,
    discountAmount: detail.discountAmount,
    total: detail.total,
    paymentMethodName: detail.paymentMethodName,
    isCash: detail.isCash === 1,
    paid: detail.paid,
    change: detail.change,
    orderLabelType: detail.orderLabelType,
    orderLabel: detail.orderLabel,
  }
}

function TransactionSheet({
  saleId,
  profile,
  onClose,
  onVoided,
}: {
  saleId: number
  profile: StoreProfile
  onClose: () => void
  onVoided: (alreadyVoid: boolean) => void
}) {
  const { format, locale, t } = useI18n()
  const [detail, setDetail] = useState<TransactionDetail | null>(null)
  const [missing, setMissing] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [voiding, setVoiding] = useState(false)
  const [reprinting, setReprinting] = useState(false)
  const [printNote, setPrintNote] = useState<{
    kind: 'ok' | 'fail'
    key: TranslationKey
  } | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    loadTransactionDetail(saleId).then(
      (data) => {
        if (cancelled) return
        if (data) setDetail(data)
        else setMissing(true)
      },
      () => {
        if (!cancelled) setMissing(true)
      },
    )
    return () => {
      cancelled = true
    }
  }, [saleId])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !voiding) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, voiding])

  useEffect(() => {
    if (!printNote) return
    const timer = setTimeout(() => setPrintNote(null), 2600)
    return () => clearTimeout(timer)
  }, [printNote])

  const confirmVoid = async () => {
    if (!detail || voiding) return
    setVoiding(true)
    setError(null)
    try {
      const result = await voidSale(detail.id)
      const alreadyVoid = !result.ok && result.code === 'already_void'
      if (result.ok || alreadyVoid) {
        const refreshed = await loadTransactionDetail(detail.id)
        if (refreshed) setDetail(refreshed)
        setConfirming(false)
        onVoided(alreadyVoid)
      } else {
        setError(t('laporan.voidError'))
      }
    } catch {
      setError(t('laporan.voidError'))
    }
    setVoiding(false)
  }

  const handleReprint = async () => {
    if (!detail || detail.status === 'void' || reprinting) return
    setReprinting(true)
    setPrintNote(null)
    try {
      const printer = await loadPrinterSettings()
      const result = await printReceipt(receiptFromDetail(detail, profile), {
        printer,
        locale,
        format,
        t,
      })
      setPrintNote({ kind: 'ok', key: result.noteKey })
    } catch (printError) {
      setPrintNote({ kind: 'fail', key: printerErrorKey(printError) })
    } finally {
      setReprinting(false)
    }
  }

  const isVoid = detail?.status === 'void'
  const order = detail
    ? orderLabelText(detail.orderLabelType, detail.orderLabel, t)
    : null
  const money = format.money

  return (
    <div
      role="presentation"
      onClick={() => {
        if (!voiding) onClose()
      }}
      className="fixed inset-0 z-40 flex items-end justify-center bg-[rgba(20,13,8,.5)]"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={detail?.code ?? t('laporan.detailTitle')}
        onClick={(event) => event.stopPropagation()}
        className={SHEET}
      >
        <div className="flex flex-none items-center gap-2 px-4 pt-3.5 pb-2">
          <h3 className="num font-display text-[16px] font-extrabold">
            {detail?.code ?? t('laporan.detailTitle')}
          </h3>
          <span className="flex-1" />
          <IconButton
            icon="x"
            label={t('common.close')}
            size="sm"
            onClick={onClose}
            disabled={voiding}
          />
        </div>

        <div className={`${SHEET_BODY} pb-4`}>
          {missing ? (
            <p className="py-6 text-center text-[12px] text-muted">
              {t('laporan.detailMissing')}
            </p>
          ) : !detail ? (
            <div className="h-28" />
          ) : (
            <>
              {isVoid ? (
                <div className="flex items-center gap-2.5 rounded-[14px] border-[1.5px] border-ink bg-primary-soft px-3 py-2.5">
                  <span className="grid size-[30px] flex-none place-items-center rounded-full border-[1.5px] border-ink bg-surface text-danger">
                    <Icon name="x" className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-extrabold text-danger">
                      {t('laporan.voidBadge')}
                    </p>
                    {detail.voidedAt && (
                      <p className="text-[10.5px] text-muted">
                        {t('laporan.voidedAt', {
                          time: formatDateTime(detail.voidedAt, locale),
                        })}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2.5 rounded-[14px] border-[1.5px] border-ink bg-primary-soft px-3 py-2.5">
                  <span className="grid size-[30px] flex-none place-items-center rounded-full border-[1.5px] border-ink bg-primary text-on-primary">
                    <Icon name="check" className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-extrabold">{t('laporan.paidBanner')}</p>
                    <p className="text-[10.5px] text-muted">
                      {formatDateTime(detail.createdAt, locale)}
                    </p>
                  </div>
                </div>
              )}

              <div className="mt-3 rounded-[16px] border-[1.5px] border-ink bg-surface p-4 shadow-card">
                <div className="flex flex-wrap items-center justify-between gap-x-2 text-[11px] text-muted">
                  <span>
                    {t('kasir.paidVia', {
                      method: paymentMethodLabel(detail.paymentMethodName, detail.isCash, t),
                    })}
                  </span>
                  <span className="num font-semibold">{detail.code}</span>
                </div>
                {order && (
                  <p className="mt-1 text-[11px] text-muted">
                    {t('kasir.orderLabel')}:{' '}
                    <span className="font-semibold text-ink">{order}</span>
                  </p>
                )}
                <div className="my-3 border-t border-dashed border-muted/50" />
                <ul className="space-y-2">
                  {detail.items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-start justify-between gap-2 text-[12px]"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block leading-snug font-semibold">{item.name}</span>
                        {item.qty > 1 && (
                          <span className="num block text-[10.5px] text-muted">
                            {money(item.price)} × {format.count(item.qty)}
                          </span>
                        )}
                      </span>
                      <span className="num font-bold whitespace-nowrap">
                        {money(item.subtotal)}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="my-3 border-t border-dashed border-muted/50" />
                <div className="space-y-0.5 text-[12px]">
                  <div className="flex justify-between text-muted">
                    <span>{t('kasir.subtotal')}</span>
                    <span className="num font-semibold text-ink">{money(detail.subtotal)}</span>
                  </div>
                  {detail.discountAmount > 0 && (
                    <div className="flex justify-between text-muted">
                      <span>{discountLabel(detail, t)}</span>
                      <span className="num">−{money(detail.discountAmount)}</span>
                    </div>
                  )}
                  <div className="flex items-baseline justify-between pt-1 text-[15px] font-extrabold">
                    <span>{t('kasir.total')}</span>
                    <span className="num">{money(detail.total)}</span>
                  </div>
                  <div className="flex justify-between pt-1 text-muted">
                    <span>
                      {t('kasir.paidVia', {
                        method: paymentMethodLabel(detail.paymentMethodName, detail.isCash, t),
                      })}
                    </span>
                    <span className="num font-semibold text-ink">{money(detail.paid)}</span>
                  </div>
                  {detail.change > 0 && (
                    <div className="flex justify-between font-semibold text-ink">
                      <span>{t('kasir.change')}</span>
                      <span className="num">{money(detail.change)}</span>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {detail && !isVoid && (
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
            {error && (
              <p
                role="alert"
                className="rounded-[12px] border-[1.5px] border-ink bg-primary-soft px-3 py-2 text-center text-[11.5px] font-semibold text-danger"
              >
                {error}
              </p>
            )}
            {confirming ? (
              <>
                <p className="text-center text-[12.5px] font-extrabold">
                  {t('laporan.voidConfirmTitle')}
                </p>
                <p className="text-center text-[10.5px] leading-snug text-muted">
                  {t('laporan.voidConfirmText')}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="ghost"
                    disabled={voiding}
                    onClick={() => {
                      setConfirming(false)
                      setError(null)
                    }}
                  >
                    {t('laporan.voidNo')}
                  </Button>
                  <Button icon="trash" disabled={voiding} onClick={confirmVoid}>
                    {voiding ? t('laporan.voiding') : t('laporan.voidYes')}
                  </Button>
                </div>
              </>
            ) : (
              <>
                <Button
                  icon="printer"
                  disabled={reprinting}
                  onClick={() => {
                    void handleReprint()
                  }}
                >
                  {reprinting ? t('kasir.printing') : t('laporan.reprintAction')}
                </Button>
                <Button
                  variant="ghost"
                  icon="trash"
                  onClick={() => {
                    setConfirming(true)
                    setError(null)
                    setPrintNote(null)
                  }}
                >
                  {t('laporan.voidAction')}
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export function LaporanScreen({ profile }: { profile: StoreProfile }) {
  const { format, locale, t } = useI18n()
  const [todayStart, setTodayStart] = useState(() => startOfDay(new Date()).getTime())
  const [day, setDay] = useState(() => startOfDay(new Date()))
  const [data, setData] = useState<{ key: string; report: DailyReport } | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 2400)
    return () => clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    const timer = setInterval(() => {
      const now = startOfDay(new Date()).getTime()
      setTodayStart((prev) => (prev === now ? prev : now))
    }, 60_000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    let cancelled = false
    const range = dayRange(day)
    const key = `${range.key}|${reloadKey}`
    loadDailyReport(range.start.toISOString(), range.end.toISOString()).then(
      (report) => {
        if (!cancelled) setData({ key, report })
      },
      () => {
        if (!cancelled) setData({ key, report: EMPTY_REPORT })
      },
    )
    return () => {
      cancelled = true
    }
  }, [day, reloadKey])

  const moveDay = (delta: number) => {
    const now = startOfDay(new Date()).getTime()
    if (now !== todayStart) setTodayStart(now)
    setDay((current) => shiftDay(current, delta))
  }
  const goToday = () => {
    const now = startOfDay(new Date())
    setTodayStart(now.getTime())
    setDay(now)
  }

  const range = dayRange(day)
  const report = data?.key === `${range.key}|${reloadKey}` ? data.report : null
  const isToday = todayStart === day.getTime()
  const dateLabel = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(day)
  const shortDayLabel = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(day)

  const summary = report?.summary ?? { trx: 0, revenue: 0, profit: 0, itemsSold: 0 }
  const stats = [
    { label: t('laporan.grossProfit'), value: format.money(summary.profit) },
    { label: t('laporan.trx'), value: format.count(summary.trx) },
    { label: t('laporan.itemsSold'), value: format.count(summary.itemsSold) },
    {
      label: t('laporan.avgTrx'),
      value: format.money(summary.trx > 0 ? Math.round(summary.revenue / summary.trx) : 0),
    },
  ]

  return (
    <section className="absolute inset-0 flex flex-col">
      <div className="flex-1 overflow-y-auto px-4 pb-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <PageHeader
          title={t('laporan.title')}
          subtitle={dateLabel}
          action={
            <div className="flex items-center gap-1.5">
              <IconButton
                icon="chev"
                label={t('laporan.prevDay')}
                className="rotate-180"
                onClick={() => moveDay(-1)}
              />
              <IconButton
                icon="chev"
                label={t('laporan.nextDay')}
                className="disabled:opacity-40"
                disabled={isToday}
                onClick={() => moveDay(1)}
              />
            </div>
          }
        />

        {!isToday && (
          <div className="mb-2.5 flex">
            <Chip active onClick={goToday}>
              {t('laporan.backToday')}
            </Chip>
          </div>
        )}

        <div className="relative overflow-hidden rounded-[16px] border-[1.5px] border-ink bg-primary p-4 text-on-primary shadow-card">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold tracking-[.06em] text-on-primary/80 uppercase">
              {isToday ? t('laporan.omzetToday') : t('laporan.omzet')}
            </span>
            <span className="rounded-full bg-ink px-2.5 py-1 text-[10px] font-bold text-on-primary">
              {isToday ? t('laporan.today') : shortDayLabel}
            </span>
          </div>
          <div className="num mt-1.5 font-display text-3xl leading-tight font-extrabold">
            {report ? (
              format.money(summary.revenue)
            ) : (
              <span
                aria-hidden="true"
                className="mt-1 block h-9 w-40 animate-pulse rounded-lg bg-on-primary/25"
              />
            )}
          </div>
          <div className="mt-1 text-[11px] text-on-primary/80" role={report ? undefined : 'status'}>
            {!report
              ? t('laporan.loading')
              : summary.trx > 0
                ? t('laporan.trxCount', { count: format.count(summary.trx) })
                : isToday
                  ? t('laporan.emptyToday')
                  : t('laporan.emptyDay')}
          </div>
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-2.5">
          {stats.map((stat) => (
            <Card key={stat.label} className="px-3 py-2.5">
              <div className="text-[10.5px] font-semibold text-muted">{stat.label}</div>
              <div className="num mt-0.5 font-display text-[17px] font-extrabold">
                {report ? (
                  stat.value
                ) : (
                  <span
                    aria-hidden="true"
                    className="mt-1 block h-5 w-20 animate-pulse rounded bg-line-soft"
                  />
                )}
              </div>
            </Card>
          ))}
        </div>

        {report && report.payments.length > 0 && (
          <Card className="mt-2.5 px-3.5 py-3">
            <div className="text-[10.5px] font-bold tracking-[.08em] text-muted uppercase">
              {t('laporan.paymentsTitle')}
            </div>
            <ul className="mt-1">
              {report.payments.map((row) => (
                <li
                  key={row.name}
                  className="flex items-center justify-between gap-2 border-t border-dashed border-line-soft py-2 first:border-t-0 first:pt-1.5 last:pb-0"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[12.5px] font-semibold">
                      {paymentMethodLabel(row.name, row.isCash, t)}
                    </div>
                    <div className="text-[10.5px] text-muted">
                      {t('laporan.trxCount', { count: format.count(row.trx) })}
                    </div>
                  </div>
                  <span className="num text-[13px] font-bold">
                    {format.money(row.total)}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        )}

        {report && report.topProducts.length > 0 && (
          <Card className="mt-2.5 px-3.5 py-3">
            <div className="text-[10.5px] font-bold tracking-[.08em] text-muted uppercase">
              {t('laporan.topTitle')}
            </div>
            <ul className="mt-1">
              {report.topProducts.map((row, index) => (
                <li
                  key={row.name}
                  className="flex items-center gap-2.5 border-t border-dashed border-line-soft py-2 first:border-t-0 first:pt-1.5 last:pb-0"
                >
                  <span className="num grid size-6 flex-none place-items-center rounded-[8px] border-[1.5px] border-ink bg-icon-bg text-[11px] font-bold">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12.5px] font-semibold">{row.name}</div>
                    <div className="text-[10.5px] text-muted">
                      {t('laporan.soldCount', { count: format.count(row.qty) })}
                    </div>
                  </div>
                  <span className="num text-[12.5px] font-bold">
                    {format.money(row.revenue)}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        )}

        <h2 className="mt-4 mb-2 font-display text-[15px] font-extrabold">
          {t('laporan.historyTitle')}
        </h2>
        {report && report.history.length === 0 ? (
          <EmptyState
            icon="receipt"
            title={t('laporan.emptyTitle')}
            text={t('laporan.emptyHint')}
          />
        ) : (
          <div className="space-y-2">
            {(report?.history ?? []).map((row) => (
              <HistoryRow key={row.id} row={row} onOpen={() => setSelectedId(row.id)} />
            ))}
          </div>
        )}
      </div>

      {selectedId !== null && (
        <TransactionSheet
          saleId={selectedId}
          profile={profile}
          onClose={() => setSelectedId(null)}
          onVoided={(alreadyVoid) => {
            setReloadKey((key) => key + 1)
            setToast(t(alreadyVoid ? 'laporan.alreadyVoid' : 'laporan.voided'))
          }}
        />
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="toast-enter pointer-events-none absolute bottom-[86px] left-1/2 z-30 max-w-[86%] -translate-x-1/2 rounded-full bg-ink px-3.5 py-2.5 text-center text-[11.5px] leading-snug font-semibold text-bg"
        >
          {toast}
        </div>
      )}
    </section>
  )
}
