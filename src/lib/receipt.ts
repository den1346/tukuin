import type { OrderLabelType } from '../db/sales'
import type { TranslationKey, TranslationVars } from '../i18n/context'
import type { DiscountType } from './cart'
import type { Formatter } from './format'

export type ReceiptItem = { name: string; qty: number; price: number; subtotal: number }

export type ReceiptData = {
  code: string
  createdAt: string
  storeName: string
  storeAddress: string
  storeWa: string
  footer: string
  items: ReceiptItem[]
  subtotal: number
  discountType: DiscountType | null
  discountValue: number
  discountAmount: number
  total: number
  paymentMethodName: string
  isCash: boolean
  paid: number
  change: number
  orderLabelType: OrderLabelType | null
  orderLabel: string | null
}

type Translate = (key: TranslationKey, vars?: TranslationVars) => string

export function formatDateTime(iso: string, locale: string) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

export function orderLabelText(type: OrderLabelType | null, label: string | null, t: Translate) {
  const note = label?.trim()
  const parts: string[] = []
  if (type === 'dinein') parts.push(t('kasir.orderDinein'))
  else if (type === 'takeaway') parts.push(t('kasir.orderTakeaway'))
  if (note) parts.push(note)
  return parts.length > 0 ? parts.join(' · ') : null
}

export function paymentMethodLabel(name: string, isCash: boolean | number, t: Translate) {
  return isCash ? t('kasir.cashName') : name
}

export function discountLabel(
  data: Pick<ReceiptData, 'discountType' | 'discountValue'>,
  t: Translate,
) {
  return data.discountType === 'persen'
    ? `${t('kasir.discount')} ${data.discountValue}%`
    : t('kasir.discount')
}

export function buildReceiptText(
  data: ReceiptData,
  locale: string,
  format: Formatter,
  t: Translate,
) {
  const money = format.money
  const lines: string[] = [data.storeName]
  if (data.storeAddress) lines.push(data.storeAddress)
  if (data.storeWa) lines.push(`WA ${data.storeWa}`)
  lines.push('')
  lines.push(`${data.code} · ${formatDateTime(data.createdAt, locale)}`)
  const order = orderLabelText(data.orderLabelType, data.orderLabel, t)
  if (order) lines.push(`${t('kasir.orderLabel')}: ${order}`)
  lines.push('')
  for (const item of data.items) {
    lines.push(
      item.qty > 1
        ? `${item.name} x${item.qty} @ ${money(item.price)} = ${money(item.subtotal)}`
        : `${item.name} = ${money(item.subtotal)}`,
    )
  }
  lines.push('')
  lines.push(`${t('kasir.subtotal')}: ${money(data.subtotal)}`)
  if (data.discountAmount > 0) {
    lines.push(`${discountLabel(data, t)}: -${money(data.discountAmount)}`)
  }
  lines.push(`${t('kasir.total')}: ${money(data.total)}`)
  lines.push(
    `${t('kasir.paidVia', { method: paymentMethodLabel(data.paymentMethodName, data.isCash, t) })}: ${money(data.paid)}`,
  )
  if (data.isCash && data.change > 0) lines.push(`${t('kasir.change')}: ${money(data.change)}`)
  const footer = data.footer || t('kasir.receiptThanks')
  if (footer) {
    lines.push('')
    lines.push(footer)
  }
  return lines.join('\n')
}
