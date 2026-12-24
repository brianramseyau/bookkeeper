import { fireEvent, render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import ForecastChart from './ForecastChart.svelte'

const data = [
  { year: 2027, month: 1, income: 1000, expenses: 400, wealth: 100, net: 500, position: 500 },
  { year: 2027, month: 2, income: 1000, expenses: 1300, wealth: 0, net: -300, position: 200 },
  { year: 2027, month: 3, income: 1000, expenses: 500, wealth: 0, net: 500, position: 700 },
]

function stubBoundingRect(container: HTMLElement) {
  const svg = container.querySelector('svg')!
  vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({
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
  return svg
}

describe('ForecastChart', () => {
  it('shows a placeholder when there is no data', () => {
    render(ForecastChart, {
      data: [],
      surplusColor: '#0A6B50',
      deficitColor: '#9C3320',
    })
    expect(screen.getByText('Not enough data yet')).toBeInTheDocument()
    expect(document.querySelector('svg')).toBeNull()
  })

  it('shows a placeholder when every month is flat', () => {
    render(ForecastChart, {
      data: [{ year: 2027, month: 1, income: 0, expenses: 0, wealth: 0, net: 0, position: 0 }],
      surplusColor: '#0A6B50',
      deficitColor: '#9C3320',
    })
    expect(screen.getByText('Not enough data yet')).toBeInTheDocument()
    expect(document.querySelector('svg')).toBeNull()
  })

  it('renders a break-even forecast instead of the empty state', () => {
    render(ForecastChart, {
      data: [{ year: 2027, month: 1, income: 500, expenses: 500, wealth: 0, net: 0, position: 0 }],
      surplusColor: '#0A6B50',
      deficitColor: '#9C3320',
    })
    expect(screen.queryByText('Not enough data yet')).toBeNull()
    expect(document.querySelector('svg')).not.toBeNull()
  })

  it('renders surplus and deficit bars plus a position marker per month', () => {
    render(ForecastChart, {
      data,
      surplusColor: '#0A6B50',
      deficitColor: '#9C3320',
    })

    expect(screen.getByText('Surplus month')).toBeInTheDocument()
    expect(screen.getByText('Deficit month')).toBeInTheDocument()
    expect(screen.getByText('Running position')).toBeInTheDocument()
    expect(document.querySelectorAll('path[fill="#0A6B50"]')).toHaveLength(2)
    expect(document.querySelectorAll('path[fill="#9C3320"]')).toHaveLength(1)
    expect(document.querySelectorAll('circle')).toHaveLength(3)
  })

  it('shows a hover tooltip with income, outgoings, net and position', async () => {
    const { container } = render(ForecastChart, {
      data,
      surplusColor: '#0A6B50',
      deficitColor: '#9C3320',
    })
    const svg = stubBoundingRect(container)

    await fireEvent.pointerMove(svg, { clientX: 10, clientY: 100 })
    expect(screen.getByText('Jan 2027')).toBeInTheDocument()
    expect(screen.getByText('$1,000.00')).toBeInTheDocument()
    // Bills and spending are $400, wealth $100; net and position are $500.
    expect(screen.getByText('$400.00')).toBeInTheDocument()
    expect(screen.getByText('$100.00')).toBeInTheDocument()
    expect(screen.getAllByText('$500.00')).toHaveLength(2)

    await fireEvent.pointerLeave(svg)
    expect(screen.queryByText('Jan 2027')).toBeNull()
  })

  it('extends the axis below zero for a deficit and draws the position line', () => {
    const { container } = render(ForecastChart, {
      data,
      surplusColor: '#0A6B50',
      deficitColor: '#9C3320',
    })

    // A gridline below zero must appear once the axis covers a deficit.
    expect(screen.getByText(/^-\$/)).toBeInTheDocument()
    const line = container.querySelector('path[stroke-width="2"]')
    expect(line?.getAttribute('d')).not.toContain('NaN')
  })

  it('toggles the table view with all months and columns', async () => {
    const user = userEvent.setup()
    render(ForecastChart, {
      data,
      surplusColor: '#0A6B50',
      deficitColor: '#9C3320',
    })

    expect(screen.queryByRole('table')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'View as table' }))

    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.getByText('Jan 2027')).toBeInTheDocument()
    expect(screen.getByText('Feb 2027')).toBeInTheDocument()
    expect(screen.getByText('Mar 2027')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Income' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Bills and spending' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Wealth' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Net' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Position' })).toBeInTheDocument()
    // February is the deficit month: 1000 - 1300 = -300.
    expect(screen.getByText('-$300.00')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Hide table' }))
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('renders a single-month series without dividing by zero', () => {
    render(ForecastChart, {
      data: [{ year: 2027, month: 1, income: 100, expenses: 50, wealth: 0, net: 50, position: 50 }],
      surplusColor: '#0A6B50',
      deficitColor: '#9C3320',
    })
    for (const path of document.querySelectorAll('path')) {
      expect(path.getAttribute('d')).not.toContain('NaN')
    }
  })

  it('is exposed as an image with a descriptive label', () => {
    const { container } = render(ForecastChart, {
      data,
      surplusColor: '#0A6B50',
      deficitColor: '#9C3320',
    })
    const svg = container.querySelector('svg')!
    expect(svg.getAttribute('role')).toBe('img')
    expect(svg.getAttribute('aria-label')).toContain('next 12 months')
  })
})
