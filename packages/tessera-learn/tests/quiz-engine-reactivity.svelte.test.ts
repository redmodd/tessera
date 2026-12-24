// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { flushSync } from 'svelte';
import { isCorrect, type Interaction } from '../src/runtime/interaction.js';
import type { UseQuestionHandle } from '../src/runtime/hooks.svelte.js';
import type { QuizConfig } from '../src/runtime/types.js';
import { StandaloneQuestion } from '../src/runtime/standalone-question.svelte.js';
import {
  QuizEngine,
  type QuizEngineDeps,
} from '../src/runtime/quiz-engine.svelte.js';

function makeEngine(
  quizConfig: QuizConfig,
  restore?: QuizEngineDeps['restore'],
) {
  return new QuizEngine({
    quizConfig,
    passingScore: () => 70,
    report: () => {},
    onComplete: () => {},
    restore,
  });
}

function register(engine: QuizEngine, ...ids: string[]) {
  return ids.map((id) =>
    engine.registerQuestion({
      id,
      checkAnswer: () => true,
      interaction: (): Interaction => ({
        type: 'true-false',
        response: true,
        correct: true,
      }),
      restore: (response) => response,
    }),
  );
}

// A shell that reads the quiz above `{@render children()}` reads it before any question registers.
function track<T>(read: () => T) {
  const seen: T[] = [];
  const cleanup = $effect.root(() => {
    $effect(() => {
      seen.push(read());
    });
  });
  flushSync();
  return { seen, cleanup };
}

describe('a drawn attempt read before its questions register', () => {
  it('enables Submit once a saved draw is answered', async () => {
    const engine = makeEngine(
      { graded: true, shuffle: true },
      { attempts: 0, score: 0, responses: new Map(), drawn: ['b', 'a'] },
    );
    const { seen, cleanup } = track(() => engine.canSubmit);

    const handles = register(engine, 'a', 'b');
    await Promise.resolve();
    for (const q of handles) q.setAnswer(true);
    flushSync();

    expect(seen.at(-1)).toBe(true);
    cleanup();
  });

  it('clears restored once every saved answer comes back', () => {
    const engine = makeEngine(
      { graded: true, shuffle: true },
      {
        attempts: 1,
        score: 100,
        responses: new Map([
          ['a', true],
          ['b', true],
        ]),
        questionIds: ['b', 'a'],
      },
    );
    const { seen, cleanup } = track(() => engine.restored);

    register(engine, 'a', 'b');
    flushSync();

    expect(seen.at(-1)).toBe(false);
    cleanup();
  });
});

describe('inAttempt, read by an inline widget that renders only while it is true', () => {
  it('turns on for the drawn questions once the draw lands', async () => {
    const engine = makeEngine({ draw: 1 }, { attempts: 0, score: 0 });
    const handles = register(engine, 'a', 'b');
    const { seen, cleanup } = track(() => handles.map((q) => q.inAttempt));

    await Promise.resolve();
    flushSync();

    expect(seen[0]).toEqual([false, false]);
    expect(seen.at(-1)?.filter(Boolean)).toHaveLength(1);
    cleanup();
  });
});

const wrong = (): Interaction => ({
  type: 'true-false',
  response: false,
  correct: true,
});

describe('clearing a question from an effect', () => {
  it.each(['reset', 'setAnswer'] as const)(
    '%s() keeps an answer given afterwards',
    (clear) => {
      const engine = makeEngine({ graded: true });
      const [q] = register(engine, 'a');
      q.setAnswer(false);
      const { cleanup } = track(() => q[clear](undefined));
      expect(q.answer).toBeUndefined();

      q.setAnswer(true);
      flushSync();

      expect(q.answer).toBe(true);
      cleanup();
    },
  );

  it('reset() keeps an answer an incorrect-only retry keeps', () => {
    const engine = makeEngine({ retryMode: 'incorrect-only' });
    const q = engine.registerQuestion({ id: 'a', checkAnswer: () => null });
    const { cleanup } = track(() => q.reset());

    q.setAnswer('mine');
    flushSync();
    engine.submit();
    flushSync();
    engine.retry();
    flushSync();

    expect(q.answer).toBe('mine');
    cleanup();
  });

  it('reset() keeps a standalone answer submitted afterwards', () => {
    const q = new StandaloneQuestion(
      {
        id: 'a',
        response: wrong,
      },
      { report: () => {}, markScore: () => {} },
    );
    const { cleanup } = track(() => q.reset());
    q.setAnswer(false);
    q.submit();
    flushSync();

    expect(q.submitted).toBe(true);
    expect(q.answer).toBe(false);
    expect(q.retryCount).toBe(0);
    cleanup();
  });
});

describe('setting an answer from an effect', () => {
  it.each([
    ['a plain', {}],
    ['a shuffle', { shuffle: true }],
  ])(
    'leaves an answer %s quiz submits or keeps on retry',
    async (_, config) => {
      const engine = makeEngine({
        graded: true,
        retryMode: 'incorrect-only',
        ...config,
      });
      const [kept] = register(engine, 'a');
      const missed = engine.registerQuestion({
        id: 'b',
        checkAnswer: () => false,
        interaction: wrong,
      });
      await Promise.resolve();
      const { cleanup } = track(() => kept.setAnswer('default'));
      kept.setAnswer('changed');
      missed.setAnswer(false);
      engine.submit();
      flushSync();
      expect(kept.answer).toBe('changed');

      engine.retry();
      flushSync();
      expect(kept.isLockedCorrect).toBe(true);
      expect(kept.answer).toBe('changed');
      cleanup();
    },
  );
});

describe('submitting from an effect', () => {
  it('does not submit later, when the learner completes a refused answer', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const q: StandaloneQuestion = new StandaloneQuestion(
      {
        id: 'q1',
        initial: '',
        complete: () => q.answer !== '',
        response: () => ({ type: 'fill-in', response: String(q.answer) }),
      },
      { report: () => {}, markScore: () => {} },
    );
    const { cleanup } = track(() => q.submit());
    q.setAnswer('T');
    flushSync();
    expect(q.submitted).toBe(false);

    q.submit();
    expect(q.submitted).toBe(true);
    cleanup();
  });

  it('does not submit a quiz later, when the learner answers its last question', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const engine = makeEngine({ graded: true });
    const [q] = register(engine, 'a');
    const { cleanup } = track(() => engine.submit());
    q.setAnswer(true);
    flushSync();
    expect(q.submitted).toBe(false);

    engine.submit();
    expect(q.submitted).toBe(true);
    cleanup();
  });
});

describe('revealing feedback from an effect', () => {
  function makeSlider(initial?: number) {
    const engine = makeEngine({ graded: true, feedbackMode: 'immediate' });
    const q = engine.registerQuestion({
      id: 'a',
      checkAnswer: () => false,
      interaction: wrong,
      initial,
    });
    return { engine, q };
  }

  it('leaves the question unlocked after a retry', () => {
    const { engine, q } = makeSlider(5);
    q.setAnswer(8);
    const { cleanup } = track(() => engine.revealFeedback(q));
    expect(q.feedbackVisible).toBe(true);

    engine.submit();
    flushSync();
    engine.retry();
    flushSync();

    expect(q.answer).toBe(5);
    expect(q.locked).toBe(false);
    cleanup();
  });

  it('does not reveal later, when the learner answers a refused question', () => {
    const { engine, q } = makeSlider();
    const { cleanup } = track(() => engine.revealFeedback(q));
    q.setAnswer(8);
    flushSync();
    expect(q.locked).toBe(false);

    engine.revealFeedback(q);
    expect(q.locked).toBe(true);
    cleanup();
  });
});

describe.each(['quiz', 'standalone'])('commit() on a %s question', (kind) => {
  function makeNumber() {
    const report = vi.fn();
    const response = (): Interaction => ({
      type: 'numeric',
      response: q.answer as number,
      correct: { max: 10 },
    });
    const q: UseQuestionHandle =
      kind === 'standalone'
        ? new StandaloneQuestion(
            { id: 'a', response },
            { report, markScore: () => {} },
          )
        : new QuizEngine({
            quizConfig: { graded: true },
            passingScore: () => 70,
            report,
            onComplete: () => {},
          }).registerQuestion({
            id: 'a',
            checkAnswer: () => isCorrect(response()),
            interaction: response,
          });
    return { q, report };
  }

  it.each([null, undefined])('reports nothing for %s', (empty) => {
    const { q, report } = makeNumber();
    q.setAnswer(empty);
    q.commit();
    expect(report).not.toHaveBeenCalled();
  });

  it('does not report later answers when an effect calls it', () => {
    const { q, report } = makeNumber();
    q.setAnswer(5);
    const { cleanup } = track(() => q.commit());
    q.setAnswer(6);
    flushSync();
    expect(report).toHaveBeenCalledTimes(1);

    q.commit();
    expect(report).toHaveBeenCalledTimes(2);
    cleanup();
  });
});

describe.each(['plain', 'shuffle', 'standalone'])('%s question', (kind) => {
  async function makeQuestion(
    reset?: () => void,
    initial?: unknown,
  ): Promise<{
    q: UseQuestionHandle;
    shell: { submit(): void; retry(): void };
  }> {
    if (kind === 'standalone') {
      const q = new StandaloneQuestion(
        { id: 'a', response: wrong, reset, initial },
        { report: () => {}, markScore: () => {} },
      );
      return { q, shell: q };
    }
    const engine = makeEngine({ graded: true, shuffle: kind === 'shuffle' });
    const q = engine.registerQuestion({
      id: 'a',
      checkAnswer: () => false,
      interaction: wrong,
      reset,
      initial,
    });
    await Promise.resolve();
    return { q, shell: engine };
  }

  it('keeps a starting answer its reset option sets, on reset and retry', async () => {
    const { q, shell } = await makeQuestion(() => q.setAnswer(5));
    q.setAnswer(5);
    q.reset();
    expect(q.answer).toBe(5);

    q.setAnswer(8);
    q.reset();
    expect(q.answer).toBe(5);

    q.setAnswer(8);
    shell.submit();
    expect(q.submitted).toBe(true);
    expect(q.answer).toBe(8);

    shell.retry();
    expect(q.submitted).toBe(false);
    expect(q.answer).toBe(5);
    expect(q.answerComplete).toBe(true);
  });

  it('holds the answer it was given, not a reactive copy', async () => {
    const { q } = await makeQuestion();
    const answer = [1];
    q.setAnswer(answer);
    expect(q.answer).toBe(answer);
  });

  it('goes back to the `initial` it was given, not a reactive copy', async () => {
    const initial = [{ id: 'a' }];
    const { q, shell } = await makeQuestion(undefined, initial);
    q.setAnswer([]);
    q.reset();
    expect(q.answer).toBe(initial);

    q.setAnswer([]);
    shell.submit();
    shell.retry();
    expect(q.answer).toBe(initial);
  });

  it('is unlocked when retry runs its reset option', async () => {
    const seen: boolean[] = [];
    const { q, shell } = await makeQuestion(() =>
      seen.push(q.submitted, q.locked),
    );
    q.setAnswer(5);
    shell.submit();
    shell.retry();
    expect(seen).toEqual([false, false]);
  });

  it('stays submitted when an effect calls retry', async () => {
    const { q, shell } = await makeQuestion();
    const { cleanup } = track(() => shell.retry());
    q.setAnswer(5);
    shell.submit();
    flushSync();
    expect(q.submitted).toBe(true);
    expect(q.answer).toBe(5);
    cleanup();
  });

  it('settles when one effect resets and then sets the answer', async () => {
    const { q } = await makeQuestion();
    let value = $state(5);
    const { seen, cleanup } = track(() => {
      q.reset();
      q.setAnswer(value);
    });
    expect(seen).toHaveLength(1);

    value = 8;
    flushSync();
    expect(seen).toHaveLength(2);
    expect(q.answer).toBe(8);
    cleanup();
  });
});
