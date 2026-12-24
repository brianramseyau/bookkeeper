import { test } from '@japa/runner'
import type RecurringBill from '#models/recurring_bill'
import type RecurringBillPayment from '#models/recurring_bill_payment'
import type SubscriptionPayment from '#models/subscription_payment'
import type UserSubscription from '#models/user_subscription'
import {
  recurringBillAmountForMonth,
  subscriptionAmountForMonth,
} from '#services/recurring_outgoings'

function bill(overrides: Partial<RecurringBill> = {}): RecurringBill {
  return {
    isActive: true,
    isPaused: false,
    isArchived: false,
    amount: 100,
    frequency: 'monthly',
    dueMonth: null,
    dueYear: null,
    ...overrides,
  } as RecurringBill
}

function billPayment(overrides: Partial<RecurringBillPayment> = {}): RecurringBillPayment {
  return { amount: 120, paid: true, ...overrides } as RecurringBillPayment
}

function subscription(overrides: Partial<UserSubscription> = {}): UserSubscription {
  return {
    isActive: true,
    isPaused: false,
    isArchived: false,
    amount: 20,
    ...overrides,
  } as UserSubscription
}

function subscriptionPayment(overrides: Partial<SubscriptionPayment> = {}): SubscriptionPayment {
  return { amount: 25, paid: true, ...overrides } as SubscriptionPayment
}

test.group('recurringOutgoings', () => {
  test('projects an active monthly bill at its current amount when due', ({ assert }) => {
    assert.equal(recurringBillAmountForMonth(bill(), undefined, 2027, 1), 100)
  })

  test('only projects an active non-monthly bill in its due month', ({ assert }) => {
    const annual = bill({ frequency: 'annual', dueMonth: 1, dueYear: 2027 })
    assert.equal(recurringBillAmountForMonth(annual, undefined, 2027, 1), 100)
    assert.isNull(recurringBillAmountForMonth(annual, undefined, 2027, 2))
  })

  test('keeps an active bill in a non-due month with an unticked payment row', ({ assert }) => {
    const annual = bill({ frequency: 'annual', dueMonth: 1, dueYear: 2027 })
    assert.equal(recurringBillAmountForMonth(annual, billPayment({ paid: false }), 2027, 2), 120)
  })

  test('only counts a paused or archived bill when its payment is ticked', ({ assert }) => {
    const paused = bill({ isPaused: true })
    assert.isNull(recurringBillAmountForMonth(paused, undefined, 2027, 1))
    assert.isNull(recurringBillAmountForMonth(paused, billPayment({ paid: false }), 2027, 1))
    assert.equal(recurringBillAmountForMonth(paused, billPayment({ paid: true }), 2027, 1), 120)

    const archived = bill({ isArchived: true })
    assert.equal(recurringBillAmountForMonth(archived, billPayment(), 2027, 1), 120)
  })

  test('never counts a removed bill, even with a ticked payment', ({ assert }) => {
    assert.isNull(recurringBillAmountForMonth(bill({ isActive: false }), billPayment(), 2027, 1))
  })

  test('projects an active subscription every month and uses a payment amount', ({ assert }) => {
    assert.equal(subscriptionAmountForMonth(subscription(), undefined), 20)
    assert.equal(subscriptionAmountForMonth(subscription(), subscriptionPayment()), 25)
  })

  test('only counts a paused or archived subscription when its payment is ticked', ({ assert }) => {
    const paused = subscription({ isPaused: true })
    assert.isNull(subscriptionAmountForMonth(paused, undefined))
    assert.isNull(subscriptionAmountForMonth(paused, subscriptionPayment({ paid: false })))
    assert.equal(subscriptionAmountForMonth(paused, subscriptionPayment()), 25)

    const archived = subscription({ isArchived: true })
    assert.equal(subscriptionAmountForMonth(archived, subscriptionPayment()), 25)
  })

  test('never counts a removed subscription, even with a ticked payment', ({ assert }) => {
    assert.isNull(
      subscriptionAmountForMonth(subscription({ isActive: false }), subscriptionPayment())
    )
  })
})
