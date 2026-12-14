/**
 * An Expense's bucket. Spending keeps every existing behaviour; savings and
 * investments are presented together as "Wealth" and are excluded from
 * spending/outgoing metrics, though they still reduce available cash.
 */
export type ExpenseBucket = 'expense' | 'savings' | 'investment'

export const EXPENSE_BUCKETS: readonly ExpenseBucket[] = ['expense', 'savings', 'investment']

export const WEALTH_BUCKETS: readonly ExpenseBucket[] = ['savings', 'investment']

export function isWealthBucket(bucket: ExpenseBucket): bucket is 'savings' | 'investment' {
  return bucket === 'savings' || bucket === 'investment'
}

export function bucketLabel(bucket: ExpenseBucket): string {
  if (bucket === 'savings') return 'Savings'
  if (bucket === 'investment') return 'Investments'
  return 'Spending'
}
