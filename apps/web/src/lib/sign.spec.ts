import { describe, expect, it } from 'vitest'
import { signOf, signedCurrency, toneForSign } from './sign'

describe('sign helpers', () => {
  it('classifies positive, negative and zero values', () => {
    expect(signOf(10)).toBe('positive')
    expect(signOf(-10)).toBe('negative')
    expect(signOf(0)).toBe('zero')
  })

  it('maps a sign to the StatCard tone, with zero staying neutral', () => {
    expect(toneForSign('positive')).toBe('positive')
    expect(toneForSign('negative')).toBe('negative')
    expect(toneForSign('zero')).toBe('default')
  })

  it('adds a plus sign to positive currency and leaves the rest alone', () => {
    expect(signedCurrency(100)).toBe('+$100.00')
    expect(signedCurrency(-100)).toBe('-$100.00')
    expect(signedCurrency(0)).toBe('$0.00')
  })
})
