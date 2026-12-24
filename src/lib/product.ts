import type { TranslationKey } from '../i18n/context'

export type ProductType = 'standar' | 'combo'

export const PRODUCT_TYPES: ProductType[] = ['standar', 'combo']

export const TYPE_TINT: Record<ProductType, string> = {
  standar: 'bg-icon-bg',
  combo: 'bg-accent/50',
}

export const TYPE_LABEL_KEY: Record<ProductType, TranslationKey> = {
  standar: 'produk.typeStandar',
  combo: 'kasir.typeCombo',
}

export function initialOf(name: string) {
  return name.trim().charAt(0).toUpperCase() || '?'
}
