# PLAN 03 — Wealth as its own bucket (overview)

The master doc for splitting savings/investments out of "expenses" and giving
them their own place in the app. Design lives in
[DESIGN.md](DESIGN.md). Each phase has its own
`PLAN_03_PHASE_NN_*.md` with tasks and acceptance criteria. When a phase is
finished, tick its criteria and record deviations in that phase's own doc.

## Why

Savings and investments are not spending. Today they can only be recorded as
`Expense` rows, so they inflate "Outgoing", "Income vs expenses", the
category breakdown and the 12-month expense trend — even though the money is
still the household's, just moved somewhere else. A real example: an Expense
named "Savings" (category "Savings", recurring, $500 budget) with a
$22,775.27 contribution in a bonus/share-payout month.

The app also needs somewhere to hold investments, not just savings. "Savings"
alone doesn't describe the full bucket, so the combined area is called
**Wealth**.

## Confirmed decisions

1. **Model**: keep the existing `Expense` tracking machinery (budget,
   recurring, monthly actuals, lifecycle, payment records) and add a
   `bucket` to it: `expense` (default) / `savings` / `investment`.
   Savings/investment rows are still Expense rows internally; the UI presents
   them as Wealth.
2. **Current data**: reclassify existing rows by a case-insensitive match on
   the exact expense name **or** category name (`Savings` → savings,
   `Investment`/`Investments` → investment). The household currently has a "Savings" expense
   and a "Savings" category; an "Investments" category exists but has no
   expense item yet.
3. **Amounts are contributions**: monthly actuals are money moved into
   savings/investments that month, not running balances. They are summed per
   month and still reduce available cash/net position.
4. **Metrics**: Wealth is excluded from expenses/outgoing/spend-by-category
   and the expense trend. `net = carryover + income − expenses − wealth`.
   Dashboard and Monthly expose wealth separately.
5. **Projection**: use `budgetAmount` when set, otherwise the rolling
   average — the same rule expenses already use.
6. **One combined area**, named **Wealth**, with each item still typed
   Savings or Investment. Routes `/wealth` and `/wealth/[expenseId]`.
7. **Navigation**: Monthly becomes the default page at `/`; Dashboard moves
   to `/dashboard` and into the More/account menu. Mobile tabs:
   Monthly · Income · Outgoings · Wealth · More. Desktop: Monthly · Income ·
   Outgoings · Wealth, with Dashboard in the account menu. `/monthly`
   redirects to `/` for old links.

## Phases

| Phase | Doc                                                                    | Summary                                                     |
| ----- | ---------------------------------------------------------------------- | ----------------------------------------------------------- |
| 1     | [PLAN_03_PHASE_01_WEALTH_BUCKET.md](PLAN_03_PHASE_01_WEALTH_BUCKET.md) | Add the Wealth bucket end-to-end and restructure navigation |

## Per-phase workflow: checks and reviews

Same process as PLAN_01/PLAN_02 — see
[AGENTS.md](../AGENTS.md#checks-and-reviews-multi-phase-plans):

1. **Local gate**: `pnpm verify` and `pnpm test:e2e` pass.
2. **Screenshots before the PR**: 390px and 1440px, light and dark, en-AU,
   reviewed against DESIGN.md. The owner wants to see them before any PR is
   opened.
3. **Ask the owner** before committing/pushing and opening the PR.
4. **Wait for all PR checks** (CI lint/typecheck/test/e2e + Kilo review),
   read every review comment, reply on each thread, resolve each thread.
5. **Merge only with the owner's explicit confirmation.**
