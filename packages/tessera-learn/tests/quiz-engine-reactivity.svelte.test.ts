// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { flushSync } from 'svelte';
import type { Interaction } from '../src/runtime/interaction.js';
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
  report: QuizEngineDeps['report'] = () => {},
) {
  return new QuizEngine({
    quizConfig,
    passingScore: () => 70,
    report,
    onComplete: () => {},
    restore,
  });
}

function register(engine: QuizEngine, ...ids: string[]) {
  return ids.map((id) =>
    engine.registerQuestion({
      id,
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
  it('setAnswer() keeps an answer given afterwards', () => {
    const engine = makeEngine({ graded: true });
    const [q] = register(engine, 'a');
    q.setAnswer(false);
    const { cleanup } = track(() => q.setAnswer(undefined));
    expect(q.answer).toBeUndefined();

    q.setAnswer(true);
    flushSync();

    expect(q.answer).toBe(true);
    cleanup();
  });

  it('reset() keeps an answer an incorrect-only retry keeps', () => {
    const engine = makeEngine({ retryMode: 'incorrect-only' });
    const q = engine.registerQuestion({
      id: 'a',
      interaction: () => ({ type: 'long-fill-in', response: 'x' }),
    });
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

describe('a submit that throws', () => {
  function setup(throwOn: 'response' | 'report') {
    let failing = true;
    const failIf = (source: typeof throwOn, id: string) => {
      if (failing && source === throwOn && id === 'b') throw new Error('boom');
    };
    const report = vi.fn((id: string) => failIf('report', id));
    const engine = makeEngine({}, undefined, report);
    const [a, b] = ['a', 'b'].map((id) => {
      const q: UseQuestionHandle = engine.registerQuestion({
        id,
        interaction: () => {
          failIf('response', id);
          return {
            type: 'true-false',
            response: q.answer === true,
            correct: true,
          };
        },
      });
      return q;
    });
    return { engine, a, b, report, recover: () => (failing = false) };
  }

  it.each(['response', 'report'] as const)(
    'scores and reports the corrected answers when the %s threw',
    (throwOn) => {
      const { engine, a, b, report, recover } = setup(throwOn);
      a.setAnswer(false);
      b.setAnswer(false);
      expect(() => engine.submit()).toThrow('boom');
      expect(a.locked).toBe(false);
      expect(report).toHaveBeenCalledTimes(throwOn === 'response' ? 0 : 2);

      recover();
      a.setAnswer(true);
      b.setAnswer(true);
      engine.submit();

      expect(a.correct).toBe(true);
      expect(engine.score).toBe(100);
      for (const id of ['a', 'b']) {
        const last = report.mock.calls.filter((c) => c[0] === id).at(-1);
        expect(last?.slice(1, 3)).toMatchObject([{ response: true }, true]);
      }
    },
  );
});

describe('a feedback reveal that throws', () => {
  it('leaves the question editable', () => {
    const engine = makeEngine({ feedbackMode: 'immediate' });
    const q: UseQuestionHandle = engine.registerQuestion({
      id: 'a',
      interaction: () => {
        if (q.answer !== true) throw new Error('boom');
        return { type: 'true-false', response: true, correct: true };
      },
    });
    q.setAnswer(false);
    expect(() => engine.revealFeedback(engine.questions[0])).toThrow('boom');
    expect(q.locked).toBe(false);

    q.setAnswer(true);
    engine.revealFeedback(engine.questions[0]);
    expect(q.locked).toBe(true);
    engine.submit();
    expect(engine.score).toBe(100);
  });
});

describe('an incorrect-only retry that throws', () => {
  it('judges every restored answer again on the next retry', () => {
    const engine = makeEngine(
      { retryMode: 'incorrect-only' },
      {
        attempts: 1,
        score: 50,
        responses: new Map([
          ['a', true],
          ['b', false],
        ]),
      },
    );
    let correct = true;
    let failing = true;
    const a = engine.registerQuestion({
      id: 'a',
      interaction: () => ({ type: 'true-false', response: true, correct }),
      restore: (response) => response,
    });
    engine.registerQuestion({
      id: 'b',
      interaction: () => {
        if (failing) throw new Error('boom');
        return wrong();
      },
      restore: (response) => response,
    });
    expect(() => engine.retry()).toThrow('boom');

    failing = false;
    correct = false;
    engine.retry();
    expect(a.locked).toBe(false);
  });
});

class Reading {
  type = 'numeric' as const;
  correct = { min: 7 };
  get response() {
    return 8;
  }
}

class Bounds {
  get min() {
    return 7;
  }
  get max() {
    return 9;
  }
}

class Option {
  #id: string;
  constructor(id: string) {
    this.#id = id;
  }
  get id() {
    return this.#id;
  }
  get text() {
    return `Option ${this.#id}`;
  }
}

describe('a response that is a class instance with getters', () => {
  it('is scored and reported', () => {
    const report = vi.fn();
    const engine = makeEngine({}, undefined, report);
    const q = engine.registerQuestion({
      id: 'a',
      interaction: () => new Reading(),
    });
    q.setAnswer(8);
    engine.submit();

    expect(engine.score).toBe(100);
    expect(report.mock.calls[0][1]).toEqual({
      type: 'numeric',
      response: 8,
      correct: { min: 7 },
    });
  });

  it('is scored on the value reported when each read gives a new one', () => {
    const report = vi.fn();
    const engine = makeEngine({}, undefined, report);
    let reads = 0;
    const q = engine.registerQuestion({
      id: 'a',
      interaction: () => ({
        type: 'numeric',
        get response() {
          return ++reads;
        },
        correct: { min: 2 },
      }),
    });
    q.setAnswer(1);
    engine.submit();

    expect(report.mock.calls[0][1].response).toBe(1);
    expect(report.mock.calls[0][2]).toBe(false);
    expect(engine.score).toBe(0);
  });

  it('is scored on the bounds of a range with getters', () => {
    const report = vi.fn();
    const engine = makeEngine({}, undefined, report);
    const q = engine.registerQuestion({
      id: 'a',
      interaction: () => ({
        type: 'numeric',
        response: 0,
        correct: new Bounds(),
      }),
    });
    q.setAnswer(0);
    engine.submit();

    expect(engine.score).toBe(0);
    const { min, max } = report.mock.calls[0][1].correct;
    expect([min, max]).toEqual([7, 9]);
  });

  it('is reported with the ids and text of options with getters', () => {
    const report = vi.fn();
    const engine = makeEngine({}, undefined, report);
    const choice = engine.registerQuestion({
      id: 'a',
      interaction: () => ({
        type: 'choice',
        response: ['x'],
        options: [new Option('x'), 'y'],
      }),
    });
    const matching = engine.registerQuestion({
      id: 'b',
      interaction: () => ({
        type: 'matching',
        response: [['l', 'r']],
        optionPairs: { left: [new Option('l')], right: [new Option('r')] },
      }),
    });
    choice.setAnswer('x');
    matching.setAnswer('l');
    engine.submit();

    const read = ({ id, text }: Option) => [id, text];
    const { options } = report.mock.calls[0][1];
    const { left, right } = report.mock.calls[1][1].optionPairs;
    expect(read(options[0])).toEqual(['x', 'Option x']);
    expect(read(left[0])).toEqual(['l', 'Option l']);
    expect(read(right[0])).toEqual(['r', 'Option r']);
  });
});

describe('a widget that reorders its own array after feedback locks it', () => {
  it('is scored and reported on the order it had', () => {
    const report = vi.fn();
    const engine = makeEngine({ feedbackMode: 'immediate' }, undefined, report);
    const order = $state(['b', 'a']);
    const q = engine.registerQuestion({
      id: 'a',
      interaction: () => ({
        type: 'sequencing',
        response: order,
        correct: ['a', 'b'],
      }),
    });
    q.setAnswer(order);
    engine.revealFeedback(q);
    order.reverse();
    engine.submit();

    expect(engine.score).toBe(0);
    expect(report.mock.calls[0][1].response).toEqual(['b', 'a']);
  });
});

describe('a widget that fills its response after feedback shows', () => {
  it('is scored and reported on that response', () => {
    const report = vi.fn();
    const engine = makeEngine({ feedbackMode: 'immediate' }, undefined, report);
    let value: boolean | undefined = undefined;
    const q = engine.registerQuestion({
      id: 'a',
      interaction: () =>
        value === undefined
          ? undefined
          : { type: 'true-false', response: value, correct: true },
    });
    q.setAnswer(true);
    engine.revealFeedback(q);
    expect(q.locked).toBe(true);

    value = true;
    engine.submit();
    expect(engine.score).toBe(100);
    expect(report).toHaveBeenCalledTimes(1);
  });
});

describe('revealing feedback from an effect', () => {
  function makeSlider(initial?: number) {
    const engine = makeEngine({ graded: true, feedbackMode: 'immediate' });
    const q = engine.registerQuestion({
      id: 'a',
      interaction: wrong,
      initial: () => initial,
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

  it('settles when the effect also reads the question', () => {
    const { engine, q } = makeSlider();
    q.setAnswer(8);
    const { cleanup } = track(() => {
      void q.correct;
      engine.revealFeedback(q);
    });
    expect(q.locked).toBe(true);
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
  function makeNumber(
    options: { initial?: unknown; complete?: () => boolean } = {},
  ) {
    const report = vi.fn();
    const response = (): Interaction => ({
      type: 'numeric',
      response: q.answer as number,
      correct: { max: 10 },
    });
    const q: UseQuestionHandle =
      kind === 'standalone'
        ? new StandaloneQuestion(
            { id: 'a', response, ...options },
            { report, markScore: () => {} },
          )
        : makeEngine({ graded: true }, undefined, report).registerQuestion({
            id: 'a',
            interaction: response,
            ...options,
            initial: () => options.initial,
          });
    return { q, report };
  }

  it.each([null, undefined])('reports nothing for %s', (empty) => {
    const { q, report } = makeNumber();
    q.setAnswer(empty);
    q.commit();
    expect(report).not.toHaveBeenCalled();
  });

  it('reports nothing until the answer is complete', () => {
    let complete = false;
    const { q, report } = makeNumber({ initial: 5, complete: () => complete });
    q.commit();
    q.setAnswer(6);
    q.commit();
    expect(report).not.toHaveBeenCalled();

    complete = true;
    q.commit();
    expect(report).toHaveBeenCalledTimes(1);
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
      interaction: wrong,
      reset,
      initial: () => initial,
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
