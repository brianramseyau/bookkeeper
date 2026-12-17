import { formatCurrency } from '$lib/format'

/** A shared positive/negative/zero read for money figures. */
export type Sign = 'positive' | 'negative' | 'zero'

export function signOf(value: number): Sign {
  return value > 0 ? 'positive' : value < 0 ? 'negative' : 'zero'
}

export function toneForSign(sign: Sign): 'positive' | 'negative' | 'default' {
  return sign === 'zero' ? 'default' : sign
}

/** A currency figure with an explicit `+` for a positive value (negatives keep `-`). */
export function signedCurrency(value: number): string {
  return `${value > 0 ? '+' : ''}${formatCurrency(value)}`
}
