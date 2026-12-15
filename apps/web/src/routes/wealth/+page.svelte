<script lang="ts">
  import OutgoingsList from '$lib/outgoings/OutgoingsList.svelte'
  import { wealthAdapter } from '$lib/outgoings/wealth'
</script>

<OutgoingsList adapter={wealthAdapter} addDefaults={{ bucket: 'savings' }} />
