<script>
  import { onMount } from 'svelte';
  import { useQuestion } from '../../src/index.js';

  let { id, response } = $props();

  const q = useQuestion({
    get id() {
      return id;
    },
    response: () => response(),
  });

  onMount(() => q.setRender(view));
</script>

{#snippet view()}
  <input disabled={q.locked} onchange={() => q.setAnswer(true)} />
{/snippet}
