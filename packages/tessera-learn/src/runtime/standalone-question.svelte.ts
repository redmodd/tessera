import { untrack } from 'svelte';
import { isCorrect, restoreResponse, type Interaction } from './interaction.js';
import type { UseQuestionHandle, UseQuestionOptions } from './hooks.svelte.js';
import type { QuizEngineDeps } from './quiz-engine.svelte.js';
import {
  clampScore,
  isUnscored,
  retriesLeft,
  type StandaloneRestore,
  type StandaloneSubmit,
} from './progress.svelte.js';

export interface StandaloneQuestionDeps extends Pick<QuizEngineDeps, 'report'> {
  markScore: (score: number, submit: StandaloneSubmit) => void;
  /**
   * What this question last submitted, on this mount's page. The handle starts
   * submitted with it; a retry clicked but not resubmitted is not part of it.
   */
  saved?: StandaloneRestore;
}

export class StandaloneQuestion implements UseQuestionHandle {
  readonly mode = 'standalone';
  readonly render = undefined;

  #opts: UseQuestionOptions;
  #initial: unknown;
  #deps: StandaloneQuestionDeps;

  #submitted = $state(false);
  #correct = $state<boolean | null>(null);
  #score = $state(0);
  #retryCount = $state(0);
  #answer = $state.raw<unknown>(undefined);
  #reported: string | null = null;

  constructor(opts: UseQuestionOptions, deps: StandaloneQuestionDeps) {
    this.#opts = opts;
    this.#deps = deps;
    this.#initial = opts.initial;
    this.#answer = this.#initial;
    const { saved } = deps;
    if (!saved) return;
    this.#submitted = true;
    this.#score = saved.score;
    this.#retryCount = saved.retries;
    this.#correct = saved.correct;
    this.#answer = restoreResponse(opts, saved.response);
  }

  get id(): string {
    return this.#opts.id;
  }

  get submitted(): boolean {
    return this.#submitted;
  }

  readonly inAttempt = true;

  get correct(): boolean | null {
    return this.#correct;
  }

  get answer(): unknown {
    return this.#answer;
  }

  get #answered(): boolean {
    // `bind:value` gives null for an emptied number input.
    return this.#answer != null;
  }

  get answerComplete(): boolean {
    return this.#answered && (this.#opts.complete?.() ?? true);
  }

  get feedbackVisible(): boolean {
    return this.#submitted;
  }

  get locked(): boolean {
    return this.#submitted;
  }

  get isLockedCorrect(): boolean {
    return (
      this.#submitted && this.#score >= 100 && !this.#unscored(this.#correct)
    );
  }

  get canRetry(): boolean {
    return (
      this.#submitted &&
      this.#score < 100 &&
      !this.#unscored(this.#correct) &&
      this.#retriesLeft
    );
  }

  #unscored(correct: boolean | null): boolean {
    return isUnscored(correct, !!this.#opts.score);
  }

  get #retriesLeft(): boolean {
    return retriesLeft(this.#retryCount, this.#opts.maxRetries);
  }

  get retryCount(): number {
    return this.#retryCount;
  }

  setAnswer = (answer: unknown): void => {
    // An effect that sets an answer mustn't rerun when the question locks.
    if (untrack(() => this.locked)) return;
    this.#answer = answer;
  };

  commit = (): void => {
    // An effect that commits an answer mustn't rerun, and report, on the next one.
    untrack(() => {
      // A submitted answer is already reported, in this visit or an earlier one.
      if (this.#submitted || !this.answerComplete) return;
      const response = this.#opts.response();
      if (response) this.#report(response, isCorrect(response));
    });
  };

  submit = (): void => {
    // An effect whose submit is refused mustn't rerun, and submit, on the next answer.
    untrack(() => this.#submit());
  };

  #submit(): void {
    if (this.#submitted) return;
    if (!this.answerComplete) {
      console.warn(
        `[tessera] useQuestion("${this.id}"): submit() ran with an unanswered or half-built ` +
          'answer, so nothing was scored. Gate your Submit button on q.answerComplete.',
      );
      return;
    }
    const response = this.#opts.response();
    if (!response) return;
    const correct = isCorrect(response);
    const unscored = this.#unscored(correct);
    // An unscored answer's 100 is a placeholder the page score leaves out.
    const score = clampScore(
      this.#opts.score?.() ?? (correct === false ? 0 : 100),
    );

    this.#deps.markScore(score, {
      retries: this.#retryCount,
      response: this.#opts.restore ? response.response : undefined,
      correct,
      unscored,
      final: !this.#retriesLeft,
    });
    this.#report(response, correct);

    this.#correct = correct;
    this.#score = score;
    this.#submitted = true;
  }

  reset = (): void => {
    // An effect that resets a question mustn't rerun, and retry it, on submit.
    untrack(() => {
      if (this.#submitted) this.retry();
      else this.#clear();
    });
  };

  retry = (): void => {
    untrack(() => {
      if (!this.canRetry) return;
      this.#retryCount++;
      this.#clear();
    });
  };

  setRender = (): void => {};

  #report(response: Interaction, correct: boolean | null): void {
    const fingerprint = JSON.stringify(response);
    if (this.#reported === fingerprint) return;
    this.#deps.report(this.#opts.id, response, correct, this.#opts.text);
    this.#reported = fingerprint;
  }

  #clear(): void {
    this.#submitted = false;
    this.#correct = null;
    this.#score = 0;
    this.#answer = this.#initial;
    this.#reported = null;
    this.#opts.reset?.();
  }
}
