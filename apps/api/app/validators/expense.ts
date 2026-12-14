import vine from '@vinejs/vine'
import { EXPENSE_BUCKETS } from '#services/expense_bucket'

export const createExpenseValidator = vine.create({
  name: vine.string().trim().minLength(1).maxLength(80),
  bucket: vine.enum(EXPENSE_BUCKETS).optional(),
  sortOrder: vine.number().optional(),
  budgetAmount: vine.number().min(0).nullable().optional(),
  isRecurring: vine.boolean().optional(),
  excludeFromBudget: vine.boolean().optional(),
  categoryId: vine.number().positive().nullable().optional(),
})

export const updateExpenseValidator = vine.create({
  name: vine.string().trim().minLength(1).maxLength(80).optional(),
  bucket: vine.enum(EXPENSE_BUCKETS).optional(),
  sortOrder: vine.number().optional(),
  budgetAmount: vine.number().min(0).nullable().optional(),
  isRecurring: vine.boolean().optional(),
  excludeFromBudget: vine.boolean().optional(),
  categoryId: vine.number().positive().nullable().optional(),
  isActive: vine.boolean().optional(),
  isPaused: vine.boolean().optional(),
  isArchived: vine.boolean().optional(),
})
