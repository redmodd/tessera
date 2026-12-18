<script>
  import { QuestionReview, useQuestion } from '../../src/index.js';

  let { id, nested = false, ownSubmit = false } = $props();
  let selected = $state(null);

  const q = useQuestion({
    get id() {
      return id;
    },
    response: () => ({
      type: 'choice',
      response: selected !== null ? [String(selected)] : [],
      correct: ['1'],
      options: ['0', '1'],
    }),
    reset: () => {
      selected = null;
    },
  });
</script>

<input
  type="radio"
  name={id}
  checked={selected === 0}
  onchange={() => {
    selected = 0;
    q.setAnswer(0);
  }}
/>
{#if nested}
  <div><QuestionReview {q} /></div>
{:else if ownSubmit}
  <button type="button" onclick={q.submit}>Submit</button>
  {#if q.feedbackVisible}<QuestionReview {q} />{/if}
{:else}
  <QuestionReview {q} />
{/if}
