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
}

export function getDashboardSummary(year: number, month: number) {
  return api.get<DashboardSummary>(`/dashboard/summary?year=${year}&month=${month}`)
}
