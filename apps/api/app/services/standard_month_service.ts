import { DateTime } from 'luxon'
import User from '#models/user'
import MonthCarryover from '#models/month_carryover'
import Utility from '#models/utility'
import UtilityBill from '#models/utility_bill'
import RecurringBill from '#models/recurring_bill'
import RecurringBillPayment from '#models/recurring_bill_payment'
import UserSubscription from '#models/user_subscription'
import SubscriptionPayment from '#models/subscription_payment'
import Expense from '#models/expense'
import ExpenseMonthlyActual from '#models/expense_monthly_actual'
import ExpensePayment from '#models/expense_payment'
import { RollingAverageService } from '#services/rolling_average_service'
import { isUtilityBillingMonth, utilityDueDateFor } from '#services/utility_billing_period'
import { isOutgoingVisibleForMonth } from '#services/outgoing_visibility'
import {
  recurringBillAmountForMonth,
  subscriptionAmountForMonth,
} from '#services/recurring_outgoings'
import { computeIncomeLines, type IncomeLine } from '#services/income_lines'
import type { ExpenseBucket } from '#services/expense_bucket'

export interface StandardMonthLine {
  key: string
  /** Spending / savings / investment - see `$lib/api/standard-month`. */
  bucket: ExpenseBucket
  label: string
  /** null = not projected forward at all (a non-recurring expense only ever shows its actual). */
  projected: number | null
  /** null = not tracked for this specific month (e.g. a future utility bill not entered yet). */
  actual: number | null
  /**
   * Amount stored on this month's payment/bill row, before the `actual`
   * null-out for an unticked paused/archived row. The amount editor seeds
   * from this so an unchanged save doesn't overwrite the recorded figure
   * with the item's configured amount.
   */
  recordedAmount: number | null
  dueDay: number | null
  /** Full due date (utilities only) - offset from month-end rather than a fixed day-of-month. */
  dueDate: string | null
  /**
   * Whether `dueDate` is a guess rather than a confirmed date - true when a
   * utility has no bill on record yet for this month, so `dueDate` was
   * projected from the average received-day of past bills (see
   * `typicalReceivedDayOfMonth`) instead of a real received date.
   */
  dueDateEstimated: boolean
  /** Whether the money has actually left the account, independent of whether the amount is known. */
  paid: boolean
  /**
   * True when this is a recurring bill, subscription, or expense in a past
   * month with no payment record at all - `paid` has fallen back to the
   * blanket "past months default to paid" rule (see computeExpenseLines)
   * rather than reflecting anything anyone actually confirmed, and for
   * recurring bills/subscriptions `actual` has similarly fallen back to
   * today's live configured amount rather than a genuine historical
   * figure. Same concept as `IncomeLine.estimated` - a placeholder
   * standing in for missing history, not a confirmed fact, and the caller
   * should make that visually obvious rather than presenting it as one.
   */
  estimated: boolean
  /** Whether the amount itself can be edited here (vs. only its paid state). */
  editable: boolean
  /** Date the bill was actually received (utilities only) - the anchor dueDate is derived from. */
  receivedOn: string | null
}

export type StandardMonthIncomeLine = IncomeLine

export interface StandardMonthResult {
  year: number
  month: number
  /**
   * Cash already sitting in the account on day 1 of the month - not
   * income, and not derivable from tracked income/expenses (spending
   * isn't logged to the last dollar), so this is a manually entered
   * figure rather than anything computed.
   */
  carryover: number
  income: {
    lines: StandardMonthIncomeLine[]
    projectedTotal: number
    actualTotal: number
  }
  expenses: {
    lines: StandardMonthLine[]
    projectedTotal: number
    actualTotal: number
  }
  /**
   * Savings and investment contributions, presented together as "Wealth".
   * Not spending/outgoing, but still deducted from net cash because the
   * money has left the joint account.
   */
  wealth: {
    lines: StandardMonthLine[]
    projectedTotal: number
    actualTotal: number
  }
  projectedNet: number
  actualNet: number
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}

/**
 * Aggregates a "standard month" picture - the live equivalent of the old
 * workbook's Rolling + Monthly sheets: what's projected to come in/out
 * based on rolling averages and configured amounts, and what's actually
 * happened so far for a given year/month.
 */
export class StandardMonthService {
  private rollingAverage = new RollingAverageService()

  async compute(year: number, month: number): Promise<StandardMonthResult> {
    const [carryover, income, { expenseLines, wealthLines }] = await Promise.all([
      this.computeCarryover(year, month),
      computeIncomeLines(year, month),
      this.computeExpenseLines(year, month),
    ])

    const expensesProjectedTotal = round(
      expenseLines.reduce((sum, line) => sum + (line.projected ?? 0), 0)
    )
    const expensesActualTotal = round(
      expenseLines.reduce((sum, line) => sum + (line.actual ?? 0), 0)
    )
    const wealthProjectedTotal = round(
      wealthLines.reduce((sum, line) => sum + (line.projected ?? 0), 0)
    )
    const wealthActualTotal = round(wealthLines.reduce((sum, line) => sum + (line.actual ?? 0), 0))

    return {
      year,
      month,
      carryover,
      income,
      expenses: {
        lines: expenseLines,
        projectedTotal: expensesProjectedTotal,
        actualTotal: expensesActualTotal,
      },
      wealth: {
        lines: wealthLines,
        projectedTotal: wealthProjectedTotal,
        actualTotal: wealthActualTotal,
      },
      // Wealth contributions are not spending, but they are still money that
      // left the joint account, so they reduce the cash position alongside
      // expenses.
      projectedNet: round(
        carryover + income.projectedTotal - expensesProjectedTotal - wealthProjectedTotal
      ),
      actualNet: round(carryover + income.actualTotal - expensesActualTotal - wealthActualTotal),
    }
  }

  private async computeCarryover(year: number, month: number): Promise<number> {
    const carryover = await MonthCarryover.query().where('year', year).where('month', month).first()
    return carryover?.amount ?? 0
  }

  /**
   * Builds the month's outgoing lines from utilities, recurring bills,
   * subscriptions and expenses, applying the paid-history rule for items
   * that have since been paused or archived.
   */
  private async computeExpenseLines(
    year: number,
    month: number
  ): Promise<{ expenseLines: StandardMonthLine[]; wealthLines: StandardMonthLine[] }> {
    const lines: StandardMonthLine[] = []
    const wealthLines: StandardMonthLine[] = []

    // Recurring bills and subscriptions only get a payment row once someone
    // actually ticks the checkbox - absence of one for a month that's
    // already gone by just means nobody bothered, not that it's unpaid, so
    // it defaults to paid rather than nagging about bills from three months
    // ago forever. The current/future month still defaults to unpaid, since
    // that's the one point where the reminder is actually useful. Utility
    // bills aren't included in this: their `paid` column is set explicitly
    // the moment the bill itself is entered, so there's no "no row yet"
    // state to default - see the one-time backfill migration for how their
    // pre-feature history was handled instead.
    const today = DateTime.local()
    const isPastMonth = year < today.year || (year === today.year && month < today.month)

    const utilities = await Utility.query().where('isActive', true).orderBy('name', 'asc')
    for (const utility of utilities) {
      const bills = await UtilityBill.query().where('utilityId', utility.id)

      // A non-monthly utility (e.g. a quarterly Water bill) is only ever
      // actually due once per period - showing it in every month it's
      // amortized over would make it look like money leaves the account
      // monthly when it doesn't. Only the month payment is actually (or
      // predicted to be) due gets a line at all.
      if (!isUtilityBillingMonth(utility, bills, year, month)) continue

      const monthBill = bills.find((bill) => bill.year === year && bill.month === month)

      // Nothing to show for this specific month - no recorded amount, and
      // no live billing obligation either - so a monthly utility with a
      // data gap doesn't clutter every unrelated month with an empty
      // placeholder row. A past month with no data is dead history, not
      // something worth surfacing; the current/future month is kept even
      // without a recorded amount yet, since that's a live reminder rather
      // than stale noise.
      if (!monthBill && isPastMonth) continue

      const billTrend = this.rollingAverage.computeTrend(
        bills.map((bill) => ({ year: bill.year, month: bill.month, amount: bill.amount }))
      )
      const dueDate = utilityDueDateFor(utility, bills, year, month)

      lines.push({
        key: `utility-${utility.id}`,
        bucket: 'expense',
        label: utility.name,
        projected: billTrend.average ?? 0,
        actual: monthBill ? round(monthBill.amount) : null,
        recordedAmount: monthBill ? round(monthBill.amount) : null,
        dueDay: null,
        dueDate: dueDate?.toISO() ?? null,
        // No bill on record for this month yet means `dueDate` (if set) came
        // from the `typicalReceivedDayOfMonth` fallback in `utilityDueDateFor`
        // rather than a real received date - a projection, not a fact.
        dueDateEstimated: dueDate !== null && !monthBill,
        paid: monthBill?.paid ?? false,
        // Utilities never fall back to a blanket "assume paid" default (see
        // `paid` above) and a past month with no bill on record is excluded
        // above rather than shown with a guessed amount, so there's nothing
        // here that's ever standing in for missing history.
        estimated: false,
        editable: true,
        receivedOn: monthBill?.receivedOn?.toISODate() ?? null,
      })
    }

    const recurringBills = await RecurringBill.query().orderBy('name', 'asc')
    const billIds = recurringBills.map((bill) => bill.id)
    const recurringBillPayments = billIds.length
      ? await RecurringBillPayment.query()
          .whereIn('recurringBillId', billIds)
          .where('year', year)
          .where('month', month)
      : []
    const recurringBillPaymentById = new Map(
      recurringBillPayments.map((payment) => [payment.recurringBillId, payment])
    )

    for (const bill of recurringBills) {
      // Removed items stay hidden even with a payment record.
      if (!bill.isActive) continue
      const payment = recurringBillPaymentById.get(bill.id)
      // Shared rule: active bills appear in their due months (and any month
      // with a payment row, even an unticked one so it stays editable).
      // Paused/archived bills only count when the payment is ticked, but an
      // existing unticked row still gets a line with no actual amount so the
      // user can tick it again - removing it would make the row unreachable.
      const amount = recurringBillAmountForMonth(bill, payment, year, month)
      const isPausedOrArchived = bill.isPaused || bill.isArchived
      if (amount === null && !(isPausedOrArchived && payment !== undefined)) continue
      const actual = payment?.paid === false && isPausedOrArchived ? null : amount
      const isNonMonthly = bill.frequency !== 'monthly'

      lines.push({
        key: `recurring-bill-${bill.id}`,
        bucket: 'expense',
        label: isNonMonthly ? `${bill.name} (Bill)` : bill.name,
        projected: actual === null ? null : bill.amount,
        actual,
        recordedAmount: payment?.amount ?? null,
        dueDay: bill.dueDay,
        dueDate: null,
        dueDateEstimated: false,
        paid: payment?.paid ?? isPastMonth,
        // No payment row at all for a past month means nobody ever
        // confirmed this one - both `paid` and `actual` above are guesses
        // (today's configured amount, defaulted-to-paid) rather than
        // anything recorded for that specific month.
        estimated: isPastMonth && payment === undefined,
        editable: true,
        receivedOn: null,
      })
    }

    const users = await User.query().orderBy('fullName', 'asc')
    const subscriptions = await UserSubscription.query()
      .where('isRecurring', true)
      .orderBy('name', 'asc')
    const subscriptionIds = subscriptions.map((sub) => sub.id)
    const subscriptionPayments = subscriptionIds.length
      ? await SubscriptionPayment.query()
          .whereIn('userSubscriptionId', subscriptionIds)
          .where('year', year)
          .where('month', month)
      : []
    const subscriptionPaymentById = new Map(
      subscriptionPayments.map((payment) => [payment.userSubscriptionId, payment])
    )

    for (const user of users) {
      const userSubscriptions = subscriptions.filter((sub) => sub.userId === user.id)
      for (const sub of userSubscriptions) {
        // Removed items stay hidden even with a payment record.
        if (!sub.isActive) continue
        const payment = subscriptionPaymentById.get(sub.id)
        // Same shared rule as recurring bills above, including the editable
        // unticked row for a paused/archived subscription.
        const amount = subscriptionAmountForMonth(sub, payment)
        const isPausedOrArchived = sub.isPaused || sub.isArchived
        if (amount === null && !(isPausedOrArchived && payment !== undefined)) continue
        const actual = payment?.paid === false && isPausedOrArchived ? null : amount
        lines.push({
          key: `subscription-${sub.id}`,
          bucket: 'expense',
          label: `${sub.name} (${user.fullName ?? user.email})`,
          projected: actual === null ? null : sub.amount,
          actual,
          recordedAmount: payment?.amount ?? null,
          dueDay: sub.dayOfMonth,
          dueDate: null,
          dueDateEstimated: false,
          paid: payment?.paid ?? isPastMonth,
          // Same reasoning as recurring bills above - no payment row this
          // far back means `actual`/`paid` are guesses, not history.
          estimated: isPastMonth && payment === undefined,
          editable: true,
          receivedOn: null,
        })
      }
    }

    const expenses = await Expense.query().orderBy('sortOrder', 'asc')
    const expenseIds = expenses.map((expense) => expense.id)
    const expensePayments = expenseIds.length
      ? await ExpensePayment.query()
          .whereIn('expenseId', expenseIds)
          .where('year', year)
          .where('month', month)
      : []
    const expensePaidById = new Map(
      expensePayments.map((payment) => [payment.expenseId, payment.paid])
    )
    for (const expense of expenses) {
      const isWealth = expense.bucket !== 'expense'

      // A spending expense can opt out of Monthly via `excludeFromBudget`
      // (e.g. Credit Card, whose spend shows under other rows). Wealth is
      // never spending, so it always belongs in its own section.
      if (!isWealth && expense.excludeFromBudget) continue

      const actuals = await ExpenseMonthlyActual.query().where('expenseId', expense.id)
      const thisMonthActuals = actuals.filter(
        (actual) => actual.occurredOn.year === year && actual.occurredOn.month === month
      )
      const hasPayment = expensePaidById.has(expense.id)
      const hasActualThisMonth = thisMonthActuals.length > 0

      // Removed spending stays hidden even with a payment record. Wealth is
      // different: a logged contribution is money that actually left the
      // account, so it keeps its line (and net-cash effect) after archiving.
      if (!expense.isActive) {
        if (!isWealth) continue
        if (!hasPayment && !hasActualThisMonth) continue
      }

      // Same history rule as bills and subscriptions above - a paused or
      // archived expense still counts in a month it was actually paid, or
      // (for Wealth) a month it has a logged contribution, and an existing
      // payment record keeps its line editable after unticking.
      if (
        !hasPayment &&
        !isOutgoingVisibleForMonth(expense, false) &&
        (!isWealth || !hasActualThisMonth)
      ) {
        continue
      }

      const targetLines = isWealth ? wealthLines : lines
      // A past month kept only because money actually moved (a logged
      // contribution/payment) is history, not an ongoing plan - don't project
      // a paused/archived/removed wealth item forward into this month's totals.
      const isRetainedHistory = !expense.isActive || !isOutgoingVisibleForMonth(expense, false)

      // A non-recurring expense (e.g. a one-off like Flights) only ever
      // gets a line in the month it actually happened - there's nothing to
      // project forward for it, so unlike a recurring expense, actuals from
      // other months or a budgetAmount aren't enough to earn it a line.
      if (!expense.isRecurring) {
        if (thisMonthActuals.length === 0) continue

        targetLines.push({
          key: `expense-${expense.id}`,
          bucket: expense.bucket as ExpenseBucket,
          label: expense.name,
          projected: null,
          actual: round(thisMonthActuals.reduce((sum, actual) => sum + actual.amount, 0)),
          recordedAmount: null,
          dueDay: null,
          dueDate: null,
          dueDateEstimated: false,
          paid: expensePaidById.get(expense.id) ?? isPastMonth,
          // `actual` here is always real logged spending (or the line
          // wouldn't exist at all - see the guard above), so only `paid`
          // can be a guess: no payment row this far back means nobody
          // confirmed it, rather than it genuinely being marked paid.
          estimated: isPastMonth && !expensePaidById.has(expense.id),
          editable: true,
          receivedOn: null,
        })
        continue
      }

      if (actuals.length === 0 && expense.budgetAmount === null) continue

      const trend = this.rollingAverage.computeTrend(
        actuals.map((actual) => ({
          year: actual.occurredOn.year,
          month: actual.occurredOn.month,
          amount: actual.amount,
        }))
      )

      // The `?? 0` fallback can only fire when budgetAmount is null AND
      // trend.average is null, but the guard above (actuals.length === 0
      // && budgetAmount === null -> continue) already excludes exactly that
      // case, so one of the two is always set by this point.
      /* c8 ignore next */
      let projected: number | null = expense.budgetAmount ?? trend.average ?? 0
      if (isWealth && isRetainedHistory) projected = null

      targetLines.push({
        key: `expense-${expense.id}`,
        bucket: expense.bucket as ExpenseBucket,
        label: expense.name,
        projected,
        actual:
          thisMonthActuals.length > 0
            ? round(thisMonthActuals.reduce((sum, actual) => sum + actual.amount, 0))
            : null,
        recordedAmount: null,
        dueDay: null,
        dueDate: null,
        dueDateEstimated: false,
        // Same past-month-defaults-to-paid rule as recurring bills/subscriptions
        // above - only meaningful once there's an actual to reconcile against,
        // since the checkbox itself is hidden while `actual` is null.
        paid: expensePaidById.get(expense.id) ?? isPastMonth,
        // Same reasoning as the non-recurring branch above - `actual` (when
        // not null) is always real logged spending, only `paid` can be an
        // unconfirmed guess.
        estimated: isPastMonth && !expensePaidById.has(expense.id),
        editable: true,
        receivedOn: null,
      })
    }

    return { expenseLines: lines, wealthLines }
  }
}
