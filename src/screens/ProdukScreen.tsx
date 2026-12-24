import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { BarcodeScanner } from '../components/BarcodeScanner'
import { Icon } from '../components/Icon'
import { StockAdjustSheet } from '../components/StockAdjustSheet'
import { Button, Chip, EmptyState, IconButton, PageHeader, Segmented } from '../components/ui'
import {
  deleteProduct,
  listAdminProducts,
  listComboItems,
  saveProduct,
  type AdminProduct,
} from '../db/products'
import { listUnits, type UnitRow } from '../db/units'
import { useI18n, type TranslationKey } from '../i18n/context'
import {
  centsToMoneyInput,
  formatMoneyInputValue,
  parseMoneyInput,
  sanitizeMoneyInput,
} from '../lib/money'
import {
  PRODUCT_TYPES,
  TYPE_LABEL_KEY,
  TYPE_TINT,
  initialOf,
  type ProductType,
} from '../lib/product'
import {
  DEFAULT_UNIT,
  formatQty,
  formatStockQty,
  normalizeUnit,
  sanitizeDecimalInput,
  sellUnitLabel,
  toBaseQty,
  unitsFromRow,
  type ProductUnits,
} from '../lib/units'

const INPUT_CLASS =
  'h-[46px] w-full rounded-[12px] border-[1.5px] border-ink bg-surface px-3 text-[16px] font-medium text-ink placeholder:font-normal placeholder:text-muted/70'

const TYPE_HINT_KEY: Record<ProductType, TranslationKey> = {
  standar: 'produk.typeHintStandar',
  combo: 'produk.typeHintCombo',
}

type FieldKey =
  | 'name'
  | 'price'
  | 'stock'
  | 'combo'
  | 'barcode'
  | 'type'
  | 'package'
  | 'unit'
  | 'form'
type FormErrors = Partial<Record<FieldKey, string>>
type ComponentRow = { component_id: number; portion: number }

function digitsOnly(raw: string, max: number) {
  return raw.replace(/\D/g, '').slice(0, max)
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
  onOpen,
  onAdjust,
}: {
  product: AdminProduct
  onOpen: () => void
  onAdjust: () => void
}) {
  const { format, t } = useI18n()
  const units = unitsFromRow(product)
  const sellLabel = product.type === 'standar' ? sellUnitLabel(units) : null

  let badge: ReactNode
  if (product.type === 'standar') {
    if (product.stock === null) {
      badge = <span className="text-[10.5px] text-muted">{t('kasir.stockUnlimited')}</span>
    } else if (product.stock < 0) {
      badge = (
        <span className="text-[10.5px] font-bold text-danger">
          {formatStockQty(product.stock, units, format.locale)}
        </span>
      )
    } else if (product.stock <= 0) {
      badge = <span className="text-[10.5px] font-bold text-danger">{t('kasir.stockOut')}</span>
    } else {
      badge = (
        <span
          className={`text-[10.5px] ${product.stock <= 5 ? 'font-bold text-danger' : 'text-muted'}`}
        >
          {t('kasir.stock', { count: formatStockQty(product.stock, units, format.locale) })}
        </span>
      )
    }
  } else {
    badge = (
      <span className="text-[10.5px] text-muted">
        {t('produk.comboCount', { count: format.count(product.combo_count) })}
      </span>
    )
  }

  const meta = [
    product.category_name,
    `${t('produk.costShort')} ${format.money(product.cost)}`,
  ]
    .filter(Boolean)
    .join(' · ')

  const adjustable = product.type === 'standar' && product.stock !== null

  return (
    <div className="flex items-stretch gap-2">
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-2.5 rounded-[16px] border-[1.5px] border-ink bg-surface px-2.5 py-2.5 text-left shadow-card transition-[transform,box-shadow] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
      >
      <span
        className={`grid size-[42px] flex-none place-items-center rounded-[12px] border-[1.5px] border-ink font-display text-lg font-extrabold ${TYPE_TINT[product.type]}`}
      >
        {initialOf(product.name)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] leading-snug font-bold">{product.name}</span>
        <span className="block truncate text-[10.5px] text-muted">{meta}</span>
        {(product.used_combos || product.tampil_di_kasir === 0) && (
          <span className="mt-1 flex flex-wrap items-center gap-1">
            {product.used_combos && (
              <span className="inline-flex rounded-full border border-ink/25 bg-surface-2 px-1.5 py-px text-[9.5px] font-bold text-muted">
                {t('produk.componentTag')}
              </span>
            )}
            {product.tampil_di_kasir === 0 && (
              <span className="inline-flex rounded-full border border-ink bg-ink px-1.5 py-px text-[9.5px] font-bold text-on-primary">
                {t('produk.hiddenTag')}
              </span>
            )}
          </span>
        )}
      </span>
        <span className="flex-none text-right">
          <span className="num block font-display text-[13px] font-extrabold">
            {format.money(product.price)}
            {sellLabel && sellLabel !== DEFAULT_UNIT && (
              <span className="text-[9.5px] font-bold text-muted">/{sellLabel}</span>
            )}
          </span>
          {badge}
        </span>
      </button>
      {adjustable && (
        <button
          type="button"
          aria-label={t('produk.adjustStock')}
          title={t('produk.adjustStock')}
          onClick={onAdjust}
          className="grid w-[46px] flex-none place-items-center rounded-[16px] border-[1.5px] border-ink bg-surface text-ink shadow-card transition-[transform,box-shadow] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
        >
          <Icon name="sliders" className="size-5" />
        </button>
      )}
    </div>
  )
}

function ProductForm({
  product,
  products,
  escapeBlocked,
  onClose,
  onSaved,
  onDeleted,
  onAdjust,
}: {
  product: AdminProduct | null
  products: AdminProduct[]
  escapeBlocked: boolean
  onClose: () => void
  onSaved: () => void
  onDeleted: () => void
  onAdjust: (product: AdminProduct) => void
}) {
  const { format, t } = useI18n()
  const [name, setName] = useState(product?.name ?? '')
  const [type, setType] = useState<ProductType>(product?.type ?? 'standar')
  const [categoryName, setCategoryName] = useState(product?.category_name ?? '')
  const [unit, setUnit] = useState(() => normalizeUnit(product?.unit))
  const [unitOptions, setUnitOptions] = useState<UnitRow[] | null>(null)
  const [packageName, setPackageName] = useState(product?.package_name ?? '')
  const [packageFactor, setPackageFactor] = useState(
    product?.package_factor ? String(product.package_factor) : '',
  )
  const [sellByPackage, setSellByPackage] = useState(
    product?.sell_by_package === 1 && Boolean(product.package_name),
  )
  const [stockInputUnit, setStockInputUnit] = useState<'base' | 'package'>('base')
  const [price, setPrice] = useState(product ? centsToMoneyInput(product.price) : '')
  const [cost, setCost] = useState(
    product && product.cost > 0 ? centsToMoneyInput(product.cost) : '',
  )
  const [stockMode, setStockMode] = useState<'limited' | 'unlimited'>(
    product && product.stock === null ? 'unlimited' : 'limited',
  )
  const [stock, setStock] = useState(product && product.stock !== null ? String(product.stock) : '')
  const [barcode, setBarcode] = useState(product?.barcode ?? '')
  const [hideAtKasir, setHideAtKasir] = useState(product ? product.tampil_di_kasir === 0 : false)
  const [components, setComponents] = useState<ComponentRow[]>([])
  const [comboLoading, setComboLoading] = useState(product?.type === 'combo')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [errors, setErrors] = useState<FormErrors>({})
  const [saving, setSaving] = useState(false)
  const [scanOpen, setScanOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [priceConfirmOpen, setPriceConfirmOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const pickerRef = useRef<HTMLDivElement>(null)

  const isComponent = Boolean(product?.used_combos)
  const existingStock = product && product.stock !== null ? product.stock : null
  const unitLocked = product?.type === 'standar' && existingStock !== null && existingStock !== 0
  const trimmedPackageName = packageName.trim()
  const packageFactorValue = Math.floor(Number(packageFactor || 0))
  const packageValid =
    trimmedPackageName !== '' && Number.isFinite(packageFactorValue) && packageFactorValue >= 2
  const formUnits: ProductUnits =
    type === 'standar'
      ? {
          unit,
          packageName: packageValid ? trimmedPackageName : null,
          packageFactor: packageValid ? packageFactorValue : null,
          sellByPackage: packageValid && sellByPackage,
        }
      : { unit: DEFAULT_UNIT, packageName: null, packageFactor: null, sellByPackage: false }
  const sellLabel = sellUnitLabel(formUnits)
  const priceValue = parseMoneyInput(price)
  const costValue = parseMoneyInput(cost)
  const isZeroPrice = price.trim() !== '' && priceValue === 0
  const isLoss = price.trim() !== '' && costValue > 0 && priceValue < costValue
  const stockByPackage = stockInputUnit === 'package' && packageValid
  const stockMultiplier = stockByPackage ? packageFactorValue : 1
  const stockParsed = stock === '' ? null : toBaseQty(stock, stockMultiplier)
  const stockFractional =
    type === 'standar' &&
    stockMode === 'limited' &&
    existingStock === null &&
    stock !== '' &&
    stockParsed === null
  const stockBase =
    type !== 'standar' || stockMode === 'unlimited'
      ? null
      : existingStock !== null
        ? existingStock
        : stockParsed

  useEffect(() => {
    let cancelled = false
    listUnits().then(
      (rows) => {
        if (!cancelled) setUnitOptions(rows)
      },
      () => {
        if (!cancelled) {
          setUnitOptions([{ id: 0, name: DEFAULT_UNIT, sort_order: 0, is_default: 1 }])
        }
      },
    )
    return () => {
      cancelled = true
    }
  }, [])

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
      if (event.key !== 'Escape' || scanOpen || escapeBlocked) return
      if (confirmOpen) setConfirmOpen(false)
      else if (priceConfirmOpen) setPriceConfirmOpen(false)
      else onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [scanOpen, confirmOpen, priceConfirmOpen, escapeBlocked, onClose])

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

  const changePortion = (id: number, raw: string) => {
    const digits = digitsOnly(raw, 7)
    const value = digits === '' ? 0 : Number(digits)
    setComponents((prev) =>
      prev.map((row) =>
        row.component_id === id ? { ...row, portion: Number.isFinite(value) ? value : 0 } : row,
      ),
    )
    clearError('combo')
  }

  const persistProduct = async (overrides: {
    name: string
    price: number
    cost: number
  }) => {
    if (saving) return
    setSaving(true)
    try {
      const result = await saveProduct({
        id: product?.id ?? null,
        name: overrides.name,
        type,
        categoryName: categoryName.trim(),
        price: overrides.price,
        cost: overrides.cost,
        stock: stockBase,
        barcode: barcode.trim() || null,
        tampilDiKasir: !hideAtKasir,
        unit: formUnits.unit,
        packageName: formUnits.packageName,
        packageFactor: formUnits.packageFactor,
        sellByPackage: formUnits.sellByPackage,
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
      } else if (result.code === 'invalid_unit') {
        setErrors({ unit: t('produk.unitInvalid') })
      } else {
        setErrors({ form: t('produk.saveError') })
      }
    } catch {
      setSaving(false)
      setErrors({ form: t('produk.saveError') })
    }
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving) return
    const next: FormErrors = {}
    const trimmedName = name.trim()
    if (!trimmedName) next.name = t('produk.nameRequired')
    if (price.trim() === '') next.price = t('produk.priceRequired')
    if (type === 'standar' && stockMode === 'limited' && existingStock === null) {
      if (stock.trim() === '') {
        next.stock = t('produk.stockRequired')
      } else if (stockParsed === null) {
        next.stock = t('produk.qtyFraction', {
          unit: stockByPackage ? trimmedPackageName : unit,
          base: unit,
        })
      }
    }
    if (type === 'standar' && (trimmedPackageName !== '' || packageFactor.trim() !== '')) {
      if (trimmedPackageName === '') next.package = t('produk.packageNameRequired')
      else if (!packageValid) next.package = t('produk.packageInvalid')
    }
    if (type === 'combo' && components.length === 0) {
      next.combo = t('produk.comboRequired')
    } else if (type === 'combo' && components.some((row) => row.portion < 1)) {
      next.combo = t('produk.comboPortionInvalid')
    }
    setErrors(next)
    if (Object.keys(next).length > 0) return
    if (priceValue === 0 || isLoss) {
      setPriceConfirmOpen(true)
      return
    }
    await persistProduct({ name: trimmedName, price: priceValue, cost: costValue })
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

              {type === 'standar' && (
                <>
                  <Field
                    label={t('produk.baseUnit')}
                    hint={unitLocked ? t('produk.unitLocked') : t('produk.baseUnitHint')}
                    error={errors.unit}
                  >
                    {unitLocked ? (
                      <span className="inline-flex rounded-full border-[1.5px] border-ink bg-ink px-3 py-1.5 text-[11px] font-bold text-on-primary">
                        {unit}
                      </span>
                    ) : unitOptions === null ? (
                      <p className="text-[11.5px] text-muted">{t('produk.unitsLoading')}</p>
                    ) : (
                      <div
                        role="group"
                        aria-label={t('produk.baseUnit')}
                        className="flex flex-wrap gap-1.5"
                      >
                        {unitOptions.map((item) => (
                          <Chip
                            key={item.id}
                            active={unit === item.name}
                            onClick={() => {
                              setUnit(item.name)
                              clearError('unit')
                            }}
                          >
                            {item.name}
                          </Chip>
                        ))}
                      </div>
                    )}
                  </Field>

                  <Field
                    label={t('produk.packageSection')}
                    hint={t('produk.packageHint', { unit })}
                    error={errors.package}
                  >
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <span className="mb-1 block text-[10.5px] font-semibold text-muted">
                          {t('produk.packageName')}
                        </span>
                        <input
                          id="product-package-name"
                          value={packageName}
                          onChange={(event) => {
                            const value = event.target.value
                            setPackageName(value)
                            if (value.trim() === '') setSellByPackage(false)
                            clearError('package')
                          }}
                          className={INPUT_CLASS}
                          placeholder={t('produk.packageNamePh')}
                          autoComplete="off"
                          maxLength={20}
                          aria-label={t('produk.packageName')}
                        />
                      </div>
                      <div>
                        <span className="mb-1 block text-[10.5px] font-semibold text-muted">
                          {t('produk.packageFactor')} ({unit})
                        </span>
                        <div className="flex h-[46px] items-center gap-1 rounded-[12px] border-[1.5px] border-ink bg-surface px-2.5">
                          <input
                            inputMode="numeric"
                            value={packageFactor}
                            onChange={(event) => {
                              setPackageFactor(digitsOnly(event.target.value, 7))
                              clearError('package')
                            }}
                            placeholder="0"
                            className="num min-w-0 flex-1 bg-transparent text-[16px] font-semibold text-ink outline-none placeholder:font-normal placeholder:text-muted/70"
                            aria-label={t('produk.packageFactor')}
                          />
                          <span className="text-[12px] font-bold text-muted">{unit}</span>
                        </div>
                      </div>
                    </div>
                  </Field>

                  {packageValid && (
                    <Field label={t('produk.sellUnit')} hint={t('produk.sellUnitHint')}>
                      <Segmented
                        value={sellByPackage ? 'package' : 'base'}
                        onChange={(value) => setSellByPackage(value === 'package')}
                        ariaLabel={t('produk.sellUnit')}
                        options={[
                          { value: 'base', label: t('produk.sellBase', { unit }) },
                          {
                            value: 'package',
                            label: t('produk.sellPackage', { name: trimmedPackageName }),
                          },
                        ]}
                      />
                    </Field>
                  )}
                </>
              )}

              <div>
                <div className="grid grid-cols-2 gap-2.5">
                  <Field id="product-price" label={t('produk.price')} error={errors.price}>
                    <div className="flex h-[46px] items-center gap-1 rounded-[12px] border-[1.5px] border-ink bg-surface px-2.5">
                      {format.currencyPrefix && (
                        <span className="text-[12px] font-bold text-muted">
                          {format.currencyPrefix}
                        </span>
                      )}
                      <input
                        id="product-price"
                        inputMode="decimal"
                        value={formatMoneyInputValue(price, format.locale)}
                        onChange={(event) => {
                          setPrice(sanitizeMoneyInput(event.target.value, format.locale))
                          clearError('price')
                        }}
                        placeholder="0"
                        className="num min-w-0 flex-1 bg-transparent text-[16px] font-semibold text-ink outline-none placeholder:font-normal placeholder:text-muted/70"
                      />
                    </div>
                  </Field>
                  <Field id="product-cost" label={t('produk.cost')}>
                    <div className="flex h-[46px] items-center gap-1 rounded-[12px] border-[1.5px] border-ink bg-surface px-2.5">
                      {format.currencyPrefix && (
                        <span className="text-[12px] font-bold text-muted">
                          {format.currencyPrefix}
                        </span>
                      )}
                      <input
                        id="product-cost"
                        inputMode="decimal"
                        value={formatMoneyInputValue(cost, format.locale)}
                        onChange={(event) =>
                          setCost(sanitizeMoneyInput(event.target.value, format.locale))
                        }
                        placeholder="0"
                        className="num min-w-0 flex-1 bg-transparent text-[16px] font-semibold text-ink outline-none placeholder:font-normal placeholder:text-muted/70"
                      />
                    </div>
                  </Field>
                </div>
                {sellLabel !== DEFAULT_UNIT && (
                  <p className="mt-1 text-[11px] text-muted">
                    {t('produk.pricePerUnit', { unit: sellLabel })}
                  </p>
                )}
                {isLoss ? (
                  <p
                    role="alert"
                    className="mt-1.5 rounded-[10px] border-[1.5px] border-danger bg-primary-soft px-2.5 py-1.5 text-[11px] leading-snug font-semibold text-danger"
                  >
                    {t('produk.lossWarning')}
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] text-muted">{t('produk.costHint')}</p>
                )}
              </div>

              {type === 'standar' && (
                <Field
                  label={t('produk.stock')}
                  error={
                    errors.stock ??
                    (stockFractional
                      ? t('produk.qtyFraction', {
                          unit: stockByPackage ? trimmedPackageName : unit,
                          base: unit,
                        })
                      : undefined)
                  }
                  hint={
                    existingStock !== null && stockMode === 'limited'
                      ? t('produk.stockAdjustHint')
                      : undefined
                  }
                >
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
                  {stockMode === 'limited' &&
                    (existingStock !== null ? (
                      <div className="mt-2 flex items-center gap-2 rounded-[12px] border-[1.5px] border-ink bg-surface py-2 pr-2 pl-3">
                        <span className="min-w-0 flex-1">
                          <span className="block text-[10.5px] font-semibold text-muted">
                            {t('produk.stockCurrent')}
                          </span>
                          <span className="num block font-display text-[17px] leading-tight font-extrabold text-ink">
                            {formatStockQty(existingStock, formUnits, format.locale)}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (product) onAdjust(product)
                          }}
                          className="inline-flex h-9 flex-none items-center gap-1.5 rounded-full border-[1.5px] border-ink bg-primary px-3 text-[11.5px] font-bold text-on-primary shadow-ghost transition-transform active:translate-x-px active:translate-y-px active:shadow-none"
                        >
                          <Icon name="sliders" className="size-[15px]" />
                          {t('produk.adjustStock')}
                        </button>
                      </div>
                    ) : (
                      <>
                        {packageValid && (
                          <div className="mt-2 flex items-center gap-2">
                            <span className="text-[11px] text-muted">
                              {t('produk.stockUnit')}
                            </span>
                            <Segmented
                              value={stockInputUnit}
                              onChange={(value) => {
                                setStockInputUnit(value)
                                setStock('')
                                clearError('stock')
                              }}
                              ariaLabel={t('produk.stockUnit')}
                              options={[
                                { value: 'base', label: unit },
                                { value: 'package', label: trimmedPackageName },
                              ]}
                            />
                          </div>
                        )}
                        <input
                          inputMode={stockByPackage ? 'decimal' : 'numeric'}
                          value={stock}
                          onChange={(event) => {
                            setStock(
                              stockByPackage
                                ? sanitizeDecimalInput(event.target.value, 7, 4)
                                : digitsOnly(event.target.value, 7),
                            )
                            clearError('stock')
                          }}
                          className={`${INPUT_CLASS} mt-2`}
                          placeholder="0"
                          aria-label={t('produk.stockCount')}
                        />
                        {stockByPackage && stock !== '' && stockParsed !== null && (
                          <p className="mt-1 text-[11px] text-muted">
                            {t('produk.unitConverted', {
                              qty: formatQty(stockParsed, format.locale, 0),
                              unit,
                            })}
                          </p>
                        )}
                      </>
                    ))}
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
                        const infoUnits = info ? unitsFromRow(info) : null
                        const componentUnit = info ? normalizeUnit(info.unit) : DEFAULT_UNIT
                        const negative =
                          info !== undefined && info.stock !== null && info.stock < 0
                        const portionCount =
                          info && info.stock !== null && info.stock >= 0 && row.portion > 0
                            ? Math.floor(info.stock / row.portion)
                            : null
                        return (
                          <li
                            key={row.component_id}
                            className="flex items-center gap-2 rounded-[12px] border-[1.5px] border-ink bg-surface px-2.5 py-2"
                          >
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[12.5px] font-semibold">
                                {label}
                              </span>
                              <span
                                className={`block text-[10.5px] ${
                                  negative ? 'font-semibold text-danger' : 'text-muted'
                                }`}
                              >
                                {negative && info && infoUnits
                                  ? t('produk.comboNegativeInfo', {
                                      count: formatStockQty(info.stock ?? 0, infoUnits, format.locale),
                                    })
                                  : !info || info.stock === null || !infoUnits
                                    ? t('kasir.stockUnlimited')
                                    : t('kasir.stock', {
                                        count: formatStockQty(info.stock, infoUnits, format.locale),
                                      })}
                                {!negative &&
                                  portionCount !== null &&
                                  ` · ${t('produk.comboPortionAvail', { count: portionCount })}`}
                              </span>
                              {negative && info && (
                                <button
                                  type="button"
                                  onClick={() => onAdjust(info)}
                                  className="mt-1 inline-flex items-center gap-1 rounded-full border-[1.5px] border-ink bg-primary-soft px-2 py-0.5 text-[10px] font-bold text-danger"
                                >
                                  <Icon name="sliders" className="size-3" />
                                  {t('produk.adjustStock')}
                                </button>
                              )}
                            </span>
                            <span className="flex flex-none items-center gap-1 rounded-[12px] border-[1.5px] border-ink bg-surface px-2">
                              <span className="text-[10.5px] font-semibold text-muted">
                                {t('produk.portionLabel')}
                              </span>
                              <input
                                inputMode="numeric"
                                value={row.portion > 0 ? String(row.portion) : ''}
                                onChange={(event) =>
                                  changePortion(row.component_id, event.target.value)
                                }
                                aria-label={t('produk.portionFor', { name: label })}
                                className="num h-8 w-[52px] rounded-[9px] bg-surface-2 text-center text-[12px] font-extrabold text-ink outline-none"
                              />
                              <span className="text-[10.5px] font-bold text-muted">
                                {componentUnit}
                              </span>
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
                          {candidates.map((item) => {
                            const itemLabel = sellUnitLabel(unitsFromRow(item))
                            return (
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
                                    {format.money(item.price)}
                                    {itemLabel !== DEFAULT_UNIT && `/${itemLabel}`}
                                  </span>
                                  <Icon name="plus" className="size-4 flex-none text-primary" />
                                </button>
                              </li>
                            )
                          })}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                role="switch"
                aria-checked={hideAtKasir}
                onClick={() => setHideAtKasir((value) => !value)}
                className="flex w-full items-center gap-3 rounded-[12px] border-[1.5px] border-ink bg-surface px-3 py-2.5 text-left"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-[12.5px] font-bold text-ink">
                    {t('produk.hideAtKasir')}
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-snug text-muted">
                    {t('produk.hideAtKasirHint')}
                  </span>
                </span>
                <span
                  className={`relative h-6 w-11 flex-none rounded-full border-[1.5px] border-ink transition-colors ${
                    hideAtKasir ? 'bg-primary' : 'bg-surface-2'
                  }`}
                >
                  <span
                    className={`absolute top-1/2 size-4 -translate-y-1/2 rounded-full border-[1.5px] border-ink bg-surface transition-all ${
                      hideAtKasir ? 'left-[23px]' : 'left-[3px]'
                    }`}
                  />
                </span>
              </button>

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

          {priceConfirmOpen && (
            <div
              role="presentation"
              onClick={() => setPriceConfirmOpen(false)}
              className="absolute inset-0 z-10 flex items-center justify-center bg-[rgba(20,13,8,.45)] px-6"
            >
              <div
                role="alertdialog"
                aria-modal="true"
                aria-label={t('produk.priceConfirmTitle')}
                onClick={(event) => event.stopPropagation()}
                className="w-full max-w-[320px] rounded-[18px] border-[1.5px] border-ink bg-bg p-4 shadow-card"
              >
                <h4 className="font-display text-[16px] font-extrabold">
                  {t('produk.priceConfirmTitle')}
                </h4>
                <div className="mt-1.5 space-y-1 text-[12px] leading-relaxed text-muted">
                  {isZeroPrice && <p>{t('produk.priceConfirmZero')}</p>}
                  {isLoss && <p>{t('produk.priceConfirmLoss')}</p>}
                </div>
                <div className="mt-3.5 flex gap-2.5">
                  <Button variant="ghost" onClick={() => setPriceConfirmOpen(false)}>
                    {t('common.cancel')}
                  </Button>
                  <Button
                    onClick={() => {
                      setPriceConfirmOpen(false)
                      void persistProduct({ name: name.trim(), price: priceValue, cost: costValue })
                    }}
                  >
                    {t('produk.priceConfirmYes')}
                  </Button>
                </div>
              </div>
            </div>
          )}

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

const PAGE_SIZE = 20

export function ProdukScreen() {
  const { t } = useI18n()
  const [products, setProducts] = useState<AdminProduct[] | null>(null)
  const [reload, setReload] = useState(0)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [editing, setEditing] = useState<AdminProduct | null>(null)
  const [adjusting, setAdjusting] = useState<AdminProduct | null>(null)
  const [toast, setToast] = useState<{ text: string } | null>(null)
  const [query, setQuery] = useState('')
  const [visible, setVisible] = useState(PAGE_SIZE)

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

  const list = useMemo(() => products ?? [], [products])
  const trimmedQuery = query.trim().toLowerCase()
  const filtered = useMemo(() => {
    if (!trimmedQuery) return list
    return list.filter(
      (product) =>
        product.name.toLowerCase().includes(trimmedQuery) ||
        (product.barcode ?? '').toLowerCase().includes(trimmedQuery) ||
        (product.category_name ?? '').toLowerCase().includes(trimmedQuery),
    )
  }, [list, trimmedQuery])
  const shown = filtered.slice(0, visible)
  const remaining = filtered.length - shown.length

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

  const handleStockAdjusted = (id: number, stock: number) => {
    const patch = (item: AdminProduct) => (item.id === id ? { ...item, stock } : item)
    setProducts((prev) => (prev ? prev.map(patch) : prev))
    setEditing((prev) => (prev ? patch(prev) : prev))
    setAdjusting((prev) => (prev ? patch(prev) : prev))
  }

  return (
    <section className="absolute inset-0 flex flex-col">
      <div className="flex-1 overflow-y-auto px-4 pb-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <PageHeader
          title={t('nav.produk')}
          subtitle={t('produk.subtitle', { count: filtered.length })}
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
          <>
            <label className="mb-3 flex h-11 min-w-0 items-center gap-2 rounded-[12px] border-[1.5px] border-ink bg-surface px-3 text-muted shadow-card">
              <Icon name="search" className="size-[17px] flex-none" />
              <input
                type="search"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value)
                  setVisible(PAGE_SIZE)
                }}
                placeholder={t('produk.searchPh')}
                aria-label={t('produk.searchLabel')}
                autoComplete="off"
                spellCheck={false}
                className="min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-muted/85"
              />
            </label>
            {filtered.length === 0 ? (
              <EmptyState
                icon="search"
                title={t('produk.noMatchTitle')}
                text={t('produk.noMatchText')}
              />
            ) : (
              <>
                <ul className="space-y-2">
                  {shown.map((product) => (
                    <li key={product.id}>
                      <ProductRow
                        product={product}
                        onOpen={() => openEdit(product)}
                        onAdjust={() => setAdjusting(product)}
                      />
                    </li>
                  ))}
                </ul>
                {remaining > 0 && (
                  <Button
                    variant="ghost"
                    className="mt-3"
                    onClick={() => setVisible((value) => value + PAGE_SIZE)}
                  >
                    {t('produk.loadMore', { count: remaining })}
                  </Button>
                )}
              </>
            )}
          </>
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
          escapeBlocked={adjusting !== null}
          onClose={() => setSheetOpen(false)}
          onSaved={handleSaved}
          onDeleted={handleDeleted}
          onAdjust={(product) => setAdjusting(product)}
        />
      )}

      {adjusting && (
        <StockAdjustSheet
          key={adjusting.id}
          product={{
            id: adjusting.id,
            name: adjusting.name,
            stock: adjusting.stock ?? 0,
            units: unitsFromRow(adjusting),
          }}
          onClose={() => setAdjusting(null)}
          onAdjusted={handleStockAdjusted}
        />
      )}
    </section>
  )
}
