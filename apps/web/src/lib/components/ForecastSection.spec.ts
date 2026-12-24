import { render, screen, within } from '@testing-library/svelte'
import { describe, expect, it } from 'vitest'
import type { DashboardForecast } from '$lib/api/dashboard'
import ForecastSection from './ForecastSection.svelte'

const months = Array.from({ length: 12 }, (_, index) => ({
  year: 2027,
  month: index + 1,
  income: 1000,
  expenses: 500,
  bills: 175,
  subscriptions: 40,
  utilities: 60,
  spending: 225,
  wealth: 100,
  net: 400,
  position: 400 * (index + 1),
}))

const forecast: DashboardForecast = {
  start: { year: 2027, month: 1 },
  end: { year: 2027, month: 12 },
  inflationRate: 0.03,
  openingBalance: 0,
  openingBalanceSet: false,
  months,
  totals: {
    income: 12000,
    expenses: 6000,
    net: 4800,
    bills: 2100,
    subscriptions: 500,
    utilities: 700,
    spending: 2700,
    wealth: 1200,
  },
  closingPosition: 4800,
}

const history = {
  start: { year: 2026, month: 1 },
  end: { year: 2026, month: 12 },
  totals: { income: 14000, expenses: 7000, wealth: 1000, net: 6000 },
}

function cardFor(label: string): HTMLElement {
  return screen.getByText(label).closest('div') as HTMLElement
}

function rowFor(label: string): HTMLElement {
  const row = screen.getAllByText(label).find((element) => element.closest('tr'))
  return row?.closest('tr') as HTMLElement
}

function breakdownFor(label: string): HTMLElement {
  const dt = screen.getAllByText(label).find((element) => element.tagName === 'DT')
  return dt?.parentElement as HTMLElement
}

describe('ForecastSection', () => {
  it('shows the forward window and projected totals', () => {
    render(ForecastSection, { forecast, history })

    expect(screen.getByRole('heading', { name: 'Next 12 months' })).toBeInTheDocument()
    expect(screen.getByText(/from Jan 2027 to Dec 2027/)).toBeInTheDocument()
    expect(within(cardFor('Projected income')).getByText('$12,000.00')).toBeInTheDocument()
    expect(
      within(cardFor('Projected bills and spending')).getByText('$6,000.00')
    ).toBeInTheDocument()
    expect(within(cardFor('Projected net')).getByText('+$4,800.00')).toBeInTheDocument()
    expect(screen.getByText('Average $400.00 a month after wealth')).toBeInTheDocument()
    expect(within(cardFor('Position by Dec 2027')).getByText('+$4,800.00')).toBeInTheDocument()
    expect(
      screen.getByText('No carryover set for Jan 2027, so this is cumulative net')
    ).toBeInTheDocument()
  })

  it('compares the actual historical window with the projection by label', () => {
    render(ForecastSection, { forecast, history })

    expect(
      screen.getByText(
        'Last 12 months (Jan 2026 to Dec 2026) vs next 12 months (Jan 2027 to Dec 2027)'
      )
    ).toBeInTheDocument()

    expect(within(rowFor('Income')).getByText('$14,000.00')).toBeInTheDocument()
    expect(within(rowFor('Income')).getByText('$12,000.00')).toBeInTheDocument()
    expect(within(rowFor('Bills and spending')).getByText('$7,000.00')).toBeInTheDocument()
    expect(within(rowFor('Bills and spending')).getByText('$6,000.00')).toBeInTheDocument()
    expect(within(rowFor('Wealth set aside')).getByText('$1,000.00')).toBeInTheDocument()
    expect(within(rowFor('Wealth set aside')).getByText('$1,200.00')).toBeInTheDocument()
    expect(within(rowFor('Net')).getByText('$6,000.00')).toBeInTheDocument()
    expect(within(rowFor('Net')).getByText('$4,800.00')).toBeInTheDocument()
  })

  it('breaks down the projection by category', () => {
    render(ForecastSection, { forecast, history })

    expect(screen.getByText("What's in the projection")).toBeInTheDocument()
    expect(within(breakdownFor('Bills')).getByText('$2,100.00')).toBeInTheDocument()
    expect(within(breakdownFor('Subscriptions')).getByText('$500.00')).toBeInTheDocument()
    expect(within(breakdownFor('Utility bills')).getByText('$700.00')).toBeInTheDocument()
    expect(within(breakdownFor('Other spending')).getByText('$2,700.00')).toBeInTheDocument()
    expect(within(breakdownFor('Wealth set aside')).getByText('$1,200.00')).toBeInTheDocument()
  })

  it('hides the comparison when the API has no supported history', () => {
    render(ForecastSection, { forecast, history: null })

    expect(screen.getByRole('heading', { name: 'Next 12 months' })).toBeInTheDocument()
    expect(screen.getByText('Projected cash flow')).toBeInTheDocument()
    expect(screen.queryByText(/Last 12 months \(/)).toBeNull()
    expect(screen.queryByText("What's in the projection")).toBeNull()
  })

  it('includes the opening carryover in the closing position when one is set', () => {
    render(ForecastSection, {
      forecast: {
        ...forecast,
        openingBalance: 1000,
        openingBalanceSet: true,
        closingPosition: 5800,
      },
      history,
    })

    expect(screen.getByText('+$5,800.00')).toBeInTheDocument()
    expect(screen.getByText('Includes $1,000.00 carried into Jan 2027')).toBeInTheDocument()
  })

  it('tones a deficit red and explains the inflation assumption', () => {
    render(ForecastSection, {
      forecast: {
        ...forecast,
        totals: { ...forecast.totals, net: -3200 },
        closingPosition: -3200,
      },
      history,
    })

    expect(within(cardFor('Projected net')).getByText('-$3,200.00').className).toContain(
      'text-over'
    )
    expect(within(cardFor('Position by Dec 2027')).getByText('-$3,200.00').className).toContain(
      'text-over'
    )
    expect(screen.getByText(/inflated at 3% a year/)).toBeInTheDocument()
  })
})
