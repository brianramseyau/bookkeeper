<script lang="ts">
  import { themeState } from '$lib/stores/theme.svelte'
  import { formatCurrency, monthShortName } from '$lib/format'
  import { niceDomain } from '$lib/chart-utils'

  export interface ForecastChartMonth {
    year: number
    month: number
    income: number
    expenses: number
    wealth: number
    net: number
    position: number
  }

  interface Props {
    data: ForecastChartMonth[]
    // The semantic Polymer colours for a surplus and a deficit - the same
    // `in`/`over` pair the Dashboard's stat cards use, passed in so this
    // chart can't drift from them.
    surplusColor: string
    deficitColor: string
    ariaLabel?: string
  }

  let {
    data,
    surplusColor,
    deficitColor,
    ariaLabel = 'Projected monthly net and running position for the next 12 months',
  }: Props = $props()

  const GRID_COLOR = $derived(themeState.current === 'dark' ? '#27322C' : '#DAE1DC')
  const AXIS_TEXT_COLOR = $derived(themeState.current === 'dark' ? '#93A299' : '#5C6A63')
  const HIGHLIGHT_COLOR = $derived(themeState.current === 'dark' ? '#E5ECE8' : '#16201B')
  const POSITION_COLOR = $derived(themeState.current === 'dark' ? '#E5ECE8' : '#16201B')
  const RING_COLOR = $derived(themeState.current === 'dark' ? '#18201C' : '#ffffff')

  let showTable = $state(false)
  let hoverIndex = $state<number | null>(null)

  const width = 720
  const height = 240
  const padLeft = 56
  const padRight = 16
  const padTop = 16
  const padBottom = 28
  const plotWidth = width - padLeft - padRight
  const plotHeight = height - padTop - padBottom

  const GAP = 2
  const MAX_BAR_WIDTH = 24
  const RADIUS = 4

  const hasData = $derived(
    data.some(
      (d) => d.income !== 0 || d.expenses !== 0 || d.wealth !== 0 || d.net !== 0 || d.position !== 0
    )
  )

  // Both the monthly bars and the running-position line can sit either side
  // of zero, so the y-domain is driven off both series at once.
  const scale = $derived.by(() => {
    const hi = Math.max(...data.flatMap((d) => [d.net, d.position]), 0)
    const lo = Math.min(...data.flatMap((d) => [d.net, d.position]), 0)
    return niceDomain(lo, hi)
  })

  const slotWidth = $derived(data.length > 0 ? plotWidth / data.length : 0)
  const barWidth = $derived(
    slotWidth > 0 ? Math.max(0, Math.min(MAX_BAR_WIDTH, slotWidth - GAP * 2)) : 0
  )

  function yFor(value: number): number {
    const span = scale.max - scale.min
    return padTop + plotHeight - ((value - scale.min) / span) * plotHeight
  }

  const zeroY = $derived(yFor(0))

  const groups = $derived.by(() => {
    return data.map((entry, index) => {
      const slotX = padLeft + index * slotWidth
      const netY = yFor(entry.net)
      const positive = entry.net >= 0
      return {
        entry,
        positive,
        slotX,
        centerX: slotX + slotWidth / 2,
        barX: slotX + (slotWidth - barWidth) / 2,
        barY: positive ? netY : zeroY,
        barHeight: Math.abs(netY - zeroY),
        positionX: slotX + slotWidth / 2,
        positionY: yFor(entry.position),
      }
    })
  })

  const positionPath = $derived(
    groups.map((g, i) => `${i === 0 ? 'M' : 'L'}${g.positionX},${g.positionY}`).join(' ')
  )

  const gridLines = $derived.by(() => {
    const lines: { y: number; value: number }[] = []
    for (let value = scale.min; value <= scale.max + 0.01; value += scale.step) {
      lines.push({ y: yFor(value), value })
    }
    return lines
  })

  /** A bar with its data end rounded and its zero baseline square. */
  function barPath(x: number, y: number, w: number, h: number, positive: boolean): string {
    if (h <= 0 || w <= 0) return ''
    const r = Math.min(RADIUS, w / 2, h)
    if (positive) {
      return `M${x},${y + h} L${x},${y + r} Q${x},${y} ${x + r},${y} L${x + w - r},${y} Q${x + w},${y} ${x + w},${y + r} L${x + w},${y + h} Z`
    }
    return `M${x},${y} L${x},${y + h - r} Q${x},${y + h} ${x + r},${y + h} L${x + w - r},${y + h} Q${x + w},${y + h} ${x + w},${y + h - r} L${x + w},${y} Z`
  }

  const hovered = $derived(hoverIndex !== null ? groups[hoverIndex] : null)

  function handlePointerMove(event: PointerEvent, svg: SVGSVGElement) {
    const rect = svg.getBoundingClientRect()
    const scaleX = width / rect.width
    const localX = (event.clientX - rect.left) * scaleX
    if (groups.length === 0) return
    let nearest = 0
    let nearestDist = Infinity
    for (const [i, g] of groups.entries()) {
      const dist = Math.abs(g.centerX - localX)
      if (dist < nearestDist) {
        nearestDist = dist
        nearest = i
      }
    }
    hoverIndex = nearest
  }
</script>

<div>
  {#if hasData}
    <div class="text-muted-foreground mb-2 flex flex-wrap items-center gap-4 text-xs">
      <span class="flex items-center gap-1.5">
        <span class="size-2.5 rounded-sm" style="background: {surplusColor}"></span>
        Surplus month
      </span>
      <span class="flex items-center gap-1.5">
        <span class="size-2.5 rounded-sm" style="background: {deficitColor}"></span>
        Deficit month
      </span>
      <span class="flex items-center gap-1.5">
        <span class="h-0.5 w-3 rounded-full" style="background: {POSITION_COLOR}"></span>
        Running position
      </span>
    </div>

    <div class="relative">
      <svg
        viewBox="0 0 {width} {height}"
        class="w-full touch-none"
        role="img"
        aria-label={ariaLabel}
        onpointermove={(e) => handlePointerMove(e, e.currentTarget)}
        onpointerleave={() => (hoverIndex = null)}
      >
        {#each gridLines as line (line.value)}
          <line
            x1={padLeft}
            x2={width - padRight}
            y1={line.y}
            y2={line.y}
            stroke={GRID_COLOR}
            stroke-width="1"
          />
          <text
            x={padLeft - 8}
            y={line.y + 4}
            text-anchor="end"
            font-size="11"
            fill={AXIS_TEXT_COLOR}
          >
            {formatCurrency(line.value).replace('.00', '')}
          </text>
        {/each}

        {#if hovered}
          <rect
            x={hovered.slotX}
            y={padTop}
            width={slotWidth}
            height={plotHeight}
            fill={HIGHLIGHT_COLOR}
            opacity="0.06"
          />
        {/if}

        {#each groups as group (group.entry.year + '-' + group.entry.month)}
          <path
            d={barPath(group.barX, group.barY, barWidth, group.barHeight, group.positive)}
            fill={group.positive ? surplusColor : deficitColor}
          />
          <text
            x={group.centerX}
            y={height - 8}
            text-anchor="middle"
            font-size="11"
            fill={AXIS_TEXT_COLOR}
          >
            {monthShortName(group.entry.month)}
          </text>
        {/each}

        <path
          d={positionPath}
          fill="none"
          stroke={POSITION_COLOR}
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
        {#each groups as group (group.entry.year + '-' + group.entry.month + '-position')}
          <circle
            cx={group.positionX}
            cy={group.positionY}
            r={hovered === group ? 4 : 3}
            fill={POSITION_COLOR}
            stroke={RING_COLOR}
            stroke-width="2"
          />
        {/each}
      </svg>

      {#if hovered}
        {@const left = (hovered.centerX / width) * 100}
        <div
          class="border-border bg-popover pointer-events-none absolute top-0 -translate-x-1/2 rounded-md border px-2 py-1 text-xs whitespace-nowrap shadow-sm"
          style="left: clamp(80px, {left}%, calc(100% - 80px))"
        >
          <p class="text-ink font-semibold">
            {monthShortName(hovered.entry.month)}
            {hovered.entry.year}
          </p>
          <p class="flex items-center justify-between gap-3">
            <span class="text-muted-foreground">Income</span>
            <span class="text-ink font-figures">{formatCurrency(hovered.entry.income)}</span>
          </p>
          <p class="flex items-center justify-between gap-3">
            <span class="text-muted-foreground">Bills and spending</span>
            <span class="text-ink font-figures">{formatCurrency(hovered.entry.expenses)}</span>
          </p>
          {#if hovered.entry.wealth !== 0}
            <p class="flex items-center justify-between gap-3">
              <span class="text-muted-foreground">Wealth</span>
              <span class="text-ink font-figures">{formatCurrency(hovered.entry.wealth)}</span>
            </p>
          {/if}
          <p class="flex items-center justify-between gap-3">
            <span class="text-muted-foreground">Net</span>
            <span class="text-ink font-figures">{formatCurrency(hovered.entry.net)}</span>
          </p>
          <p class="flex items-center justify-between gap-3">
            <span class="text-muted-foreground">Position</span>
            <span class="text-ink font-figures">{formatCurrency(hovered.entry.position)}</span>
          </p>
        </div>
      {/if}
    </div>
  {:else}
    <p class="text-muted-ink py-8 text-center text-sm">Not enough data yet</p>
  {/if}
</div>

<button
  type="button"
  onclick={() => (showTable = !showTable)}
  class="text-muted-ink hover:text-violet mt-2 text-xs font-medium"
>
  {showTable ? 'Hide table' : 'View as table'}
</button>

{#if showTable}
  <!-- The horizontal scroll container must be focusable so keyboard users
       can reach it (axe's scrollable-region-focusable). -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div
    class="overflow-x-auto"
    tabindex="0"
    role="region"
    aria-label="Projected income, outgoings, net and position table"
  >
    <table class="mt-2 block w-full border-collapse text-sm sm:table">
      <thead class="hidden sm:table-header-group">
        <tr class="border-border border-b">
          <th class="text-muted-ink px-2 py-1 text-left font-semibold">Month</th>
          <th class="text-muted-ink px-2 py-1 text-right font-semibold">Income</th>
          <th class="text-muted-ink px-2 py-1 text-right font-semibold">Bills and spending</th>
          <th class="text-muted-ink px-2 py-1 text-right font-semibold">Wealth</th>
          <th class="text-muted-ink px-2 py-1 text-right font-semibold">Net</th>
          <th class="text-muted-ink px-2 py-1 text-right font-semibold">Position</th>
        </tr>
      </thead>
      <tbody class="block sm:table-row-group">
        {#each data as entry (entry.year + '-' + entry.month)}
          <tr
            class="border-rule bg-card mb-2 block rounded-lg border p-3 last:mb-0 sm:mb-0 sm:table-row sm:rounded-none sm:border-0 sm:border-b sm:bg-transparent sm:p-0 sm:last:border-0"
          >
            <td
              class="text-ink flex items-center justify-between gap-3 pb-1 font-semibold sm:table-cell sm:px-2 sm:py-1 sm:text-left sm:font-normal"
            >
              {monthShortName(entry.month)}
              {entry.year}
            </td>
            <td
              class="text-ink flex items-center justify-between gap-3 py-0.5 sm:table-cell sm:px-2 sm:py-1 sm:text-right"
            >
              <span class="text-muted-ink text-xs sm:hidden">Income</span>
              <span class="font-figures">{formatCurrency(entry.income)}</span>
            </td>
            <td
              class="text-ink flex items-center justify-between gap-3 py-0.5 sm:table-cell sm:px-2 sm:py-1 sm:text-right"
            >
              <span class="text-muted-ink text-xs sm:hidden">Bills and spending</span>
              <span class="font-figures">{formatCurrency(entry.expenses)}</span>
            </td>
            <td
              class="text-ink flex items-center justify-between gap-3 py-0.5 sm:table-cell sm:px-2 sm:py-1 sm:text-right"
            >
              <span class="text-muted-ink text-xs sm:hidden">Wealth</span>
              <span class="font-figures">{formatCurrency(entry.wealth)}</span>
            </td>
            <td
              class="text-ink flex items-center justify-between gap-3 py-0.5 sm:table-cell sm:px-2 sm:py-1 sm:text-right"
            >
              <span class="text-muted-ink text-xs sm:hidden">Net</span>
              <span class="font-figures">{formatCurrency(entry.net)}</span>
            </td>
            <td
              class="text-ink flex items-center justify-between gap-3 py-0.5 sm:table-cell sm:px-2 sm:py-1 sm:text-right"
            >
              <span class="text-muted-ink text-xs sm:hidden">Position</span>
              <span class="font-figures">{formatCurrency(entry.position)}</span>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/if}
