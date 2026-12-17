<script lang="ts">
  import type { StandardMonthLine } from '$lib/api/standard-month'
  import { formatCurrency } from '$lib/format'
  import { bucketLabel } from '$lib/expense-bucket'
  import { canTrackPaid, paidTooltip, viewHref } from '$lib/standard-month-line'
  import Card from '$lib/components/Card.svelte'
  import IconActionButton from '$lib/components/IconActionButton.svelte'
  import { mdiPencil } from '@mdi/js'

  interface Props {
    year: number
    month: number
    lines: StandardMonthLine[]
    savingPaidKey: string | null
    /** True while the newly-selected month is still loading. */
    stale?: boolean
    onStartEdit: (line: StandardMonthLine) => void
    onTogglePaid: (line: StandardMonthLine, paid: boolean) => void
  }

  let {
    year,
    month,
    lines,
    savingPaidKey,
    stale = false,
    onStartEdit,
    onTogglePaid,
  }: Props = $props()
</script>

<Card class="mt-3">
  <div class="mb-3">
    <h2 class="text-foreground text-sm font-semibold">Wealth</h2>
    <p class="text-muted-foreground mt-0.5 text-xs">
      Contributions to savings and investments. Not counted as outgoing, but still leave the
      account.
    </p>
  </div>

  {#if lines.length === 0}
    <p class="text-muted-foreground text-sm">
      No wealth contributions this month.
      <a href="/wealth" class="text-primary hover:underline">Add a wealth item</a> to start tracking them.
    </p>
  {:else}
    <ul class="divide-border divide-y">
      {#each lines as line (line.key)}
        <li class="flex min-h-11 items-center gap-2 py-2">
          <label
            class="hover:bg-muted flex size-11 shrink-0 items-center justify-center rounded-lg"
          >
            <input
              type="checkbox"
              checked={line.paid}
              disabled={stale || savingPaidKey === line.key || !canTrackPaid(line, year, month)}
              onchange={(e) => onTogglePaid(line, e.currentTarget.checked)}
              aria-label="Paid: {line.label}"
              title={paidTooltip(line, year, month)}
              class={[
                'size-4 rounded disabled:cursor-not-allowed disabled:opacity-40',
                line.estimated && 'accent-due',
              ]}
            />
          </label>
          <div class="min-w-0 flex-1">
            <p class="text-foreground truncate font-medium">
              {#if viewHref(line)}
                <a href={viewHref(line)} class="hover:text-primary hover:underline">
                  {line.label}
                </a>
              {:else}
                {line.label}
              {/if}
            </p>
            <p class="mt-0.5 flex flex-wrap items-center gap-1.5">
              <span
                class="bg-ground text-muted-foreground rounded-full px-2 py-0.5 text-[11px] font-medium"
              >
                {bucketLabel(line.bucket)}
              </span>
              {#if line.estimated}
                <span class="bg-due-tint text-due rounded-full px-2 py-0.5 text-[11px] font-medium">
                  Assumed paid
                </span>
              {/if}
            </p>
          </div>
          <div class="flex shrink-0 flex-col items-end gap-0.5 text-right">
            <span class="font-figures">{formatCurrency(line.actual)}</span>
            <span class="text-muted-foreground font-figures text-xs">
              Projected {formatCurrency(line.projected)}
            </span>
          </div>
          {#if !line.paid || line.estimated}
            <IconActionButton
              variant="neutral"
              label="Edit {line.label}"
              path={mdiPencil}
              onclick={() => onStartEdit(line)}
              disabled={stale}
              class="size-11"
            />
          {:else}
            <div class="size-11 shrink-0"></div>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</Card>
