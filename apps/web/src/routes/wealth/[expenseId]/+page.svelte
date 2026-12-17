<script lang="ts">
  import { page } from '$app/state'
  import type { Expense } from '$lib/api/expenses'
  import OutgoingDetail from '$lib/outgoings/OutgoingDetail.svelte'
  import ExpenseBreakdown from '$lib/outgoings/ExpenseBreakdown.svelte'
  import { wealthAdapter } from '$lib/outgoings/wealth'

  const expenseId = $derived(Number(page.params.expenseId))
</script>

{#key expenseId}
  <OutgoingDetail adapter={wealthAdapter} id={expenseId}>
    {#snippet extra(item, refresh)}
      <ExpenseBreakdown
        {expenseId}
        expense={item as Expense}
        onChanged={refresh}
        variant="wealth"
      />
    {/snippet}
  </OutgoingDetail>
{/key}
