<script>
  import { useQuiz } from '../../src/runtime/hooks.svelte.js';

  let { widget: Widget, ...props } = $props();
  const quiz = useQuiz();
</script>

<Widget {...props} />
{#each quiz.questions as q (q.id)}
  {@render q.render?.()}
  <button type="button" onclick={() => q.setAnswer(undefined)}>Clear</button>
{/each}
