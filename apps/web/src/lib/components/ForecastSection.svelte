<script lang="ts">
  import type { DashboardForecast } from '$lib/api/dashboard'
  import { formatCurrency, monthYearLabel, round2 } from '$lib/format'
  import { themeState } from '$lib/stores/theme.svelte'
  import Card from '$lib/components/Card.svelte'
  import StatCard from '$lib/components/app/StatCard.svelte'
  import StatGrid from '$lib/components/app/StatGrid.svelte'
  import ForecastChart from '$lib/components/ForecastChart.svelte'

  interface Props {
    forecast: DashboardForecast
  }

  let { forecast }: Props = $props()

  // Same semantic in/out pair the rest of the Dashboard uses (DESIGN.md ->
  // Colour), not a one-off forecast palette.
  const SURPLUS_COLOR = $derived(themeState.current === 'dark' ? '#3FC79D' : '#0A6B50')
  const DEFICIT_COLOR = $derived(themeState.current === 'dark' ? '#F2735A' : '#9C3320')

  type Sign = 'positive' | 'negative' | 'zero'
  function signOf(value: number): Sign {
    return value > 0 ? 'positive' : value < 0 ? 'negative' : 'zero'
  }
  function toneForSign(sign: Sign): 'positive' | 'negative' | 'default' {
    return sign === 'zero' ? 'default' : sign
  }

  const outgoings = $derived(round2(forecast.totals.expenses + forecast.totals.wealth))
  const netSign = $derived(signOf(forecast.totals.net))
  const positionSign = $derived(signOf(forecast.closingPosition))
  const averageNet = $derived(round2(forecast.totals.net / Math.max(forecast.months.length, 1)))
  const inflationPercent = $derived(Math.round(forecast.inflationRate * 1000) / 10)

  const startLabel = $derived(monthYearLabel(forecast.start.year, forecast.start.month))
  const endLabel = $derived(monthYearLabel(forecast.end.year, forecast.end.month))

  function signedCurrency(value: number): string {
    return `${value > 0 ? '+' : ''}${formatCurrency(value)}`
  }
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
        label="Projected outgoings"
        value={formatCurrency(outgoings)}
        hint="Bills, spending and wealth contributions"
      />
      <StatCard
        label="Projected net"
        value={signedCurrency(forecast.totals.net)}
        tone={toneForSign(netSign)}
        hint={`Average ${formatCurrency(averageNet)} a month`}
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
