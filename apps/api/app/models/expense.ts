import { ExpenseSchema } from '#database/schema'
import { beforeCreate, belongsTo, hasMany } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations'
import Category from '#models/category'
import ExpenseBudgetItem from '#models/expense_budget_item'

export default class Expense extends ExpenseSchema {
  @belongsTo(() => Category)
  declare category: BelongsTo<typeof Category>

  @hasMany(() => ExpenseBudgetItem)
  declare budgetItems: HasMany<typeof ExpenseBudgetItem>

  /**
   * The DB column defaults to 'expense', but Lucid doesn't hydrate DB-side
   * defaults back onto a freshly created model - without this, the create
   * response would omit `bucket` until the row was fetched again.
   */
  @beforeCreate()
  static assignDefaultBucket(expense: Expense) {
    if (expense.$attributes.bucket !== undefined) return
    expense.bucket = 'expense'
  }

  /**
   * Expenses are created from several places (the UI's "add expense" form,
   * findOrCreate calls during xlsx import) that don't specify a sortOrder -
   * without this they'd all silently default to the column's DB default of
   * 0, making every expense tie and the reorder UI a no-op.
   */
  @beforeCreate()
  static async assignSortOrder(expense: Expense) {
    if (expense.$attributes.sortOrder !== undefined) return
    // Must reuse the enclosing transaction's client if there is one - on
    // SQLite's single-connection pool, querying outside it while that
    // transaction holds the only connection deadlocks instead of erroring.
    const query = expense.$trx ? Expense.query({ client: expense.$trx }) : Expense.query()
    const last = await query.orderBy('sortOrder', 'desc').first()
    expense.sortOrder = last ? last.sortOrder + 1 : 0
  }
}
