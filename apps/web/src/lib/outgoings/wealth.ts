import {
  createExpense,
  deleteExpense,
  getExpense,
  listExpenses,
  updateExpense,
  type Expense,
  type ExpenseInput,
} from '$lib/api/expenses'
import { getExpenseTrend, type ExpenseTrend } from '$lib/api/expense-actuals'
import { formatCurrency } from '$lib/format'
import {
  bucketLabel,
  isWealthBucket,
  WEALTH_BUCKETS,
  type ExpenseBucket,
} from '$lib/expense-bucket'
import { lifecycleState } from '$lib/lifecycle'
import { byName, byValueDesc } from './sort'
import type { OutgoingAdapter, OutgoingField, OutgoingFormValues, OutgoingTrend } from './types'

/** A wealth item plus the trailing trend the list attaches, for latest/average columns. */
export interface WealthRow extends Expense {
  trend?: ExpenseTrend | null
}

const WEALTH_BUCKET_OPTIONS = [
  { value: 'savings', label: 'Savings' },
  { value: 'investment', label: 'Investments' },
]

const WEALTH_FIELDS: OutgoingField[] = [
  { key: 'name', label: 'Name', type: 'text', required: true, placeholder: 'e.g. Emergency fund' },
  {
    key: 'bucket',
    label: 'Type',
    type: 'select',
    options: WEALTH_BUCKET_OPTIONS,
  },
  { key: 'categoryId', label: 'Category', type: 'category' },
  {
    key: 'budgetAmount',
    label: 'Monthly contribution',
    type: 'number',
    step: '0.01',
    min: 0,
    hint: 'The plan used to project this month forward when no amount has been logged yet.',
  },
  {
    key: 'isRecurring',
    label: 'Recurring',
    type: 'checkbox',
    hint: 'A recurring contribution gets a projected line every month.',
  },
]

function toWealthInput(values: OutgoingFormValues, item?: WealthRow): ExpenseInput {
  const bucket: ExpenseBucket = values.bucket === 'investment' ? 'investment' : 'savings'
  const input: ExpenseInput = {
    name: String(values.name ?? ''),
    bucket,
    categoryId:
      values.categoryId === '' || values.categoryId === null ? null : Number(values.categoryId),
    isRecurring: Boolean(values.isRecurring),
  }

  // A contribution target backed by itemized plan lines is derived from them
  // (see ExpenseBudgetItemsController), so sending the field would silently
  // store a value the API then ignores. Drop it, same as the spending adapter.
  if (!item || item.budgetItemCount === 0) {
    input.budgetAmount =
      values.budgetAmount === '' || values.budgetAmount === null
        ? null
        : Number(values.budgetAmount)
  }

  return input
}

export const wealthAdapter: OutgoingAdapter<WealthRow> = {
  kind: 'wealth',
  title: 'Wealth',
  description: 'Contributions to savings and investments.',
  singular: 'Wealth item',
  emptyMessage: 'No savings or investments yet. Add the first contribution.',
  supportsLifecycle: true,
  grouping: {
    byLabel: 'type',
    key: (item) => item.bucket,
    order: [...WEALTH_BUCKETS],
    label: (key) => bucketLabel(key as ExpenseBucket),
  },
  hasHistory: false,
  sorts: [
    { value: 'name', label: 'Name (A-Z)', compare: byName },
    {
      value: 'contribution',
      label: 'Monthly contribution (high to low)',
      compare: byValueDesc((item) => item.budgetAmount),
    },
    {
      value: 'latest',
      label: 'Latest contribution (high to low)',
      compare: byValueDesc((item) => item.trend?.latestAmount),
    },
    {
      value: 'average',
      label: '12-month average (high to low)',
      compare: byValueDesc((item) => item.trend?.average),
    },
  ],
  defaultSort: 'name',
  columns: [
    { key: 'contribution', label: 'Contribution', align: 'right', money: true },
    { key: 'latest', label: 'Latest', align: 'right', money: true },
    { key: 'average', label: '12-month average', align: 'right', money: true },
    { key: 'category', label: 'Category' },
  ],
  fields: WEALTH_FIELDS,
  editFieldsFor: (item) =>
    item.budgetItemCount > 0
      ? WEALTH_FIELDS.filter((field) => field.key !== 'budgetAmount')
      : WEALTH_FIELDS,

  async list(opts) {
    const items = await listExpenses({
      includeHidden: opts?.includeHidden,
      bucket: WEALTH_BUCKETS,
    })
    const trends = await Promise.all(
      items.map((item) => getExpenseTrend(item.id).catch(() => null))
    )
    return items.map((item, index) => ({ ...item, trend: trends[index] ?? null }))
  },
  async get(id) {
    const item = await getExpense(id)
    // A spending item opened through an old/bookmarked wealth URL must not be
    // silently reclassified by the wealth converter - send it back.
    if (!isWealthBucket(item.bucket)) {
      throw new Error('This item is not a wealth item')
    }
    return item
  },
  create: (values) => createExpense(toWealthInput(values)),
  update: (id, values, item) => updateExpense(id, toWealthInput(values, item)),
  setLifecycle: (id, patch) => updateExpense(id, patch),
  remove: (id) => deleteExpense(id),
  trend: (id) => getExpenseTrend(id) as Promise<OutgoingTrend>,

  href: (item) => `/wealth/${item.id}`,
  subtitle: (item, ctx) => {
    const type = bucketLabel(item.bucket)
    const category = ctx.categories.find((c) => c.id === item.categoryId)?.name
    return [
      item.isRecurring ? 'Recurring' : 'One-off',
      type,
      // The default categories are named Savings/Investments too - don't
      // say "Recurring, Savings, Savings".
      category === type ? null : category,
    ]
      .filter(Boolean)
      .join(', ')
  },
  state: (item) => lifecycleState(item),
  anchorId: (item) => `wealth-${item.id}`,
  rowValues: (item, ctx) => ({
    contribution: formatCurrency(item.budgetAmount),
    latest: formatCurrency(item.trend?.latestAmount ?? null),
    average: formatCurrency(item.trend?.average ?? null),
    category: ctx.categories.find((c) => c.id === item.categoryId)?.name ?? 'Uncategorized',
  }),
  stats: (item, trend, ctx) => {
    const category = ctx.categories.find((c) => c.id === item.categoryId)
    return [
      { label: 'Monthly contribution', value: formatCurrency(item.budgetAmount) },
      { label: 'Type', value: bucketLabel(item.bucket) },
      { label: 'Category', value: category?.name ?? 'Uncategorized', dot: category?.color ?? null },
      { label: 'Latest contribution', value: formatCurrency(trend.latestAmount) },
      { label: '12-month average', value: formatCurrency(trend.average) },
    ]
  },
  chartColor: (item, ctx) => ctx.categories.find((c) => c.id === item.categoryId)?.color ?? null,
  toFormValues: (item) => ({
    name: item.name,
    bucket: item.bucket,
    categoryId: item.categoryId ?? '',
    budgetAmount: item.budgetAmount ?? '',
    isRecurring: item.isRecurring,
  }),
}
