<script>
  import { onMount } from 'svelte';
  import { QuestionReview, useQuestion } from '../../src/index.js';

  let { id, prompt, options, correct } = $props();

  const q = useQuestion({
    get id() {
      return id;
    },
    response: () => ({
      type: 'choice',
      response: q.answer !== undefined ? [String(q.answer)] : [],
      correct: correct === undefined ? undefined : [String(correct)],
      options: options.map((_, i) => String(i)),
    }),
    restore: ([choice]) => Number(choice),
  });

  onMount(() => q.setRender(view));
</script>

{#snippet view()}
  <div>
    <fieldset disabled={q.locked}>
      <legend>{prompt}</legend>
      {#each options as opt, i (i)}
        <label>
          <input
            type="radio"
            name={id}
            checked={q.answer === i}
            onchange={() => q.setAnswer(i)}
          />
          {opt}
        </label>
      {/each}
    </fieldset>
    <QuestionReview {q}>
      {#if q.correct === false}
        <p>The right answer was {options[correct]}.</p>
      {/if}
    </QuestionReview>
  </div>
{/snippet}

{#if q.mode === 'standalone'}{@render view()}{/if}
