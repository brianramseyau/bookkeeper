import { render, screen } from '@testing-library/svelte'
import { describe, expect, it } from 'vitest'
import type { DashboardForecast } from '$lib/api/dashboard'
import ForecastSection from './ForecastSection.svelte'

const months = Array.from({ length: 12 }, (_, index) => ({
  year: 2027,
  month: index + 1,
  income: 1000,
  expenses: 500,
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
  totals: { income: 12000, expenses: 6000, wealth: 1200, net: 4800 },
  closingPosition: 4800,
}

describe('ForecastSection', () => {
  it('shows the forward window and projected totals', () => {
    render(ForecastSection, { forecast })

    expect(screen.getByRole('heading', { name: 'Next 12 months' })).toBeInTheDocument()
    expect(screen.getByText(/from Jan 2027 to Dec 2027/)).toBeInTheDocument()
    expect(screen.getByText('Projected income')).toBeInTheDocument()
    expect(screen.getByText('$12,000.00')).toBeInTheDocument()
    expect(screen.getByText('Projected outgoings')).toBeInTheDocument()
    expect(screen.getByText('$7,200.00')).toBeInTheDocument()
    expect(screen.getByText('Projected net')).toBeInTheDocument()
    // Net and closing position are both +$4,800 with no carryover.
    expect(screen.getAllByText('+$4,800.00')).toHaveLength(2)
    expect(screen.getByText('Average $400.00 a month')).toBeInTheDocument()
    expect(screen.getByText('Position by Dec 2027')).toBeInTheDocument()
    expect(
      screen.getByText('No carryover set for Jan 2027, so this is cumulative net')
    ).toBeInTheDocument()
  })

  it('includes the opening carryover in the closing position when one is set', () => {
    render(ForecastSection, {
      forecast: {
        ...forecast,
        openingBalance: 1000,
        openingBalanceSet: true,
        closingPosition: 5800,
      },
    })

    expect(screen.getByText('+$5,800.00')).toBeInTheDocument()
    expect(screen.getByText('Includes $1,000.00 carried into Jan 2027')).toBeInTheDocument()
  })

  it('tones a deficit red and explains the inflation assumption', () => {
    render(ForecastSection, {
      forecast: {
        ...forecast,
        totals: { income: 12000, expenses: 8000, wealth: 1200, net: -3200 },
        closingPosition: -3200,
      },
    })

    const values = screen.getAllByText('-$3,200.00')
    expect(values).toHaveLength(2)
    for (const value of values) expect(value.className).toContain('text-over')
    expect(screen.getByText(/inflated at 3% a year/)).toBeInTheDocument()
  })
})
