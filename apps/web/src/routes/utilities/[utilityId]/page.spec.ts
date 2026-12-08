import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { monthYearLabel } from '$lib/format'
import * as utilitiesApi from '$lib/api/utilities'
import UtilityDetailPage from './+page.svelte'

vi.mock('$app/state', () => ({ page: { params: { utilityId: '3' } } }))
vi.mock('$lib/api/utilities', () => ({
  listUtilities: vi.fn().mockResolvedValue([
    {
      id: 3,
      name: 'Electricity',
      categoryId: null,
      frequency: 'monthly',
      dueOffsetDays: 14,
      dueOffsetBusinessDaysOnly: false,
      paidInAdvance: false,
      isActive: true,
    },
  ]),
  getUtilityTrend: vi.fn().mockResolvedValue({
    average: 120,
    latestAmount: 125,
    latestYear: 2026,
    latestMonth: 3,
    trend: 'up',
    months: [{ year: 2026, month: 3, amount: 125 }],
    nextDueOn: '2026-04-14',
  }),
  getUtilityBills: vi.fn().mockResolvedValue({ bills: [], monthlyShares: [] }),
  createUtility: vi.fn(),
  updateUtility: vi.fn(),
  deleteUtility: vi.fn(),
  upsertUtilityBill: vi.fn(),
  deleteUtilityBill: vi.fn(),
}))
vi.mock('$lib/api/categories', () => ({ listCategories: vi.fn().mockResolvedValue([]) }))
vi.mock('$lib/api/users', () => ({ listUsers: vi.fn().mockResolvedValue([]) }))

beforeEach(() => vi.clearAllMocks())

describe('Utility detail page', () => {
  it('renders the shared detail view plus the FY bill grid', async () => {
    render(UtilityDetailPage)

    expect(await screen.findByRole('heading', { name: 'Electricity' })).toBeInTheDocument()
    expect(await screen.findByText('Bills by financial year')).toBeInTheDocument()
  })

  it('opens the add-bill sheet for the current month from the page header', async () => {
    render(UtilityDetailPage)
    await screen.findByRole('heading', { name: 'Electricity' })
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: "Add this month's bill" }))

    const now = new Date()
    const label = monthYearLabel(now.getFullYear(), now.getMonth() + 1)
    expect(await screen.findByRole('button', { name: `Add ${label} bill` })).toBeInTheDocument()
  })

  it('labels the header action "Edit" when the current month already has a bill', async () => {
    const now = new Date()
    vi.mocked(utilitiesApi.getUtilityBills).mockResolvedValueOnce({
      bills: [
        {
          id: 21,
          utilityId: 3,
          year: now.getFullYear(),
          month: now.getMonth() + 1,
          amount: 88,
          notes: null,
          paid: false,
          receivedOn: null,
          createdAt: '',
          updatedAt: '',
        },
      ],
      monthlyShares: [],
    })
    render(UtilityDetailPage)
    await screen.findByRole('heading', { name: 'Electricity' })
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: "Edit this month's bill" }))

    expect(await screen.findByRole('button', { name: 'Save changes' })).toBeInTheDocument()
  })

  it('disables the header action when the current month is only covered by another bill', async () => {
    const now = new Date()
    const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    vi.mocked(utilitiesApi.getUtilityBills).mockResolvedValueOnce({
      bills: [],
      monthlyShares: [
        {
          year: now.getFullYear(),
          month: now.getMonth() + 1,
          amount: 30,
          billYear: previous.getFullYear(),
          billMonth: previous.getMonth() + 1,
        },
      ],
    })
    render(UtilityDetailPage)
    await screen.findByRole('heading', { name: 'Electricity' })

    const button = await screen.findByRole('button', {
      name: 'This month is covered by another bill',
    })
    expect(button).toBeDisabled()
  })
})
