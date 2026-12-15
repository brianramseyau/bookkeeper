import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Category } from '$lib/api/categories'
import type { UserSummary } from '$lib/api/users'

vi.mock('$lib/api/expenses', () => ({
  listExpenses: vi.fn(),
  getExpense: vi.fn(),
  createExpense: vi.fn(),
  updateExpense: vi.fn(),
  deleteExpense: vi.fn(),
}))
vi.mock('$lib/api/expense-actuals', () => ({ getExpenseTrend: vi.fn() }))

import * as expensesApi from '$lib/api/expenses'
import * as actualsApi from '$lib/api/expense-actuals'
import { wealthAdapter, type WealthRow } from './wealth'
import type { OutgoingContext } from './types'

const ctx: OutgoingContext = {
  categories: [
    {
      id: 5,
      name: 'Insurance',
      color: null,
      sortOrder: 0,
      parentId: null,
      isActive: true,
      isArchived: false,
      isSystem: false,
    },
  ] as Category[],
  users: [
    { id: 1, fullName: 'Adam', email: 'a@test.local', displayColor: null, initials: 'A' },
  ] as UserSummary[],
}

const trend = {
  average: 50,
  latestAmount: 60,
  latestYear: 2026,
  latestMonth: 3,
  trend: 'up' as const,
  months: [{ year: 2026, month: 3, amount: 60 }],
}

const item: WealthRow = {
  id: 4,
  name: 'Shares',
  bucket: 'investment',
  sortOrder: 0,
  budgetAmount: 250,
  budgetItemCount: 0,
  isRecurring: true,
  excludeFromBudget: false,
  categoryId: 5,
  isActive: true,
  isPaused: false,
  isArchived: false,
}

beforeEach(() => vi.clearAllMocks())

describe('wealthAdapter', () => {
  it('lists only wealth buckets and attaches trends', async () => {
    vi.mocked(expensesApi.listExpenses).mockResolvedValue([item as never])
    vi.mocked(actualsApi.getExpenseTrend).mockResolvedValue(trend as never)

    const rows = await wealthAdapter.list({ includeHidden: true })

    expect(expensesApi.listExpenses).toHaveBeenCalledWith({
      includeHidden: true,
      bucket: ['savings', 'investment'],
    })
    expect(rows[0]?.trend).toEqual(trend)
  })

  it('groups by bucket with Savings before Investments', () => {
    const grouping = wealthAdapter.grouping!
    expect(grouping.key({ bucket: 'investment' } as never, ctx)).toBe('investment')
    expect(grouping.label?.('savings', ctx)).toBe('Savings')
    expect(grouping.label?.('investment', ctx)).toBe('Investments')
  })

  it('creates and updates with the bucket and contribution from the form', async () => {
    vi.mocked(expensesApi.createExpense).mockResolvedValue(item)
    vi.mocked(expensesApi.updateExpense).mockResolvedValue(item)

    await wealthAdapter.create({
      name: 'Shares',
      bucket: 'investment',
      categoryId: '5',
      budgetAmount: '250',
      isRecurring: true,
    })
    expect(expensesApi.createExpense).toHaveBeenCalledWith({
      name: 'Shares',
      bucket: 'investment',
      categoryId: 5,
      budgetAmount: 250,
      isRecurring: true,
    })

    await wealthAdapter.update(
      4,
      {
        name: 'Shares',
        bucket: 'savings',
        categoryId: '',
        budgetAmount: '',
        isRecurring: false,
      },
      item
    )
    expect(expensesApi.updateExpense).toHaveBeenCalledWith(4, {
      name: 'Shares',
      bucket: 'savings',
      categoryId: null,
      isRecurring: false,
      budgetAmount: null,
    })
  })

  it('does not send a contribution target when itemised plan lines own it', async () => {
    const grouped: WealthRow = { ...item, budgetItemCount: 2 }
    vi.mocked(expensesApi.updateExpense).mockResolvedValue(grouped)

    await wealthAdapter.update(
      4,
      {
        name: 'Shares',
        bucket: 'investment',
        categoryId: '5',
        budgetAmount: '999',
        isRecurring: true,
      },
      grouped
    )
    expect(expensesApi.updateExpense).toHaveBeenCalledWith(4, {
      name: 'Shares',
      bucket: 'investment',
      categoryId: 5,
      isRecurring: true,
    })
    expect(wealthAdapter.editFieldsFor?.(grouped).map((field) => field.key)).not.toContain(
      'budgetAmount'
    )
  })

  it('rejects a spending item opened through a Wealth URL', async () => {
    vi.mocked(expensesApi.getExpense).mockResolvedValue({ ...item, bucket: 'expense' } as never)
    await expect(wealthAdapter.get(4)).rejects.toThrow('not a wealth item')
  })

  it('wires detail operations and uses contribution wording', async () => {
    vi.mocked(expensesApi.getExpense).mockResolvedValue(item)
    vi.mocked(actualsApi.getExpenseTrend).mockResolvedValue(trend as never)
    vi.mocked(expensesApi.deleteExpense).mockResolvedValue(undefined as never)

    await wealthAdapter.get(4)
    await wealthAdapter.remove(4)
    expect(wealthAdapter.href(item)).toBe('/wealth/4')
    expect(wealthAdapter.subtitle(item, ctx)).toBe('Recurring, Investments, Insurance')
    expect(wealthAdapter.stats(item, trend, ctx).map((stat) => stat.label)).toEqual([
      'Monthly contribution',
      'Type',
      'Category',
      'Latest contribution',
      '12-month average',
    ])
  })
})
