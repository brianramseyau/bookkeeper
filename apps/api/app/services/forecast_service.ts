import { DateTime } from 'luxon'
import Expense from '#models/expense'
import ExpenseMonthlyActual from '#models/expense_monthly_actual'
import IncomeEntry from '#models/income_entry'
import IncomeSource from '#models/income_source'
import MonthCarryover from '#models/month_carryover'
import RecurringBill from '#models/recurring_bill'
import RecurringBillPayment from '#models/recurring_bill_payment'
import SubscriptionPayment from '#models/subscription_payment'
import UserSubscription from '#models/user_subscription'
import Utility from '#models/utility'
import UtilityBill from '#models/utility_bill'
import { payPeriodsInMonth } from '#services/income_cadence'
import {
  loadMarginalRates,
  netIncomeForEntries,
  type MarginalRateMap,
} from '#services/income_netting'
import { isRecurringBillDueMonth } from '#services/recurring_bill_due_date'
import { RollingAverageService } from '#services/rolling_average_service'
import { isUtilityBillingMonth } from '#services/utility_billing_period'

/** How many months the Dashboard forecast looks forward - "next year". */
export const FORECAST_MONTHS = 12

/** How many complete months of history feed the variable-spend baseline. */
export const FORECAST_HISTORY_MONTHS = 12

/**
 * Utilities are looked back over two years rather than one so a quarterly,
 * biannual or annual bill still has at least a couple of real amounts to
 * average - a single annual bill would otherwise be the whole baseline.
 */
export const FORECAST_UTILITY_HISTORY_MONTHS = 24

/**
 * Default annual inflation applied to variable, historically-averaged
 * spending. Overridable with FORECAST_ANNUAL_INFLATION_RATE; known amounts
 * (bills, subscriptions, budgets, future one-offs and income) are never
 * inflated. 3% is the midpoint of the RBA's 2-3% target band and a
 * reasonable "recent inflation" default for an Australian household.
 */
export const DEFAULT_ANNUAL_INFLATION_RATE = 0.03

export interface ForecastMonth {
  year: number
  month: number
  income: number
  /** All outgoings except wealth: bills + subscriptions + utilities + spending. */
  expenses: number
  /** Recurring bills due that month, at their entered/payment amount. */
  bills: number
  /** Recurring subscription payments. */
  subscriptions: number
  /** Utility bills in their actual/predicted billing month. */
  utilities: number
  /** Variable spending and recurring expense budgets/averages. */
  spending: number
  wealth: number
  /** `income - expenses - wealth` for this one month. */
  net: number
  /** Running position: the starting carryover plus every net so far. */
  position: number
}

export interface ForecastResult {
  /** First month covered by the forecast (the month after "now"). */
  start: { year: number; month: number }
  /** Last month covered by the forecast. */
  end: { year: number; month: number }
  /** Annual rate applied to variable spending, e.g. 0.03 for 3%. */
  inflationRate: number
  /** Carryover entered for the first forecast month, or 0 when none is set. */
  openingBalance: number
  /**
   * Whether `openingBalance` came from a real carryover entry. When false,
   * `position` is simply cumulative net and the UI should say so rather
   * than imply it is an account balance.
   */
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
  /** Position after the last forecast month. */
  closingPosition: number
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}

function monthIndex(year: number, month: number): number {
  return year * 12 + month
}

/**
 * The inflation multiplier for a forecast month `offset` months after the
 * start. The first month gets one month of inflation, the twelfth a full
 * year - variable costs are baselines from the previous year, so they need
 * to grow the longer the forecast looks out.
 */
export function inflationFactor(rate: number, offset: number): number {
  return (1 + rate) ** ((offset + 1) / 12)
}

/**
 * Turns an optional configured rate into a safe value. A missing, negative
 * or non-finite setting falls back to the default rather than silently
 * producing `NaN` amounts throughout the forecast.
 */
export function resolveInflationRate(raw: number | null | undefined): number {
  if (raw === null || raw === undefined || !Number.isFinite(raw) || raw < 0) {
    return DEFAULT_ANNUAL_INFLATION_RATE
  }
  return raw
}

/**
 * Builds a forward-looking, 12-month cash forecast from the same data the
 * rest of the app already tracks:
 *
 * - **Known income** - each active income source's expected amount and real
 *   pay cadence. A future income entry that has already been logged wins
 *   over its source's projection for that month.
 * - **Known expenses** - recurring bills in their actual due months,
 *   subscriptions, future-dated expense actuals (one-offs or otherwise),
 *   and any budgeted recurring expense.
 * - **Previous-year costs** - variable, non-recurring expenses are averaged
 *   over the last 12 complete months (and only projected when they show up
 *   in at least three of those months, so a one-off flight isn't treated as
 *   an ongoing monthly cost). Utilities use their rolling bill average, and
 *   recurring expenses without a budget fall back to their rolling actuals.
 * - **Inflation** - only those historical baselines are inflated; an amount
 *   someone actually entered (a bill, budget, subscription, future actual
 *   or income) is used as-is.
 *
 * Wealth contributions are not spending, but they still leave the joint
 * account, so they reduce `net` and the running `position` exactly as they
 * do on the Dashboard's history.
 */
export class ForecastService {
  private rollingAverage = new RollingAverageService()

  async compute(options: { inflationRate?: number; now?: DateTime } = {}): Promise<ForecastResult> {
    const now = options.now ?? DateTime.local()
    const start = now.startOf('month').plus({ months: 1 })
    const end = start.plus({ months: FORECAST_MONTHS - 1 })
    const rate = resolveInflationRate(options.inflationRate)

    // The last complete month before the forecast starts. If today is in
    // December, the forecast starts in January, so history ends in November
    // - the current, partially-elapsed month never feeds the baseline.
    const historyEnd = start.minus({ months: 2 })
    const historyStart = historyEnd.minus({ months: FORECAST_HISTORY_MONTHS - 1 })
    const historyStartIndex = monthIndex(historyStart.year, historyStart.month)
    const historyEndIndex = monthIndex(historyEnd.year, historyEnd.month)

    // Utilities look back further than the spending baseline.
    const utilityHistoryEndIndex = monthIndex(now.year, now.month)
    const utilityHistoryStartIndex = utilityHistoryEndIndex - (FORECAST_UTILITY_HISTORY_MONTHS - 1)

    const [
      sources,
      entries,
      utilities,
      utilityBills,
      recurringBills,
      recurringBillPayments,
      subscriptions,
      subscriptionPayments,
      expenses,
      expenseActuals,
      carryover,
      rates,
    ] = await Promise.all([
      IncomeSource.query().where('isActive', true),
      IncomeEntry.query(),
      Utility.query().where('isActive', true),
      UtilityBill.query(),
      RecurringBill.query(),
      RecurringBillPayment.query(),
      UserSubscription.query().where('isRecurring', true),
      SubscriptionPayment.query(),
      Expense.query(),
      ExpenseMonthlyActual.query(),
      MonthCarryover.query().where('year', start.year).where('month', start.month).first(),
      loadMarginalRates(),
    ])

    const months: ForecastMonth[] = []
    for (let i = 0; i < FORECAST_MONTHS; i++) {
      const cursor = start.plus({ months: i })
      months.push({
        year: cursor.year,
        month: cursor.month,
        income: 0,
        expenses: 0,
        bills: 0,
        subscriptions: 0,
        utilities: 0,
        spending: 0,
        wealth: 0,
        net: 0,
        position: 0,
      })
    }

    /** Index of a (year, month) within the forecast window, or -1. */
    const indexOf = (year: number, month: number): number => {
      const index = (year - start.year) * 12 + (month - start.month)
      return index >= 0 && index < FORECAST_MONTHS ? index : -1
    }

    this.addIncome(months, indexOf, sources, entries, rates)

    const billsByUtility = new Map<number, UtilityBill[]>()
    for (const bill of utilityBills) {
      const list = billsByUtility.get(bill.utilityId) ?? []
      list.push(bill)
      billsByUtility.set(bill.utilityId, list)
    }
    this.addUtilities(
      months,
      rate,
      utilities,
      billsByUtility,
      utilityHistoryStartIndex,
      utilityHistoryEndIndex
    )

    this.addRecurringBills(months, indexOf, recurringBills, recurringBillPayments)
    this.addSubscriptions(months, indexOf, subscriptions, subscriptionPayments)
    this.addExpenses(
      months,
      indexOf,
      rate,
      expenses,
      expenseActuals,
      historyStartIndex,
      historyEndIndex
    )

    const openingBalance = round(carryover?.amount ?? 0)
    let running = openingBalance
    for (const month of months) {
      month.income = round(month.income)
      month.bills = round(month.bills)
      month.subscriptions = round(month.subscriptions)
      month.utilities = round(month.utilities)
      month.spending = round(month.spending)
      month.expenses = round(month.bills + month.subscriptions + month.utilities + month.spending)
      month.wealth = round(month.wealth)
      month.net = round(month.income - month.expenses - month.wealth)
      running = round(running + month.net)
      month.position = running
    }

    const totalIncome = round(months.reduce((sum, month) => sum + month.income, 0))
    const totalExpenses = round(months.reduce((sum, month) => sum + month.expenses, 0))
    const totalWealth = round(months.reduce((sum, month) => sum + month.wealth, 0))
    const totalBills = round(months.reduce((sum, month) => sum + month.bills, 0))
    const totalSubscriptions = round(months.reduce((sum, month) => sum + month.subscriptions, 0))
    const totalUtilities = round(months.reduce((sum, month) => sum + month.utilities, 0))
    const totalSpending = round(months.reduce((sum, month) => sum + month.spending, 0))

    return {
      start: { year: start.year, month: start.month },
      end: { year: end.year, month: end.month },
      inflationRate: rate,
      openingBalance,
      openingBalanceSet: carryover !== null,
      months,
      totals: {
        income: totalIncome,
        expenses: totalExpenses,
        wealth: totalWealth,
        net: round(totalIncome - totalExpenses - totalWealth),
        bills: totalBills,
        subscriptions: totalSubscriptions,
        utilities: totalUtilities,
        spending: totalSpending,
      },
      closingPosition: running,
    }
  }

  /** Known income: future entries win over each source's cadence projection. */
  private addIncome(
    months: ForecastMonth[],
    indexOf: (year: number, month: number) => number,
    sources: IncomeSource[],
    entries: IncomeEntry[],
    rates: MarginalRateMap
  ) {
    const activeSourceIds = new Set(sources.map((source) => source.id))
    const entriesByMonth = new Map<number, IncomeEntry[]>()
    for (const entry of entries) {
      const index = indexOf(entry.year, entry.month)
      if (index === -1) continue
      const list = entriesByMonth.get(index) ?? []
      list.push(entry)
      entriesByMonth.set(index, list)
    }

    for (const [index, month] of months.entries()) {
      const monthEntries = entriesByMonth.get(index) ?? []
      const bySource = new Map<number, number>()
      const unmatched: IncomeEntry[] = []
      for (const entry of monthEntries) {
        if (entry.incomeSourceId !== null && activeSourceIds.has(entry.incomeSourceId)) {
          bySource.set(
            entry.incomeSourceId,
            (bySource.get(entry.incomeSourceId) ?? 0) + entry.amount
          )
        } else {
          unmatched.push(entry)
        }
      }

      let total = 0
      for (const source of sources) {
        const logged = bySource.get(source.id)
        total +=
          logged ??
          round(source.expectedAmount * payPeriodsInMonth(source, month.year, month.month))
      }
      total += netIncomeForEntries(unmatched, rates)
      month.income += total
    }
  }

  /** Utilities only hit the month they're actually billed in (or every month if monthly). */
  private addUtilities(
    months: ForecastMonth[],
    rate: number,
    utilities: Utility[],
    billsByUtility: Map<number, UtilityBill[]>,
    utilityHistoryStartIndex: number,
    utilityHistoryEndIndex: number
  ) {
    for (const utility of utilities) {
      const bills = billsByUtility.get(utility.id) ?? []
      const history = bills.filter((bill) => {
        const index = monthIndex(bill.year, bill.month)
        return index >= utilityHistoryStartIndex && index <= utilityHistoryEndIndex
      })
      const average =
        this.rollingAverage.computeTrend(
          history.map((bill) => ({
            year: bill.year,
            month: bill.month,
            amount: bill.amount,
          }))
        ).average ?? 0

      for (const [index, month] of months.entries()) {
        if (!isUtilityBillingMonth(utility, bills, month.year, month.month)) continue
        const exact = bills.find((bill) => bill.year === month.year && bill.month === month.month)
        const amount = exact ? exact.amount : average * inflationFactor(rate, index)
        month.utilities += amount
      }
    }
  }

  /** Known recurring bills, in the months their cycle actually falls due. */
  private addRecurringBills(
    months: ForecastMonth[],
    indexOf: (year: number, month: number) => number,
    bills: RecurringBill[],
    payments: RecurringBillPayment[]
  ) {
    const paymentByPeriod = new Map<string, RecurringBillPayment>()
    for (const payment of payments) {
      if (indexOf(payment.year, payment.month) === -1) continue
      paymentByPeriod.set(`${payment.recurringBillId}-${payment.year}-${payment.month}`, payment)
    }

    for (const bill of bills) {
      // Removed bills stay out entirely. A paused or archived bill is no
      // longer projected, but a payment row for a month is proof it was
      // actually charged then - including one whose cycle has since moved
      // away from that month - so keep those known amounts.
      if (!bill.isActive) continue
      for (const month of months) {
        const payment = paymentByPeriod.get(`${bill.id}-${month.year}-${month.month}`)
        if (payment === undefined) {
          if (bill.isPaused || bill.isArchived) continue
          if (
            !isRecurringBillDueMonth(
              bill.frequency,
              bill.dueMonth,
              bill.dueYear,
              month.year,
              month.month
            )
          ) {
            continue
          }
        }
        month.bills += payment?.amount ?? bill.amount
      }
    }
  }

  /** Subscriptions are monthly; a logged future payment amount wins. */
  private addSubscriptions(
    months: ForecastMonth[],
    indexOf: (year: number, month: number) => number,
    subscriptions: UserSubscription[],
    payments: SubscriptionPayment[]
  ) {
    const paymentByPeriod = new Map<string, SubscriptionPayment>()
    for (const payment of payments) {
      if (indexOf(payment.year, payment.month) === -1) continue
      paymentByPeriod.set(`${payment.userSubscriptionId}-${payment.year}-${payment.month}`, payment)
    }

    for (const subscription of subscriptions) {
      // Same lifecycle rule as recurring bills above: removed items stay
      // out, but a payment row keeps a paused or archived one in the month
      // money actually left the account.
      if (!subscription.isActive) continue
      for (const month of months) {
        const payment = paymentByPeriod.get(`${subscription.id}-${month.year}-${month.month}`)
        if (payment === undefined && (subscription.isPaused || subscription.isArchived)) continue
        month.subscriptions += payment?.amount ?? subscription.amount
      }
    }
  }

  /**
   * Known future actuals, plus historical baselines for ongoing spending
   * and wealth contributions. A future actual replaces the baseline for
   * that one month, so an amount already logged for next month isn't also
   * estimated.
   */
  private addExpenses(
    months: ForecastMonth[],
    indexOf: (year: number, month: number) => number,
    rate: number,
    expenses: Expense[],
    actuals: ExpenseMonthlyActual[],
    historyStartIndex: number,
    historyEndIndex: number
  ) {
    const actualsByExpense = new Map<number, ExpenseMonthlyActual[]>()
    for (const actual of actuals) {
      const list = actualsByExpense.get(actual.expenseId) ?? []
      list.push(actual)
      actualsByExpense.set(actual.expenseId, list)
    }

    for (const expense of expenses) {
      const isWealth = expense.bucket !== 'expense'
      if (!isWealth && expense.excludeFromBudget) continue
      if (!expense.isActive) continue

      const expenseActuals = actualsByExpense.get(expense.id) ?? []
      const futureByMonth = new Map<number, number>()
      const history: { year: number; month: number; amount: number }[] = []
      const historyMonths = new Set<string>()
      let historyTotal = 0

      for (const actual of expenseActuals) {
        const year = actual.occurredOn.year
        const month = actual.occurredOn.month
        const forecastIndex = indexOf(year, month)
        if (forecastIndex !== -1) {
          futureByMonth.set(forecastIndex, (futureByMonth.get(forecastIndex) ?? 0) + actual.amount)
          continue
        }

        const index = monthIndex(year, month)
        if (index >= historyStartIndex && index <= historyEndIndex) {
          history.push({ year, month, amount: actual.amount })
          historyMonths.add(`${year}-${month}`)
          historyTotal += actual.amount
        }
      }

      // Explicitly logged future spending is known, so it counts even if
      // the expense has since been paused or archived.
      for (const [index, amount] of futureByMonth) {
        if (isWealth) months[index]!.wealth += amount
        else months[index]!.spending += amount
      }

      const isProjected = !expense.isPaused && !expense.isArchived
      if (!isProjected) continue

      const average = this.rollingAverage.computeTrend(history).average

      let baseline: number
      let usesBudget = false
      if (expense.isRecurring) {
        if (expense.budgetAmount !== null) {
          baseline = expense.budgetAmount
          usesBudget = true
        } else if (average !== null) {
          baseline = average
        } else {
          continue
        }
      } else {
        if (historyMonths.size < 3) continue
        baseline = historyTotal / FORECAST_HISTORY_MONTHS
      }

      for (const [index, month] of months.entries()) {
        if (futureByMonth.has(index)) continue
        // Budgeted and wealth amounts are chosen amounts, not costs that
        // inflation should quietly increase. Only a historical baseline
        // grows over the forecast window.
        const grow = !usesBudget && !isWealth ? inflationFactor(rate, index) : 1
        const amount = baseline * grow
        if (isWealth) month.wealth += amount
        else month.spending += amount
      }
    }
  }
}
