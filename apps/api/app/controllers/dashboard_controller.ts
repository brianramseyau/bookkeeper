import type { HttpContext } from '@adonisjs/core/http'
import { DateTime } from 'luxon'
import Category from '#models/category'
import UtilityBill from '#models/utility_bill'
import RecurringBill from '#models/recurring_bill'
import RecurringBillPayment from '#models/recurring_bill_payment'
import UserSubscription from '#models/user_subscription'
import SubscriptionPayment from '#models/subscription_payment'
import Expense from '#models/expense'
import ExpenseMonthlyActual from '#models/expense_monthly_actual'
import ExpensePayment from '#models/expense_payment'
import IncomeEntry from '#models/income_entry'
import { StandardMonthService } from '#services/standard_month_service'
import {
  ForecastService,
  resolveInflationRate,
  type ForecastResult,
} from '#services/forecast_service'
import env from '#start/env'
import logger from '@adonisjs/core/services/logger'
import { expandUtilityBillsToMonthlyShares } from '#services/utility_billing_period'
import { loadMarginalRates, netIncomeForEntries } from '#services/income_netting'
import { isOutgoingVisibleForMonth } from '#services/outgoing_visibility'
import { WEALTH_BUCKETS } from '#services/expense_bucket'
import {
  compareByDaysUntilDue,
  isRecurringBillDueMonth,
  nextUnpaidRecurringBillDueDate,
} from '#services/recurring_bill_due_date'

const UPCOMING_BILLS_LIMIT = 5
const MONTHLY_EXPENSE_WINDOW = 12

function round(value: number): number {
  return Math.round(value * 100) / 100
}

export default class DashboardController {
  async summary({ request, response }: HttpContext) {
    const today = DateTime.local()
    // The viewed month drives the net tile, category breakdown, and the
    // trailing monthlyExpenses window - upcomingBills stays pinned to the
    // real today regardless, since "next due" only means something relative
    // to now.
    const year = request.input('year') ? Number(request.input('year')) : today.year
    const month = request.input('month') ? Number(request.input('month')) : today.month
    const viewed = DateTime.local(year, month, 1)

    const [
      monthResult,
      upcomingBills,
      monthlyExpenses,
      monthlyWealth,
      categoryBreakdown,
      income,
      forecast,
    ] = await Promise.all([
      new StandardMonthService().compute(year, month),
      this.upcomingBills(),
      this.monthlyExpenses(viewed),
      this.monthlyWealth(viewed),
      this.categoryBreakdown(viewed),
      this.income(viewed),
      this.forecast().catch((error) => {
        // The forecast is additive: a forecast-only failure must not take
        // down the rest of the Dashboard's current/history figures.
        logger.error({ err: error }, 'Dashboard forecast failed')
        return null
      }),
    ])

    return response.json({
      currentMonth: {
        year,
        month,
        projectedNet: monthResult.projectedNet,
        actualNet: monthResult.actualNet,
        wealthProjected: monthResult.wealth.projectedTotal,
        wealthActual: monthResult.wealth.actualTotal,
      },
      upcomingBills,
      monthlyExpenses,
      monthlyWealth,
      categoryBreakdown,
      totalIncome: income.totalIncome,
      monthlyIncome: income.monthlyIncome,
      totalWealth: round(monthlyWealth.reduce((sum, m) => sum + m.total, 0)),
      forecast,
    })
  }

  /**
   * Forward-looking 12-month projection. Deliberately anchored to the real
   * today rather than the viewed month: a forecast only means something
   * ahead of now, and the Dashboard can be browsing any month in its
   * picker. Starting with next month keeps the current, partly-elapsed
   * month out of the projection (the "Right now" zone already covers it).
   */
  private async forecast(): Promise<ForecastResult> {
    return new ForecastService().compute({
      inflationRate: resolveInflationRate(env.get('FORECAST_ANNUAL_INFLATION_RATE')),
    })
  }

  /**
   * Net household income over the same trailing 12-month window as
   * monthlyExpenses, both as a single total (the dashboard's income-vs-
   * expenses donut compares like with like) and broken out per month (the
   * income-vs-expenses bar chart). Net = salary take-home plus other income
   * after each owner's marginal rate (gross fallback when no rate is set) -
   * see income_netting.ts.
   *
   * totalIncome is the sum of the already-rounded monthlyIncome buckets,
   * not a fresh netIncomeForEntries call over every entry - netIncomeForEntries
   * rounds to cents internally, so rounding once per month and again over the
   * whole window would let the two figures disagree by a cent or two. This
   * mirrors monthlyExpenses/expenseTotal, where the frontend already sums the
   * per-month rounded figures for the same donut.
   */
  private async income(viewed: DateTime) {
    const start = viewed.startOf('month').minus({ months: MONTHLY_EXPENSE_WINDOW - 1 })
    const startIndex = start.year * 12 + start.month
    const endIndex = viewed.year * 12 + viewed.month

    const [entries, rates] = await Promise.all([IncomeEntry.query(), loadMarginalRates()])
    const windowed = entries.filter((entry) => {
      const index = entry.year * 12 + entry.month
      return index >= startIndex && index <= endIndex
    })

    const monthlyIncome: { year: number; month: number; total: number }[] = []
    for (let i = 0; i < MONTHLY_EXPENSE_WINDOW; i++) {
      const cursor = start.plus({ months: i })
      const monthEntries = windowed.filter(
        (entry) => entry.year === cursor.year && entry.month === cursor.month
      )
      monthlyIncome.push({
        year: cursor.year,
        month: cursor.month,
        total: netIncomeForEntries(monthEntries, rates),
      })
    }

    const totalIncome = round(monthlyIncome.reduce((sum, m) => sum + m.total, 0))
    return { totalIncome, monthlyIncome }
  }

  private async upcomingBills() {
    const bills = await RecurringBill.query().where('isActive', true).whereNotNull('dueDay')

    const todayStart = DateTime.local().startOf('day')
    const billIds = bills.map((bill) => bill.id)
    const paidPayments = billIds.length
      ? await RecurringBillPayment.query().whereIn('recurringBillId', billIds).where('paid', true)
      : []
    const paidPeriods = new Set(
      paidPayments.map((payment) => `${payment.recurringBillId}-${payment.year}-${payment.month}`)
    )

    return bills
      .map((bill) => {
        // whereNotNull('dueDay') above guarantees nextUnpaidRecurringBillDueDate
        // returns non-null here too. Shared with the notification scheduler
        // so "next due" and "is this due bill still owed" can't disagree
        // between the dashboard card and a push reminder.
        const nextOccurrence = nextUnpaidRecurringBillDueDate(
          bill.frequency,
          bill.dueDay,
          bill.dueMonth,
          bill.dueYear,
          todayStart,
          (year, month) => paidPeriods.has(`${bill.id}-${year}-${month}`)
        )!
        return {
          id: bill.id,
          name: bill.name,
          amount: bill.amount,
          nextDueOn: nextOccurrence.toISODate(),
          daysUntilDue: Math.floor(nextOccurrence.diff(todayStart, 'days').days),
        }
      })
      .sort((a, b) => compareByDaysUntilDue(a.daysUntilDue, b.daysUntilDue))
      .slice(0, UPCOMING_BILLS_LIMIT)
  }

  /**
   * Total spend per month for the trailing window ending at the viewed
   * month. This is the Dashboard's one complete outgoings series: utility
   * bills, expense actuals, recurring bills and subscriptions.
   *
   * Recurring bills/subscriptions used to be left out because they only
   * carried a current snapshot amount. They now have real monthly payment
   * records, so a logged payment's amount is used where one exists, and the
   * item's current amount stands in for a due month with no record - the
   * same estimate the standard-month view already makes for past months.
   * Paused/archived items only count in a month they were actually paid;
   * removed items never do. Wealth contributions stay in their own series
   * (`monthlyWealth`) because they are not spending.
   */
  private async monthlyExpenses(viewed: DateTime) {
    const start = viewed.startOf('month').minus({ months: MONTHLY_EXPENSE_WINDOW - 1 })
    const startIndex = start.year * 12 + start.month
    const endIndex = viewed.year * 12 + viewed.month
    const inWindow = (year: number, month: number) => {
      const index = year * 12 + month
      return index >= startIndex && index <= endIndex
    }

    const ignoredExpenses = await Expense.query()
      .where((query) => {
        query.whereNot('bucket', 'expense').orWhere('excludeFromBudget', true)
      })
      .select('id')
    const ignoredExpenseIds = ignoredExpenses.map((expense) => expense.id)

    const [
      utilityBills,
      expenseActuals,
      recurringBills,
      subscriptions,
      recurringBillPayments,
      subscriptionPayments,
    ] = await Promise.all([
      UtilityBill.query().preload('utility'),
      // Actuals belonging to an ignored expense (e.g. Credit Card, whose
      // spend already shows up under other expenses) are left out here too,
      // not just on the Monthly page - otherwise the trend chart double-
      // counts the same spend.
      ignoredExpenseIds.length
        ? ExpenseMonthlyActual.query().whereNotIn('expenseId', ignoredExpenseIds)
        : ExpenseMonthlyActual.query(),
      RecurringBill.query(),
      UserSubscription.query().where('isRecurring', true),
      RecurringBillPayment.query()
        .whereBetween('year', [start.year, viewed.year])
        .whereBetween('month', [1, 12]),
      SubscriptionPayment.query()
        .whereBetween('year', [start.year, viewed.year])
        .whereBetween('month', [1, 12]),
    ])

    const totals = new Map<string, number>()
    const addTotal = (year: number, month: number, amount: number) => {
      const key = `${year}-${month}`
      totals.set(key, (totals.get(key) ?? 0) + amount)
    }

    for (const bill of utilityBills) {
      for (const share of expandUtilityBillsToMonthlyShares([bill], bill.utility.frequency)) {
        addTotal(share.year, share.month, share.amount)
      }
    }
    for (const actual of expenseActuals) {
      addTotal(actual.occurredOn.year, actual.occurredOn.month, actual.amount)
    }

    const billPaymentByPeriod = new Map<string, RecurringBillPayment>()
    for (const payment of recurringBillPayments) {
      if (!inWindow(payment.year, payment.month)) continue
      billPaymentByPeriod.set(
        `${payment.recurringBillId}-${payment.year}-${payment.month}`,
        payment
      )
    }
    for (const bill of recurringBills) {
      if (!bill.isActive) continue
      for (let i = 0; i < MONTHLY_EXPENSE_WINDOW; i++) {
        const cursor = start.plus({ months: i })
        const payment = billPaymentByPeriod.get(`${bill.id}-${cursor.year}-${cursor.month}`)
        if (payment === undefined) {
          if (bill.isPaused || bill.isArchived) continue
          if (
            !isRecurringBillDueMonth(
              bill.frequency,
              bill.dueMonth,
              bill.dueYear,
              cursor.year,
              cursor.month
            )
          ) {
            continue
          }
        }
        addTotal(cursor.year, cursor.month, payment?.amount ?? bill.amount)
      }
    }

    const subscriptionPaymentByPeriod = new Map<string, SubscriptionPayment>()
    for (const payment of subscriptionPayments) {
      if (!inWindow(payment.year, payment.month)) continue
      subscriptionPaymentByPeriod.set(
        `${payment.userSubscriptionId}-${payment.year}-${payment.month}`,
        payment
      )
    }
    for (const subscription of subscriptions) {
      if (!subscription.isActive) continue
      for (let i = 0; i < MONTHLY_EXPENSE_WINDOW; i++) {
        const cursor = start.plus({ months: i })
        const payment = subscriptionPaymentByPeriod.get(
          `${subscription.id}-${cursor.year}-${cursor.month}`
        )
        if (payment === undefined && (subscription.isPaused || subscription.isArchived)) continue
        addTotal(cursor.year, cursor.month, payment?.amount ?? subscription.amount)
      }
    }

    const months: { year: number; month: number; total: number }[] = []
    for (let i = 0; i < MONTHLY_EXPENSE_WINDOW; i++) {
      const cursor = start.plus({ months: i })
      months.push({
        year: cursor.year,
        month: cursor.month,
        total: round(totals.get(`${cursor.year}-${cursor.month}`) ?? 0),
      })
    }

    return months
  }

  /**
   * Contributions into savings and investments per month over the same
   * trailing window as `monthlyExpenses`. These are not expenses, but they
   * are cash leaving the joint account, so the Dashboard's net line counts
   * them. Kept as its own series so the spending bars stay honest.
   */
  private async monthlyWealth(viewed: DateTime) {
    const start = viewed.startOf('month').minus({ months: MONTHLY_EXPENSE_WINDOW - 1 })

    const wealthExpenses = await Expense.query()
      .whereIn('bucket', [...WEALTH_BUCKETS])
      .select('id')
    const wealthExpenseIds = wealthExpenses.map((expense) => expense.id)
    const actuals = wealthExpenseIds.length
      ? await ExpenseMonthlyActual.query().whereIn('expenseId', wealthExpenseIds)
      : []

    // Round each expense's monthly subtotal before adding it to the month,
    // matching StandardMonthService's per-line rounding. Rounding only after
    // summing raw actuals could make the Dashboard's Wealth tile disagree
    // with Monthly by a cent on sub-cent values.
    const perExpenseMonth = new Map<string, { year: number; month: number; total: number }>()
    for (const actual of actuals) {
      const key = `${actual.expenseId}-${actual.occurredOn.year}-${actual.occurredOn.month}`
      const entry = perExpenseMonth.get(key)
      if (entry) entry.total += actual.amount
      else {
        perExpenseMonth.set(key, {
          year: actual.occurredOn.year,
          month: actual.occurredOn.month,
          total: actual.amount,
        })
      }
    }

    const totals = new Map<string, number>()
    for (const { year, month, total } of perExpenseMonth.values()) {
      const key = `${year}-${month}`
      totals.set(key, (totals.get(key) ?? 0) + round(total))
    }

    const months: { year: number; month: number; total: number }[] = []
    for (let i = 0; i < MONTHLY_EXPENSE_WINDOW; i++) {
      const cursor = start.plus({ months: i })
      months.push({
        year: cursor.year,
        month: cursor.month,
        total: round(totals.get(`${cursor.year}-${cursor.month}`) ?? 0),
      })
    }

    return months
  }

  /**
   * The viewed month's actual spend grouped by category - utility bills and
   * expense actuals are the tables with real per-month depth; recurring
   * bills and subscriptions only carry a current snapshot amount (no
   * monthly log), but unlike the monthlyExpenses trend this is a single
   * month, and the standard month's net figures already count them, so
   * they're included here too rather than silently missing from "spend by
   * category". Utility bills all carry the system "Utilities" category (see
   * UtilitiesController#store), so their spend rolls up under it here
   * rather than getting a separate utilities section.
   */
  private async categoryBreakdown(viewed: DateTime) {
    const ignoredExpenses = await Expense.query()
      .where((query) => {
        query.whereNot('bucket', 'expense').orWhere('excludeFromBudget', true)
      })
      .select('id')
    const ignoredExpenseIds = ignoredExpenses.map((expense) => expense.id)

    const [
      utilityBills,
      expenseActuals,
      expensePayments,
      recurringBills,
      subscriptions,
      categories,
    ] = await Promise.all([
      UtilityBill.query().preload('utility'),
      ignoredExpenseIds.length
        ? ExpenseMonthlyActual.query().preload('expense').whereNotIn('expenseId', ignoredExpenseIds)
        : ExpenseMonthlyActual.query().preload('expense'),
      ExpensePayment.query().where('year', viewed.year).where('month', viewed.month),
      RecurringBill.query(),
      UserSubscription.query().where('isRecurring', true),
      Category.query(),
    ])

    const totals = new Map<number, number>()
    const addTotal = (categoryId: number | null, amount: number) => {
      if (categoryId === null) return
      totals.set(categoryId, (totals.get(categoryId) ?? 0) + amount)
    }

    for (const bill of utilityBills) {
      for (const share of expandUtilityBillsToMonthlyShares([bill], bill.utility.frequency)) {
        if (share.year === viewed.year && share.month === viewed.month) {
          addTotal(bill.utility.categoryId, share.amount)
        }
      }
    }
    const expensePaymentByExpenseId = new Map(
      expensePayments.map((payment) => [payment.expenseId, payment])
    )
    for (const actual of expenseActuals) {
      if (actual.occurredOn.year === viewed.year && actual.occurredOn.month === viewed.month) {
        // Removed expenses stay hidden even with a payment record.
        if (!actual.expense.isActive) continue

        // A paused/archived expense keeps a month where it has a payment
        // record, matching the standard-month history rule (including an
        // unticked record, so the two views always agree).
        const payment = expensePaymentByExpenseId.get(actual.expenseId)
        if (payment === undefined && !isOutgoingVisibleForMonth(actual.expense, false)) continue
        addTotal(actual.expense.categoryId, actual.amount)
      }
    }

    const billIds = recurringBills.map((bill) => bill.id)
    const recurringBillPayments = billIds.length
      ? await RecurringBillPayment.query()
          .whereIn('recurringBillId', billIds)
          .where('year', viewed.year)
          .where('month', viewed.month)
      : []
    const recurringBillPaymentById = new Map(
      recurringBillPayments.map((payment) => [payment.recurringBillId, payment])
    )
    for (const bill of recurringBills) {
      // Removed bills stay hidden even with a payment record.
      if (!bill.isActive) continue

      const payment = recurringBillPaymentById.get(bill.id)
      const due = isRecurringBillDueMonth(
        bill.frequency,
        bill.dueMonth,
        bill.dueYear,
        viewed.year,
        viewed.month
      )
      // A payment record is proof the bill was charged in this month even if
      // its cycle has since moved. Otherwise only its due month counts.
      if (!due && payment === undefined) continue
      // Paused/archived bills keep a month with a payment record - that
      // spend already happened, and later lifecycle changes must not
      // retroactively remove it from the breakdown.
      if (payment === undefined && !isOutgoingVisibleForMonth(bill, false)) continue
      addTotal(bill.categoryId, payment?.amount ?? bill.amount)
    }

    const subscriptionIds = subscriptions.map((subscription) => subscription.id)
    const subscriptionPayments = subscriptionIds.length
      ? await SubscriptionPayment.query()
          .whereIn('userSubscriptionId', subscriptionIds)
          .where('year', viewed.year)
          .where('month', viewed.month)
      : []
    const subscriptionPaymentById = new Map(
      subscriptionPayments.map((payment) => [payment.userSubscriptionId, payment])
    )
    for (const subscription of subscriptions) {
      // Removed subscriptions stay hidden even with a payment record.
      if (!subscription.isActive) continue

      const payment = subscriptionPaymentById.get(subscription.id)
      // Same history rule as recurring bills above.
      if (payment === undefined && !isOutgoingVisibleForMonth(subscription, false)) continue
      addTotal(subscription.categoryId, payment?.amount ?? subscription.amount)
    }

    const categoriesById = new Map(categories.map((category) => [category.id, category]))

    return Array.from(totals.entries())
      .map(([categoryId, total]) => {
        const category = categoriesById.get(categoryId)!
        return {
          id: category.id,
          name: category.name,
          color: category.color,
          total: round(total),
        }
      })
      .sort((a, b) => b.total - a.total)
  }
}
