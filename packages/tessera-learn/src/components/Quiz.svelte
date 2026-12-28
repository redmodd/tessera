<script>
  import { tick } from 'svelte';
  import { useQuiz } from '../runtime/hooks.svelte.js';

  let { children } = $props();
  const handle = useQuiz();

  const feedbackDisabled = handle.feedbackMode === 'never';
  const isImmediateMode = handle.feedbackMode === 'immediate';

  let index = $state(0);
  let phaseEl = $state();
  const resultsId = $props.id();

  // The button the learner pressed is disabled or gone once the question or
  // phase changes, so focus moves to what replaced it. Arrow keys stay in the
  // quiz from there, even on what a page change focused first.
  async function goTo(i) {
    index = i;
    await tick();
    phaseEl?.removeAttribute('data-tessera-page-focus');
    phaseEl?.focus();
  }

  const totalQuestions = $derived(handle.questions.length);
  const currentQuestion = $derived(handle.questions[index]);
  const results = $derived(handle.questions.map((q) => q.correct));
  const correctCount = $derived(results.filter((c) => c).length);
  const scoredCount = $derived(results.filter((c) => c !== null).length);
  const attemptPassed = $derived(handle.score >= handle.passingScore);
  const passed = $derived(handle.bestScore >= handle.passingScore);
  const bestBeaten = $derived(handle.bestScore > handle.score);

  const reviewing = $derived(handle.state === 'reviewing');
  const isLastQuestion = $derived(index >= totalQuestions - 1);
  const answered = $derived(currentQuestion?.answerComplete);
  const needsReveal = $derived(
    isImmediateMode && answered && !currentQuestion.locked,
  );

  // One button for every question: replacing it would drop the learner's focus.
  const forward = $derived.by(() => {
    if (reviewing) {
      return isLastQuestion
        ? {
            label: 'Done',
            onclick: () => changePhase(handle.exitReview),
          }
        : { label: 'Next', onclick: () => goTo(index + 1) };
    }
    if (needsReveal) return { label: 'Submit', onclick: revealCurrent };
    if (isLastQuestion) {
      return {
        label: isImmediateMode && answered ? 'See Results' : 'Submit',
        onclick: () => changePhase(handle.submit),
        disabled: !handle.canSubmit,
      };
    }
    return {
      label: currentQuestion.feedbackVisible ? 'Next Question' : 'Next',
      onclick: () => goTo(index + 1),
      disabled: !answered,
    };
  });

  function revealCurrent() {
    // Reveals first, so the answer reported is the one feedback locked.
    handle.revealFeedback(currentQuestion);
    currentQuestion.commit();
  }

  function changePhase(change) {
    change();
    goTo(0);
  }
</script>

{#snippet scoreCard(value, met, caption)}
  <div class="tessera-quiz-score" class:paired={caption}>
    {#if caption}
      <span class="tessera-quiz-score-caption">{caption}</span>
    {/if}
    <span class="tessera-quiz-score-value">{value}%</span>
    <span
      class="tessera-quiz-score-label"
      class:passed={met}
      class:failed={!met}
    >
      {met ? 'Passed' : 'Not Passed'}
    </span>
  </div>
{/snippet}

<div class="tessera-quiz" role="region" aria-label="Quiz">
  <div class="tessera-quiz-intro" hidden={handle.state !== 'answering'}>
    {@render children?.()}
  </div>

  {#if handle.state !== 'submitted'}
    <div class="tessera-quiz-progress">
      <h2 class="tessera-quiz-progress-text" tabindex="-1" bind:this={phaseEl}>
        {reviewing ? 'Review: ' : ''}Question {index + 1} of {totalQuestions}
      </h2>
      {#if !reviewing}
        <div class="tessera-progress-track">
          <div
            class="tessera-progress-fill"
            style="width: {totalQuestions > 0
              ? ((index + 1) / totalQuestions) * 100
              : 0}%"
          ></div>
        </div>
      {/if}
    </div>

    <div class="tessera-quiz-questions">
      {#each handle.questions as q, i (q.id)}
        <div class="tessera-quiz-question-wrapper" class:active={i === index}>
          {@render q.render?.()}
        </div>
      {/each}
    </div>

    <!-- The forward button comes first in the Tab order; CSS keeps Back on the left. -->
    <div class="tessera-quiz-nav">
      <button
        type="button"
        class="tessera-quiz-btn tessera-btn-primary"
        disabled={forward.disabled}
        onclick={forward.onclick}
      >
        {forward.label}
      </button>
      <button
        type="button"
        class="tessera-quiz-btn tessera-btn-secondary"
        disabled={index === 0}
        onclick={() => goTo(index - 1)}
      >
        Back
      </button>
    </div>
  {:else}
    <div class="tessera-quiz-results">
      <!-- Named by its text so focus reads the score, not just the heading. -->
      <div
        role="group"
        aria-labelledby={resultsId}
        tabindex="-1"
        bind:this={phaseEl}
      >
        <div id={resultsId}>
          <h2 class="tessera-quiz-results-title">Quiz Results</h2>
          {#if !handle.scored}
            <p class="tessera-quiz-results-detail">
              Your answers have been submitted.
            </p>
          {:else if bestBeaten}
            {@render scoreCard(handle.score, attemptPassed, 'This attempt')}
            {@render scoreCard(handle.bestScore, passed, 'On record')}
          {:else}
            {@render scoreCard(handle.score, passed)}
          {/if}
          {#if handle.restored}
            <p class="tessera-quiz-results-detail">Your previous result.</p>
          {:else if handle.scored}
            <p class="tessera-quiz-results-detail">
              You answered {correctCount} of {scoredCount}
              {scoredCount === 1 ? 'question' : 'questions'} correctly.
            </p>
          {/if}
        </div>
      </div>
      <div class="tessera-quiz-results-actions">
        {#if !feedbackDisabled && !handle.restored}
          <button
            type="button"
            class="tessera-quiz-btn tessera-btn-secondary"
            onclick={() => changePhase(handle.startReview)}
          >
            Review Answers
          </button>
        {/if}
        {#if handle.canRetry}
          <button
            type="button"
            class="tessera-quiz-btn tessera-btn-primary"
            onclick={() => changePhase(handle.retry)}
          >
            Retry Quiz
          </button>
        {/if}
        {#if handle.attemptCount >= handle.maxAttempts}
          <p class="tessera-quiz-attempts-exhausted">
            All attempts used ({handle.attemptCount}/{handle.maxAttempts})
          </p>
        {/if}
      </div>
    </div>
  {/if}
</div>

<style>
  @layer tessera {
    .tessera-quiz {
      margin: var(--tessera-spacing-xl) 0;
    }

    .tessera-quiz-intro:not(:empty) {
      margin-bottom: var(--tessera-spacing-lg);
    }

    .tessera-quiz-progress {
      display: flex;
      align-items: center;
      gap: var(--tessera-spacing-md);
      margin-bottom: var(--tessera-spacing-lg);
      font-size: 0.875rem;
      color: var(--tessera-text-light);
    }

    .tessera-quiz-progress-text {
      margin: 0;
      font: inherit;
      color: inherit;
    }

    .tessera-quiz-progress .tessera-progress-track {
      flex: 1;
    }

    .tessera-quiz-question-wrapper:not(.active) {
      display: none;
    }

    .tessera-quiz-nav {
      display: flex;
      flex-direction: row-reverse;
      justify-content: space-between;
      gap: var(--tessera-spacing-md);
      margin-top: var(--tessera-spacing-lg);
      padding-top: var(--tessera-spacing-lg);
      border-top: 1px solid var(--tessera-border);
    }

    .tessera-quiz-results {
      text-align: center;
      padding: var(--tessera-spacing-xl);
    }

    .tessera-quiz-results-title {
      font-size: 1.5rem;
      margin-bottom: var(--tessera-spacing-lg);
    }

    .tessera-quiz-score {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--tessera-spacing-sm);
      margin-bottom: var(--tessera-spacing-lg);
    }

    .tessera-quiz-score.paired {
      gap: 0.25rem;
      margin-bottom: var(--tessera-spacing-md);
    }

    .tessera-quiz-score.paired .tessera-quiz-score-value {
      font-size: 2rem;
    }

    .tessera-quiz-score-caption {
      font-size: 0.875rem;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--tessera-text-light);
    }

    .tessera-quiz-score-value {
      font-size: 3rem;
      font-weight: 700;
      color: var(--tessera-text);
    }

    .tessera-quiz-score-label {
      font-size: 1.125rem;
      font-weight: 600;
      padding: 0.25rem 0.75rem;
      border-radius: 4px;
    }

    .tessera-quiz-score-label.passed {
      color: var(--tessera-success);
      background: var(--tessera-success-bg);
    }

    .tessera-quiz-score-label.failed {
      color: var(--tessera-error);
      background: var(--tessera-error-bg);
    }

    .tessera-quiz-results-detail {
      color: var(--tessera-text-light);
      margin-bottom: var(--tessera-spacing-lg);
    }

    .tessera-quiz-results-actions {
      display: flex;
      gap: var(--tessera-spacing-md);
      justify-content: center;
      flex-wrap: wrap;
    }

    .tessera-quiz-attempts-exhausted {
      color: var(--tessera-text-light);
      font-size: 0.875rem;
      font-style: italic;
    }

    /* Mobile */
    @media (max-width: 640px) {
      .tessera-quiz-nav {
        position: sticky;
        bottom: 0;
        background: var(--tessera-bg);
        padding: var(--tessera-spacing-md);
        margin: 0 calc(-1 * var(--tessera-spacing-md));
      }

      .tessera-quiz-btn {
        flex: 1;
      }
    }
  }
</style>
