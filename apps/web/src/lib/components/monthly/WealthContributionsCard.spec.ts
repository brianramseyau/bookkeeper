import { render, screen } from '@testing-library/svelte'
import { describe, expect, it, vi } from 'vitest'
import type { StandardMonthLine } from '$lib/api/standard-month'
import WealthContributionsCard from './WealthContributionsCard.svelte'

function makeLine(overrides: Partial<StandardMonthLine> = {}): StandardMonthLine {
  return {
    key: 'expense-1',
    bucket: 'savings',
    label: 'Savings',
    projected: 500,
    actual: 700,
    dueDay: null,
    dueDate: null,
    dueDateEstimated: false,
    paid: true,
    estimated: false,
    editable: true,
    receivedOn: null,
    ...overrides,
  }
}

describe('WealthContributionsCard', () => {
  it('shows an empty state when there are no contributions', () => {
    render(WealthContributionsCard, {
      year: 2026,
      month: 3,
      lines: [],
      savingPaidKey: null,
      onStartEdit: vi.fn(),
      onTogglePaid: vi.fn(),
    })

    expect(screen.getByText(/No wealth contributions this month/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Add a wealth item' })).toHaveAttribute(
      'href',
      '/wealth'
    )
  })

  it('shows each contribution with its type and links to the Wealth detail page', () => {
    render(WealthContributionsCard, {
      year: 2026,
      month: 3,
      lines: [makeLine(), makeLine({ key: 'expense-2', bucket: 'investment', label: 'Shares' })],
      savingPaidKey: null,
      onStartEdit: vi.fn(),
      onTogglePaid: vi.fn(),
    })

    expect(screen.getByRole('link', { name: 'Savings' })).toHaveAttribute('href', '/wealth/1')
    expect(screen.getByRole('link', { name: 'Shares' })).toHaveAttribute('href', '/wealth/2')
    expect(screen.getAllByText('Savings').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Investments').length).toBeGreaterThan(0)
    expect(screen.getAllByText('$700.00').length).toBe(2)
  })

  it('shows when an unconfirmed payment is assumed paid', () => {
    render(WealthContributionsCard, {
      year: 2026,
      month: 2,
      lines: [makeLine({ estimated: true, paid: true })],
      savingPaidKey: null,
      onStartEdit: vi.fn(),
      onTogglePaid: vi.fn(),
    })

    expect(screen.getByText('Assumed paid')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Paid: Savings' })).toHaveClass('accent-due')
  })

  it('forwards paid toggles and edit clicks', async () => {
    const onTogglePaid = vi.fn()
    const onStartEdit = vi.fn()
    render(WealthContributionsCard, {
      year: 2026,
      month: 3,
      lines: [makeLine({ paid: false })],
      savingPaidKey: null,
      onStartEdit,
      onTogglePaid,
    })

    const checkbox = screen.getByRole('checkbox', { name: 'Paid: Savings' })
    checkbox.click()
    expect(onTogglePaid).toHaveBeenCalledWith(expect.objectContaining({ key: 'expense-1' }), true)

    const edit = screen.getByRole('button', { name: 'Edit Savings' })
    edit.click()
    expect(onStartEdit).toHaveBeenCalledWith(expect.objectContaining({ key: 'expense-1' }))
  })
})
