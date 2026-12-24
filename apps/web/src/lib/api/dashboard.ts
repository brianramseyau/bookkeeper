import { api } from '$lib/api'

export interface DashboardUpcomingBill {
  id: number
  name: string
  amount: number
  nextDueOn: string | null
  daysUntilDue: number | null
}

export interface DashboardMonthlyExpense {
  year: number
  month: number
  total: number
}

export interface DashboardCategoryBreakdown {
  id: number
  name: string
  color: string | null
  total: number
}

export interface ForecastMonth {
  year: number
  month: number
  income: number
  /** All outgoings except wealth: bills + subscriptions + utilities + spending. */
  expenses: number
  bills: number
  subscriptions: number
  utilities: number
  spending: number
  wealth: number
  /** `income - expenses - wealth` for this month. */
  net: number
  /** Carryover at the start plus every month's net so far. */
  position: number
}

export interface DashboardForecast {
  start: { year: number; month: number }
  end: { year: number; month: number }
  /** Annual rate applied to variable spending, e.g. 0.03 for 3%. */
  inflationRate: number
  openingBalance: number
  /** False when no carryover is set for the first forecast month. */
  openingBalanceSet: boolean
  months: ForecastMonth[]
  totals: {
    income: number
    expenses: number
    wealth: number
    net: number
    bills: number
    subscriptions: number
    utilities: number
    spending: number
  }
  closingPosition: number
}

export interface DashboardSummary {
  currentMonth: {
    year: number
    month: number
    projectedNet: number
    actualNet: number
    wealthProjected: number
    wealthActual: number
  }
  upcomingBills: DashboardUpcomingBill[]
  monthlyExpenses: DashboardMonthlyExpense[]
  /** Savings and investment contributions per month, same window as monthlyExpenses. */
  monthlyWealth: DashboardMonthlyExpense[]
  categoryBreakdown: DashboardCategoryBreakdown[]
  /** Net household income over the same 12-month window as monthlyExpenses. */
  totalIncome: number
  /** Net household income per month over the same window as monthlyExpenses. */
  monthlyIncome: DashboardMonthlyExpense[]
  /** 12-month total of savings + investment contributions. */
  totalWealth: number
  /**
   * Forward projection for the 12 months starting after the current one.
   * Null when it couldn't be computed - the rest of the Dashboard still
   * works, and the section is simply omitted.
   */
  forecast: DashboardForecast | null
}

export function getDashboardSummary(year: number, month: number) {
  return api.get<DashboardSummary>(`/dashboard/summary?year=${year}&month=${month}`)
}
