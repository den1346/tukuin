import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { BarcodeScanner } from '../components/BarcodeScanner'
import { Icon } from '../components/Icon'
import { Button, EmptyState, IconButton, PageHeader, Segmented } from '../components/ui'
import {
  deleteProduct,
  listAdminProducts,
  listComboItems,
  saveProduct,
  type AdminProduct,
} from '../db/products'
import { useI18n, type TranslationKey } from '../i18n/context'
import { formatMoney } from '../lib/format'
import {
  PRODUCT_TYPES,
  TYPE_LABEL_KEY,
  TYPE_TINT,
  initialOf,
  type ProductType,
} from '../lib/product'

const INPUT_CLASS =
  'h-[46px] w-full rounded-[12px] border-[1.5px] border-ink bg-surface px-3 text-[16px] font-medium text-ink placeholder:font-normal placeholder:text-muted/70'

const TYPE_HINT_KEY: Record<ProductType, TranslationKey> = {
  standar: 'produk.typeHintStandar',
  jasa: 'produk.typeHintJasa',
  digital: 'produk.typeHintDigital',
  combo: 'produk.typeHintCombo',
}

type FieldKey = 'name' | 'price' | 'stock' | 'combo' | 'barcode' | 'type' | 'form'
type FormErrors = Partial<Record<FieldKey, string>>
type ComponentRow = { component_id: number; portion: number }

function digitsOnly(raw: string, max: number) {
  return raw.replace(/\D/g, '').slice(0, max)
}

function groupDigits(raw: string, locale: string) {
  if (!raw) return ''
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(Number(raw))
}

function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id?: string
  label: string
  hint?: string
  error?: string
  children: ReactNode
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[11.5px] font-bold text-ink">
        {label}
      </label>
      {children}
      {error ? (
        <p className="mt-1 text-[11px] font-semibold text-danger">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-[11px] leading-snug text-muted">{hint}</p>
      ) : null}
    </div>
  )
}

function ProductRow({
  product,
  locale,
  onOpen,
}: {
  product: AdminProduct
  locale: string
  onOpen: () => void
}) {
  const { t } = useI18n()

  let badge: ReactNode
  if (product.type === 'standar') {
    if (product.stock === null) {
      badge = <span className="text-[10.5px] text-muted">{t('kasir.stockUnlimited')}</span>
    } else if (product.stock <= 0) {
      badge = <span className="text-[10.5px] font-bold text-danger">{t('kasir.stockOut')}</span>
    } else {
      badge = (
        <span
          className={`text-[10.5px] ${product.stock <= 5 ? 'font-bold text-danger' : 'text-muted'}`}
        >
          {t('kasir.stock', { count: product.stock })}
        </span>
      )
    }
  } else if (product.type === 'combo') {
    badge = (
      <span className="text-[10.5px] text-muted">
        {t('produk.comboCount', { count: product.combo_count })}
      </span>
    )
  } else {
    badge = (
      <span className="text-[10.5px] text-muted">{t(TYPE_LABEL_KEY[product.type])}</span>
    )
  }

  const meta = [
    product.category_name,
    `${t('produk.costShort')} ${formatMoney(product.cost, locale)}`,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center gap-2.5 rounded-[16px] border-[1.5px] border-ink bg-surface px-2.5 py-2.5 text-left shadow-card transition-[transform,box-shadow] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
    >
      <span
        className={`grid size-[42px] flex-none place-items-center rounded-[12px] border-[1.5px] border-ink font-display text-lg font-extrabold ${TYPE_TINT[product.type]}`}
      >
        {initialOf(product.name)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] leading-snug font-bold">{product.name}</span>
        <span className="block truncate text-[10.5px] text-muted">{meta}</span>
        {product.used_combos && (
          <span className="mt-1 inline-flex rounded-full border border-ink/25 bg-surface-2 px-1.5 py-px text-[9.5px] font-bold text-muted">
            {t('produk.componentTag')}
          </span>
        )}
      </span>
      <span className="flex-none text-right">
        <span className="num block font-display text-[13px] font-extrabold">
          {formatMoney(product.price, locale)}
        </span>
        {badge}
      </span>
    </button>
  )
}

function ProductForm({
  product,
  products,
  onClose,
  onSaved,
  onDeleted,
}: {
  product: AdminProduct | null
  products: AdminProduct[]
  onClose: () => void
  onSaved: () => void
  onDeleted: () => void
}) {
  const { locale, t } = useI18n()
  const [name, setName] = useState(product?.name ?? '')
  const [type, setType] = useState<ProductType>(product?.type ?? 'standar')
  const [categoryName, setCategoryName] = useState(product?.category_name ?? '')
  const [price, setPrice] = useState(product ? String(product.price) : '')
  const [cost, setCost] = useState(product && product.cost > 0 ? String(product.cost) : '')
  const [stockMode, setStockMode] = useState<'limited' | 'unlimited'>(
    product && product.stock === null ? 'unlimited' : 'limited',
  )
  const [stock, setStock] = useState(product && product.stock !== null ? String(product.stock) : '')
  const [barcode, setBarcode] = useState(product?.barcode ?? '')
  const [components, setComponents] = useState<ComponentRow[]>([])
  const [comboLoading, setComboLoading] = useState(product?.type === 'combo')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [errors, setErrors] = useState<FormErrors>({})
  const [saving, setSaving] = useState(false)
  const [scanOpen, setScanOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const pickerRef = useRef<HTMLDivElement>(null)

  const isComponent = Boolean(product?.used_combos)

  useEffect(() => {
    if (!pickerOpen) return
    pickerRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [pickerOpen])

  useEffect(() => {
    if (!product || product.type !== 'combo') return
    let cancelled = false
    listComboItems(product.id).then(
      (rows) => {
        if (cancelled) return
        setComponents(
          rows.map((row) => ({ component_id: row.component_id, portion: row.portion })),
        )
        setComboLoading(false)
      },
      () => {
        if (!cancelled) setComboLoading(false)
      },
    )
    return () => {
      cancelled = true
    }
  }, [product])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || scanOpen) return
      if (confirmOpen) setConfirmOpen(false)
      else onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [scanOpen, confirmOpen, onClose])

  const productById = useMemo(() => new Map(products.map((item) => [item.id, item])), [products])

  const categoryNames = useMemo(() => {
    const names = new Set<string>()
    for (const item of products) {
      if (item.category_name) names.add(item.category_name)
    }
    return [...names].sort((a, b) => a.localeCompare(b))
  }, [products])

  const hasStandar = products.some((item) => item.type === 'standar' && item.id !== product?.id)

  const candidates = useMemo(
    () =>
      products.filter(
        (item) =>
          item.type === 'standar' &&
          item.id !== product?.id &&
          !components.some((row) => row.component_id === item.id),
      ),
    [products, components, product?.id],
  )

  const clearError = (key: FieldKey) =>
    setErrors((prev) => {
      if (!prev[key]) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })

  const changeType = (next: ProductType) => {
    setType(next)
    setPickerOpen(false)
    clearError('type')
    clearError('combo')
  }

  const addComponent = (id: number) => {
    setComponents((prev) =>
      prev.some((row) => row.component_id === id) ? prev : [...prev, { component_id: id, portion: 1 }],
    )
    clearError('combo')
  }

  const removeComponent = (id: number) => {
    setComponents((prev) => prev.filter((row) => row.component_id !== id))
  }

  const changePortion = (id: number, delta: number) => {
    setComponents((prev) =>
      prev.map((row) =>
        row.component_id === id
          ? { ...row, portion: Math.min(99, Math.max(1, row.portion + delta)) }
          : row,
      ),
    )
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving) return
    const next: FormErrors = {}
    const trimmedName = name.trim()
    if (!trimmedName) next.name = t('produk.nameRequired')
    if (price.trim() === '') next.price = t('produk.priceRequired')
    if (type === 'standar' && stockMode === 'limited' && stock.trim() === '') {
      next.stock = t('produk.stockRequired')
    }
    if (type === 'combo' && components.length === 0) next.combo = t('produk.comboRequired')
    setErrors(next)
    if (Object.keys(next).length > 0) return

    setSaving(true)
    try {
      const result = await saveProduct({
        id: product?.id ?? null,
        name: trimmedName,
        type,
        categoryName: categoryName.trim(),
        price: Number(price || 0),
        cost: Number(cost || 0),
        stock: type === 'standar' ? (stockMode === 'unlimited' ? null : Number(stock || 0)) : null,
        barcode: barcode.trim() || null,
        components: type === 'combo' ? components : [],
      })
      if (result.ok) {
        onSaved()
        return
      }
      setSaving(false)
      if (result.code === 'barcode_taken') {
        setErrors({
          barcode: result.detail
            ? t('produk.barcodeTaken', { name: result.detail })
            : t('produk.barcodeTakenUnknown'),
        })
      } else if (result.code === 'component_type') {
        setErrors({ type: t('produk.componentTypeBlocked', { names: result.detail }) })
      } else {
        setErrors({ form: t('produk.saveError') })
      }
    } catch {
      setSaving(false)
      setErrors({ form: t('produk.saveError') })
    }
  }

  const requestDelete = () => {
    setDeleteError(null)
    setConfirmOpen(true)
  }

  const handleDelete = async () => {
    if (!product || deleting) return
    setDeleting(true)
    setDeleteError(null)
    try {
      const result = await deleteProduct(product.id)
      if (result.ok) {
        onDeleted()
        return
      }
      setDeleting(false)
      setDeleteError(t('produk.deleteBlocked', { names: result.detail }))
    } catch {
      setDeleting(false)
      setDeleteError(t('produk.deleteError'))
    }
  }

  const typeOptions = PRODUCT_TYPES.map((value) => ({ value, label: t(TYPE_LABEL_KEY[value]) }))

  return (
    <>
      <div
        role="presentation"
        onClick={onClose}
        className="fixed inset-0 z-40 flex items-end justify-center bg-[rgba(20,13,8,.5)]"
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={product ? t('produk.formEditTitle') : t('produk.formAddTitle')}
          onClick={(event) => event.stopPropagation()}
          className="sheet-enter relative flex max-h-[92dvh] w-full max-w-[430px] flex-col overflow-hidden rounded-t-[22px] border-[1.5px] border-b-0 border-ink bg-bg"
        >
          <div className="flex flex-none items-center gap-2 px-4 pt-3.5 pb-2">
            <h3 className="font-display text-[17px] font-extrabold">
              {product ? t('produk.formEditTitle') : t('produk.formAddTitle')}
            </h3>
            <span className="flex-1" />
            <IconButton icon="x" label={t('common.close')} size="sm" onClick={onClose} />
          </div>

          <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto px-4 pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <Field id="product-name" label={t('produk.name')} error={errors.name}>
                <input
                  id="product-name"
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value)
                    clearError('name')
                  }}
                  className={INPUT_CLASS}
                  placeholder={t('produk.namePh')}
                  autoComplete="off"
                  maxLength={60}
                />
              </Field>

              {isComponent ? (
                <Field
                  label={t('produk.type')}
                  hint={t('produk.usedInCombo', { names: product?.used_combos ?? '' })}
                >
                  <span className="inline-flex rounded-full border-[1.5px] border-ink bg-ink px-3 py-1.5 text-[11px] font-bold text-on-primary">
                    {t('produk.typeStandar')}
                  </span>
                </Field>
              ) : (
                <Field
                  label={t('produk.type')}
                  hint={t(TYPE_HINT_KEY[type])}
                  error={errors.type}
                >
                  <Segmented
                    value={type}
                    onChange={changeType}
                    ariaLabel={t('produk.type')}
                    options={typeOptions}
                  />
                </Field>
              )}

              <Field
                id="product-category"
                label={t('produk.category')}
                hint={t('produk.categoryHint')}
              >
                <input
                  id="product-category"
                  list="product-category-list"
                  value={categoryName}
                  onChange={(event) => setCategoryName(event.target.value)}
                  className={INPUT_CLASS}
                  placeholder={t('produk.categoryPh')}
                  autoComplete="off"
                  maxLength={40}
                />
                <datalist id="product-category-list">
                  {categoryNames.map((item) => (
                    <option key={item} value={item} />
                  ))}
                </datalist>
              </Field>

              <div>
                <div className="grid grid-cols-2 gap-2.5">
                  <Field id="product-price" label={t('produk.price')} error={errors.price}>
                    <div className="flex h-[46px] items-center gap-1 rounded-[12px] border-[1.5px] border-ink bg-surface px-2.5">
                      <span className="text-[12px] font-bold text-muted">Rp</span>
                      <input
                        id="product-price"
                        inputMode="numeric"
                        value={groupDigits(price, locale)}
                        onChange={(event) => {
                          setPrice(digitsOnly(event.target.value, 9))
                          clearError('price')
                        }}
                        placeholder="0"
                        className="num min-w-0 flex-1 bg-transparent text-[16px] font-semibold text-ink outline-none placeholder:font-normal placeholder:text-muted/70"
                      />
                    </div>
                  </Field>
                  <Field id="product-cost" label={t('produk.cost')}>
                    <div className="flex h-[46px] items-center gap-1 rounded-[12px] border-[1.5px] border-ink bg-surface px-2.5">
                      <span className="text-[12px] font-bold text-muted">Rp</span>
                      <input
                        id="product-cost"
                        inputMode="numeric"
                        value={groupDigits(cost, locale)}
                        onChange={(event) => setCost(digitsOnly(event.target.value, 9))}
                        placeholder="0"
                        className="num min-w-0 flex-1 bg-transparent text-[16px] font-semibold text-ink outline-none placeholder:font-normal placeholder:text-muted/70"
                      />
                    </div>
                  </Field>
                </div>
                <p className="mt-1 text-[11px] text-muted">{t('produk.costHint')}</p>
              </div>

              {type === 'standar' && (
                <Field label={t('produk.stock')} error={errors.stock}>
                  <Segmented
                    value={stockMode}
                    onChange={(mode) => {
                      setStockMode(mode)
                      clearError('stock')
                    }}
                    ariaLabel={t('produk.stock')}
                    options={[
                      { value: 'limited', label: t('produk.stockLimited') },
                      { value: 'unlimited', label: t('produk.stockUnlimited') },
                    ]}
                  />
                  {stockMode === 'limited' && (
                    <input
                      inputMode="numeric"
                      value={stock}
                      onChange={(event) => {
                        setStock(digitsOnly(event.target.value, 7))
                        clearError('stock')
                      }}
                      className={`${INPUT_CLASS} mt-2`}
                      placeholder="0"
                      aria-label={t('produk.stockCount')}
                    />
                  )}
                </Field>
              )}

              <Field
                id="product-barcode"
                label={t('produk.barcode')}
                hint={t('produk.barcodeHint')}
                error={errors.barcode}
              >
                <div className="flex items-center gap-2">
                  <input
                    id="product-barcode"
                    value={barcode}
                    onChange={(event) => {
                      setBarcode(event.target.value)
                      clearError('barcode')
                    }}
                    className={INPUT_CLASS}
                    placeholder={t('produk.barcodePh')}
                    autoComplete="off"
                    maxLength={40}
                  />
                  <button
                    type="button"
                    aria-label={t('produk.barcodeScan')}
                    title={t('produk.barcodeScan')}
                    onClick={() => setScanOpen(true)}
                    className="grid size-[46px] flex-none place-items-center rounded-[12px] border-[1.5px] border-ink bg-primary text-on-primary shadow-card transition-transform active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
                  >
                    <Icon name="scan" className="size-5" />
                  </button>
                </div>
              </Field>

              {type === 'combo' && (
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[11.5px] font-bold text-ink">
                      {t('produk.comboSection')}
                    </span>
                    {components.length > 0 && (
                      <span className="text-[10.5px] text-muted">
                        {t('produk.comboCount', { count: components.length })}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-muted">
                    {t('produk.comboHint')}
                  </p>

                  {comboLoading ? (
                    <p className="mt-2 text-[11.5px] text-muted">{t('produk.loadingCombo')}</p>
                  ) : components.length === 0 ? (
                    <p
                      className={`mt-2 rounded-[12px] border-[1.5px] border-dashed px-3 py-2.5 text-[11.5px] ${
                        errors.combo
                          ? 'border-danger font-semibold text-danger'
                          : 'border-line-soft bg-surface-2 text-muted'
                      }`}
                    >
                      {errors.combo ?? t('produk.comboEmpty')}
                    </p>
                  ) : (
                    <ul className="mt-2 space-y-1.5">
                      {components.map((row) => {
                        const info = productById.get(row.component_id)
                        const label = info?.name ?? `#${row.component_id}`
                        return (
                          <li
                            key={row.component_id}
                            className="flex items-center gap-2 rounded-[12px] border-[1.5px] border-ink bg-surface px-2.5 py-2"
                          >
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[12.5px] font-semibold">
                                {label}
                              </span>
                              <span className="block text-[10.5px] text-muted">
                                {!info || info.stock === null
                                  ? t('kasir.stockUnlimited')
                                  : t('kasir.stock', { count: info.stock })}
                              </span>
                            </span>
                            <span className="flex flex-none items-center overflow-hidden rounded-full border-[1.5px] border-ink bg-surface">
                              <button
                                type="button"
                                aria-label={t('produk.portionDecrease')}
                                onClick={() => changePortion(row.component_id, -1)}
                                disabled={row.portion <= 1}
                                className="grid size-7 place-items-center text-ink active:bg-surface-2 disabled:opacity-30"
                              >
                                <Icon name="minus" className="size-3.5" />
                              </button>
                              <span className="num min-w-[28px] text-center text-[12px] font-extrabold">
                                ×{row.portion}
                              </span>
                              <button
                                type="button"
                                aria-label={t('produk.portionIncrease')}
                                onClick={() => changePortion(row.component_id, 1)}
                                disabled={row.portion >= 99}
                                className="grid size-7 place-items-center text-ink active:bg-surface-2 disabled:opacity-30"
                              >
                                <Icon name="plus" className="size-3.5" />
                              </button>
                            </span>
                            <button
                              type="button"
                              aria-label={t('produk.comboRemove', { name: label })}
                              onClick={() => removeComponent(row.component_id)}
                              className="grid size-7 flex-none place-items-center rounded-full text-muted active:bg-surface-2"
                            >
                              <Icon name="x" className="size-4" />
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                  {errors.combo && components.length > 0 && (
                    <p className="mt-1 text-[11px] font-semibold text-danger">{errors.combo}</p>
                  )}

                  <Button
                    variant="ghost"
                    icon="plus"
                    className="mt-2.5"
                    aria-expanded={pickerOpen}
                    onClick={() => setPickerOpen((open) => !open)}
                  >
                    {t('produk.comboAdd')}
                  </Button>

                  {pickerOpen && (
                    <div
                      ref={pickerRef}
                      className="mt-2 rounded-[14px] border-[1.5px] border-ink bg-surface p-2 shadow-ghost"
                    >
                      <div className="flex items-center justify-between gap-2 px-1 pb-1">
                        <span className="text-[10px] font-bold tracking-[.06em] text-muted uppercase">
                          {t('produk.comboPickTitle')}
                        </span>
                        <button
                          type="button"
                          onClick={() => setPickerOpen(false)}
                          className="px-1 py-0.5 text-[11.5px] font-bold text-primary"
                        >
                          {t('common.done')}
                        </button>
                      </div>
                      {candidates.length === 0 ? (
                        <p className="px-1 py-1.5 text-[11.5px] text-muted">
                          {hasStandar ? t('produk.comboPickAll') : t('produk.comboPickEmpty')}
                        </p>
                      ) : (
                        <ul className="max-h-[200px] overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                          {candidates.map((item) => (
                            <li key={item.id}>
                              <button
                                type="button"
                                onClick={() => addComponent(item.id)}
                                className="flex w-full items-center gap-2 rounded-[10px] px-1.5 py-1.5 text-left active:bg-surface-2"
                              >
                                <span
                                  className={`grid size-7 flex-none place-items-center rounded-[8px] border-[1.5px] border-ink font-display text-xs font-extrabold ${TYPE_TINT[item.type]}`}
                                >
                                  {initialOf(item.name)}
                                </span>
                                <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold">
                                  {item.name}
                                </span>
                                <span className="num flex-none text-[11px] text-muted">
                                  {formatMoney(item.price, locale)}
                                </span>
                                <Icon name="plus" className="size-4 flex-none text-primary" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              )}

              {errors.form && (
                <p
                  role="alert"
                  className="rounded-[12px] border-[1.5px] border-ink bg-primary-soft px-3 py-2 text-xs font-semibold text-danger"
                >
                  {errors.form}
                </p>
              )}

              {product && (
                <button
                  type="button"
                  onClick={requestDelete}
                  className="inline-flex h-[46px] w-full items-center justify-center gap-2 rounded-[16px] border-[1.5px] border-ink bg-surface px-4 text-[13px] font-bold text-danger shadow-ghost transition-transform active:translate-x-px active:translate-y-px active:shadow-none"
                >
                  <Icon name="trash" className="size-[17px]" />
                  {t('produk.delete')}
                </button>
              )}
            </div>

            <div className="flex flex-none items-center gap-2.5 border-t-[1.5px] border-ink bg-bg px-4 pt-3 pb-[max(14px,env(safe-area-inset-bottom))]">
              <Button type="submit" disabled={saving}>
                {saving ? t('produk.saving') : t('produk.save')}
              </Button>
            </div>
          </form>

          {confirmOpen && product && (
            <div
              role="presentation"
              onClick={() => {
                if (!deleting) setConfirmOpen(false)
              }}
              className="absolute inset-0 z-10 flex items-center justify-center bg-[rgba(20,13,8,.45)] px-6"
            >
              <div
                role="alertdialog"
                aria-modal="true"
                aria-label={t('produk.deleteConfirmTitle')}
                onClick={(event) => event.stopPropagation()}
                className="w-full max-w-[320px] rounded-[18px] border-[1.5px] border-ink bg-bg p-4 shadow-card"
              >
                <h4 className="font-display text-[16px] font-extrabold">
                  {t('produk.deleteConfirmTitle')}
                </h4>
                <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
                  {t('produk.deleteConfirmText', { name: product.name })}
                </p>
                {deleteError && (
                  <p
                    role="alert"
                    className="mt-2.5 rounded-[12px] border-[1.5px] border-ink bg-primary-soft px-3 py-2 text-[11.5px] font-semibold text-danger"
                  >
                    {deleteError}
                  </p>
                )}
                <div className="mt-3.5 flex gap-2.5">
                  <Button
                    variant="ghost"
                    onClick={() => setConfirmOpen(false)}
                    disabled={deleting}
                  >
                    {t('common.cancel')}
                  </Button>
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={deleting}
                    className="h-[46px] w-full rounded-[16px] border-[1.5px] border-ink bg-danger px-4 text-[13px] font-bold text-on-primary shadow-ghost transition-transform active:translate-x-px active:translate-y-px active:shadow-none disabled:opacity-45"
                  >
                    {t('produk.deleteConfirmYes')}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {scanOpen && (
        <BarcodeScanner
          onScan={(raw) => {
            setBarcode(raw.trim())
            clearError('barcode')
            return { close: true }
          }}
          onClose={() => setScanOpen(false)}
        />
      )}
    </>
  )
}

export function ProdukScreen() {
  const { locale, t } = useI18n()
  const [products, setProducts] = useState<AdminProduct[] | null>(null)
  const [reload, setReload] = useState(0)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [editing, setEditing] = useState<AdminProduct | null>(null)
  const [toast, setToast] = useState<{ text: string } | null>(null)

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 2200)
    return () => clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    let cancelled = false
    listAdminProducts().then(
      (rows) => {
        if (!cancelled) setProducts(rows)
      },
      () => {
        if (!cancelled) setProducts((prev) => prev ?? [])
      },
    )
    return () => {
      cancelled = true
    }
  }, [reload])

  const list = products ?? []

  const openCreate = () => {
    setEditing(null)
    setSheetOpen(true)
  }

  const openEdit = (product: AdminProduct) => {
    setEditing(product)
    setSheetOpen(true)
  }

  const handleSaved = () => {
    setSheetOpen(false)
    setReload((value) => value + 1)
    setToast({ text: t('produk.saved') })
  }

  const handleDeleted = () => {
    setSheetOpen(false)
    setReload((value) => value + 1)
    setToast({ text: t('produk.deleted') })
  }

  return (
    <section className="absolute inset-0 flex flex-col">
      <div className="flex-1 overflow-y-auto px-4 pb-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <PageHeader
          title={t('nav.produk')}
          subtitle={t('produk.subtitle', { count: list.length })}
          action={
            <Button variant="pill" icon="plus" onClick={openCreate}>
              {t('produk.add')}
            </Button>
          }
        />
        {products === null ? null : list.length === 0 ? (
          <EmptyState
            icon="box"
            title={t('common.noProductsTitle')}
            text={t('produk.emptyText')}
          />
        ) : (
          <ul className="space-y-2">
            {list.map((product) => (
              <li key={product.id}>
                <ProductRow
                  product={product}
                  locale={locale}
                  onOpen={() => openEdit(product)}
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="toast-enter pointer-events-none absolute bottom-5 left-1/2 z-30 max-w-[86%] -translate-x-1/2 rounded-full bg-ink px-3.5 py-2.5 text-center text-[11.5px] leading-snug font-semibold text-bg"
        >
          {toast.text}
        </div>
      )}

      {sheetOpen && (
        <ProductForm
          key={editing?.id ?? 'new'}
          product={editing}
          products={list}
          onClose={() => setSheetOpen(false)}
          onSaved={handleSaved}
          onDeleted={handleDeleted}
        />
      )}
    </section>
  )
}
