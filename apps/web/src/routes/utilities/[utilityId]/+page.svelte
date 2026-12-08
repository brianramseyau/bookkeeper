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

  function addBill() {
    billsGrid?.openAddForCurrentMonth()
  }
</script>

{#key utilityId}
  <OutgoingDetail adapter={utilitiesAdapter} id={utilityId}>
    {#snippet headerAction()}
      <IconActionButton
        variant="primary"
        size="lg"
        label="Add bill"
        path={mdiPlus}
        onclick={addBill}
      />
    {/snippet}
    {#snippet extra(item, refresh)}
      <UtilityBillsGrid bind:this={billsGrid} utility={item as Utility} onChanged={refresh} />
    {/snippet}
  </OutgoingDetail>
{/key}
