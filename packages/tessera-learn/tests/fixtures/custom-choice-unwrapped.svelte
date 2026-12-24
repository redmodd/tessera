<script>
  import { QuestionReview, useQuestion } from '../../src/index.js';

  let { id, nested = false, ownSubmit = false } = $props();

  const q = useQuestion({
    get id() {
      return id;
    },
    response: () => ({
      type: 'choice',
      response: q.answer !== undefined ? [String(q.answer)] : [],
      correct: ['1'],
      options: ['0', '1'],
    }),
  });
</script>

<input
  type="radio"
  name={id}
  checked={q.answer === 0}
  onchange={() => q.setAnswer(0)}
/>
{#if nested}
  <div><QuestionReview {q} /></div>
{:else if ownSubmit}
  <button type="button" onclick={q.submit}>Submit</button>
  {#if q.feedbackVisible}<QuestionReview {q} />{/if}
{:else}
  <QuestionReview {q} />
{/if}
