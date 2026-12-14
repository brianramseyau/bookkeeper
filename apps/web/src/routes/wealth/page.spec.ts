import { render, screen } from '@testing-library/svelte'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import WealthPage from './+page.svelte'

vi.mock('$lib/api/expenses', () => ({
  listExpenses: vi.fn().mockResolvedValue([]),
  getExpense: vi.fn(),
  createExpense: vi.fn(),
  updateExpense: vi.fn(),
  deleteExpense: vi.fn(),
}))
vi.mock('$lib/api/expense-actuals', () => ({ getExpenseTrend: vi.fn() }))
vi.mock('$lib/api/categories', () => ({ listCategories: vi.fn().mockResolvedValue([]) }))
vi.mock('$lib/api/users', () => ({ listUsers: vi.fn().mockResolvedValue([]) }))

beforeEach(() => vi.clearAllMocks())

describe('Wealth page', () => {
  it('renders the shared outgoings list for wealth', async () => {
    render(WealthPage)

    expect(await screen.findByRole('heading', { name: 'Wealth' })).toBeInTheDocument()
  })
})
