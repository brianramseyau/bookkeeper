<script lang="ts">
  import type { DashboardForecast } from '$lib/api/dashboard'
  import { formatCurrency, monthYearLabel, round2 } from '$lib/format'
  import { signOf, signedCurrency, toneForSign } from '$lib/sign'
  import { themeState } from '$lib/stores/theme.svelte'
  import Card from '$lib/components/Card.svelte'
  import StatCard from '$lib/components/app/StatCard.svelte'
  import StatGrid from '$lib/components/app/StatGrid.svelte'
  import ForecastChart from '$lib/components/ForecastChart.svelte'

  interface HistoricalTotals {
    income: number
    expenses: number
    wealth: number
    net: number
  }

  interface HistoricalComparison {
    start: { year: number; month: number }
    end: { year: number; month: number }
    totals: HistoricalTotals
  }

  interface Props {
    forecast: DashboardForecast
    /**
     * The Dashboard's trailing window and totals for a like-for-like
     * comparison. Null for an older API payload that has no breakdown or a
     * window that hasn't loaded, in which case the comparison is omitted.
     */
    history: HistoricalComparison | null
  }

  let { forecast, history }: Props = $props()

  // Same semantic in/out pair the rest of the Dashboard uses (DESIGN.md ->
  // Colour), not a one-off forecast palette.
  const SURPLUS_COLOR = $derived(themeState.current === 'dark' ? '#3FC79D' : '#0A6B50')
  const DEFICIT_COLOR = $derived(themeState.current === 'dark' ? '#F2735A' : '#9C3320')

  const netSign = $derived(signOf(forecast.totals.net))
  const positionSign = $derived(signOf(forecast.closingPosition))
  const averageNet = $derived(round2(forecast.totals.net / Math.max(forecast.months.length, 1)))
  const inflationPercent = $derived(Math.round(forecast.inflationRate * 1000) / 10)

  const startLabel = $derived(monthYearLabel(forecast.start.year, forecast.start.month))
  const endLabel = $derived(monthYearLabel(forecast.end.year, forecast.end.month))

  const historyStartLabel = $derived(
    history ? monthYearLabel(history.start.year, history.start.month) : ''
  )
  const historyEndLabel = $derived(
    history ? monthYearLabel(history.end.year, history.end.month) : ''
  )
  const historyRangeLabel = $derived(`${historyStartLabel} to ${historyEndLabel}`)
  const forecastRangeLabel = $derived(`${startLabel} to ${endLabel}`)

  const comparisonRows = $derived.by(() => {
    if (!history) return []
    return [
      {
        label: 'Income',
        historical: history.totals.income,
        projected: forecast.totals.income,
      },
      {
        label: 'Bills and spending',
        historical: history.totals.expenses,
        projected: forecast.totals.expenses,
      },
      {
        label: 'Wealth set aside',
        historical: history.totals.wealth,
        projected: forecast.totals.wealth,
      },
      {
        label: 'Net',
        historical: history.totals.net,
        projected: forecast.totals.net,
      },
    ]
  })
</script>

<section aria-labelledby="forecast-heading">
  <h2 id="forecast-heading" class="text-ink font-display text-lg">Next 12 months</h2>
  <p class="text-muted-foreground mt-1 text-sm">
    A forward projection from {startLabel} to {endLabel}, built from your known bills, subscriptions
    and income plus the last year of variable spending.
  </p>

  <div class="mt-3">
    <StatGrid cols={4}>
      <StatCard
        label="Projected income"
        value={formatCurrency(forecast.totals.income)}
        hint="Known income from active sources"
      />
      <StatCard
        label="Projected bills and spending"
        value={formatCurrency(forecast.totals.expenses)}
        hint="Bills, subscriptions, utilities and other spending"
      />
      <StatCard
        label="Projected net"
        value={signedCurrency(forecast.totals.net)}
        tone={toneForSign(netSign)}
        hint={`Average ${formatCurrency(averageNet)} a month after wealth`}
      />
      <StatCard
        label={`Position by ${endLabel}`}
        value={signedCurrency(forecast.closingPosition)}
        tone={toneForSign(positionSign)}
        hint={forecast.openingBalanceSet
          ? `Includes ${formatCurrency(forecast.openingBalance)} carried into ${startLabel}`
          : `No carryover set for ${startLabel}, so this is cumulative net`}
      />
    </StatGrid>
  </div>

  {#if history}
    <Card class="mt-4 p-4">
      <h3 class="text-foreground text-sm font-semibold">
        Last 12 months ({historyRangeLabel}) vs next 12 months ({forecastRangeLabel})
      </h3>
      <p class="text-muted-foreground mt-0.5 text-xs">
        Historical income includes one-off and other income; the projection uses your active
        sources. Bills and spending include recurring bills and subscriptions in both columns;
        historical bills use a logged payment amount or the current amount where nothing was logged.
      </p>

      <div class="mt-3 overflow-x-auto">
        <table class="block w-full border-collapse text-sm sm:table">
          <thead class="hidden sm:table-header-group">
            <tr class="border-border border-b">
              <th class="text-muted-foreground px-2 py-1 text-left font-semibold">
                <span class="sr-only">Measure</span>
              </th>
              <th class="text-muted-foreground px-2 py-1 text-right font-semibold">
                {historyStartLabel} to {historyEndLabel}
              </th>
              <th class="text-muted-foreground px-2 py-1 text-right font-semibold">
                {startLabel} to {endLabel}
              </th>
            </tr>
          </thead>
          <tbody class="block sm:table-row-group">
            {#each comparisonRows as row (row.label)}
              <tr
                class="border-rule block border-b py-2 last:border-0 sm:table-row sm:border-b sm:py-1"
              >
                <td class="text-ink w-full font-medium sm:table-cell sm:w-auto sm:px-2 sm:py-1">
                  {row.label}
                </td>
                <td
                  class="text-ink flex items-center justify-between gap-3 sm:table-cell sm:px-2 sm:py-1 sm:text-right"
                >
                  <span class="text-muted-foreground text-xs sm:hidden"
                    >{historyStartLabel} to {historyEndLabel}</span
                  >
                  <span class="font-figures">{formatCurrency(row.historical)}</span>
                </td>
                <td
                  class="text-ink flex items-center justify-between gap-3 sm:table-cell sm:px-2 sm:py-1 sm:text-right"
                >
                  <span class="text-muted-foreground text-xs sm:hidden"
                    >{startLabel} to {endLabel}</span
                  >
                  <span class="font-figures">{formatCurrency(row.projected)}</span>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>

      <div class="border-rule mt-4 border-t pt-3">
        <h4 class="text-foreground text-xs font-semibold">What's in the projection</h4>
        <dl class="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div>
            <dt class="text-muted-foreground text-xs">Bills</dt>
            <dd class="font-figures text-foreground text-sm">
              {formatCurrency(forecast.totals.bills)}
            </dd>
          </div>
          <div>
            <dt class="text-muted-foreground text-xs">Subscriptions</dt>
            <dd class="font-figures text-foreground text-sm">
              {formatCurrency(forecast.totals.subscriptions)}
            </dd>
          </div>
          <div>
            <dt class="text-muted-foreground text-xs">Utility bills</dt>
            <dd class="font-figures text-foreground text-sm">
              {formatCurrency(forecast.totals.utilities)}
            </dd>
          </div>
          <div>
            <dt class="text-muted-foreground text-xs">Other spending</dt>
            <dd class="font-figures text-foreground text-sm">
              {formatCurrency(forecast.totals.spending)}
            </dd>
          </div>
          <div>
            <dt class="text-muted-foreground text-xs">Wealth set aside</dt>
            <dd class="font-figures text-foreground text-sm">
              {formatCurrency(forecast.totals.wealth)}
            </dd>
          </div>
        </dl>
      </div>
    </Card>
  {/if}

  <Card class="mt-4 p-4">
    <h3 class="text-foreground text-sm font-semibold">Projected cash flow</h3>
    <p class="text-muted-foreground mt-0.5 text-xs">
      Bars show each month's surplus or deficit; the line is the running position.
    </p>
    <div class="mt-3">
      <ForecastChart
        data={forecast.months}
        surplusColor={SURPLUS_COLOR}
        deficitColor={DEFICIT_COLOR}
      />
    </div>
    <p class="text-muted-foreground border-rule mt-3 border-t pt-3 text-xs">
      Known bills, subscriptions, budgets, future one-offs and income use their entered amounts.
      Variable spending is averaged over the previous 12 months and inflated at {inflationPercent}%
      a year. Past spending is never a guarantee, so treat the projection as a guide rather than a
      forecast to the dollar.
    </p>
  </Card>
</section>
