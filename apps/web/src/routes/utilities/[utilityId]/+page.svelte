<script lang="ts">
  import { page } from '$app/state'
  import type { Utility } from '$lib/api/utilities'
  import { mdiPlus } from '@mdi/js'
  import IconActionButton from '$lib/components/IconActionButton.svelte'
  import OutgoingDetail from '$lib/outgoings/OutgoingDetail.svelte'
  import UtilityBillsGrid from '$lib/outgoings/UtilityBillsGrid.svelte'
  import { utilitiesAdapter } from '$lib/outgoings/utilities'

  const utilityId = $derived(Number(page.params.utilityId))

  let billsGrid = $state<ReturnType<typeof UtilityBillsGrid>>()
  let currentMonthHasBill = $state(false)
  let currentMonthIsCovered = $state(false)

  const billActionLabel = $derived(
    currentMonthIsCovered
      ? 'This month is covered by another bill'
      : currentMonthHasBill
        ? "Edit this month's bill"
        : "Add this month's bill"
  )

  function editOrAddBill() {
    billsGrid?.openCurrentMonthBill()
  }
</script>

{#key utilityId}
  <OutgoingDetail adapter={utilitiesAdapter} id={utilityId}>
    {#snippet headerAction()}
      <IconActionButton
        variant="primary"
        size="lg"
        label={billActionLabel}
        path={mdiPlus}
        disabled={currentMonthIsCovered}
        onclick={editOrAddBill}
      />
    {/snippet}
    {#snippet extra(item, refresh)}
      <UtilityBillsGrid
        bind:this={billsGrid}
        bind:currentMonthHasBill
        bind:currentMonthIsCovered
        utility={item as Utility}
        onChanged={refresh}
      />
    {/snippet}
  </OutgoingDetail>
{/key}
