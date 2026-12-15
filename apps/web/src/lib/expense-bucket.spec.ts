import { describe, expect, it } from 'vitest'
import { bucketLabel, isWealthBucket, WEALTH_BUCKETS } from './expense-bucket'

describe('expense buckets', () => {
  it('labels each bucket', () => {
    expect(bucketLabel('expense')).toBe('Spending')
    expect(bucketLabel('savings')).toBe('Savings')
    expect(bucketLabel('investment')).toBe('Investments')
  })

  it('treats savings and investment as wealth, spending as not', () => {
    expect(isWealthBucket('savings')).toBe(true)
    expect(isWealthBucket('investment')).toBe(true)
    expect(isWealthBucket('expense')).toBe(false)
  })

  it('exposes the wealth buckets in display order', () => {
    expect(WEALTH_BUCKETS).toEqual(['savings', 'investment'])
  })
})
