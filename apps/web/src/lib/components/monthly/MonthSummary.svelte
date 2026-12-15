<script lang="ts">
  import type { StandardMonthResult } from '$lib/api/standard-month'
  import { formatCurrency, round2 } from '$lib/format'
  import SummaryStrip from '$lib/components/app/SummaryStrip.svelte'

  interface Props {
    data: StandardMonthResult
  }

  let { data }: Props = $props()

  // Income minus Outgoing minus Wealth (not `data.actualNet`, which also
  // folds in the carried-over balance) - so this cell reconciles visually
  // with its siblings rather than differing by exactly the carryover, which
  // is already shown on its own in CarryoverCard right below. Wealth is not
  // spending, but the money still left the joint account.
  // Round to cents before choosing a sign/tone: floating-point residue can
  // make an exactly balanced month format as "-$0.00" and pick the deficit
  // colour. `|| 0` also normalises a negative zero.
  const net = $derived(
    round2(data.income.actualTotal - data.expenses.actualTotal - data.wealth.actualTotal) || 0
  )

  const figures = $derived([
    {
      label: 'Income',
      value: formatCurrency(data.income.actualTotal),
      tone: 'in' as const,
      strong: true,
    },
    {
      label: 'Outgoing',
      value: formatCurrency(data.expenses.actualTotal),
      tone: 'default' as const,
      strong: true,
    },
    {
      label: 'Wealth',
      value: formatCurrency(data.wealth.actualTotal),
      tone: 'default' as const,
      strong: true,
    },
    {
      label: 'Net',
      value: `${net >= 0 ? '+' : ''}${formatCurrency(net)}`,
      tone: net >= 0 ? ('in' as const) : ('over' as const),
      tint: net >= 0 ? ('in' as const) : ('over' as const),
      strong: true,
    },
  ])
</script>

<SummaryStrip class="mt-6" {figures} />
