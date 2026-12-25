import { useEffect, useRef, useState, type ReactNode } from 'react'
import { BarcodeScanner, type ScanResult } from '../components/BarcodeScanner'
import { Icon } from '../components/Icon'
import { Button, Chip, EmptyState, IconButton, Segmented } from '../components/ui'
import { loadBackupStatus } from '../db/backup'
import { dbQuery } from '../db/client'
import { createSale, type OrderType } from '../db/sales'
import type { StoreProfile } from '../db/settings'
import { useI18n } from '../i18n/context'
import { computeDiscount, type DiscountType } from '../lib/cart'
import {
  centsToMoneyInput,
  formatMoneyInputValue,
  parseMoneyInput,
  sanitizeMoneyInput,
} from '../lib/money'
import { DRIVE_EVENT } from '../lib/gdrive'
import { TYPE_TINT, initialOf, type ProductType } from '../lib/product'
import { orderLabelText, type ReceiptData } from '../lib/receipt'
import {
  availableStock,
  cartMaxQty,
  negativeComboParts,
  type ComboPart,
  type StockProduct,
} from '../lib/stock'
import {
  DEFAULT_UNIT,
  formatStockQty,
  itemNameWithUnit,
  sellFactor,
  sellUnitLabel,
  unitsFromRow,
  type ProductUnits,
} from '../lib/units'
import { PaymentSheet, ReceiptSheet, type PaymentMethod, type PayOutcome } from './KasirCheckout'

type KasirProduct = StockProduct & {
  name: string
  price: number
  barcode: string | null
  category_id: number | null
  units: ProductUnits
  parts: ComboPart[]
}
type ProductRow = {
  id: number
  name: string
  type: ProductType
  price: number
  stock: number | null
  barcode: string | null
  category_id: number | null
  unit: string
  package_name: string | null
  package_factor: number | null
  sell_by_package: number
}
type ComboPartRow = {
  combo_id: number
  component_id: number
  component_name: string
  portion: number
  component_stock: number | null
}
type Category = { id: number; name: string }
type CartItem = { product: KasirProduct; qty: number }

const SHEET_INPUT =
  'h-10 w-full rounded-[10px] border-[1.5px] border-ink bg-surface px-3 text-[16px] font-medium text-ink placeholder:font-normal placeholder:text-muted/70'

function ProductCard({
  product,
  qty,
  onAdd,
}: {
  product: KasirProduct
  qty: number
  onAdd: (product: KasirProduct) => void
}) {
  const { format, t } = useI18n()
  const stock = availableStock(product)
  const out = stock !== null && stock <= 0
  const sellLabel = sellUnitLabel(product.units)
  const negativeParts = negativeComboParts(product)
  const negativeNames = negativeParts
    .map((part) => part.name || `#${part.componentId}`)
    .join(', ')

  let badge: ReactNode
  if (stock === null) {
    badge = <span className="text-[10.5px] text-muted">{t('kasir.stockUnlimited')}</span>
  } else if (stock <= 0) {
    badge = (
      <span className="text-[10.5px] font-bold text-danger">
        {negativeParts.length > 0 ? t('kasir.stockNegative') : t('kasir.stockOut')}
      </span>
    )
  } else {
    const stockText =
      product.type === 'combo' ||
      (product.units.unit === DEFAULT_UNIT && !product.units.packageName)
        ? format.count(stock)
        : formatStockQty(stock * (product.unitFactor ?? 1), product.units, format.locale)
    badge = (
      <span className={`text-[10.5px] ${stock <= 5 ? 'font-bold text-danger' : 'text-muted'}`}>
        {t('kasir.stock', { count: stockText })}
      </span>
    )
  }

  return (
    <button
      type="button"
      onClick={() => onAdd(product)}
      disabled={out}
      className="relative flex flex-col gap-1.5 rounded-[16px] border-[1.5px] border-ink bg-surface p-2 text-left shadow-card transition-[transform,box-shadow] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none disabled:pointer-events-none disabled:opacity-45"
    >
      {qty > 0 && (
        <span className="absolute top-3 right-3 z-10 grid h-[22px] min-w-[22px] place-items-center rounded-full border-[1.5px] border-ink bg-primary px-1.5 text-[11px] font-extrabold text-on-primary">
          {qty}
        </span>
      )}
      <span
        className={`grid h-16 place-items-center rounded-[12px] border-[1.5px] border-ink font-display text-2xl font-extrabold ${TYPE_TINT[product.type]}`}
      >
        {initialOf(product.name)}
      </span>
      <span className="line-clamp-2 min-h-[2.5em] text-[12.5px] leading-[1.25] font-bold">
        {product.name}
      </span>
      <span className="flex flex-wrap items-baseline justify-between gap-x-1 gap-y-0.5">
        <span className="font-display text-[14px] font-extrabold tracking-[-.01em]">
          {format.money(product.price)}
          {sellLabel !== DEFAULT_UNIT && (
            <span className="text-[9.5px] font-bold text-muted">/{sellLabel}</span>
          )}
        </span>
        {badge}
      </span>
      {negativeParts.length > 0 && (
        <span className="line-clamp-2 text-[10px] leading-tight font-bold text-danger">
          {t('kasir.comboNegativeInfo', { name: negativeNames })}
        </span>
      )}
    </button>
  )
}

function CartSheet({
  items,
  itemCount,
  subtotal,
  discountType,
  discountInput,
  discountAmount,
  total,
  orderType,
  orderNote,
  maxQty,
  onClose,
  onClear,
  onInc,
  onDec,
  onDiscountType,
  onDiscountInput,
  onOrderType,
  onOrderNote,
  onCheckout,
}: {
  items: CartItem[]
  itemCount: number
  subtotal: number
  discountType: DiscountType
  discountInput: string
  discountAmount: number
  total: number
  orderType: OrderType | null
  orderNote: string
  maxQty: (product: KasirProduct) => number
  onClose: () => void
  onClear: () => void
  onInc: (product: KasirProduct) => void
  onDec: (product: KasirProduct) => void
  onDiscountType: (type: DiscountType) => void
  onDiscountInput: (raw: string) => void
  onOrderType: (type: OrderType | null) => void
  onOrderNote: (value: string) => void
  onCheckout: () => void
}) {
  const { format, t } = useI18n()
  const [orderOpen, setOrderOpen] = useState(false)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const orderSummary = orderLabelText(orderType, orderNote, t) ?? t('kasir.orderNone')

  const discountLabel =
    discountType === 'persen'
      ? `${t('kasir.discount')} ${Math.min(100, Number(discountInput || 0))}%`
      : t('kasir.discount')

  return (
    <div
      role="presentation"
      onClick={onClose}
      className="fixed inset-0 z-40 flex items-end justify-center bg-[rgba(20,13,8,.5)]"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('kasir.cartTitle')}
        onClick={(event) => event.stopPropagation()}
        className="sheet-enter flex max-h-[88dvh] w-full max-w-[430px] flex-col overflow-hidden rounded-t-[22px] border-[1.5px] border-b-0 border-ink bg-bg"
      >
        <div className="flex flex-none items-center gap-2 px-4 pt-3.5 pb-2">
          <h3 className="font-display text-[17px] font-extrabold">{t('kasir.cartTitle')}</h3>
          <span className="text-[11.5px] text-muted">
            {t('kasir.items', { count: format.count(itemCount) })}
          </span>
          <span className="flex-1" />
          <button
            type="button"
            onClick={onClear}
            className="px-2 py-1.5 text-xs font-semibold text-muted"
          >
            {t('kasir.clear')}
          </button>
          <IconButton icon="x" label={t('common.close')} size="sm" onClick={onClose} />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <button
            type="button"
            aria-expanded={orderOpen}
            onClick={() => setOrderOpen((open) => !open)}
            className="flex w-full items-center gap-2.5 rounded-[12px] border-[1.5px] border-ink bg-surface px-3 py-2.5 text-left"
          >
            <span className="grid size-8 flex-none place-items-center rounded-[10px] bg-surface-2 text-ink">
              <Icon name="receipt" className="size-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[12.5px] font-semibold">{t('kasir.orderLabel')}</span>
              <span className="block text-[11px] text-muted">{orderSummary}</span>
            </span>
            <Icon
              name="chev"
              className={`size-4 flex-none text-muted transition-transform ${orderOpen ? 'rotate-90' : ''}`}
            />
          </button>

          {orderOpen && (
            <div className="mt-2">
              <span className="block text-[11.5px] font-bold text-ink">
                {t('kasir.orderType')}
              </span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {(
                  [
                    ['dinein', 'kasir.orderDinein'],
                    ['takeaway', 'kasir.orderTakeaway'],
                  ] as const
                ).map(([value, key]) => (
                  <Chip
                    key={value}
                    active={orderType === value}
                    onClick={() => onOrderType(orderType === value ? null : value)}
                  >
                    {t(key)}
                  </Chip>
                ))}
              </div>
              <label
                htmlFor="order-note"
                className="mt-2.5 block text-[11.5px] font-bold text-ink"
              >
                {t('kasir.orderNote')}
              </label>
              <input
                id="order-note"
                value={orderNote}
                onChange={(event) => onOrderNote(event.target.value)}
                className={`${SHEET_INPUT} mt-1`}
                placeholder={t('kasir.orderNotePh')}
                autoComplete="off"
              />
            </div>
          )}

          <div className="mt-2.5">
            {items.map(({ product, qty }) => (
              <div
                key={product.id}
                className="flex items-center gap-2.5 border-b border-dashed border-line-soft py-2.5 last:border-b-0"
              >
                <span className="grid size-[34px] flex-none place-items-center rounded-[10px] border-[1.5px] border-ink bg-icon-bg font-display text-sm font-extrabold">
                  {initialOf(product.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-semibold">{product.name}</div>
                  <div className="num mt-px text-[11px] text-muted">
                    {format.money(product.price)}
                    {sellUnitLabel(product.units) !== DEFAULT_UNIT &&
                      `/${sellUnitLabel(product.units)}`}
                  </div>
                </div>
                <div className="flex flex-none items-center overflow-hidden rounded-full border-[1.5px] border-ink bg-surface">
                  <button
                    type="button"
                    aria-label={t('kasir.decrease')}
                    onClick={() => onDec(product)}
                    className="grid size-7 place-items-center text-ink active:bg-surface-2"
                  >
                    <Icon name="minus" className="size-3.5" />
                  </button>
                  <span className="num min-w-[22px] text-center text-[12.5px] font-extrabold">
                    {qty}
                  </span>
                  <button
                    type="button"
                    aria-label={t('kasir.increase')}
                    onClick={() => onInc(product)}
                    disabled={qty >= maxQty(product)}
                    className="grid size-7 place-items-center text-ink active:bg-surface-2 disabled:opacity-30"
                  >
                    <Icon name="plus" className="size-3.5" />
                  </button>
                </div>
                <div className="num flex-none text-right text-[12.5px] font-bold whitespace-nowrap">
                  {format.money(product.price * qty)}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-3.5 text-[10.5px] font-bold tracking-[.08em] text-muted uppercase">
            {t('kasir.discount')}
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            <Segmented
              value={discountType}
              onChange={onDiscountType}
              ariaLabel={t('kasir.discount')}
              options={[
                { value: 'nominal', label: t('kasir.discNominal') },
                { value: 'persen', label: t('kasir.discPercent') },
              ]}
            />
            <div className="flex h-[38px] min-w-0 flex-1 items-center gap-1 rounded-[12px] border-[1.5px] border-ink bg-surface px-2.5">
              {discountType === 'nominal' && format.currencyPrefix && (
                <span className="text-[12px] font-bold text-muted">{format.currencyPrefix}</span>
              )}
              <input
                value={
                  discountType === 'nominal'
                    ? formatMoneyInputValue(discountInput, format.locale)
                    : discountInput
                }
                onChange={(event) => onDiscountInput(event.target.value)}
                inputMode={discountType === 'nominal' ? 'decimal' : 'numeric'}
                placeholder="0"
                aria-label={t('kasir.discountInputLabel')}
                className="num min-w-0 flex-1 bg-transparent text-right text-[15px] font-bold text-ink outline-none placeholder:text-muted/70"
              />
              {discountType === 'persen' && (
                <span className="text-[12px] font-bold text-muted">%</span>
              )}
            </div>
          </div>

          <div className="mt-3.5 border-t border-dashed border-muted/60 pt-2.5">
            <div className="flex justify-between py-0.5 text-[12.5px] text-muted">
              <span>{t('kasir.subtotal')}</span>
              <span className="num font-semibold text-ink">{format.money(subtotal)}</span>
            </div>
            {discountAmount > 0 && (
              <div className="flex justify-between py-0.5 text-[12.5px] text-muted">
                <span>{discountLabel}</span>
                <span className="num">−{format.money(discountAmount)}</span>
              </div>
            )}
            <div className="flex items-baseline justify-between pt-1.5 text-[17px] font-extrabold">
              <span>{t('kasir.total')}</span>
              <span className="num">{format.money(total)}</span>
            </div>
          </div>
        </div>

        <div className="flex-none border-t-[1.5px] border-ink bg-bg px-4 pt-3 pb-[max(14px,env(safe-area-inset-bottom))]">
          <Button icon="wallet" onClick={onCheckout}>
            {t('kasir.pay')} · {format.money(total)}
          </Button>
        </div>
      </div>
    </div>
  )
}

export function KasirScreen({
  profile,
  onOpenBackup,
  active = true,
}: {
  profile: StoreProfile
  onOpenBackup: () => void
  active?: boolean
}) {
  const { format, t } = useI18n()
  const [products, setProducts] = useState<KasirProduct[] | null>(null)
  const [categories, setCategories] = useState<Category[]>([])
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<number | 'all'>('all')
  const [cart, setCart] = useState<Record<number, number>>({})
  const [sheetOpen, setSheetOpen] = useState(false)
  const [discountType, setDiscountType] = useState<DiscountType>('nominal')
  const [discountInputs, setDiscountInputs] = useState<Record<DiscountType, string>>({
    nominal: '',
    persen: '',
  })
  const discountInput = discountInputs[discountType]
  const [orderType, setOrderType] = useState<OrderType | null>(null)
  const [orderNote, setOrderNote] = useState('')
  const [scanOpen, setScanOpen] = useState(false)
  const [toast, setToast] = useState<{ text: string } | null>(null)
  const [payOpen, setPayOpen] = useState(false)
  const [receipt, setReceipt] = useState<ReceiptData | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [backupDue, setBackupDue] = useState(false)
  const wasActive = useRef(active)

  useEffect(() => {
    if (active && !wasActive.current) setRefreshKey((key) => key + 1)
    wasActive.current = active
  }, [active])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 2200)
    return () => clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    const reload = () => {
      loadBackupStatus().then(
        (status) => setBackupDue(status.due),
        () => {},
      )
    }
    window.addEventListener(DRIVE_EVENT, reload)
    return () => window.removeEventListener(DRIVE_EVENT, reload)
  }, [])

  useEffect(() => {
    let cancelled = false
    loadBackupStatus().then(
      (status) => {
        if (!cancelled) setBackupDue(status.due)
      },
      () => {
        if (!cancelled) setBackupDue(false)
      },
    )
    Promise.all([
      dbQuery<ProductRow>(
        `SELECT id, name, type, price, stock, barcode, category_id,
                unit, package_name, package_factor, sell_by_package
         FROM products
         WHERE active = 1 AND tampil_di_kasir = 1
         ORDER BY name COLLATE NOCASE`,
      ),
      dbQuery<Category>(
        `SELECT c.id, c.name
         FROM categories c
         WHERE EXISTS (
           SELECT 1 FROM products p
           WHERE p.category_id = c.id AND p.active = 1 AND p.tampil_di_kasir = 1
         )
         ORDER BY c.sort_order, c.name`,
      ),
      dbQuery<ComboPartRow>(
        `SELECT ci.combo_id, ci.component_id, c.name AS component_name, ci.portion,
                c.stock AS component_stock
         FROM combo_items ci
         JOIN products c ON c.id = ci.component_id
         JOIN products combo ON combo.id = ci.combo_id
         WHERE combo.active = 1 AND combo.tampil_di_kasir = 1`,
      ),
    ]).then(
      ([productRows, categoryRows, partRows]) => {
        if (cancelled) return
        const partsByCombo = new Map<number, ComboPart[]>()
        for (const row of partRows) {
          const parts = partsByCombo.get(row.combo_id) ?? []
          parts.push({
            componentId: row.component_id,
            name: row.component_name,
            portion: row.portion,
            stock: row.component_stock,
          })
          partsByCombo.set(row.combo_id, parts)
        }
        setProducts(
          productRows.map((row) => {
            const units = unitsFromRow(row)
            return {
              id: row.id,
              name: row.name,
              type: row.type,
              price: row.price,
              stock: row.stock,
              barcode: row.barcode,
              category_id: row.category_id,
              units,
              unitFactor: sellFactor(units),
              parts: partsByCombo.get(row.id) ?? [],
            }
          }),
        )
        setCategories(categoryRows)
      },
      () => {
        if (!cancelled) setProducts([])
      },
    )
    return () => {
      cancelled = true
    }
  }, [refreshKey])

  const list = products ?? []
  const byId = new Map(list.map((product) => [product.id, product]))
  const maxQty = (product: KasirProduct) => cartMaxQty(product, cart, byId)
  const trimmedQuery = query.trim().toLowerCase()
  const visible = list.filter((product) => {
    if (category !== 'all' && product.category_id !== category) return false
    if (!trimmedQuery) return true
    return (
      product.name.toLowerCase().includes(trimmedQuery) ||
      (product.barcode ?? '').toLowerCase().includes(trimmedQuery)
    )
  })

  const items: CartItem[] = list
    .filter((product) => (cart[product.id] ?? 0) > 0)
    .map((product) => ({ product, qty: cart[product.id] }))
  const itemCount = items.reduce((sum, item) => sum + item.qty, 0)
  const subtotal = items.reduce((sum, item) => sum + item.qty * item.product.price, 0)
  const discountValue =
    discountType === 'persen'
      ? Math.min(100, Math.max(0, Math.floor(Number(discountInput || 0))))
      : parseMoneyInput(discountInput)
  const discountAmount = computeDiscount(subtotal, discountType, discountValue)
  const total = subtotal - discountAmount

  const storeName = profile.name.trim() || 'Tukuin'

  const addToCart = (product: KasirProduct) => {
    if ((cart[product.id] ?? 0) >= cartMaxQty(product, cart, byId)) {
      setToast({ text: t('kasir.notEnoughStock', { name: product.name }) })
      return
    }
    setCart((prev) => {
      const current = prev[product.id] ?? 0
      if (current >= cartMaxQty(product, prev, byId)) return prev
      return { ...prev, [product.id]: current + 1 }
    })
  }

  const resetCartExtras = () => {
    setDiscountType('nominal')
    setDiscountInputs({ nominal: '', persen: '' })
    setOrderType(null)
    setOrderNote('')
  }

  const clearCart = () => {
    setCart({})
    setSheetOpen(false)
    resetCartExtras()
  }

  const changeQty = (product: KasirProduct, delta: number) => {
    if (delta < 0 && items.length === 1 && (cart[product.id] ?? 0) <= 1) {
      setCart({})
      setSheetOpen(false)
      return
    }
    if (delta > 0 && (cart[product.id] ?? 0) >= cartMaxQty(product, cart, byId)) {
      setToast({ text: t('kasir.notEnoughStock', { name: product.name }) })
      return
    }
    setCart((prev) => {
      const current = prev[product.id] ?? 0
      const limit = delta > 0 ? cartMaxQty(product, prev, byId) : Number.POSITIVE_INFINITY
      const next = Math.min(limit, Math.max(0, current + delta))
      const updated = { ...prev }
      if (next <= 0) delete updated[product.id]
      else updated[product.id] = next
      return updated
    })
  }

  const changeDiscountType = (next: DiscountType) => {
    if (next === discountType) return
    if (!discountInputs[next] && discountInput !== '') {
      if (next === 'persen') {
        const nominal = parseMoneyInput(discountInput)
        if (subtotal > 0 && nominal > 0) {
          const percent = Math.min(100, Math.floor((nominal / subtotal) * 100))
          if (percent > 0) {
            setDiscountInputs((prev) => ({ ...prev, persen: String(percent) }))
          }
        }
      } else {
        const percent = Math.min(100, Math.max(0, Math.floor(Number(discountInput || 0))))
        const nominal = computeDiscount(subtotal, 'persen', percent)
        if (nominal > 0) {
          setDiscountInputs((prev) => ({ ...prev, nominal: centsToMoneyInput(nominal) }))
        }
      }
    }
    setDiscountType(next)
  }

  const changeDiscountInput = (raw: string) => {
    if (discountType === 'persen') {
      let digits = raw.replace(/\D/g, '').slice(0, 3)
      if (digits !== '' && Number(digits) > 100) digits = '100'
      setDiscountInputs((prev) => ({ ...prev, persen: digits }))
      return
    }
    const nominal = sanitizeMoneyInput(raw, format.locale)
    setDiscountInputs((prev) => ({ ...prev, nominal }))
  }

  const handlePay = async (method: PaymentMethod, paid: number): Promise<PayOutcome> => {
    const hasDiscount = discountAmount > 0
    const note = orderNote.trim() || null
    const result = await createSale({
      items: items.map(({ product, qty }) => ({ productId: product.id, qty })),
      discountType: hasDiscount ? discountType : null,
      discountValue: hasDiscount ? discountValue : 0,
      paymentMethodId: method.id,
      paymentMethodName: method.name,
      paid,
      orderLabelType: orderType,
      orderLabel: note,
    })
    if (!result.ok) {
      if (result.code === 'insufficient_stock') {
        return { ok: false, message: t('kasir.notEnoughStock', { name: result.detail }) }
      }
      if (result.code === 'invalid_payment') {
        return { ok: false, message: t('kasir.payInvalid') }
      }
      return { ok: false, message: t('kasir.payError') }
    }
    setReceipt({
      code: result.code,
      createdAt: new Date().toISOString(),
      storeName,
      storeAddress: profile.address,
      storeWa: profile.wa,
      footer: profile.receiptFooter,
      items: items.map(({ product, qty }) => ({
        name: itemNameWithUnit(product.name, product.units),
        qty,
        price: product.price,
        subtotal: product.price * qty,
      })),
      subtotal,
      discountType: hasDiscount ? discountType : null,
      discountValue: hasDiscount ? discountValue : 0,
      discountAmount: result.discountAmount,
      total: result.total,
      paymentMethodName: method.name,
      isCash: method.is_cash === 1,
      paid,
      change: result.change,
      orderLabelType: orderType,
      orderLabel: note,
    })
    setPayOpen(false)
    setCart({})
    resetCartExtras()
    setRefreshKey((key) => key + 1)
    return { ok: true }
  }

  const handleScan = (raw: string): ScanResult => {
    const code = raw.trim()
    const lower = code.toLowerCase()
    const product = list.find(
      (item) => item.barcode && (item.barcode === code || item.barcode.toLowerCase() === lower),
    )
    if (!product) return { close: false, notice: t('kasir.scanNotFound') }
    if ((cart[product.id] ?? 0) >= cartMaxQty(product, cart, byId)) {
      return { close: false, notice: t('kasir.scanOutOfStock', { name: product.name }) }
    }
    addToCart(product)
    setScanOpen(false)
    setToast({ text: t('kasir.scanAdded', { name: product.name }) })
    return { close: true }
  }

  return (
    <section className="absolute inset-0 flex flex-col">
      <div className="flex-1 overflow-y-auto pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <header className="flex items-center gap-2.5 px-4 pt-4 pb-3">
          <div className="grid size-[42px] flex-none place-items-center rounded-[13px] border-[1.5px] border-ink bg-primary font-display text-lg font-extrabold text-on-primary shadow-card">
            {initialOf(storeName)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate font-display text-[15px] leading-tight font-bold">
              {storeName}
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted">
              <span className="size-[7px] flex-none rounded-full bg-primary shadow-[0_0_0_3px_var(--color-primary-soft)]" />
              {t('kasir.offline')}
            </div>
          </div>
        </header>

        <div className="flex items-center gap-2 px-4 pb-3">
          <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-[12px] border-[1.5px] border-ink bg-surface px-3 text-muted shadow-card">
            <Icon name="search" className="size-[17px] flex-none" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('kasir.searchPh')}
              aria-label={t('kasir.searchLabel')}
              autoComplete="off"
              spellCheck={false}
              className="min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-muted/85"
            />
          </label>
          <button
            type="button"
            onClick={() => setScanOpen(true)}
            aria-label={t('kasir.scan')}
            title={t('kasir.scan')}
            className="grid size-11 flex-none place-items-center rounded-[12px] border-[1.5px] border-ink bg-primary text-on-primary shadow-card transition-transform active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
          >
            <Icon name="scan" className="size-5" />
          </button>
        </div>

        {backupDue && (
          <div className="px-4 pb-3">
            <button
              type="button"
              onClick={onOpenBackup}
              className="flex w-full items-center gap-2.5 rounded-[12px] border-[1.5px] border-ink bg-accent px-3 py-2.5 text-left text-ink shadow-card transition-transform active:translate-x-px active:translate-y-px active:shadow-none"
            >
              <span className="grid size-8 flex-none place-items-center rounded-[9px] border-[1.5px] border-ink bg-surface text-ink">
                <Icon name="download" className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px] font-bold">
                  {t('kasir.backupReminder')}
                </span>
                <span className="block truncate text-[11px] text-ink/75">
                  {t('kasir.backupReminderSub')}
                </span>
              </span>
              <Icon name="chev" className="size-4 flex-none" />
            </button>
          </div>
        )}

        {categories.length > 0 && (
          <div
            role="group"
            aria-label={t('kasir.categoriesLabel')}
            className="flex gap-1.5 overflow-x-auto px-4 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <Chip active={category === 'all'} onClick={() => setCategory('all')}>
              {t('kasir.categoryAll')}
            </Chip>
            {categories.map((item) => (
              <Chip
                key={item.id}
                active={category === item.id}
                onClick={() => setCategory(item.id)}
              >
                {item.name}
              </Chip>
            ))}
          </div>
        )}

        {products === null ? (
          <div className="h-40" />
        ) : list.length === 0 ? (
          <div className="px-4">
            <EmptyState
              icon="cart"
              title={t('common.noProductsTitle')}
              text={t('kasir.emptyText')}
            />
          </div>
        ) : visible.length === 0 ? (
          <div className="px-4">
            <EmptyState
              icon="search"
              title={t('kasir.noMatchTitle')}
              text={t('kasir.noMatchText')}
            />
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 px-4">
            {visible.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                qty={cart[product.id] ?? 0}
                onAdd={addToCart}
              />
            ))}
          </div>
        )}
      </div>

      {itemCount > 0 && (
        <div className="mx-3.5 mb-2.5 flex flex-none items-center justify-between gap-2.5 rounded-[22px] border-[1.5px] border-ink bg-ink p-2 pl-[18px] text-on-primary">
          <div className="min-w-0 leading-tight">
            <div className="text-[11px] opacity-70">
              {t('kasir.items', { count: format.count(itemCount) })}
            </div>
            <div className="num text-base font-extrabold tracking-[-.01em]">
              {format.money(total)}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            className="flex flex-none items-center gap-1 rounded-[16px] bg-primary px-3.5 py-2.5 text-[12.5px] font-extrabold whitespace-nowrap text-on-primary active:scale-[.97]"
          >
            {t('kasir.viewCart')}
            <Icon name="chev" className="size-[15px]" />
          </button>
        </div>
      )}

      {sheetOpen && items.length > 0 && (
        <CartSheet
          items={items}
          itemCount={itemCount}
          subtotal={subtotal}
          discountType={discountType}
          discountInput={discountInput}
          discountAmount={discountAmount}
          total={total}
          orderType={orderType}
          orderNote={orderNote}
          maxQty={maxQty}
          onClose={() => setSheetOpen(false)}
          onClear={clearCart}
          onInc={(product) => changeQty(product, 1)}
          onDec={(product) => changeQty(product, -1)}
          onDiscountType={changeDiscountType}
          onDiscountInput={changeDiscountInput}
          onOrderType={setOrderType}
          onOrderNote={setOrderNote}
          onCheckout={() => {
            setSheetOpen(false)
            setPayOpen(true)
          }}
        />
      )}

      {payOpen && items.length > 0 && (
        <PaymentSheet
          total={total}
          onClose={() => setPayOpen(false)}
          onPay={handlePay}
        />
      )}

      {receipt && <ReceiptSheet receipt={receipt} onClose={() => setReceipt(null)} />}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="toast-enter pointer-events-none absolute bottom-[86px] left-1/2 z-30 max-w-[86%] -translate-x-1/2 rounded-full bg-ink px-3.5 py-2.5 text-center text-[11.5px] leading-snug font-semibold text-bg"
        >
          {toast.text}
        </div>
      )}

      {scanOpen && <BarcodeScanner onScan={handleScan} onClose={() => setScanOpen(false)} />}
    </section>
  )
}
