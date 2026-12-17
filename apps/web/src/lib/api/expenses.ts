import { api } from '$lib/api'
import type { ExpenseBucket } from '$lib/expense-bucket'

export interface Expense {
  id: number
  name: string
  /** Spending / savings / investment - see `$lib/expense-bucket`. */
  bucket: ExpenseBucket
  sortOrder: number
  budgetAmount: number | null
  /** Number of itemized budget lines - when > 0, budgetAmount is derived from them, not manually set. */
  budgetItemCount: number
  isRecurring: boolean
  /** Hides this expense from Monthly (and the Dashboard trend) entirely - e.g. Credit Card, whose spend already shows up under other expenses. */
  excludeFromBudget: boolean
  categoryId: number | null
  isActive: boolean
  isPaused: boolean
  isArchived: boolean
}

export interface ExpenseInput {
  name: string
  bucket?: ExpenseBucket
  sortOrder?: number
  budgetAmount?: number | null
  isRecurring?: boolean
  excludeFromBudget?: boolean
  categoryId?: number | null
  isActive?: boolean
  isPaused?: boolean
  isArchived?: boolean
}

export function listExpenses(opts?: {
  includeHidden?: boolean
  bucket?: ExpenseBucket | readonly ExpenseBucket[]
}) {
  const params = new URLSearchParams()
  if (opts?.includeHidden) params.set('includeHidden', 'true')
  if (opts?.bucket) {
    const buckets = Array.isArray(opts.bucket) ? opts.bucket : [opts.bucket]
    params.set('bucket', buckets.join(','))
  }
  const query = params.toString() ? `?${params.toString()}` : ''
  return api.get<Expense[]>(`/expenses${query}`)
}

export function getExpense(id: number) {
  return api.get<Expense>(`/expenses/${id}`)
}

export function createExpense(input: ExpenseInput) {
  return api.post<Expense>('/expenses', input)
}

export function updateExpense(id: number, input: Partial<ExpenseInput>) {
  return api.patch<Expense>(`/expenses/${id}`, input)
}

export function deleteExpense(id: number) {
  return api.delete<void>(`/expenses/${id}`)
}

export interface ExpensePayment {
  id: number
  expenseId: number
  year: number
  month: number
  paid: boolean
  createdAt: string
  updatedAt: string
}

export function upsertExpensePayment(
  expenseId: number,
  year: number,
  month: number,
  paid: boolean
) {
  return api.put<ExpensePayment>(`/expenses/${expenseId}/payments/${year}/${month}`, { paid })
}
