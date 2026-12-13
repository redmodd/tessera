<script>
  import { useQuestion } from '../runtime/hooks.svelte.js';
  import { indexOptions, savedIndex } from './util.js';
  import { questionOptions } from './question.js';
  import QuestionShell from './QuestionShell.svelte';
  import QuestionReview from './QuestionReview.svelte';
  import ResultIcon from './ResultIcon.svelte';

  /**
   * @type {import('./question.js').QuestionProps & {
   *   options: string[];
   *   correct: number;
   *   optionFeedback?: string[];
   *   correctFeedback?: string;
   *   incorrectFeedback?: string;
   * }}
   */
  let {
    question,
    options,
    correct,
    correctFeedback = '',
    incorrectFeedback = '',
    optionFeedback = [],
    ...rest
  } = $props();

  let selectedOption = $state(null);
  const chosenFeedback = $derived(optionFeedback[selectedOption]);

  const componentId = $props.id();
  const groupId = `mc-${componentId}`;

  const q = useQuestion(
    questionOptions(() => ({ question, ...rest }), {
      response: () => ({
        type: 'choice',
        response: selectedOption !== null ? [String(selectedOption)] : [],
        correct: [String(correct)],
        options: indexOptions(options),
      }),
      reset: () => {
        selectedOption = null;
      },
      restore: (response) => {
        selectedOption = savedIndex(response[0], options);
        return selectedOption;
      },
    }),
  );

  // Enter picks the focused option as Space does, matching screen reader
  // browse modes that activate a radio on Enter.
  function selectOnEnter(e) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    e.currentTarget.click();
  }

  function getOptionClass(optIndex) {
    if (!q.feedbackVisible) return '';
    if (optIndex === correct) return 'correct';
    if (optIndex === selectedOption) return 'incorrect';
    return '';
  }
</script>

<QuestionShell {q} class="tessera-mc">
  <p class="tessera-mc-question" id="{groupId}-label">{question}</p>

  <div
    class="tessera-mc-options"
    role="radiogroup"
    aria-labelledby="{groupId}-label"
  >
    {#each options as option, i (i)}
      {@const optionId = `${groupId}-opt-${i}`}
      {@const isSelected = selectedOption === i}
      {@const stateClass = getOptionClass(i)}
      <label
        class="tessera-mc-option {stateClass}"
        class:selected={isSelected}
        for={optionId}
      >
        <input
          type="radio"
          id={optionId}
          name={groupId}
          value={i}
          bind:group={selectedOption}
          disabled={q.locked}
          onchange={() => q.setAnswer(i)}
          onkeydown={selectOnEnter}
        />
        <span class="tessera-mc-option-text">{option}</span>
        {#if stateClass}
          <span class="tessera-mc-option-icon">
            <ResultIcon kind={stateClass} />
          </span>
          <span class="tessera-sr-only">({stateClass})</span>
        {/if}

        {#if q.feedbackVisible && optionFeedback[i]}
          <!-- The result below repeats the chosen option's feedback. -->
          <span
            class="tessera-mc-feedback {stateClass}"
            aria-hidden={isSelected ? 'true' : undefined}
          >
            {optionFeedback[i]}
          </span>
        {/if}
      </label>
    {/each}
  </div>

  <QuestionReview
    {q}
    correctFeedback={chosenFeedback ? '' : correctFeedback}
    incorrectFeedback={chosenFeedback ? '' : incorrectFeedback}
  >
    {#if chosenFeedback}
      <span class="tessera-sr-only">{chosenFeedback}</span>
    {/if}
  </QuestionReview>
</QuestionShell>

<style>
  @layer tessera {
    .tessera-mc-question {
      font-size: 1.125rem;
      font-weight: 600;
      margin-bottom: var(--tessera-spacing-lg);
      color: var(--tessera-text);
    }

    .tessera-mc-options {
      display: flex;
      flex-direction: column;
      gap: var(--tessera-spacing-sm);
    }

    .tessera-mc-option {
      display: flex;
      align-items: flex-start;
      gap: var(--tessera-spacing-md);
      padding: var(--tessera-spacing-md);
      border: 2px solid var(--tessera-border);
      border-radius: 8px;
      cursor: pointer;
      transition:
        border-color 0.2s,
        background 0.2s;
      flex-wrap: wrap;
      min-height: 44px;
    }

    .tessera-mc-option:hover:not(:has(input:disabled)) {
      border-color: var(--tessera-primary-on-bg, var(--tessera-primary));
      background: var(--tessera-bg-secondary);
    }

    .tessera-mc-option.selected {
      border-color: var(--tessera-primary-on-bg, var(--tessera-primary));
      background: var(--tessera-primary-bg);
    }

    .tessera-mc-option.correct {
      border-color: var(--tessera-success);
      background: var(--tessera-success-bg);
    }

    .tessera-mc-option.incorrect {
      border-color: var(--tessera-error);
      background: var(--tessera-error-bg);
    }

    .tessera-mc-option input {
      flex-shrink: 0;
      width: 20px;
      height: 20px;
      margin-top: 2px;
      position: relative;
      appearance: none;
      border: 2px solid var(--tessera-border);
      border-radius: 50%;
      /* Firefox tints disabled radios white. */
      background: none;
      color: var(--tessera-primary-on-bg, var(--tessera-primary));
      cursor: inherit;
      transition: border-color 0.2s;
    }

    .tessera-mc-option input:checked {
      border-color: currentcolor;
    }

    /* Not the input's own background, which course CSS for inputs can cover. */
    .tessera-mc-option input:checked::after {
      content: '';
      position: absolute;
      inset: 3px;
      border-radius: 50%;
      background: currentcolor;
    }

    .tessera-mc-option.correct :is(input, .tessera-mc-option-icon) {
      border-color: currentcolor;
      color: var(--tessera-success);
    }

    .tessera-mc-option.incorrect :is(input, .tessera-mc-option-icon) {
      color: var(--tessera-error);
    }

    .tessera-mc-option-icon {
      align-self: center;
    }

    /* Forced colors drop the state colors and keep only system ones. */
    @media (forced-colors: active) {
      .tessera-mc-option input:checked::after {
        background: CanvasText;
      }
    }

    .tessera-mc-option-text {
      flex: 1;
      min-width: 0;
      overflow-wrap: break-word;
      line-height: 1.5;
      color: var(--tessera-text);
    }

    .tessera-mc-feedback {
      width: 100%;
      font-size: 0.875rem;
      padding: var(--tessera-spacing-sm) 0 0
        calc(20px + var(--tessera-spacing-md));
      line-height: 1.4;
    }

    .tessera-mc-feedback.correct {
      color: var(--tessera-success);
    }

    .tessera-mc-feedback.incorrect {
      color: var(--tessera-error);
    }
  }
</style>
