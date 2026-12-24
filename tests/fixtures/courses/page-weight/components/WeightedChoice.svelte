<script>
  import { useQuestion } from 'tessera-learn';

  let { id, prompt, options, correct } = $props();

  const q = useQuestion({
    get id() {
      return id;
    },
    graded: true,
    response: () => ({
      type: 'choice',
      response: q.answer !== undefined ? [String(q.answer)] : [],
      correct: [String(correct)],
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
