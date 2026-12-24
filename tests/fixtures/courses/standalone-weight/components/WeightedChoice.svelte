<script>
  import { untrack } from 'svelte';
  import { useQuestion } from 'tessera-learn';

  let { id, prompt, options, correct, weight } = $props();

  const q = useQuestion({
    get id() {
      return id;
    },
    graded: true,
    weight: untrack(() => weight),
    response: () => ({
      type: 'choice',
      response: q.answer !== undefined ? [String(q.answer)] : [],
      correct: correct === undefined ? undefined : [String(correct)],
      options: options.map((_, i) => String(i)),
    }),
  });
</script>

<fieldset class="weighted-choice" data-question-id={id} disabled={q.locked}>
  <legend>{prompt}</legend>
  {#each options as opt, i (i)}
    <label>
      <input
        type="radio"
        name={id}
        checked={q.answer === i}
        onchange={() => {
          q.setAnswer(i);
          q.submit();
        }}
      />
      {opt}
    </label>
  {/each}
</fieldset>
