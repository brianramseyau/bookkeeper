import { fireEvent, render, screen, waitFor } from '@testing-library/svelte'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { goto } from '$app/navigation'
import { page } from '$app/state'
import { getDashboardSummary, type DashboardSummary } from '$lib/api/dashboard'
import { ApiError } from '$lib/api'
import { authState } from '$lib/stores/auth.svelte'
import { monthState } from '$lib/stores/month.svelte'
import DashboardPage from './+page.svelte'

vi.mock('$app/navigation', () => ({ goto: vi.fn(), replaceState: vi.fn() }))
vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/') } }))
vi.mock('$lib/api/dashboard', () => ({ getDashboardSummary: vi.fn() }))

// SvelteKit's real `Page.url` type brands `pathname` with a union of the
// app's known routes - the mock above is a plain URL, so route it through a
// cast here rather than fighting that type at every call site below.
function setPageUrl(url: string) {
  page.url = new URL(url) as unknown as typeof page.url
}

const baseForecast: DashboardSummary['forecast'] = {
  start: { year: 2026, month: 4 },
  end: { year: 2027, month: 3 },
  inflationRate: 0.03,
  openingBalance: 0,
  openingBalanceSet: false,
  months: [],
  totals: {
    income: 0,
    expenses: 0,
    wealth: 0,
    net: 0,
    bills: 0,
    subscriptions: 0,
    utilities: 0,
    spending: 0,
  },
  closingPosition: 0,
}

const baseSummary: DashboardSummary = {
  currentMonth: {
    year: 2026,
    month: 3,
    projectedNet: 500,
    actualNet: -50,
    wealthProjected: 0,
    wealthActual: 0,
  },
  upcomingBills: [],
  monthlyExpenses: [],
  monthlyWealth: [],
  categoryBreakdown: [],
  totalIncome: 0,
  monthlyIncome: [],
  totalWealth: 0,
  forecast: baseForecast,
}

describe('dashboard page', () => {
  beforeEach(() => {
    // Fixes "now" so isCurrentMonth/"This Month" behave deterministically -
    // matches baseSummary's currentMonth of March 2026.
    vi.setSystemTime(new Date('2026-03-15T00:00:00.000Z'))
    setPageUrl('http://localhost/dashboard')
    // The shared month carries across page mounts within a session, so reset
    // it per test rather than letting one test's navigation leak into the next.
    monthState.year = 2026
    monthState.month = 3
    vi.mocked(getDashboardSummary).mockReset()
    authState.user = {
      id: 1,
      fullName: 'Brian',
      email: 'brian@example.com',
      displayColor: null,
      initials: 'B',
    }
  })

  it('greets the user by full name', async () => {
    vi.mocked(getDashboardSummary).mockResolvedValue(baseSummary)
    render(DashboardPage)
    expect(screen.getByText('Welcome, Brian')).toBeInTheDocument()
  })

  it('falls back to email when the user has no full name', async () => {
    authState.user = {
      id: 1,
      fullName: null,
      email: 'brian@example.com',
      displayColor: null,
      initials: 'B',
    }
    vi.mocked(getDashboardSummary).mockResolvedValue(baseSummary)
    render(DashboardPage)
    expect(screen.getByText('Welcome, brian@example.com')).toBeInTheDocument()
  })

  it('shows a loading state before data arrives', () => {
    vi.mocked(getDashboardSummary).mockReturnValue(new Promise(() => {}))
    render(DashboardPage)
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
  })

  it('shows an API error message on failure', async () => {
    vi.mocked(getDashboardSummary).mockRejectedValue(new ApiError(500, 'Server exploded'))
    render(DashboardPage)
    expect(await screen.findByText('Server exploded')).toBeInTheDocument()
  })

  it('shows a generic error message for a non-API failure', async () => {
    vi.mocked(getDashboardSummary).mockRejectedValue(new Error('boom'))
    render(DashboardPage)
    expect(await screen.findByText('Failed to load dashboard')).toBeInTheDocument()
  })

  it('shows the "Right now" and "Over time" zones', async () => {
    vi.mocked(getDashboardSummary).mockResolvedValue(baseSummary)
    render(DashboardPage)

    expect(await screen.findByRole('heading', { name: 'Right now' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Over time' })).toBeInTheDocument()
  })

  it('shows the next 12 months forecast', async () => {
    vi.mocked(getDashboardSummary).mockResolvedValue({
      ...baseSummary,
      totalIncome: 14000,
      totalWealth: 1000,
      monthlyExpenses: [
        { year: 2025, month: 4, total: 7000 / 12 },
        { year: 2025, month: 5, total: 7000 / 12 },
        { year: 2025, month: 6, total: 7000 / 12 },
        { year: 2025, month: 7, total: 7000 / 12 },
        { year: 2025, month: 8, total: 7000 / 12 },
        { year: 2025, month: 9, total: 7000 / 12 },
        { year: 2025, month: 10, total: 7000 / 12 },
        { year: 2025, month: 11, total: 7000 / 12 },
        { year: 2025, month: 12, total: 7000 / 12 },
        { year: 2026, month: 1, total: 7000 / 12 },
        { year: 2026, month: 2, total: 7000 / 12 },
        { year: 2026, month: 3, total: 7000 / 12 },
      ],
      forecast: {
        start: { year: 2026, month: 4 },
        end: { year: 2027, month: 3 },
        inflationRate: 0.03,
        openingBalance: 0,
        openingBalanceSet: false,
        months: Array.from({ length: 12 }, (_, index) => ({
          year: index < 9 ? 2026 : 2027,
          month: ((3 + index) % 12) + 1,
          income: 1000,
          expenses: 500,
          bills: 200,
          subscriptions: 50,
          utilities: 50,
          spending: 200,
          wealth: 0,
          net: 500,
          position: 500 * (index + 1),
        })),
        totals: {
          income: 12000,
          expenses: 6000,
          wealth: 0,
          net: 6000,
          bills: 2400,
          subscriptions: 600,
          utilities: 600,
          spending: 2400,
        },
        closingPosition: 6000,
      },
    })
    render(DashboardPage)

    expect(await screen.findByRole('heading', { name: 'Next 12 months' })).toBeInTheDocument()
    // The forecast stat card and the comparison table both show projected income.
    expect(screen.getAllByText('$12,000.00')).toHaveLength(2)
    expect(screen.getByText(/Last 12 months \(Apr 2025 to Mar 2026\)/)).toBeInTheDocument()
    // Projected net and closing position are both +$6,000 with no carryover.
    // Net and closing position cards; the comparison's net uses an
    // unsigned currency figure.
    expect(screen.getAllByText('+$6,000.00')).toHaveLength(2)
    expect(screen.getByText('Projected cash flow')).toBeInTheDocument()
  })

  it('keeps the rest of the dashboard when the forecast is unavailable', async () => {
    vi.mocked(getDashboardSummary).mockResolvedValue({ ...baseSummary, forecast: null })
    render(DashboardPage)

    expect(await screen.findByRole('heading', { name: 'Right now' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Over time' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Next 12 months' })).toBeNull()
  })

  it('omits the comparison for an older forecast payload without the breakdown', async () => {
    const oldForecast = {
      ...baseForecast,
      totals: { income: 1000, expenses: 500, wealth: 0, net: 500 },
    } as unknown as DashboardSummary['forecast']
    vi.mocked(getDashboardSummary).mockResolvedValue({
      ...baseSummary,
      monthlyExpenses: [{ year: 2026, month: 3, total: 500 }],
      forecast: oldForecast,
    })
    render(DashboardPage)

    expect(await screen.findByRole('heading', { name: 'Next 12 months' })).toBeInTheDocument()
    expect(screen.queryByText(/Last 12 months \(/)).toBeNull()
    expect(screen.queryByText("What's in the projection")).toBeNull()
    expect(screen.queryByText(/NaN/)).toBeNull()
  })

  it('shows this month’s position, coloured by sign', async () => {
    vi.mocked(getDashboardSummary).mockResolvedValue(baseSummary)
    render(DashboardPage)

    expect(await screen.findByText('Position')).toBeInTheDocument()
    const value = await screen.findByText('-$50.00')
    expect(value.className).toContain('text-over')
  })

  it('shows the delta vs the standard-month projection', async () => {
    vi.mocked(getDashboardSummary).mockResolvedValue(baseSummary)
    render(DashboardPage)

    // actualNet (-50) - projectedNet (500) = -550, behind plan.
    expect(await screen.findByText('vs projected')).toBeInTheDocument()
    expect(screen.getByText('-$550.00')).toBeInTheDocument()
    expect(screen.getByText('Behind the standard-month plan')).toBeInTheDocument()
  })

  it('shows an ahead-of-plan delta with an explicit + sign', async () => {
    vi.mocked(getDashboardSummary).mockResolvedValue({
      ...baseSummary,
      currentMonth: {
        year: 2026,
        month: 3,
        projectedNet: 100,
        actualNet: 400,
        wealthProjected: 0,
        wealthActual: 0,
      },
    })
    render(DashboardPage)

    expect(await screen.findByText('+$300.00')).toBeInTheDocument()
    expect(screen.getByText('Ahead of the standard-month plan')).toBeInTheDocument()
  })

  it('shows a neutral, unsigned delta for a month exactly on plan', async () => {
    vi.mocked(getDashboardSummary).mockResolvedValue({
      ...baseSummary,
      currentMonth: {
        year: 2026,
        month: 3,
        projectedNet: 500,
        actualNet: 500,
        wealthProjected: 0,
        wealthActual: 0,
      },
      // Non-zero, so this card's own $0.00 (income 0, expense 0) can't
      // collide with the "vs projected" card's $0.00 under test below.
      monthlyIncome: [{ year: 2026, month: 3, total: 500 }],
      categoryBreakdown: [{ id: 1, name: 'Utilities', color: '#0066b2', total: 100 }],
    })
    render(DashboardPage)

    const values = await screen.findAllByText('$0.00')
    for (const value of values) {
      expect(value.className).not.toContain('text-in')
      expect(value.className).not.toContain('text-over')
    }
    expect(screen.getByText('Exactly on the standard-month plan')).toBeInTheDocument()
  })

  it('shows plain income vs expenses for the viewed month only, not the 12-month totals', async () => {
    vi.mocked(getDashboardSummary).mockResolvedValue({
      ...baseSummary,
      // 12-month totals that must NOT be what the card shows - it should
      // pick out only the March 2026 (currentMonth) figures below.
      totalIncome: 20000,
      monthlyExpenses: [
        { year: 2026, month: 2, total: 10000 },
        { year: 2026, month: 3, total: 99999 },
      ],
      monthlyIncome: [
        { year: 2026, month: 2, total: 9000 },
        { year: 2026, month: 3, total: 1000 },
      ],
      // The expense side comes from categoryBreakdown (which includes
      // recurring bills/subscriptions, unlike monthlyExpenses), not the
      // monthlyExpenses trend above - a huge March monthlyExpenses figure
      // must NOT leak into this card.
      categoryBreakdown: [
        { id: 1, name: 'Utilities', color: '#0066b2', total: 600 },
        { id: 2, name: 'Household', color: '#72b258', total: 150 },
      ],
    })
    render(DashboardPage)

    expect(await screen.findByText('Income vs expenses')).toBeInTheDocument()
    // March only: 1000 - (600 + 150) = 250, a surplus - distinct from
    // Position's actualNet (-50) and from the 12-month/wrong totals above.
    expect(screen.getByText('$250.00')).toBeInTheDocument()
    expect(screen.getByText('Surplus vs categorised spend this month')).toBeInTheDocument()
  })

  it('shows the 12-month income vs expenses donut with its net position', async () => {
    vi.mocked(getDashboardSummary).mockResolvedValue({
      ...baseSummary,
      totalIncome: 5000,
      monthlyExpenses: [
        { year: 2026, month: 2, total: 1000 },
        { year: 2026, month: 3, total: 500 },
      ],
    })
    render(DashboardPage)

    expect(await screen.findByText('Income vs expenses (12 months)')).toBeInTheDocument()
    // The donut centre and the forecast comparison's historical net.
    expect(screen.getAllByText('$3,500.00')).toHaveLength(2)
    expect(screen.getByText('Surplus')).toBeInTheDocument()
  })

  it('subtracts wealth contributions from the 12-month donut net', async () => {
    vi.mocked(getDashboardSummary).mockResolvedValue({
      ...baseSummary,
      totalIncome: 5000,
      monthlyExpenses: [{ year: 2026, month: 3, total: 1000 }],
      totalWealth: 2000,
    })
    render(DashboardPage)

    expect(await screen.findByText('Income vs expenses (12 months)')).toBeInTheDocument()
    // 5000 - 1000 - 2000 wealth = 2000; the comparison also shows the
    // historical wealth and net figures.
    expect(screen.getAllByText('$2,000.00')).toHaveLength(3)
    expect(screen.getByText('Surplus')).toBeInTheDocument()
    expect(
      screen.getByText(/Net subtracts \$2,000\.00 of wealth contributions/)
    ).toBeInTheDocument()
  })

  it('shows a neutral Even centre when the 12-month donut nets to zero', async () => {
    vi.mocked(getDashboardSummary).mockResolvedValue({
      ...baseSummary,
      totalIncome: 1000,
      monthlyExpenses: [{ year: 2026, month: 3, total: 1000 }],
    })
    render(DashboardPage)

    const label = await screen.findByText('Even')
    const value = label.previousElementSibling as HTMLElement
    expect(value.textContent).toContain('$0.00')
    expect(value).not.toHaveClass('text-in')
    expect(value).not.toHaveClass('text-over')
  })

  it('shows a deficit when expenses exceed income for the viewed month', async () => {
    vi.mocked(getDashboardSummary).mockResolvedValue({
      ...baseSummary,
      monthlyIncome: [{ year: 2026, month: 3, total: 400 }],
      categoryBreakdown: [{ id: 1, name: 'Utilities', color: '#0066b2', total: 600 }],
    })
    render(DashboardPage)

    const value = await screen.findByText('-$200.00')
    expect(value.className).toContain('text-over')
    expect(screen.getByText('Deficit vs categorised spend this month')).toBeInTheDocument()
  })

  it('shows a neutral, unsigned income-vs-expenses figure for a break-even month', async () => {
    vi.mocked(getDashboardSummary).mockResolvedValue({
      ...baseSummary,
      monthlyIncome: [{ year: 2026, month: 3, total: 400 }],
      categoryBreakdown: [{ id: 1, name: 'Utilities', color: '#0066b2', total: 400 }],
    })
    render(DashboardPage)

    expect(
      await screen.findByText('Breaking even vs categorised spend this month')
    ).toBeInTheDocument()
  })

  it('links each upcoming bill to its detail page', async () => {
    vi.mocked(getDashboardSummary).mockResolvedValue({
      ...baseSummary,
      upcomingBills: [
        { id: 1, name: 'Rent', amount: 2000, nextDueOn: '2026-04-01', daysUntilDue: 5 },
      ],
    })
    render(DashboardPage)

    const link = await screen.findByRole('link', { name: 'Rent' })
    expect(link).toHaveAttribute('href', '/bills/1')
    expect(screen.getByText('$2,000.00')).toBeInTheDocument()
    expect(screen.queryByText('Nothing scheduled.')).toBeNull()
  })

  it('shows "Nothing scheduled." when there are no upcoming bills', async () => {
    vi.mocked(getDashboardSummary).mockResolvedValue(baseSummary)
    render(DashboardPage)
    expect(await screen.findByText('Nothing scheduled.')).toBeInTheDocument()
  })

  it('highlights overdue upcoming bills', async () => {
    vi.mocked(getDashboardSummary).mockResolvedValue({
      ...baseSummary,
      upcomingBills: [
        { id: 1, name: 'Rent', amount: 2000, nextDueOn: '2026-04-01', daysUntilDue: 5 },
        { id: 2, name: 'Overdue Bill', amount: 40, nextDueOn: '2026-03-01', daysUntilDue: -2 },
      ],
    })
    render(DashboardPage)

    const overdueText = await screen.findByText('Overdue by 2 days')
    expect(overdueText.className).toContain('text-over')
  })

  it('calls goto from the net position trend chart', async () => {
    vi.mocked(getDashboardSummary).mockResolvedValue({
      ...baseSummary,
      monthlyExpenses: [
        { year: 2026, month: 1, total: 100 },
        { year: 2026, month: 2, total: 200 },
      ],
      monthlyIncome: [
        { year: 2026, month: 1, total: 150 },
        { year: 2026, month: 2, total: 250 },
      ],
    })
    render(DashboardPage)

    const chart = await screen.findByRole('button', {
      name: /Income, expenses, wealth and net position/,
    })
    vi.spyOn(chart, 'getBoundingClientRect').mockReturnValue({
      width: 720,
      height: 240,
      left: 0,
      top: 0,
      right: 720,
      bottom: 240,
      x: 0,
      y: 0,
      toJSON: () => {},
    })
    await fireEvent.pointerMove(chart, { clientX: 700, clientY: 100 })
    await fireEvent.click(chart)
    expect(goto).toHaveBeenCalledWith('/?year=2026&month=2')
  })

  it('shows the category breakdown ranked by spend', async () => {
    vi.mocked(getDashboardSummary).mockResolvedValue({
      ...baseSummary,
      categoryBreakdown: [
        { id: 1, name: 'Utilities', color: '#0066b2', total: 400 },
        { id: 2, name: 'Groceries', color: '#72b258', total: 300 },
      ],
    })
    render(DashboardPage)

    expect(await screen.findByText('Utilities')).toBeInTheDocument()
    expect(screen.getByText('Groceries')).toBeInTheDocument()
    expect(screen.getByText('$400.00')).toBeInTheDocument()
  })

  it('shows a placeholder when there is no category spend yet', async () => {
    vi.mocked(getDashboardSummary).mockResolvedValue(baseSummary)
    render(DashboardPage)
    expect(await screen.findByText('No spend recorded yet')).toBeInTheDocument()
  })

  it('reads year/month from the URL and requests that month', async () => {
    setPageUrl('http://localhost/?year=2025&month=11')
    vi.mocked(getDashboardSummary).mockResolvedValue({
      ...baseSummary,
      currentMonth: {
        year: 2025,
        month: 11,
        projectedNet: 500,
        actualNet: -50,
        wealthProjected: 0,
        wealthActual: 0,
      },
    })
    render(DashboardPage)

    await screen.findByText('November 2025')
    expect(getDashboardSummary).toHaveBeenCalledWith(2025, 11)
  })

  it('re-fetches when the shared month changes', async () => {
    vi.mocked(getDashboardSummary).mockResolvedValue(baseSummary)
    render(DashboardPage)
    await screen.findByText('March 2026')

    // The picker's own state is shared, so stepping it (here simulated by
    // mutating the store) makes this page re-fetch.
    monthState.month = 2

    await waitFor(() => expect(getDashboardSummary).toHaveBeenLastCalledWith(2026, 2))
  })

  it('ignores a stale response when the month changes mid-flight', async () => {
    let resolveFebruary: (value: DashboardSummary) => void = () => {}
    vi.mocked(getDashboardSummary).mockImplementation((_y, m) =>
      m === 2
        ? new Promise<DashboardSummary>((resolve) => (resolveFebruary = resolve))
        : Promise.resolve(baseSummary)
    )
    render(DashboardPage)
    await screen.findByText('March spend by category')

    monthState.month = 2
    await waitFor(() => expect(getDashboardSummary).toHaveBeenLastCalledWith(2026, 2))
    monthState.month = 3
    await waitFor(() => expect(getDashboardSummary).toHaveBeenLastCalledWith(2026, 3))

    // The stale February response now lands; flush its continuation before
    // asserting, so a missing guard (which would switch the data-derived
    // heading to February) is caught.
    resolveFebruary({
      ...baseSummary,
      currentMonth: {
        year: 2026,
        month: 2,
        projectedNet: 1,
        actualNet: 1,
        wealthProjected: 0,
        wealthActual: 0,
      },
    })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(screen.queryByText('February spend by category')).toBeNull()
    expect(screen.getByText('March spend by category')).toBeInTheDocument()
  })

  it('jumps back to the current month', async () => {
    setPageUrl('http://localhost/?year=2020&month=1')
    vi.mocked(getDashboardSummary).mockResolvedValue(baseSummary)
    render(DashboardPage)
    await screen.findByText('January 2020')

    monthState.goToCurrentMonth()

    await waitFor(() => expect(getDashboardSummary).toHaveBeenLastCalledWith(2026, 3))
  })

  it('shows this month’s wealth contributions separately from spending', async () => {
    vi.mocked(getDashboardSummary).mockResolvedValue({
      ...baseSummary,
      currentMonth: { ...baseSummary.currentMonth, wealthActual: 750 },
      monthlyWealth: [{ year: 2026, month: 3, total: 750 }],
      totalWealth: 750,
    })
    render(DashboardPage)

    expect(await screen.findByText('Wealth contributions')).toBeInTheDocument()
    expect(screen.getByText('$750.00')).toBeInTheDocument()
    expect(screen.getByText('Saved and invested this month')).toBeInTheDocument()
  })
})
