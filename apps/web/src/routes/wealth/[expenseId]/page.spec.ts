import { render, screen } from '@testing-library/svelte'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import WealthDetailPage from './+page.svelte'

vi.mock('$app/state', () => ({ page: { params: { expenseId: '1' } } }))
vi.mock('$lib/api/expenses', () => ({
  getExpense: vi.fn().mockResolvedValue({
    id: 1,
    name: 'Savings',
    bucket: 'savings',
    sortOrder: 0,
    budgetAmount: 500,
    budgetItemCount: 0,
    isRecurring: true,
    excludeFromBudget: false,
    categoryId: null,
    isActive: true,
    isPaused: false,
    isArchived: false,
  }),
  listExpenses: vi.fn(),
  createExpense: vi.fn(),
  updateExpense: vi.fn(),
  deleteExpense: vi.fn(),
}))
vi.mock('$lib/api/expense-actuals', () => ({
  listExpenseActuals: vi.fn().mockResolvedValue([]),
  getExpenseTrend: vi.fn().mockResolvedValue({
    average: 500,
    latestAmount: 500,
    latestYear: 2026,
    latestMonth: 3,
    trend: 'flat',
    months: [{ year: 2026, month: 3, amount: 500 }],
  }),
  createExpenseActual: vi.fn(),
  updateExpenseActual: vi.fn(),
  deleteExpenseActual: vi.fn(),
}))
vi.mock('$lib/api/expense-budget-items', () => ({
  listExpenseBudgetItems: vi.fn().mockResolvedValue([]),
  createExpenseBudgetItem: vi.fn(),
  updateExpenseBudgetItem: vi.fn(),
  deleteExpenseBudgetItem: vi.fn(),
}))
vi.mock('$lib/api/categories', () => ({ listCategories: vi.fn().mockResolvedValue([]) }))
vi.mock('$lib/api/users', () => ({ listUsers: vi.fn().mockResolvedValue([]) }))

beforeEach(() => vi.clearAllMocks())

describe('Wealth detail page', () => {
  it('renders the shared detail view with contribution wording', async () => {
    render(WealthDetailPage)

    expect(await screen.findByRole('heading', { name: 'Savings' })).toBeInTheDocument()
    expect(await screen.findByText('Contribution plan')).toBeInTheDocument()
    expect(screen.getByText('Contribution history')).toBeInTheDocument()
  })
})
