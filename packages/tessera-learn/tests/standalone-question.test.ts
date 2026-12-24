import { describe, it, expect, vi } from 'vitest';
import type { Interaction } from '../src/runtime/interaction.js';
import type { UseQuestionOptions } from '../src/runtime/hooks.svelte.js';
import {
  StandaloneQuestion,
  type StandaloneQuestionDeps,
} from '../src/runtime/standalone-question.svelte.js';

const right: Interaction = {
  type: 'true-false',
  response: true,
  correct: true,
};
const wrong: Interaction = {
  type: 'true-false',
  response: false,
  correct: true,
};

function make(
  opts: Partial<UseQuestionOptions> = {},
  saved?: StandaloneQuestionDeps['saved'],
) {
  const report = vi.fn();
  const markScore = vi.fn();
  const q = new StandaloneQuestion(
    { id: 'q1', response: () => right, initial: true, ...opts },
    { report, markScore, saved },
  );
  return { q, report, markScore };
}

describe('StandaloneQuestion', () => {
  it('submit reports once and marks the score', () => {
    const { q, report, markScore } = make();
    q.setAnswer(1);
    q.submit();
    q.submit();

    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith('q1', right, true, undefined);
    expect(markScore).toHaveBeenCalledTimes(1);
    expect(markScore).toHaveBeenCalledWith(100, expect.anything());
    expect(q.submitted).toBe(true);
    expect(q.correct).toBe(true);
    expect(q.answer).toBe(1);
    expect(q.locked).toBe(true);
    expect(q.feedbackVisible).toBe(true);
  });

  it('starts with its initial answer and goes back to it on reset and retry', () => {
    const { q } = make({ response: () => wrong, initial: 5 });
    expect(q.answer).toBe(5);
    q.setAnswer(6);
    q.reset();
    expect(q.answer).toBe(5);

    q.setAnswer(6);
    q.submit();
    q.setAnswer(7);
    expect(q.answer).toBe(6);
    q.retry();
    expect(q.answer).toBe(5);
  });

  it.each([
    ['no answer', { initial: undefined }],
    ['an emptied number input', { initial: null }],
    ['a half-built answer', { complete: () => false }],
  ])('submit does nothing with %s', (_, opts) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { q, report, markScore } = make(opts);
    q.submit();

    expect(q.submitted).toBe(false);
    expect(report).not.toHaveBeenCalled();
    expect(markScore).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('Gate your Submit button on q.answerComplete'),
    );
  });

  it('saves the response only for a widget that can restore it', () => {
    const plain = make();
    plain.q.submit();
    expect(plain.markScore).toHaveBeenCalledWith(100, {
      retries: 0,
      response: undefined,
      correct: true,
      unscored: false,
      final: false,
    });

    const restorable = make({ restore: () => {} });
    restorable.q.submit();
    expect(restorable.markScore).toHaveBeenCalledWith(100, {
      retries: 0,
      response: true,
      correct: true,
      unscored: false,
      final: false,
    });
  });

  it('marks 0 for a wrong answer and honors a score override', () => {
    const wrongQ = make({ response: () => wrong });
    wrongQ.q.submit();
    expect(wrongQ.q.correct).toBe(false);
    expect(wrongQ.report).toHaveBeenCalledWith('q1', wrong, false, undefined);
    expect(wrongQ.markScore).toHaveBeenCalledWith(0, expect.anything());

    const scored = make({ response: () => wrong, score: () => 40 });
    scored.q.submit();
    expect(scored.markScore).toHaveBeenCalledWith(40, expect.anything());
  });

  it('reports correct=null when the interaction has no correct answer', () => {
    const likert: Interaction = { type: 'likert', response: 'agree' };
    const { q, report, markScore } = make({ response: () => likert });
    q.submit();

    expect(report).toHaveBeenCalledWith('q1', likert, null, undefined);
    expect(markScore).toHaveBeenCalledWith(
      100,
      expect.objectContaining({ correct: null, unscored: true }),
    );
    expect(q.correct).toBe(null);
  });

  it('submit is a no-op while there is no response', () => {
    const { q, report, markScore } = make({
      response: () => undefined,
    });
    q.submit();

    expect(q.submitted).toBe(false);
    expect(report).not.toHaveBeenCalled();
    expect(markScore).not.toHaveBeenCalled();
  });

  it('commit reports each distinct answer once and submit reports the final one', () => {
    let current = wrong;
    const { q, report, markScore } = make({ response: () => current });
    q.commit();
    q.commit();
    expect(report).toHaveBeenCalledTimes(1);

    current = right;
    q.submit();
    q.commit();

    expect(report).toHaveBeenCalledTimes(2);
    expect(report).toHaveBeenLastCalledWith('q1', right, true, undefined);
    expect(markScore).toHaveBeenCalledWith(100, expect.anything());
  });

  it('methods work unbound', () => {
    const { q, report } = make({ maxRetries: 1, response: () => wrong });
    const { setAnswer, submit, retry, reset, commit, setRender } = q;
    setAnswer('a');
    commit();
    submit();
    retry();
    reset();
    setRender();

    expect(report).toHaveBeenCalledTimes(1);
    expect(q.retryCount).toBe(1);
  });

  it('reset before a submit clears the answer without using a retry', () => {
    const userReset = vi.fn();
    const { q } = make({
      initial: undefined,
      maxRetries: 1,
      reset: userReset,
    });
    q.setAnswer('a');
    q.reset();

    expect(q.answer).toBe(undefined);
    expect(q.retryCount).toBe(0);
    expect(userReset).toHaveBeenCalledTimes(1);
  });

  it('retry before a submit is a no-op', () => {
    const userReset = vi.fn();
    const { q } = make({ maxRetries: 1, reset: userReset });
    q.retry();

    expect(q.retryCount).toBe(0);
    expect(q.canRetry).toBe(false);
    expect(userReset).not.toHaveBeenCalled();
  });

  it.each(['retry', 'reset'] as const)(
    '%s after a submit resets, reports afresh and stops at maxRetries',
    (method) => {
      const userReset = vi.fn();
      const { q, report } = make({
        maxRetries: 1,
        reset: userReset,
        response: () => wrong,
      });
      q.submit();
      expect(q.canRetry).toBe(true);

      q[method]();
      expect(q.submitted).toBe(false);
      expect(q.correct).toBe(null);
      expect(q.answer).toBe(true);
      expect(q.retryCount).toBe(1);
      expect(q.canRetry).toBe(false);
      expect(userReset).toHaveBeenCalledTimes(1);

      q.submit();
      q[method]();
      expect(q.retryCount).toBe(1);
      expect(q.submitted).toBe(true);
      expect(userReset).toHaveBeenCalledTimes(1);
      expect(report).toHaveBeenCalledTimes(2);
    },
  );

  it('cannot retry a correct answer', () => {
    const userReset = vi.fn();
    const { q } = make({ reset: userReset });
    q.submit();
    expect(q.canRetry).toBe(false);

    q.retry();
    q.reset();
    expect(q.submitted).toBe(true);
    expect(q.retryCount).toBe(0);
    expect(userReset).not.toHaveBeenCalled();
  });

  it('locks on a full score, not on correctness', () => {
    const essay = make({
      response: () => ({ type: 'long-fill-in', response: 'long enough' }),
      score: () => 100,
    }).q;
    essay.submit();
    expect(essay.isLockedCorrect).toBe(true);
    expect(essay.canRetry).toBe(false);

    const partial = make({ score: () => 40 }).q;
    partial.submit();
    expect(partial.isLockedCorrect).toBe(false);
    expect(partial.canRetry).toBe(true);
  });

  it('locks on the score progress records, so a non-finite one counts as 0', () => {
    const { q, markScore } = make({ score: () => Infinity, maxRetries: 1 });
    q.submit();
    expect(markScore).toHaveBeenCalledWith(0, expect.anything());
    expect(q.isLockedCorrect).toBe(false);
    expect(q.canRetry).toBe(true);
  });

  it('stays unsubmitted when recording the score throws', () => {
    const error = new Error('storage');
    const report = vi.fn();
    const throwing = new StandaloneQuestion(
      { id: 'q1', response: () => right, initial: true },
      {
        report,
        markScore: () => {
          throw error;
        },
      },
    );
    expect(() => throwing.submit()).toThrow(error);
    expect(report).not.toHaveBeenCalled();
    expect(throwing.submitted).toBe(false);
    expect(throwing.correct).toBe(null);
    expect(throwing.isLockedCorrect).toBe(false);
  });

  it('offers no retry on an answer with no correct response', () => {
    const { q } = make({
      response: () => ({ type: 'likert', response: 'agree' }),
    });
    q.submit();
    expect(q.canRetry).toBe(false);
    expect(q.isLockedCorrect).toBe(false);

    q.retry();
    expect(q.submitted).toBe(true);
  });

  it('scores an answer with no correct response by score()', () => {
    const { q, markScore } = make({
      response: () => ({ type: 'likert', response: 'agree' }),
      score: () => 40,
    });
    q.submit();

    expect(markScore).toHaveBeenCalledWith(
      40,
      expect.objectContaining({ correct: null, unscored: false }),
    );
    expect(q.canRetry).toBe(true);
  });

  it('maxRetries: 0 means canRetry is false from the start', () => {
    const { q } = make({ maxRetries: 0, response: () => wrong });
    expect(q.canRetry).toBe(false);
    q.submit();
    expect(q.canRetry).toBe(false);
    q.retry();

    expect(q.retryCount).toBe(0);
    expect(q.submitted).toBe(true);
  });

  it('isLockedCorrect once a correct answer is submitted', () => {
    const { q } = make();
    expect(q.isLockedCorrect).toBe(false);
    q.submit();
    expect(q.isLockedCorrect).toBe(true);

    const wrongQ = make({ maxRetries: 0, response: () => wrong });
    wrongQ.q.submit();
    expect(wrongQ.q.isLockedCorrect).toBe(false);
  });

  it('answerComplete needs an answer and defaults complete to true', () => {
    const { q } = make({ initial: undefined });
    expect(q.answerComplete).toBe(false);
    q.setAnswer(null);
    expect(q.answerComplete).toBe(false);
    q.setAnswer('a');
    expect(q.answerComplete).toBe(true);

    let done = false;
    const gated = make({ complete: () => done }).q;
    gated.setAnswer('a');
    expect(gated.answerComplete).toBe(false);
    done = true;
    expect(gated.answerComplete).toBe(true);
  });

  describe('restored from a saved result', () => {
    it('starts submitted, with the saved retries counted against maxRetries', () => {
      const { q, markScore, report } = make(
        { maxRetries: 1, response: () => wrong },
        { score: 0, retries: 1, correct: false },
      );

      expect(q.submitted).toBe(true);
      expect(q.feedbackVisible).toBe(true);
      expect(q.correct).toBe(false);
      expect(q.retryCount).toBe(1);
      expect(q.canRetry).toBe(false);

      q.retry();
      q.submit();
      expect(markScore).not.toHaveBeenCalled();
      expect(report).not.toHaveBeenCalled();
    });

    it('keeps a full score locked', () => {
      const userReset = vi.fn();
      const { q, markScore } = make(
        { reset: userReset, response: () => wrong },
        { score: 100, retries: 0, correct: true },
      );

      q.retry();
      q.reset();
      q.submit();

      expect(q.isLockedCorrect).toBe(true);
      expect(q.correct).toBe(true);
      expect(q.canRetry).toBe(false);
      expect(userReset).not.toHaveBeenCalled();
      expect(markScore).not.toHaveBeenCalled();
    });

    it('hands the saved answer to restore()', () => {
      const restore = vi.fn();
      const { q } = make(
        { restore },
        { score: 100, retries: 2, correct: true, response: true },
      );

      expect(restore).toHaveBeenCalledWith(true);
      expect(q.answer).toBe(true);
      expect(q.retryCount).toBe(2);
    });

    it('holds what restore() returns as the answer', () => {
      const { q } = make(
        { restore: (response) => Number((response as string[])[0]) },
        { score: 0, retries: 0, correct: false, response: ['2'] },
      );

      expect(q.answer).toBe(2);
    });

    it('reports nothing on commit()', () => {
      const { q, report } = make(
        { restore: () => {} },
        { score: 100, retries: 0, correct: true, response: true },
      );

      q.commit();

      expect(report).not.toHaveBeenCalled();
    });

    it('offers a retry on a restored wrong answer and counts on from the saved retries', () => {
      const { q, markScore } = make(
        { maxRetries: 2, response: () => wrong, restore: () => {} },
        { score: 0, retries: 1, correct: false, response: false },
      );
      expect(q.canRetry).toBe(true);

      q.retry();
      q.submit();

      expect(markScore).toHaveBeenCalledWith(0, {
        retries: 2,
        response: false,
        correct: false,
        unscored: false,
        final: true,
      });
      expect(q.canRetry).toBe(false);
    });

    it("keeps the submit's verdict, whatever the widget holds since", () => {
      const response = vi.fn(() => wrong);
      const { q } = make(
        { response, restore: () => {} },
        { score: 100, retries: 0, correct: true, response: true },
      );

      expect(q.correct).toBe(true);
      expect(q.isLockedCorrect).toBe(true);
      expect(response).not.toHaveBeenCalled();
    });

    it('keeps a verdict that a custom score() does not give', () => {
      const { q } = make(
        { score: () => 80 },
        { score: 80, retries: 0, correct: true },
      );

      expect(q.submitted).toBe(true);
      expect(q.correct).toBe(true);
      expect(q.canRetry).toBe(true);
    });

    it('has no verdict when the submit had no correct answer to judge by', () => {
      const { q } = make({}, { score: 100, retries: 0, correct: null });

      expect(q.submitted).toBe(true);
      expect(q.correct).toBe(null);
      expect(q.canRetry).toBe(false);
      expect(q.isLockedCorrect).toBe(false);
    });

    it('offers no retry on a scored answer once score() is removed', () => {
      const { q } = make({}, { score: 40, retries: 0, correct: null });

      expect(q.canRetry).toBe(false);
      expect(q.isLockedCorrect).toBe(false);
    });

    it('shows no answer when the widget has no restore()', () => {
      const { q } = make(
        {},
        { score: 40, retries: 0, correct: false, response: true },
      );

      expect(q.submitted).toBe(true);
      expect(q.answer).toBe(undefined);
      expect(q.correct).toBe(false);
    });

    it('shows no answer when restore() throws, rather than failing the mount', () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { q } = make(
        {
          restore: () => {
            throw new ReferenceError('state');
          },
        },
        { score: 100, retries: 0, correct: true, response: true },
      );

      expect(q.isLockedCorrect).toBe(true);
      expect(q.answer).toBe(undefined);
      expect(error).toHaveBeenCalledWith(
        expect.stringContaining('declare the state it writes above'),
        expect.any(ReferenceError),
      );
    });

    it('does not blame declaration order when restore() rejects a stale answer', () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      make(
        {
          restore: () => {
            throw new RangeError('stale');
          },
        },
        { score: 100, retries: 0, correct: true, response: true },
      );

      expect(error).toHaveBeenCalledWith(
        expect.stringMatching(/restore\(\) threw(?!.*declare the state)/),
        expect.any(RangeError),
      );
    });
  });
});
