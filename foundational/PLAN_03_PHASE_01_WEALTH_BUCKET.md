# PLAN 03 · Phase 01 — Wealth bucket

Branch: `phase-01-wealth-bucket`. See
[PLAN_03_OVERVIEW.md](PLAN_03_OVERVIEW.md) for the decisions behind this phase.

## Goal

Add a first-class `bucket` to expenses, present savings and investments as a
combined **Wealth** area, exclude them from spending/outgoing metrics while
still deducting them from net cash, and rework navigation so Monthly is the
default page and Wealth sits beside the other primary screens.

## Tasks

### API / data

- [x] Migration `alter_expenses_table_add_bucket`: add `bucket` string,
      not-null default `expense`; backfill `savings`/`investment` by exact
      case-insensitive expense or category name. `down()` drops the column
      under `PRAGMA foreign_keys = OFF/ON` with `disableTransactions = true`
      (expense child tables cascade on rebuild — see AGENTS.md).
- [x] Regenerate `database/schema.ts` / `schema_rules.ts`.
- [x] Validator + transformer expose/validate `bucket`.
- [x] `ExpensesController.index` accepts `?bucket=expense` and
      `?bucket=savings,investment` (comma-separated).
- [x] `StandardMonthService` splits expense rows into `expenses` and a new
      `wealth` section (lines carry `bucket`); net subtracts both.
- [x] `DashboardController`: exclude wealth from `monthlyExpenses` and
      `categoryBreakdown`; add current-month wealth actuals and a trailing
      `monthlyWealth` series + 12-month total. Net stays inclusive.
- [x] Update `demo:seed` with a Savings and an Investment example with
      contribution history.
- [x] API tests: validators, bucket filtering, standard-month section/net,
      dashboard exclusions/fields, seeding.

### Web

- [x] API types: `Expense.bucket`; bucket-aware `listExpenses`; `wealth`
      section on `StandardMonthResult`; wealth fields on `DashboardSummary`.
- [x] Expenses adapter lists only `bucket=expense`.
- [x] New `wealth` adapter: lists `savings,investment`; fields name, bucket
      (Savings/Investment), category, contribution (`budgetAmount`),
      recurring; groups by bucket; labels "Monthly contribution" etc.
- [x] Routes `/wealth` and `/wealth/[expenseId]`, reusing the shared
      `OutgoingsList`/`OutgoingDetail`/`ExpenseBreakdown` machinery with
      contribution wording.
- [x] Navigation: Monthly at `/`; Dashboard at `/dashboard` under
      More/account menu; desktop Monthly · Income · Outgoings · Wealth;
      mobile Monthly · Income · Outgoings · Wealth · More; `/monthly`
      redirects to `/`.
- [x] `+layout.svelte`: month routes `{ '', 'dashboard' }`; Dashboard keeps
      `max-w-7xl`, Monthly returns to the default width.
- [x] Monthly: separate Wealth section using `data.wealth.lines` with the
      existing paid/edit controls; `viewHref` routes wealth rows to
      `/wealth/[id]`; summary gains a Wealth figure and Net subtracts it.
- [x] Dashboard: "Wealth contributions" stat; net line subtracts wealth;
      income-vs-expenses stays spending-only.
- [x] `ExpenseBreakdown` labels parameterised for contribution wording.
- [x] Web tests for the new adapter/routes/standard-month/dashboard/monthly,
      nav/layout changes, and `viewHref`.
- [x] E2E: `/wealth` added to page/axe sweeps; login lands on Monthly;
      dashboard at `/dashboard`; month-nav uses the More menu; touch targets
      cover the new tab.

### Docs

- [x] README product summary mentions wealth tracking.
- [x] DESIGN.md screen table/nav/decisions log updated.
- [x] Tick this phase doc's criteria and note deviations.

## Acceptance criteria

- [x] `Expense.bucket` exists and existing Savings rows are reclassified;
      an Investments item can be created.
- [x] Savings/investments no longer appear in expenses, outgoing totals,
      spend-by-category or the expense trend.
- [x] Net position still deducts wealth contributions.
- [x] Monthly, Dashboard and `/wealth` surface wealth separately.
- [x] Monthly is the default page at `/`; Dashboard is reachable from
      More at `/dashboard`; mobile tab order is Monthly · Income ·
      Outgoings · Wealth · More.
- [x] `pnpm verify` and `pnpm test:e2e` pass; API coverage stays at 100%.
- [x] Screenshots reviewed at 390px/1440px, light and dark, before opening
      the PR (embedded in the PR description, files under
      `foundational/screenshots/wealth-bucket/`).

## Notes and deviations

- **Environment-specific Playwright setup**: this container's Chromium was
  missing its system libraries and fontconfig. The suite was run with a
  locally extracted dependency prefix (`LD_LIBRARY_PATH`) plus a generated
  `FONTCONFIG_FILE`; nothing from that workaround is committed. `playwright.config.ts`
  was changed to use `127.0.0.1` for the API/web URLs and `vite --host
127.0.0.1`, because `localhost` resolves IPv6-first here and the proxy was
  connecting to the wrong address. That is a portability improvement, not a
  product change.
- **Account/Outgoings e2e tests now start at `/income`** rather than `/`.
  Monthly auto-scrolls to today on mount, which raced the portalled menu's
  position calculation under Playwright's fast click; starting on a
  non-scrolling page is the stable way to test the global menus.
- **The chart's "View as table" horizontal scroll container gained
  `tabindex="0"` + `role="region"`** so it is keyboard-reachable
  (axe `scrollable-region-focusable`), with a `svelte-ignore` for the
  non-interactive-tabindex rule.
- **`ExpenseBreakdown` gained a `variant` prop** so the Wealth detail page
  says "Contribution plan"/"Contribution history" instead of "Budget
  breakdown"/"Monthly actuals".
- **Wealth rows dedupe the subtitle** when the category name equals the
  bucket label (e.g. "Recurring, Savings", not "Recurring, Savings,
  Savings").
- **Dashboard's net line includes wealth**: the chart's table gained a
  Wealth column, and the tooltip shows it; the income-vs-expenses pie stays
  spending-only. The 4th "Wealth contributions" stat is a new stat card.
