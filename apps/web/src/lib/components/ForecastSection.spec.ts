import { render, screen } from '@testing-library/svelte'
import { describe, expect, it } from 'vitest'
import type { DashboardForecast } from '$lib/api/dashboard'
import ForecastSection from './ForecastSection.svelte'

const months = Array.from({ length: 12 }, (_, index) => ({
  year: 2027,
  month: index + 1,
  income: 1000,
  expenses: 500,
  bills: 200,
  subscriptions: 50,
  utilities: 50,
  spending: 200,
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
    wealth: 1200,
    net: 4800,
    bills: 2400,
    subscriptions: 600,
    utilities: 600,
    spending: 2400,
  },
  closingPosition: 4800,
}

const historical = { income: 14000, expenses: 7000, wealth: 1000, net: 6000 }

describe('ForecastSection', () => {
  it('shows the forward window and projected totals', () => {
    render(ForecastSection, { forecast, historical })

    expect(screen.getByRole('heading', { name: 'Next 12 months' })).toBeInTheDocument()
    expect(screen.getByText(/from Jan 2027 to Dec 2027/)).toBeInTheDocument()
    expect(screen.getByText('Projected income')).toBeInTheDocument()
    expect(screen.getByText('Projected bills and spending')).toBeInTheDocument()
    // The bills-and-spending card, the comparison's projected column, and
    // the comparison's historical net all show $6,000 in this fixture.
    expect(screen.getAllByText('$6,000.00')).toHaveLength(3)
    expect(screen.getByText('Projected net')).toBeInTheDocument()
    expect(screen.getAllByText('+$4,800.00')).toHaveLength(2)
    expect(screen.getByText('Average $400.00 a month after wealth')).toBeInTheDocument()
    expect(screen.getByText('Position by Dec 2027')).toBeInTheDocument()
    expect(
      screen.getByText('No carryover set for Jan 2027, so this is cumulative net')
    ).toBeInTheDocument()
  })

  it('compares the trailing year with the projection and breaks down the outgoings', () => {
    render(ForecastSection, { forecast, historical })

    expect(screen.getByText('Last 12 months vs next 12 months')).toBeInTheDocument()
    expect(screen.getByText('Income')).toBeInTheDocument()
    expect(screen.getByText('$14,000.00')).toBeInTheDocument()
    // Projected income appears in both the stat card and the table.
    expect(screen.getAllByText('$12,000.00')).toHaveLength(2)
    expect(screen.getByText('$7,000.00')).toBeInTheDocument()
    expect(screen.getAllByText('Wealth set aside')).toHaveLength(2)
    // Projected wealth appears in the comparison and the breakdown.
    expect(screen.getAllByText('$1,200.00')).toHaveLength(2)

    expect(screen.getByText("What's in the projection")).toBeInTheDocument()
    expect(screen.getByText('Bills')).toBeInTheDocument()
    // Bills and other spending are both $2,400 in this fixture.
    expect(screen.getAllByText('$2,400.00')).toHaveLength(2)
    expect(screen.getByText('Subscriptions')).toBeInTheDocument()
    // Subscriptions and utilities are both $600.
    expect(screen.getAllByText('$600.00')).toHaveLength(2)
    expect(screen.getByText('Utility bills')).toBeInTheDocument()
    expect(screen.getByText('Other spending')).toBeInTheDocument()
  })

  it('includes the opening carryover in the closing position when one is set', () => {
    render(ForecastSection, {
      forecast: {
        ...forecast,
        openingBalance: 1000,
        openingBalanceSet: true,
        closingPosition: 5800,
      },
      historical,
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
      historical,
    })

    const values = screen.getAllByText('-$3,200.00')
    expect(values).toHaveLength(3)
    // The two stat cards are toned; the comparison table cell is plain ink.
    for (const value of values.slice(0, 2)) expect(value.className).toContain('text-over')
    expect(screen.getByText(/inflated at 3% a year/)).toBeInTheDocument()
  })
})
