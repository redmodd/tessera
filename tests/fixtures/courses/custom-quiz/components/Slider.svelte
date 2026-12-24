<script>
  import { useQuestion } from 'tessera-learn';

  let { id, prompt, initial } = $props();

  const q = useQuestion({
    id,
    get text() {
      return prompt;
    },
    initial,
    response: () => ({ type: 'numeric', response: q.answer }),
    restore: (saved) => saved,
  });
</script>

<label data-question-id={id}>
  {prompt}
  <input
    type="range"
    max="10"
    bind:value={() => q.answer, q.setAnswer}
    disabled={q.locked}
  />
</label>
