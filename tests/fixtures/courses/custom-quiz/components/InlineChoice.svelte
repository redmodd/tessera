<script>
  import { useQuestion } from 'tessera-learn';

  let { id, prompt, options, correct } = $props();

  const q = useQuestion({
    id,
    response: () => ({
      type: 'choice',
      response: q.answer !== undefined ? [String(q.answer)] : [],
      correct: correct === undefined ? undefined : [String(correct)],
      options: options.map((_, i) => String(i)),
    }),
    restore: ([choice]) => Number(choice),
  });
</script>

<fieldset class="inline-choice" data-question-id={id} disabled={q.locked}>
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

<style>
  .inline-choice {
    border: 1px solid #ccc;
    margin: 0.75rem 0;
  }
  .inline-choice label {
    display: block;
  }
</style>
