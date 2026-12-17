/**
 * What an Expense represents. Spending is the default and keeps every
 * existing behaviour; savings/investment rows are still tracked the same
 * way (budget, recurring, monthly actuals) but are not spending - they are
 * contributions to household wealth that still reduce available cash.
 */
export const EXPENSE_BUCKETS = ['expense', 'savings', 'investment'] as const

export type ExpenseBucket = (typeof EXPENSE_BUCKETS)[number]

/** The buckets the app presents together as "Wealth". */
export const WEALTH_BUCKETS = ['savings', 'investment'] as const satisfies readonly ExpenseBucket[]
