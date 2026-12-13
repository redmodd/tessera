<script>
  import { tick } from 'svelte';
  import { useQuiz } from '../runtime/hooks.svelte.js';

  let { children } = $props();
  const handle = useQuiz();

  const feedbackDisabled = handle.feedbackMode === 'never';
  const isImmediateMode = handle.feedbackMode === 'immediate';

  let currentQuestionIndex = $state(0);
  let reviewIndex = $state(0);
  let progressEl = $state();
  let resultsEl = $state();
  const resultsId = $props.id();

  // The button the learner pressed is disabled or gone once the question or
  // phase changes, so focus moves to what replaced it. Arrow keys stay in the
  // quiz from there, even on what a page change focused first.
  async function focusPhase() {
    await tick();
    const node = handle.state === 'submitted' ? resultsEl : progressEl;
    node?.removeAttribute('data-tessera-page-focus');
    node?.focus();
  }

  let totalQuestions = $derived(handle.questions.length);
  let currentQuestion = $derived(handle.questions[currentQuestionIndex]);
  let results = $derived(handle.questions.map((q) => q.correct));
  let correctCount = $derived(results.filter((c) => c).length);
  let scoredCount = $derived(results.filter((c) => c !== null).length);
  let attemptPassed = $derived(handle.score >= handle.passingScore);
  let passed = $derived(handle.bestScore >= handle.passingScore);
  let bestBeaten = $derived(handle.bestScore > handle.score);

  let isLastQuestion = $derived(currentQuestionIndex >= totalQuestions - 1);
  let answered = $derived(
    !!currentQuestion &&
      (currentQuestion.answerComplete || currentQuestion.isLockedCorrect),
  );
  let needsReveal = $derived(
    isImmediateMode &&
      answered &&
      !currentQuestion.isLockedCorrect &&
      !currentQuestion.feedbackVisible,
  );

  // One button for the whole phase: replacing it would drop the learner's focus.
  let forward = $derived.by(() => {
    if (needsReveal) return { label: 'Submit', onclick: revealCurrent };
    if (isLastQuestion) {
      return {
        label: isImmediateMode && answered ? 'See Results' : 'Submit',
        onclick: handleSubmit,
        disabled: !handle.canSubmit,
      };
    }
    return {
      label: currentQuestion.feedbackVisible ? 'Next Question' : 'Next',
      onclick: () => move(1),
      disabled: !answered,
    };
  });

  function move(delta) {
    if (handle.state === 'reviewing') reviewIndex += delta;
    else currentQuestionIndex += delta;
    focusPhase();
  }

  function revealCurrent() {
    currentQuestion.commit();
    handle.revealFeedback(currentQuestion);
  }

  function handleSubmit() {
    if (!handle.canSubmit) return;
    handle.submit();
    focusPhase();
  }

  function handleStartReview() {
    reviewIndex = 0;
    handle.startReview();
    focusPhase();
  }

  function handleExitReview() {
    handle.exitReview();
    focusPhase();
  }

  function handleRetry() {
    handle.retry();
    currentQuestionIndex = 0;
    reviewIndex = 0;
    focusPhase();
  }
</script>

{#snippet progressHeading(prefix, index)}
  <h2 class="tessera-quiz-progress-text" tabindex="-1" bind:this={progressEl}>
    <span class="tessera-quiz-progress-desktop">
      {prefix}Question {index + 1} of {totalQuestions}
    </span>
    <span class="tessera-quiz-progress-mobile" aria-hidden="true">
      {prefix}{index + 1}/{totalQuestions}
    </span>
  </h2>
{/snippet}

{#snippet backButton(index)}
  <button
    type="button"
    class="tessera-quiz-btn tessera-btn-secondary"
    disabled={index === 0}
    onclick={() => move(-1)}
  >
    Back
  </button>
{/snippet}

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

{#snippet questionList(activeIndex)}
  <div class="tessera-quiz-questions">
    {#each handle.questions as q, i (q.id)}
      <div
        class="tessera-quiz-question-wrapper"
        class:active={i === activeIndex}
      >
        {#if q.render}
          {@render q.render()}
        {/if}
      </div>
    {/each}
  </div>
{/snippet}

<div class="tessera-quiz" role="region" aria-label="Quiz">
  <div class="tessera-quiz-intro" hidden={handle.state !== 'answering'}>
    {@render children?.()}
  </div>

  {#if handle.state === 'answering'}
    <!-- Question phase -->
    <div class="tessera-quiz-progress">
      {@render progressHeading('', currentQuestionIndex)}
      <div class="tessera-progress-track">
        <div
          class="tessera-progress-fill"
          style="width: {totalQuestions > 0
            ? ((currentQuestionIndex + 1) / totalQuestions) * 100
            : 0}%"
        ></div>
      </div>
    </div>

    {@render questionList(currentQuestionIndex)}

    <!-- The forward button comes first in the Tab order; CSS keeps Back on the left. -->
    <div class="tessera-quiz-nav">
      <button
        type="button"
        class="tessera-quiz-btn tessera-btn-primary"
        class:tessera-quiz-btn-submit={isLastQuestion && !needsReveal}
        disabled={forward.disabled}
        onclick={forward.onclick}
      >
        {forward.label}
      </button>
      {@render backButton(currentQuestionIndex)}
    </div>
  {:else if handle.state === 'reviewing'}
    <!-- Review phase -->
    <div class="tessera-quiz-progress">
      {@render progressHeading('Review: ', reviewIndex)}
    </div>

    {@render questionList(reviewIndex)}

    <div class="tessera-quiz-nav">
      {#if reviewIndex < totalQuestions - 1}
        <button
          type="button"
          class="tessera-quiz-btn tessera-btn-primary"
          onclick={() => move(1)}
        >
          Next
        </button>
      {:else}
        <button
          type="button"
          class="tessera-quiz-btn tessera-btn-primary"
          onclick={handleExitReview}
        >
          Done
        </button>
      {/if}
      {@render backButton(reviewIndex)}
    </div>
  {:else}
    <!-- Results phase -->
    <div class="tessera-quiz-results">
      <!-- Named by its text so focus reads the score, not just the heading. -->
      <div
        role="group"
        aria-labelledby={resultsId}
        tabindex="-1"
        bind:this={resultsEl}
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
            onclick={handleStartReview}
          >
            Review Answers
          </button>
        {/if}
        {#if handle.canRetry}
          <button
            type="button"
            class="tessera-quiz-btn tessera-btn-primary"
            onclick={handleRetry}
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
      white-space: nowrap;
    }

    .tessera-quiz-progress-mobile {
      display: none;
    }

    .tessera-quiz-progress :global(.tessera-progress-track) {
      flex: 1;
    }

    .tessera-quiz-question-wrapper {
      display: none;
    }

    .tessera-quiz-question-wrapper.active {
      display: block;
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
      /* Screen readers keep the full text; "2/3" can be read as a fraction. */
      .tessera-quiz-progress-desktop {
        position: absolute;
        width: 1px;
        height: 1px;
        padding: 0;
        margin: -1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
        border: 0;
      }
      .tessera-quiz-progress-mobile {
        display: inline;
      }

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
