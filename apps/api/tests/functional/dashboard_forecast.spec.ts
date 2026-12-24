import { test } from '@japa/runner'
import { DateTime } from 'luxon'
import User from '#models/user'
import Expense from '#models/expense'
import ExpenseMonthlyActual from '#models/expense_monthly_actual'
import IncomeEntry from '#models/income_entry'
import IncomeSource from '#models/income_source'
import MonthCarryover from '#models/month_carryover'
import RecurringBill from '#models/recurring_bill'
import RecurringBillPayment from '#models/recurring_bill_payment'
import SubscriptionPayment from '#models/subscription_payment'
import Utility from '#models/utility'
import UtilityBill from '#models/utility_bill'
import UserSubscription from '#models/user_subscription'
import {
  DEFAULT_ANNUAL_INFLATION_RATE,
  ForecastService,
  inflationFactor,
} from '#services/forecast_service'

async function loginAsAdam() {
  return User.findByOrFail('fullName', 'Adam')
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}

function startOfForecast(): DateTime {
  return DateTime.local().startOf('month').plus({ months: 1 })
}

/** The 12 complete months before the forecast starts, oldest first. */
function historyMonth(monthsBeforeStart: number): DateTime {
  return startOfForecast().minus({ months: monthsBeforeStart })
}

function monthAt(
  body: { forecast: { months: { year: number; month: number }[] } },
  index: number
): { year: number; month: number } {
  return body.forecast.months[index]!
}

test.group('Dashboard / forecast', (group) => {
  group.each.setup(async () => {
    // The committed seed includes an Internet utility with four historical
    // bills. That would quietly add its ~$114 monthly average to every
    // forecast total below, so remove it once per test - the transaction
    // wrapper restores it afterwards.
    const seeded = await Utility.findBy('name', 'Internet')
    if (seeded) {
      await UtilityBill.query().where('utilityId', seeded.id).delete()
      await seeded.delete()
    }
  })

  test('projects known income, recurring bills and subscriptions for 12 months', async ({
    client,
    assert,
  }) => {
    const adam = await loginAsAdam()
    const start = startOfForecast()

    await IncomeSource.create({
      userId: adam.id,
      name: 'Salary',
      expectedAmount: 4000,
      frequency: 'monthly',
      payDayOfMonth: 15,
    })
    await RecurringBill.create({
      name: 'Rent',
      amount: 100,
      frequency: 'monthly',
      dueDay: 1,
    })
    await UserSubscription.create({
      userId: adam.id,
      name: 'Streaming',
      amount: 20,
      isRecurring: true,
      dayOfMonth: 5,
    })

    const response = await client.get('/api/dashboard/summary').loginAs(adam)
    const body = response.body()

    assert.equal(body.forecast.start.year, start.year)
    assert.equal(body.forecast.start.month, start.month)
    assert.equal(body.forecast.end.year, start.plus({ months: 11 }).year)
    assert.equal(body.forecast.end.month, start.plus({ months: 11 }).month)
    assert.lengthOf(body.forecast.months, 12)
    assert.equal(body.forecast.inflationRate, DEFAULT_ANNUAL_INFLATION_RATE)
    assert.isFalse(body.forecast.openingBalanceSet)
    assert.equal(body.forecast.openingBalance, 0)

    for (const month of body.forecast.months) {
      assert.equal(month.income, 4000)
      assert.equal(month.expenses, 120)
      assert.equal(month.wealth, 0)
      assert.equal(month.net, 3880)
    }

    assert.equal(body.forecast.totals.income, 48000)
    assert.equal(body.forecast.totals.expenses, 1440)
    assert.equal(body.forecast.totals.bills, 1200)
    assert.equal(body.forecast.totals.subscriptions, 240)
    assert.equal(body.forecast.totals.utilities, 0)
    assert.equal(body.forecast.totals.spending, 0)
    assert.equal(body.forecast.totals.wealth, 0)
    assert.equal(body.forecast.totals.net, 46560)
    // No carryover for the first forecast month, so the running position is
    // exactly cumulative net.
    assert.equal(body.forecast.closingPosition, 46560)
  })

  test('uses a future logged income entry instead of the source projection', async ({
    client,
    assert,
  }) => {
    const adam = await loginAsAdam()
    const start = startOfForecast()
    const salary = await IncomeSource.create({
      userId: adam.id,
      name: 'Salary',
      expectedAmount: 4000,
      frequency: 'monthly',
      payDayOfMonth: 15,
    })
    await IncomeEntry.create({
      incomeSourceId: salary.id,
      year: start.year,
      month: start.month,
      amount: 4500,
    })
    await IncomeEntry.create({
      year: start.year,
      month: start.month,
      amount: 1000,
      taxWithheld: true,
    })

    const response = await client.get('/api/dashboard/summary').loginAs(adam)
    const body = response.body()

    assert.equal(body.forecast.months[0].income, 5500)
    assert.equal(body.forecast.months[1].income, 4000)
  })

  test('averages and inflates previous-year variable spending, ignoring one-offs', async ({
    client,
    assert,
  }) => {
    const adam = await loginAsAdam()
    const start = startOfForecast()

    const groceries = await Expense.create({ name: 'Groceries', isRecurring: false })
    for (let i = 0; i < 6; i++) {
      await ExpenseMonthlyActual.create({
        expenseId: groceries.id,
        occurredOn: historyMonth(2 + i),
        amount: 300,
      })
    }
    // Only one month of history - a one-off, not an ongoing monthly cost.
    const flights = await Expense.create({ name: 'Flights', isRecurring: false })
    await ExpenseMonthlyActual.create({
      expenseId: flights.id,
      occurredOn: historyMonth(2),
      amount: 1000,
    })

    const response = await client.get('/api/dashboard/summary').loginAs(adam)
    const body = response.body()

    // 1800 over the 12-month window = 150/month, inflated from month one.
    assert.equal(
      body.forecast.months[0].expenses,
      round(150 * inflationFactor(DEFAULT_ANNUAL_INFLATION_RATE, 0))
    )
    assert.equal(
      body.forecast.months[11].expenses,
      round(150 * inflationFactor(DEFAULT_ANNUAL_INFLATION_RATE, 11))
    )
    assert.isAbove(body.forecast.months[11].expenses, body.forecast.months[0].expenses)
    // The one-off flight never becomes a monthly cost.
    assert.equal(
      body.forecast.totals.expenses,
      round(
        Array.from({ length: 12 }, (_, i) =>
          round(150 * inflationFactor(DEFAULT_ANNUAL_INFLATION_RATE, i))
        ).reduce((sum, value) => sum + value, 0)
      )
    )
    assert.equal(monthAt(body, 0).year, start.year)
  })

  test('puts a logged future one-off in its month instead of the baseline', async ({
    client,
    assert,
  }) => {
    const adam = await loginAsAdam()
    const start = startOfForecast()

    const car = await Expense.create({ name: 'Car Repair', isRecurring: false })
    for (let i = 0; i < 3; i++) {
      await ExpenseMonthlyActual.create({
        expenseId: car.id,
        occurredOn: historyMonth(2 + i),
        amount: 100,
      })
    }
    await ExpenseMonthlyActual.create({
      expenseId: car.id,
      occurredOn: start.plus({ months: 3 }),
      amount: 800,
    })

    const response = await client.get('/api/dashboard/summary').loginAs(adam)
    const body = response.body()

    // 300 over 12 months = 25/month baseline, replaced by the known 800.
    assert.equal(
      body.forecast.months[0].expenses,
      round(25 * inflationFactor(DEFAULT_ANNUAL_INFLATION_RATE, 0))
    )
    assert.equal(body.forecast.months[3].expenses, 800)
  })

  test('keeps only the active lifecycle of bills, subscriptions and expenses, and skips excluded spend', async ({
    client,
    assert,
  }) => {
    const adam = await loginAsAdam()
    const start = startOfForecast()

    await RecurringBill.create({
      name: 'Paused bill',
      amount: 50,
      frequency: 'monthly',
      dueDay: 1,
      isPaused: true,
    })
    await RecurringBill.create({
      name: 'Archived bill',
      amount: 50,
      frequency: 'monthly',
      dueDay: 1,
      isArchived: true,
    })
    await UserSubscription.create({
      userId: adam.id,
      name: 'Archived sub',
      amount: 30,
      isRecurring: true,
      isArchived: true,
    })
    // Credit-card spend is already represented by its categorised children.
    await Expense.create({
      name: 'Credit Card',
      isRecurring: true,
      budgetAmount: 900,
      excludeFromBudget: true,
    })
    const pausedExpense = await Expense.create({
      name: 'Old Gym',
      isRecurring: true,
      budgetAmount: 60,
    })
    pausedExpense.isPaused = true
    await pausedExpense.save()
    const removedExpense = await Expense.create({
      name: 'Removed',
      isRecurring: true,
      budgetAmount: 40,
    })
    removedExpense.isActive = false
    await removedExpense.save()

    const response = await client.get('/api/dashboard/summary').loginAs(adam)
    const body = response.body()

    assert.equal(body.forecast.totals.expenses, 0)
    assert.equal(body.forecast.totals.wealth, 0)
    assert.equal(body.forecast.totals.income, 0)
    assert.equal(body.forecast.closingPosition, 0)
    assert.lengthOf(body.forecast.months, 12)
    assert.equal(monthAt(body, 0).year, start.year)
  })

  test('projects utilities in their billing months, using a logged future bill when present', async ({
    client,
    assert,
  }) => {
    const adam = await loginAsAdam()
    const now = DateTime.local()
    const start = startOfForecast()

    const electricity = await Utility.create({ name: 'Electricity', frequency: 'monthly' })
    for (let i = 3; i >= 1; i--) {
      await UtilityBill.create({
        utilityId: electricity.id,
        year: now.minus({ months: i }).year,
        month: now.minus({ months: i }).month,
        amount: 100 * (4 - i),
      })
    }
    await UtilityBill.create({
      utilityId: electricity.id,
      year: start.year,
      month: start.month,
      amount: 450,
    })

    // No bills at all - its average is null and its bill list is empty, so
    // it contributes nothing but must not break the forecast.
    await Utility.create({ name: 'Gas', frequency: 'monthly' })

    const water = await Utility.create({ name: 'Water', frequency: 'quarterly' })
    await UtilityBill.create({
      utilityId: water.id,
      year: now.minus({ months: 2 }).year,
      month: now.minus({ months: 2 }).month,
      amount: 300,
    })

    const response = await client.get('/api/dashboard/summary').loginAs(adam)
    const body = response.body()

    // Electricity's future bill is a known amount, not an inflated average.
    // Water's most recent bill anchors its quarterly cycle, so it is due in
    // the first forecast month at its average bill, inflated once.
    assert.equal(
      body.forecast.months[0].expenses,
      round(450 + 300 * inflationFactor(DEFAULT_ANNUAL_INFLATION_RATE, 0))
    )
    // The next month gets only the monthly electricity average (100/200/300
    // = 200), inflated once more. Water isn't due again.
    assert.equal(
      body.forecast.months[1].expenses,
      round(200 * inflationFactor(DEFAULT_ANNUAL_INFLATION_RATE, 1))
    )
  })

  test('starts the running position from the first forecast month’s carryover', async ({
    client,
    assert,
  }) => {
    const adam = await loginAsAdam()
    const start = startOfForecast()

    await MonthCarryover.create({ year: start.year, month: start.month, amount: 1000 })
    await IncomeSource.create({
      userId: adam.id,
      name: 'Salary',
      expectedAmount: 100,
      frequency: 'monthly',
      payDayOfMonth: 15,
    })

    const response = await client.get('/api/dashboard/summary').loginAs(adam)
    const body = response.body()

    assert.isTrue(body.forecast.openingBalanceSet)
    assert.equal(body.forecast.openingBalance, 1000)
    assert.equal(body.forecast.months[0].position, 1100)
    assert.equal(body.forecast.months[11].position, 2200)
    assert.equal(body.forecast.closingPosition, 2200)
  })

  test('includes wealth contributions in outgoings and running position', async ({
    client,
    assert,
  }) => {
    const adam = await loginAsAdam()
    const start = startOfForecast()

    await Expense.create({
      name: 'Savings',
      bucket: 'savings',
      isRecurring: true,
      budgetAmount: 500,
    })

    const investments = await Expense.create({
      name: 'Investments',
      bucket: 'investment',
      isRecurring: false,
    })
    for (let i = 0; i < 3; i++) {
      await ExpenseMonthlyActual.create({
        expenseId: investments.id,
        occurredOn: historyMonth(2 + i),
        amount: 300,
      })
    }
    await ExpenseMonthlyActual.create({
      expenseId: investments.id,
      occurredOn: start.plus({ months: 2 }),
      amount: 1000,
    })

    const response = await client.get('/api/dashboard/summary').loginAs(adam)
    const body = response.body()

    // Savings' budget (500) plus investments' 900/12 baseline (75) in a
    // normal month; the known 1000 replaces the baseline in month three.
    assert.equal(body.forecast.months[0].wealth, 575)
    assert.equal(body.forecast.months[2].wealth, 1500)
    assert.equal(body.forecast.months[0].expenses, 0)
    assert.equal(body.forecast.months[0].net, -575)
    assert.equal(body.forecast.months[0].position, -575)
    assert.equal(body.forecast.totals.income, 0)
    assert.equal(body.forecast.totals.expenses, 0)
  })

  test('uses a logged future payment amount for a recurring bill and subscription', async ({
    client,
    assert,
  }) => {
    const adam = await loginAsAdam()
    const start = startOfForecast()

    const bill = await RecurringBill.create({
      name: 'Rent',
      amount: 100,
      frequency: 'monthly',
      dueDay: 1,
    })
    await RecurringBillPayment.create({
      recurringBillId: bill.id,
      year: start.year,
      month: start.month,
      amount: 120,
      paid: false,
    })
    const subscription = await UserSubscription.create({
      userId: adam.id,
      name: 'Streaming',
      amount: 20,
      isRecurring: true,
      dayOfMonth: 5,
    })
    await SubscriptionPayment.create({
      userSubscriptionId: subscription.id,
      year: start.year,
      month: start.month,
      amount: 25,
      paid: false,
    })

    const response = await client.get('/api/dashboard/summary').loginAs(adam)
    const body = response.body()

    assert.equal(body.forecast.months[0].expenses, 145)
    assert.equal(body.forecast.months[1].expenses, 120)
  })

  test('projects a recurring expense from its rolling history when no budget is set', async ({
    client,
    assert,
  }) => {
    const adam = await loginAsAdam()

    const groceries = await Expense.create({ name: 'Groceries', isRecurring: true })
    for (let i = 0; i < 6; i++) {
      await ExpenseMonthlyActual.create({
        expenseId: groceries.id,
        occurredOn: historyMonth(2 + i),
        amount: 300,
      })
    }

    const response = await client.get('/api/dashboard/summary').loginAs(adam)
    const body = response.body()

    assert.equal(
      body.forecast.months[0].expenses,
      round(300 * inflationFactor(DEFAULT_ANNUAL_INFLATION_RATE, 0))
    )
  })

  test('counts a future entry for an inactive source and a future actual for a paused expense', async ({
    client,
    assert,
  }) => {
    const adam = await loginAsAdam()
    const start = startOfForecast()

    const oldSource = await IncomeSource.create({
      userId: adam.id,
      name: 'Old job',
      expectedAmount: 1000,
      frequency: 'monthly',
      payDayOfMonth: 15,
      isActive: false,
    })
    await IncomeEntry.create({
      incomeSourceId: oldSource.id,
      year: start.year,
      month: start.month,
      amount: 500,
    })

    const paused = await Expense.create({ name: 'Old Gym', isRecurring: true, budgetAmount: 60 })
    paused.isPaused = true
    await paused.save()
    await ExpenseMonthlyActual.create({
      expenseId: paused.id,
      occurredOn: start,
      amount: 200,
    })

    const response = await client.get('/api/dashboard/summary').loginAs(adam)
    const body = response.body()

    // The inactive source has no projection, but the already-logged future
    // entry is still known income. The paused expense doesn't project its
    // budget, but its explicit future actual is a known cost.
    assert.equal(body.forecast.months[0].income, 500)
    assert.equal(body.forecast.months[0].expenses, 200)
  })

  test('keeps known future payments for paused, archived and off-cycle items', async ({
    client,
    assert,
  }) => {
    const adam = await loginAsAdam()
    const start = startOfForecast()
    const nextMonth = start.plus({ months: 1 })

    const paused = await RecurringBill.create({
      name: 'Paused Internet',
      amount: 100,
      frequency: 'monthly',
      dueDay: 1,
    })
    paused.isPaused = true
    await paused.save()
    await RecurringBillPayment.create({
      recurringBillId: paused.id,
      year: start.year,
      month: start.month,
      amount: 500,
      paid: true,
    })
    // An unticked row on a paused item is an editable placeholder, not proof
    // of payment, so it must not count.
    const pausedUnticked = await RecurringBill.create({
      name: 'Paused Unticked',
      amount: 700,
      frequency: 'monthly',
      dueDay: 1,
    })
    pausedUnticked.isPaused = true
    await pausedUnticked.save()
    await RecurringBillPayment.create({
      recurringBillId: pausedUnticked.id,
      year: start.year,
      month: start.month,
      amount: 700,
      paid: false,
    })

    // Quarterly cycle anchored to next month, so the first forecast month
    // isn't its due month - the logged payment is the only reason it counts.
    const quarterly = await RecurringBill.create({
      name: 'Council Rates',
      amount: 100,
      frequency: 'quarterly',
      dueDay: 1,
      dueMonth: nextMonth.month,
      dueYear: nextMonth.year,
    })
    await RecurringBillPayment.create({
      recurringBillId: quarterly.id,
      year: start.year,
      month: start.month,
      amount: 80,
      paid: false,
    })

    const archivedSub = await UserSubscription.create({
      userId: adam.id,
      name: 'Archived Streaming',
      amount: 20,
      isRecurring: true,
      dayOfMonth: 5,
    })
    archivedSub.isArchived = true
    await archivedSub.save()
    await SubscriptionPayment.create({
      userSubscriptionId: archivedSub.id,
      year: start.year,
      month: start.month,
      amount: 30,
      paid: true,
    })

    const removed = await RecurringBill.create({
      name: 'Removed Bill',
      amount: 999,
      frequency: 'monthly',
      dueDay: 1,
    })
    removed.isActive = false
    await removed.save()
    await RecurringBillPayment.create({
      recurringBillId: removed.id,
      year: start.year,
      month: start.month,
      amount: 999,
      paid: false,
    })

    const response = await client.get('/api/dashboard/summary').loginAs(adam)
    const body = response.body()

    assert.equal(body.forecast.months[0].expenses, 610)
    assert.equal(body.forecast.months[1].expenses, 100)
  })

  test('returns the rest of the summary when the forecast fails', async ({ client, assert }) => {
    const adam = await loginAsAdam()
    const original = ForecastService.prototype.compute
    ForecastService.prototype.compute = async () => {
      throw new Error('forecast unavailable')
    }
    try {
      const response = await client.get('/api/dashboard/summary').loginAs(adam)

      response.assertStatus(200)
      assert.isNull(response.body().forecast)
      assert.isDefined(response.body().currentMonth)
      assert.isDefined(response.body().upcomingBills)
    } finally {
      ForecastService.prototype.compute = original
    }
  })

  test('returns a zero forecast when there is no data', async ({ client, assert }) => {
    const adam = await loginAsAdam()
    // A recurring expense with neither a budget nor history has no baseline
    // to project, so it should be skipped rather than defaulting to zero
    // rows that look like real (if empty) commitments.
    await Expense.create({ name: 'Empty recurring', isRecurring: true })

    const response = await client.get('/api/dashboard/summary').loginAs(adam)
    const body = response.body()

    assert.lengthOf(body.forecast.months, 12)
    for (const month of body.forecast.months) {
      assert.equal(month.income, 0)
      assert.equal(month.expenses, 0)
      assert.equal(month.wealth, 0)
      assert.equal(month.net, 0)
      assert.equal(month.position, 0)
    }
    assert.deepEqual(body.forecast.totals, {
      income: 0,
      expenses: 0,
      wealth: 0,
      net: 0,
      bills: 0,
      subscriptions: 0,
      utilities: 0,
      spending: 0,
    })
    assert.equal(body.forecast.closingPosition, 0)
    assert.isFalse(body.forecast.openingBalanceSet)
  })
})
