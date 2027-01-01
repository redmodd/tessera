<script>
  import { useQuestion } from '../runtime/hooks.svelte.js';
  import {
    MATCH_PAIR_COLORS,
    indexOptions,
    rovingIndex,
    savedIndex,
  } from './util.js';
  import { shuffle } from '../shared/util.js';
  import { questionOptions } from './question.js';
  import QuestionShell from './QuestionShell.svelte';
  import QuestionReview from './QuestionReview.svelte';
  import Icon from './Icon.svelte';

  /**
   * @type {import('./question.js').QuestionProps & {
   *   pairs: { left: string; right: string }[];
   *   correctFeedback?: string;
   *   incorrectFeedback?: string;
   * }}
   */
  let {
    question,
    pairs,
    correctFeedback = '',
    incorrectFeedback = '',
    ...rest
  } = $props();

  let shuffledRight = $state(shuffledPairs());
  let selectedLeft = $state(null);
  let selectedRight = $state(null);
  let leftFocus = $state(0);
  let rightFocus = $state(0);
  const componentId = $props.id();
  const leftHeadingId = `matching-${componentId}-from`;
  const rightHeadingId = `matching-${componentId}-to`;
  const questionId = `matching-${componentId}-question`;
  const hintId = `matching-${componentId}-hint`;
  const startHintId = `matching-${componentId}-start-hint`;

  function shuffledPairs() {
    return shuffle(pairs.map((p, i) => ({ text: p.right, originalIndex: i })));
  }

  function resetState() {
    selectedLeft = null;
    selectedRight = null;
    shuffledRight = shuffledPairs();
  }

  const q = useQuestion(
    questionOptions(() => ({ question, ...rest }), {
      complete: () => matches.size === pairs.length,
      response: () => {
        const left = indexOptions(pairs.map((p) => p.left));
        return {
          type: 'matching',
          response: [...matches.entries()].map(([l, r]) => [
            String(l),
            String(r),
          ]),
          correct: left.map(({ id }) => [id, id]),
          optionPairs: {
            left,
            right: indexOptions(pairs.map((p) => p.right)),
          },
        };
      },
      reset: resetState,
      restore: (response) =>
        new Map(
          response.map((pair) => pair.map((index) => savedIndex(index, pairs))),
        ),
    }),
  );
  const matches = $derived(q.answer ?? new Map());

  const inQuiz = q.mode === 'quiz';

  function selectLeft(leftIndex) {
    if (selectedLeft === leftIndex) {
      selectedLeft = null;
      return;
    }
    selectedLeft = leftIndex;
    if (selectedRight !== null) createMatch(leftIndex, selectedRight);
  }

  function selectRight(rightOriginalIndex) {
    if (selectedRight === rightOriginalIndex) {
      selectedRight = null;
      return;
    }
    selectedRight = rightOriginalIndex;
    if (selectedLeft !== null) createMatch(selectedLeft, selectedRight);
  }

  function createMatch(leftIndex, rightOriginalIndex) {
    const next = new Map(matches);
    next.delete(leftFor(rightOriginalIndex));
    next.set(leftIndex, rightOriginalIndex);
    selectedLeft = null;
    selectedRight = null;

    q.setAnswer(next);
  }

  function removeMatch(leftIndex) {
    const next = new Map(matches);
    next.delete(leftIndex);
    q.setAnswer(next);
  }

  function leftFor(rightOriginalIndex) {
    for (const [left, right] of matches) {
      if (right === rightOriginalIndex) return left;
    }
  }

  function getMatchColor(leftIndex) {
    if (!matches.has(leftIndex)) return null;
    return MATCH_PAIR_COLORS[leftIndex % MATCH_PAIR_COLORS.length];
  }

  function isMatchCorrect(leftIndex) {
    return matches.get(leftIndex) === leftIndex;
  }

  function srDetail(parts) {
    const text = parts.filter(Boolean).join(', ');
    return text && `(${text})`;
  }

  function resultText(leftIndex) {
    if (!q.feedbackVisible) return '';
    return isMatchCorrect(leftIndex) ? 'correct' : 'incorrect';
  }

  // Roving tabindex: each column is one Tab stop, arrows move within it.
  const NEXT = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };

  function onItemKeydown(e) {
    const items = [...e.currentTarget.parentElement.querySelectorAll('button')];
    const next = rovingIndex(
      e,
      items.indexOf(e.currentTarget),
      items.length,
      NEXT,
    );
    if (next === undefined) return;
    e.preventDefault();
    items[next].focus();
  }
</script>

<QuestionShell
  {q}
  class="tessera-matching"
  role="group"
  aria-labelledby={questionId}
>
  <p id={questionId} class="tessera-question-text">{question}</p>

  <div class="tessera-matching-grid">
    <!-- Left column -->
    <div
      class="tessera-matching-column"
      role="group"
      aria-labelledby={leftHeadingId}
    >
      <div id={leftHeadingId} class="tessera-matching-column-header">
        Match from
      </div>
      {#each pairs as pair, i (i)}
        {const color = $derived(getMatchColor(i))}
        {const isSelected = $derived(!q.locked && selectedLeft === i)}
        {const matched = $derived(matches.has(i))}
        {const result = $derived(matched ? resultText(i) : '')}
        {const detail = $derived(
          srDetail([
            matched && `matched with ${pairs[matches.get(i)].right}`,
            matched && (q.locked ? result : 'activate to unmatch'),
            !matched &&
              selectedRight !== null &&
              !q.locked &&
              `activate to match with ${pairs[selectedRight].right}`,
          ]),
        )}
        {const hint = $derived(
          q.locked
            ? undefined
            : isSelected
              ? hintId
              : !matched && selectedRight === null
                ? startHintId
                : undefined,
        )}
        <button
          type="button"
          class={[
            'tessera-matching-item left',
            {
              selected: isSelected,
              matched,
              correct: result === 'correct',
              incorrect: result === 'incorrect',
            },
          ]}
          style:--match-color={color}
          onclick={() => (matched ? removeMatch(i) : selectLeft(i))}
          onfocus={() => (leftFocus = i)}
          onkeydown={onItemKeydown}
          tabindex={leftFocus === i ? 0 : -1}
          disabled={q.locked}
          aria-pressed={matched ? undefined : isSelected}
          aria-describedby={hint}
        >
          {#if matched}
            <span class="tessera-matching-badge">
              {i + 1}
            </span>
          {/if}
          <span>{pair.left}</span>
          {#if detail}
            <span class="tessera-sr-only">{detail}</span>
          {/if}
          {#if matched && !q.locked}
            <span class="tessera-question-remove"><Icon name="cross" /></span>
          {/if}
        </button>
      {/each}
    </div>

    <!-- Right column -->
    <div
      class="tessera-matching-column"
      role="group"
      aria-labelledby={rightHeadingId}
    >
      <div id={rightHeadingId} class="tessera-matching-column-header">
        Match to
      </div>
      {#each shuffledRight as item, pos (item.originalIndex)}
        {const leftIdx = $derived(leftFor(item.originalIndex))}
        {const matched = $derived(leftIdx !== undefined)}
        {const color = $derived(getMatchColor(leftIdx))}
        {const isSelected = $derived(
          !q.locked && selectedRight === item.originalIndex,
        )}
        {const detail = $derived(
          srDetail([
            matched && `matched with ${pairs[leftIdx].left}`,
            matched && resultText(leftIdx),
            selectedLeft !== null &&
              !q.locked &&
              `activate to match with ${pairs[selectedLeft].left}`,
          ]),
        )}
        {const hint = $derived(
          q.locked
            ? undefined
            : isSelected
              ? hintId
              : selectedLeft === null
                ? startHintId
                : undefined,
        )}
        <button
          type="button"
          class={[
            'tessera-matching-item right',
            { selected: isSelected, matched },
          ]}
          style:--match-color={color}
          onclick={() => selectRight(item.originalIndex)}
          onfocus={() => (rightFocus = pos)}
          onkeydown={onItemKeydown}
          tabindex={rightFocus === pos ? 0 : -1}
          disabled={q.locked}
          aria-pressed={isSelected}
          aria-describedby={hint}
        >
          {#if matched}
            <span class="tessera-matching-badge">
              {leftIdx + 1}
            </span>
          {/if}
          <span>{item.text}</span>
          {#if detail}
            <span class="tessera-sr-only">{detail}</span>
          {/if}
        </button>
      {/each}
    </div>
  </div>

  <!-- A description, not part of the name: a toggle keeps its name when
       pressed. -->
  <span id={hintId} hidden>Choose a match.</span>
  <span id={startHintId} hidden>Activate, then choose a match.</span>
  <p class="tessera-sr-only" aria-live="polite">
    {matches.size === pairs.length && !q.locked
      ? inQuiz
        ? 'All pairs matched.'
        : 'All pairs matched. Submit your answer below.'
      : ''}
  </p>

  <QuestionReview
    {q}
    correctLabel="All pairs matched correctly!"
    incorrectLabel="Some pairs are incorrect"
    {correctFeedback}
    {incorrectFeedback}
  >
    {#if !q.correct}
      <div class="tessera-question-answers">
        <p class="tessera-question-answers-title">Correct pairs:</p>
        {#each pairs as pair, i (i)}
          <p>{pair.left} → {pair.right}</p>
        {/each}
      </div>
    {/if}
  </QuestionReview>
</QuestionShell>

<style>
  @layer tessera {
    .tessera-matching-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: var(--tessera-spacing-lg);
    }

    .tessera-matching-column {
      display: flex;
      flex-direction: column;
      gap: var(--tessera-spacing-sm);
    }

    .tessera-matching-column-header {
      font-size: 0.75rem;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--tessera-text-light);
      padding-bottom: var(--tessera-spacing-sm);
      border-bottom: 1px solid var(--tessera-border);
    }

    .tessera-matching-item {
      display: flex;
      align-items: center;
      gap: var(--tessera-spacing-sm);
      padding: var(--tessera-spacing-md);
      border: 2px solid var(--tessera-border);
      border-radius: 8px;
      background: var(--tessera-bg);
      cursor: pointer;
      transition:
        border-color 0.2s,
        background 0.2s,
        transform 0.1s;
      font-size: 0.9375rem;
      color: var(--tessera-text);
      text-align: left;
      min-height: 44px;
    }

    .tessera-matching-item:hover:not(:disabled) {
      background: var(--tessera-bg-secondary);
    }

    .tessera-matching-item:hover:not(:disabled, .matched) {
      border-color: var(--tessera-primary-on-bg, var(--tessera-primary));
    }

    .tessera-matching-item.selected {
      border-color: var(--tessera-primary-on-bg, var(--tessera-primary));
      background: var(--tessera-primary-bg);
      transform: scale(1.02);
    }

    .tessera-matching-item.matched {
      border-color: var(--match-color);
      background: color-mix(in srgb, var(--match-color) 8%, transparent);
    }

    .tessera-matching-item:is(.correct, .incorrect) {
      border-color: var(--tessera-result-color);
      background: var(--tessera-result-bg);
    }

    .tessera-matching-item:disabled {
      cursor: default;
    }

    .tessera-matching-badge {
      flex-shrink: 0;
      width: 22px;
      height: 22px;
      border-radius: 50%;
      background: var(--match-color);
      color: #fff;
      font-size: 0.75rem;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    @media (max-width: 640px) {
      .tessera-matching-grid {
        grid-template-columns: 1fr;
        gap: var(--tessera-spacing-xl);
      }
    }
  }
</style>
