import { useEffect, useState, type FormEvent } from 'react'
import {
  adjustStock,
  listStockAdjustments,
  type StockAdjustMode,
  type StockAdjustment,
} from '../db/stock-adjustments'
import { useI18n, type TranslationKey } from '../i18n/context'
import { formatDateTime } from '../lib/receipt'
import {
  formatQty,
  formatStockQty,
  hasPackage,
  sanitizeDecimalInput,
  toBaseQty,
  type ProductUnits,
} from '../lib/units'
import { Icon } from './Icon'
import { Button, IconButton, Segmented } from './ui'

const INPUT_CLASS =
  'h-[46px] w-full rounded-[12px] border-[1.5px] border-ink bg-surface px-3 text-[16px] font-medium text-ink placeholder:font-normal placeholder:text-muted/70'

const MODE_LABEL_KEY: Record<StockAdjustMode, TranslationKey> = {
  tambah: 'produk.adjustTambah',
  kurang: 'produk.adjustKurang',
  set: 'produk.adjustSet',
}

const MODE_INPUT_KEY: Record<StockAdjustMode, TranslationKey> = {
  tambah: 'produk.adjustQtyTambah',
  kurang: 'produk.adjustQtyKurang',
  set: 'produk.adjustQtySet',
}

const MODES: StockAdjustMode[] = ['tambah', 'kurang', 'set']

export type StockAdjustProduct = {
  id: number
  name: string
  stock: number
  units: ProductUnits
}

function digitsOnly(raw: string, max: number) {
  return raw.replace(/\D/g, '').slice(0, max)
}

export function StockAdjustSheet({
  product,
  onClose,
  onAdjusted,
}: {
  product: StockAdjustProduct
  onClose: () => void
  onAdjusted: (productId: number, stock: number) => void
}) {
  const { format, locale, t } = useI18n()
  const units = product.units
  const packageMode = hasPackage(units)
  const [current, setCurrent] = useState(product.stock)
  const [mode, setMode] = useState<StockAdjustMode>(product.stock < 0 ? 'set' : 'tambah')
  const [inputUnit, setInputUnit] = useState<'base' | 'package'>('base')
  const [qtyInput, setQtyInput] = useState('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lastSaved, setLastSaved] = useState<{ before: number; after: number } | null>(null)
  const [history, setHistory] = useState<StockAdjustment[] | null>(null)
  const [historyReload, setHistoryReload] = useState(0)

  useEffect(() => {
    let cancelled = false
    listStockAdjustments(product.id).then(
      (rows) => {
        if (!cancelled) setHistory(rows)
      },
      () => {
        if (!cancelled) setHistory([])
      },
    )
    return () => {
      cancelled = true
    }
  }, [product.id, historyReload])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [saving, onClose])

  const multiplier = inputUnit === 'package' && units.packageFactor ? units.packageFactor : 1
  const negative = current < 0
  const parsedQty = qtyInput === '' ? null : toBaseQty(qtyInput, multiplier)
  const fractional = qtyInput !== '' && parsedQty === null
  const qtyBase = parsedQty ?? 0
  let after: number | null = null
  let problem: 'not_enough' | 'same' | null = null
  if (qtyInput !== '' && !fractional) {
    if (mode === 'tambah') {
      if (qtyBase >= 1) after = current + qtyBase
    } else if (mode === 'kurang') {
      if (qtyBase >= 1) {
        if (qtyBase > current) problem = 'not_enough'
        else after = current - qtyBase
      }
    } else if (qtyBase === current) {
      problem = 'same'
    } else {
      after = qtyBase
    }
  }
  const valid = after !== null && problem === null && !fractional

  const changeMode = (next: StockAdjustMode) => {
    setMode(next)
    setQtyInput('')
    setError(null)
    setLastSaved(null)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!valid || saving) return
    setSaving(true)
    setError(null)
    try {
      const result = await adjustStock({
        productId: product.id,
        mode,
        qty: qtyBase,
        note,
      })
      setSaving(false)
      if (!result.ok) {
        if (result.code === 'insufficient') {
          setError(
            t('produk.adjustNotEnough', {
              count: formatStockQty(result.current ?? current, units, format.locale),
            }),
          )
        } else if (result.code === 'no_change') {
          setError(t('produk.adjustSame'))
        } else if (result.code === 'invalid_qty') {
          setError(t('produk.adjustQtyInvalid'))
        } else if (result.code === 'conflict') {
          if (typeof result.current === 'number') setCurrent(result.current)
          setError(t('produk.adjustConflict'))
        } else {
          setError(t('produk.adjustError'))
        }
        return
      }
      setCurrent(result.after)
      setLastSaved({ before: result.before, after: result.after })
      setQtyInput('')
      setNote('')
      onAdjusted(product.id, result.after)
      setHistoryReload((value) => value + 1)
    } catch {
      setSaving(false)
      setError(t('produk.adjustError'))
    }
  }

  const modeOptions = MODES.map((value) => ({ value, label: t(MODE_LABEL_KEY[value]) }))

  return (
    <div
      role="presentation"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-[rgba(20,13,8,.5)]"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('produk.adjustStock')}
        onClick={(event) => event.stopPropagation()}
        className="sheet-enter relative flex max-h-[92dvh] w-full max-w-[430px] flex-col overflow-hidden rounded-t-[22px] border-[1.5px] border-b-0 border-ink bg-bg"
      >
        <div className="flex flex-none items-center gap-2 px-4 pt-3.5 pb-2">
          <h3 className="font-display text-[17px] font-extrabold">{t('produk.adjustStock')}</h3>
          <span className="flex-1" />
          <IconButton
            icon="x"
            label={t('common.close')}
            size="sm"
            disabled={saving}
            onClick={onClose}
          />
        </div>

        <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto px-4 pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <div className="flex items-center gap-2.5 rounded-[14px] border-[1.5px] border-ink bg-surface px-3 py-2.5 shadow-ghost">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-bold text-ink">
                  {product.name}
                </span>
                <span className="block text-[10.5px] text-muted">{t('produk.stockCurrent')}</span>
              </span>
              <span className="num flex-none text-right font-display text-[22px] leading-none font-extrabold text-ink">
                {formatStockQty(current, units, format.locale)}
              </span>
            </div>

            {negative ? (
              <p
                role="alert"
                className="rounded-[12px] border-[1.5px] border-ink bg-primary-soft px-3 py-2 text-xs font-semibold text-danger"
              >
                {t('produk.adjustNegativeInfo', {
                  count: formatStockQty(current, units, format.locale),
                })}
              </p>
            ) : (
              <div>
                <span className="mb-1.5 block text-[11.5px] font-bold text-ink">
                  {t('produk.adjustMode')}
                </span>
                <Segmented
                  value={mode}
                  onChange={changeMode}
                  ariaLabel={t('produk.adjustMode')}
                  options={modeOptions}
                />
              </div>
            )}

            <div>
              <div className="flex items-center gap-2">
                <label
                  htmlFor="adjust-qty"
                  className="block text-[11.5px] font-bold text-ink"
                >
                  {t(MODE_INPUT_KEY[mode])}
                </label>
                <span className="flex-1" />
                {packageMode && (
                  <div className="w-[150px]">
                    <Segmented
                      value={inputUnit}
                      onChange={(value) => {
                        setInputUnit(value)
                        setQtyInput('')
                        setError(null)
                        setLastSaved(null)
                      }}
                      ariaLabel={t('produk.stockUnit')}
                      options={[
                        { value: 'base', label: units.unit },
                        { value: 'package', label: units.packageName ?? '' },
                      ]}
                    />
                  </div>
                )}
              </div>
              <input
                id="adjust-qty"
                inputMode={inputUnit === 'package' && packageMode ? 'decimal' : 'numeric'}
                value={qtyInput}
                onChange={(event) => {
                  setQtyInput(
                    inputUnit === 'package' && packageMode
                      ? sanitizeDecimalInput(event.target.value, 7, 4)
                      : digitsOnly(event.target.value, 7),
                  )
                  setError(null)
                  setLastSaved(null)
                }}
                className={`${INPUT_CLASS} mt-1.5`}
                placeholder="0"
                autoComplete="off"
              />
              {inputUnit === 'package' && qtyInput !== '' && parsedQty !== null && parsedQty > 0 && (
                <p className="mt-1 text-[11px] text-muted">
                  {t('produk.unitConverted', {
                    qty: formatQty(parsedQty, format.locale, 0),
                    unit: units.unit,
                  })}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="adjust-note"
                className="mb-1.5 block text-[11.5px] font-bold text-ink"
              >
                {t('produk.adjustNote')}
              </label>
              <input
                id="adjust-note"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                className={INPUT_CLASS}
                placeholder={t('produk.adjustNotePh')}
                autoComplete="off"
                maxLength={80}
              />
            </div>

            {problem === 'not_enough' ? (
              <p
                role="alert"
                className="rounded-[12px] border-[1.5px] border-ink bg-primary-soft px-3 py-2 text-xs font-semibold text-danger"
              >
                {t('produk.adjustNotEnough', {
                  count: formatStockQty(current, units, format.locale),
                })}
              </p>
            ) : problem === 'same' ? (
              <p
                role="alert"
                className="rounded-[12px] border-[1.5px] border-ink bg-primary-soft px-3 py-2 text-xs font-semibold text-danger"
              >
                {t('produk.adjustSame')}
              </p>
            ) : fractional ? (
              <p
                role="alert"
                className="rounded-[12px] border-[1.5px] border-ink bg-primary-soft px-3 py-2 text-xs font-semibold text-danger"
              >
                {t('produk.qtyFraction', {
                  unit: units.packageName ?? units.unit,
                  base: units.unit,
                })}
              </p>
            ) : after !== null ? (
              <p className="num rounded-[12px] border-[1.5px] border-ink bg-primary-soft px-3 py-2 text-center text-[13px] font-extrabold text-ink">
                {t('produk.adjustPreview', {
                  before: formatStockQty(current, units, format.locale),
                  after: formatStockQty(after, units, format.locale),
                })}
              </p>
            ) : (
              <p className="text-[11px] leading-snug text-muted">{t('produk.adjustQtyHint')}</p>
            )}

            {error && (
              <p
                role="alert"
                className="rounded-[12px] border-[1.5px] border-ink bg-primary-soft px-3 py-2 text-xs font-semibold text-danger"
              >
                {error}
              </p>
            )}

            {lastSaved && !error && (
              <p
                role="status"
                className="flex items-center gap-1.5 rounded-[12px] border-[1.5px] border-ink bg-icon-bg px-3 py-2 text-xs font-semibold text-ink"
              >
                <Icon name="check" className="size-4 flex-none text-primary" />
                {t('produk.adjustSaved', {
                  before: formatStockQty(lastSaved.before, units, format.locale),
                  after: formatStockQty(lastSaved.after, units, format.locale),
                })}
              </p>
            )}

            <div className="pt-1">
              <span className="text-[11.5px] font-bold text-ink">{t('produk.adjustHistory')}</span>
              {history === null ? null : history.length === 0 ? (
                <p className="mt-1.5 rounded-[12px] border-[1.5px] border-dashed border-line-soft bg-surface-2 px-3 py-2.5 text-[11.5px] text-muted">
                  {t('produk.adjustHistoryEmpty')}
                </p>
              ) : (
                <ul className="mt-1.5 space-y-1.5">
                  {history.map((row) => {
                    const amount = formatStockQty(row.qty, units, format.locale)
                    const signed =
                      row.mode === 'tambah'
                        ? `+${amount}`
                        : row.mode === 'kurang'
                          ? `−${amount}`
                          : `= ${amount}`
                    return (
                      <li
                        key={row.id}
                        className="rounded-[12px] border-[1.5px] border-ink bg-surface px-2.5 py-2"
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-[12px] font-bold text-ink">
                            {t(MODE_LABEL_KEY[row.mode])}
                          </span>
                          <span className="num text-[12.5px] font-extrabold text-ink">
                            {signed}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-baseline justify-between gap-2 text-[10.5px] text-muted">
                          <span className="num">
                            {t('produk.adjustPreview', {
                              before: formatStockQty(row.before_stock, units, format.locale),
                              after: formatStockQty(row.after_stock, units, format.locale),
                            })}
                          </span>
                          <span className="flex-none">
                            {formatDateTime(row.created_at, locale)}
                          </span>
                        </div>
                        {row.note && <p className="mt-1 text-[11px] text-ink">{row.note}</p>}
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          </div>

          <div className="flex flex-none items-center gap-2.5 border-t-[1.5px] border-ink bg-bg px-4 pt-3 pb-[max(14px,env(safe-area-inset-bottom))]">
            <Button type="submit" disabled={!valid || saving}>
              {saving ? t('produk.adjustSaving') : t('produk.adjustSave')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
