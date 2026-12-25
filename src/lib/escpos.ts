import { paymentMethodLabel, type ReceiptData } from './receipt'
import type { Formatter } from './format'
import type { TranslationKey, TranslationVars } from '../i18n/context'

export type PaperWidth = 58 | 80

type Translate = (key: TranslationKey, vars?: TranslationVars) => string

const ESC = 0x1b
const GS = 0x1d
const LF = 0x0a

const CP437: Record<string, number> = {
  'Ç': 0x80, 'ü': 0x81, 'é': 0x82, 'â': 0x83, 'ä': 0x84, 'à': 0x85, 'å': 0x86, 'ç': 0x87,
  'ê': 0x88, 'ë': 0x89, 'è': 0x8a, 'ï': 0x8b, 'î': 0x8c, 'ì': 0x8d, 'Ä': 0x8e, 'Å': 0x8f,
  'É': 0x90, 'æ': 0x91, 'Æ': 0x92, 'ô': 0x93, 'ö': 0x94, 'ò': 0x95, 'û': 0x96, 'ù': 0x97,
  'ÿ': 0x98, 'Ö': 0x99, 'Ü': 0x9a, '¢': 0x9b, '£': 0x9c, '¥': 0x9d, '₧': 0x9e, 'ƒ': 0x9f,
  'á': 0xa0, 'í': 0xa1, 'ó': 0xa2, 'ú': 0xa3, 'ñ': 0xa4, 'Ñ': 0xa5, 'ª': 0xa6, 'º': 0xa7,
  '¿': 0xa8, '⌐': 0xa9, '¬': 0xaa, '½': 0xab, '¼': 0xac, '¡': 0xad, '«': 0xae, '»': 0xaf,
  '░': 0xb0, '▒': 0xb1, '▓': 0xb2, '│': 0xb3, '┤': 0xb4, '╡': 0xb5, '╢': 0xb6, '╖': 0xb7,
  '╕': 0xb8, '╣': 0xb9, '║': 0xba, '╗': 0xbb, '╝': 0xbc, '╜': 0xbd, '╛': 0xbe, '┐': 0xbf,
  '└': 0xc0, '┴': 0xc1, '┬': 0xc2, '├': 0xc3, '─': 0xc4, '┼': 0xc5, '╞': 0xc6, '╟': 0xc7,
  '╚': 0xc8, '╔': 0xc9, '╩': 0xca, '╦': 0xcb, '╠': 0xcc, '═': 0xcd, '╬': 0xce, '╧': 0xcf,
  '╨': 0xd0, '╤': 0xd1, '╥': 0xd2, '╙': 0xd3, '╘': 0xd4, '╒': 0xd5, '╓': 0xd6, '╫': 0xd7,
  '╪': 0xd8, '┘': 0xd9, '┌': 0xda, '█': 0xdb, '▄': 0xdc, '▌': 0xdd, '▐': 0xde, '▀': 0xdf,
  'α': 0xe0, 'ß': 0xe1, 'Γ': 0xe2, 'π': 0xe3, 'Σ': 0xe4, 'σ': 0xe5, 'µ': 0xe6, 'τ': 0xe7,
  'Φ': 0xe8, 'Θ': 0xe9, 'Ω': 0xea, 'δ': 0xeb, '∞': 0xec, 'φ': 0xed, 'ε': 0xee, '∩': 0xef,
  '≡': 0xf0, '±': 0xf1, '≥': 0xf2, '≤': 0xf3, '⌠': 0xf4, '⌡': 0xf5, '÷': 0xf6, '≈': 0xf7,
  '°': 0xf8, '∙': 0xf9, '·': 0xfa, '√': 0xfb, 'ⁿ': 0xfc, '²': 0xfd, '■': 0xfe, '\u00a0': 0xff,
}

const TRANSLITERATE: Record<string, string> = {
  '×': 'x',
  '–': '-',
  '—': '-',
  '−': '-',
  '…': '...',
  '•': '-',
  '’': "'",
  '‘': "'",
  '“': '"',
  '”': '"',
  '→': '->',
  '←': '<-',
  '€': 'EUR',
  '✓': 'v',
  '©': '(c)',
  '®': '(R)',
  '™': 'TM',
  '★': '*',
  '☆': '*',
  '♥': '<3',
  'đ': 'd',
  'Đ': 'D',
  'ø': 'o',
  'Ø': 'O',
  'ł': 'l',
  'Ł': 'L',
  'œ': 'oe',
  'Œ': 'OE',
  'þ': 'th',
  'Þ': 'Th',
  'ð': 'd',
  'Ð': 'D',
  'ı': 'i',
  'İ': 'I',
}

export function paperColumns(width: PaperWidth): number {
  return width === 80 ? 42 : 32
}

export function condensedPaperColumns(width: PaperWidth): number {
  return width === 80 ? 56 : 42
}

function toPrintable(text: string): string {
  let result = ''
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    if (char === '\r') continue
    if (char === '\t') {
      result += ' '
      continue
    }
    if (code < 0x20 || code === 0x7f) {
      result += code === LF ? '\n' : '?'
      continue
    }
    if (
      (code >= 0x300 && code <= 0x36f) ||
      code === 0x200b ||
      code === 0x200c ||
      code === 0x200d ||
      code === 0xfe0f ||
      code === 0xfeff
    ) {
      continue
    }
    if (code < 0x80 || char in CP437) {
      result += char
      continue
    }
    const mapped = TRANSLITERATE[char]
    if (mapped !== undefined) {
      result += mapped
      continue
    }
    const base = char.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    if (
      base !== '' &&
      base !== char &&
      Array.from(base).every((item) => (item.codePointAt(0) ?? 0) < 0x80)
    ) {
      result += base
      continue
    }
    result += '?'
  }
  return result
}

export function encodeEscPosText(text: string): Uint8Array {
  const printable = toPrintable(text)
  const bytes: number[] = []
  for (const char of printable) {
    const code = char.codePointAt(0) ?? 0
    if (code < 0x80) {
      bytes.push(code)
      continue
    }
    bytes.push(CP437[char] ?? 0x3f)
  }
  return Uint8Array.from(bytes)
}

function charCount(value: string) {
  return Array.from(value).length
}

export function wrapEscPosText(text: string, width: number): string[] {
  const max = Math.max(1, Math.floor(width))
  const out: string[] = []
  for (const rawLine of text.replace(/\r/g, '').split('\n')) {
    const line = toPrintable(rawLine)
    if (line.trim() === '') {
      out.push('')
      continue
    }
    let current = ''
    for (const word of line.split(/\s+/).filter(Boolean)) {
      const chars = Array.from(word)
      if (chars.length > max) {
        if (current) {
          out.push(current)
          current = ''
        }
        let rest = chars
        while (rest.length > max) {
          out.push(rest.slice(0, max).join(''))
          rest = rest.slice(max)
        }
        current = rest.join('')
        continue
      }
      if (!current) {
        current = word
      } else if (charCount(current) + 1 + chars.length <= max) {
        current += ` ${word}`
      } else {
        out.push(current)
        current = word
      }
    }
    if (current) out.push(current)
  }
  return out.length > 0 ? out : ['']
}

class EscPosWriter {
  private readonly bytes: number[] = [ESC, 0x40]
  private align: 'left' | 'center' = 'left'
  private bold = false
  private font: 'normal' | 'condensed' = 'normal'
  private readonly width: number
  private readonly condensedWidth: number

  constructor(width: number, condensedWidth = width) {
    this.width = width
    this.condensedWidth = condensedWidth
  }

  private setAlign(align: 'left' | 'center') {
    if (this.align === align) return
    this.align = align
    this.bytes.push(ESC, 0x61, align === 'center' ? 0x01 : 0x00)
  }

  private setBold(bold: boolean) {
    if (this.bold === bold) return
    this.bold = bold
    this.bytes.push(ESC, 0x45, bold ? 0x01 : 0x00)
  }

  private setFont(font: 'normal' | 'condensed') {
    if (this.font === font) return
    this.font = font
    this.bytes.push(ESC, 0x4d, font === 'condensed' ? 0x01 : 0x00)
  }

  private emitLine(
    text: string,
    options: { align?: 'left' | 'center'; bold?: boolean } | undefined,
    font: 'normal' | 'condensed',
  ) {
    this.setAlign(options?.align ?? 'left')
    this.setBold(Boolean(options?.bold))
    this.setFont(font)
    this.bytes.push(...encodeEscPosText(text), LF)
  }

  line(text: string, options?: { align?: 'left' | 'center'; bold?: boolean }) {
    this.emitLine(text, options, 'normal')
  }

  wrapped(text: string, options?: { align?: 'left' | 'center'; bold?: boolean }) {
    const printable = toPrintable(text).replace(/\r/g, '')
    for (const rawLine of printable.split('\n')) {
      if (rawLine.trim() === '') {
        this.emitLine('', options, 'normal')
        continue
      }
      const normalLines = wrapEscPosText(rawLine, this.width)
      if (normalLines.length === 1 || this.condensedWidth <= this.width) {
        for (const line of normalLines) this.emitLine(line, options, 'normal')
        continue
      }
      const condensedLines = wrapEscPosText(rawLine, this.condensedWidth)
      for (const line of condensedLines) this.emitLine(line, options, 'condensed')
    }
  }

  column(left: string, right: string, options?: { bold?: boolean }) {
    const rawRight = toPrintable(right)
    const rightText = rawRight.includes('\n')
      ? rawRight.replace(/\s*\n\s*/g, ' ').trim()
      : rawRight
    const rightLen = charCount(rightText)
    const leftText = toPrintable(left)
    if (rightLen === 0) {
      this.wrapped(leftText, options)
      return
    }
    if (rightLen >= this.width) {
      this.wrapped(leftText, options)
      this.wrapped(rightText, options)
      return
    }
    const leftWidth = this.width - rightLen - 1
    const condensedLeftWidth = this.condensedWidth - rightLen - 1
    const fitsNormal =
      !leftText.includes('\n') && charCount(leftText) <= leftWidth
    if (fitsNormal) {
      const gap = Math.max(1, this.width - charCount(leftText) - rightLen)
      this.line(`${leftText}${' '.repeat(gap)}${rightText}`, options)
      return
    }
    if (condensedLeftWidth >= 8 && this.condensedWidth > this.width) {
      const leftLines = wrapEscPosText(leftText, condensedLeftWidth)
      const last = leftLines.pop() ?? ''
      for (const line of leftLines) this.emitLine(line, options, 'condensed')
      const gap = Math.max(1, this.condensedWidth - charCount(last) - rightLen)
      this.emitLine(`${last}${' '.repeat(gap)}${rightText}`, options, 'condensed')
      return
    }
    if (leftWidth < 8) {
      this.wrapped(leftText, options)
      const pad = Math.max(0, this.width - rightLen)
      this.line(`${' '.repeat(pad)}${rightText}`, options)
      return
    }
    const leftLines = wrapEscPosText(leftText, leftWidth)
    const last = leftLines.pop() ?? ''
    for (const line of leftLines) this.line(line, options)
    const gap = Math.max(1, this.width - charCount(last) - rightLen)
    this.line(`${last}${' '.repeat(gap)}${rightText}`, options)
  }

  finish(): Uint8Array {
    this.setAlign('left')
    this.setBold(false)
    this.setFont('normal')
    this.bytes.push(ESC, 0x64, 0x03)
    this.bytes.push(GS, 0x56, 0x42, 0x00)
    return Uint8Array.from(this.bytes)
  }
}

function formatDateTimeLocal(iso: string, locale: string) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

export type OrderTicketData = Pick<
  ReceiptData,
  'storeName' | 'createdAt' | 'orderLabelType' | 'orderLabel'
> & {
  items: { name: string; qty: number }[]
}

function orderText(
  data: Pick<ReceiptData, 'orderLabelType' | 'orderLabel'>,
  t: Translate,
) {
  const note = data.orderLabel?.trim()
  const parts: string[] = []
  if (data.orderLabelType === 'dinein') parts.push(t('kasir.orderDinein'))
  else if (data.orderLabelType === 'takeaway') parts.push(t('kasir.orderTakeaway'))
  if (note) parts.push(note)
  return parts.length > 0 ? parts.join(' · ') : null
}

function discountLabelLocal(data: ReceiptData, t: Translate) {
  return data.discountType === 'persen'
    ? `${t('kasir.discount')} ${data.discountValue}%`
    : t('kasir.discount')
}

export function buildReceiptEscPos(
  data: ReceiptData,
  options: { width: PaperWidth; locale: string; format: Formatter; t: Translate },
): Uint8Array {
  const { width, locale, format, t } = options
  const w = new EscPosWriter(paperColumns(width), condensedPaperColumns(width))

  w.wrapped(data.storeName, { align: 'center', bold: true })
  if (data.storeAddress) w.wrapped(data.storeAddress, { align: 'center' })
  if (data.storeWa) w.wrapped(`WA ${data.storeWa}`, { align: 'center' })
  w.line('')

  const when = formatDateTimeLocal(data.createdAt, locale)
  w.wrapped(when ? `${data.code} · ${when}` : data.code)
  const order = orderText(data, t)
  if (order) w.wrapped(`${t('kasir.orderLabel')}: ${order}`)
  w.line('')

  for (const item of data.items) {
    w.column(item.name, format.money(item.subtotal))
    if (item.qty > 1) {
      w.wrapped(`  ${format.count(item.qty)} x ${format.money(item.price)}`)
    }
  }
  w.line('-'.repeat(paperColumns(width)))
  w.column(t('kasir.subtotal'), format.money(data.subtotal))
  if (data.discountAmount > 0) {
    w.column(discountLabelLocal(data, t), `-${format.money(data.discountAmount)}`)
  }
  w.column(t('kasir.total'), format.money(data.total), { bold: true })
  w.column(
    t('kasir.paidVia', { method: paymentMethodLabel(data.paymentMethodName, data.isCash, t) }),
    format.money(data.paid),
  )
  if (data.isCash && data.change > 0) {
    w.column(t('kasir.change'), format.money(data.change))
  }
  const footer = data.footer || t('kasir.receiptThanks')
  if (footer) {
    w.line('')
    w.wrapped(footer, { align: 'center' })
  }
  return w.finish()
}

export function buildOrderEscPos(
  data: OrderTicketData,
  options: { width: PaperWidth; locale: string; t: Translate },
): Uint8Array {
  const { width, locale, t } = options
  const w = new EscPosWriter(paperColumns(width), condensedPaperColumns(width))

  if (data.storeName) w.wrapped(data.storeName, { align: 'center' })
  w.wrapped(t('kasir.orderTicketTitle'), { align: 'center', bold: true })
  w.line('')

  const order = orderText(data, t)
  if (order) w.wrapped(`${t('kasir.orderLabel')}: ${order}`, { bold: true })
  const when = formatDateTimeLocal(data.createdAt, locale)
  if (when) w.wrapped(t('kasir.orderPrintedAt', { when }))
  w.line('-'.repeat(paperColumns(width)))
  for (const item of data.items) {
    w.wrapped(`${item.qty}x ${item.name}`, { bold: true })
  }
  w.line('-'.repeat(paperColumns(width)))
  return w.finish()
}

export function buildTestPrintEscPos(options: {
  width: PaperWidth
  title: string
  lines: string[]
}): Uint8Array {
  const w = new EscPosWriter(
    paperColumns(options.width),
    condensedPaperColumns(options.width),
  )
  w.wrapped(options.title, { align: 'center', bold: true })
  w.line('')
  for (const line of options.lines) w.wrapped(line)
  w.line('')
  return w.finish()
}
