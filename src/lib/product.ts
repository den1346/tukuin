import type { TranslationKey } from '../i18n/context'

export type ProductType = 'standar' | 'jasa' | 'digital' | 'combo'

export const PRODUCT_TYPES: ProductType[] = ['standar', 'jasa', 'digital', 'combo']

export const TYPE_TINT: Record<ProductType, string> = {
  standar: 'bg-icon-bg',
  jasa: 'bg-surface-2',
  digital: 'bg-primary-soft',
  combo: 'bg-accent/50',
}

export const TYPE_LABEL_KEY: Record<ProductType, TranslationKey> = {
  standar: 'produk.typeStandar',
  jasa: 'kasir.typeJasa',
  digital: 'kasir.typeDigital',
  combo: 'kasir.typeCombo',
}

export function initialOf(name: string) {
  return name.trim().charAt(0).toUpperCase() || '?'
}
