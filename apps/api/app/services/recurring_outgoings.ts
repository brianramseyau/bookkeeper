import type RecurringBill from '#models/recurring_bill'
import type RecurringBillPayment from '#models/recurring_bill_payment'
import type SubscriptionPayment from '#models/subscription_payment'
import type UserSubscription from '#models/user_subscription'
import { isOutgoingVisibleForMonth } from '#services/outgoing_visibility'
import { isRecurringBillDueMonth } from '#services/recurring_bill_due_date'

/**
 * The amount a recurring bill contributes to a month's outgoings, or null
 * when it shouldn't appear at all.
 *
 * - Removed bills never count.
 * - An active, unpaused bill counts in its due months at its current amount;
 *   a payment row for another month still counts (and an unticked active row
 *   keeps its editable amount, matching Monthly).
 * - A paused or archived bill only counts in a month whose payment row is
 *   actually ticked - an unticked row is an editable placeholder, not proof
 *   that money left the account.
 */
export function recurringBillAmountForMonth(
  bill: RecurringBill,
  payment: RecurringBillPayment | undefined,
  year: number,
  month: number
): number | null {
  if (!bill.isActive) return null
  if (!isOutgoingVisibleForMonth(bill, payment?.paid ?? false)) return null
  if (
    payment === undefined &&
    !isRecurringBillDueMonth(bill.frequency, bill.dueMonth, bill.dueYear, year, month)
  ) {
    return null
  }
  return payment?.amount ?? bill.amount
}

/**
 * The amount a subscription contributes to a month's outgoings, or null when
 * it shouldn't appear. Subscriptions are monthly; the same payment-confirmed
 * lifecycle rule applies as for recurring bills above.
 */
export function subscriptionAmountForMonth(
  subscription: UserSubscription,
  payment: SubscriptionPayment | undefined
): number | null {
  if (!subscription.isActive) return null
  if (!isOutgoingVisibleForMonth(subscription, payment?.paid ?? false)) return null
  return payment?.amount ?? subscription.amount
}
