import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Savings and investments are tracked like expenses but are not spending.
 * A `bucket` distinguishes them without duplicating the budget/actuals/
 * lifecycle machinery.
 *
 * `disableTransactions` + the `PRAGMA foreign_keys` bracketing in `down()`
 * are load-bearing, not decoration - see AGENTS.md "SQLite table-rebuild
 * migrations": dropping this column makes knex rebuild `expenses`, and with
 * foreign keys ON that DROP cascade-deletes every `expense_budget_items`,
 * `expense_monthly_actuals` and `expense_payments` row referencing it.
 * `PRAGMA foreign_keys` only takes effect outside an open transaction.
 *
 * `up()` only adds a plain column (no FK), but it needs the same
 * `disableTransactions` setting as `down()` because the PRAGMA must be
 * toggleable for the rollback path in the same class.
 */
export default class extends BaseSchema {
  protected tableName = 'expenses'
  static disableTransactions = true

  async up() {
    this.schema.raw('PRAGMA foreign_keys = OFF')

    this.schema.alterTable(this.tableName, (table) => {
      table.string('bucket', 16).notNullable().defaultTo('expense')
    })

    this.schema.raw('PRAGMA foreign_keys = ON')

    // One-time reclassification of the rows that existed before buckets.
    // Match on the expense's own name OR the name of the category it is
    // tagged with, case-insensitively. Investment is applied first so a
    // category matching both words cannot end up as savings.
    this.schema.raw(`
      UPDATE expenses
      SET bucket = 'investment'
      WHERE lower(name) LIKE '%invest%'
         OR category_id IN (SELECT id FROM categories WHERE lower(name) LIKE '%invest%')
    `)
    this.schema.raw(`
      UPDATE expenses
      SET bucket = 'savings'
      WHERE bucket = 'expense'
        AND (
          lower(name) LIKE '%saving%'
          OR category_id IN (SELECT id FROM categories WHERE lower(name) LIKE '%saving%')
        )
    `)
  }

  async down() {
    this.schema.raw('PRAGMA foreign_keys = OFF')

    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('bucket')
    })

    this.schema.raw('PRAGMA foreign_keys = ON')
  }
}
