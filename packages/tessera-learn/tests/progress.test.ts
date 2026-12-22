import { describe, it, expect, vi } from 'vitest';
import {
  ProgressState,
  weightedScore,
} from '../src/runtime/progress.svelte.js';
import { createManifest, createConfig } from './helpers.js';

const UNSCORED = { correct: null, unscored: true };

describe('weightedScore', () => {
  it('rounds to 2 decimal places, halves up despite float drift', () => {
    expect(weightedScore([{ score: 68.335, weight: 1 }])).toBe(68.34);
  });
});

// ---------- ProgressState ----------

describe('ProgressState', () => {
  describe('markVisited', () => {
    it('adds page index to visited set', () => {
      const progress = new ProgressState(createManifest(6), createConfig());
      progress.markVisited(0);
      expect(progress.visitedPages.has(0)).toBe(true);
    });

    it('is idempotent', () => {
      const progress = new ProgressState(createManifest(6), createConfig());
      progress.markVisited(0);
      progress.markVisited(0);
      expect(progress.visitedPages.size).toBe(1);
    });

    it('tracks multiple pages', () => {
      const progress = new ProgressState(createManifest(6), createConfig());
      progress.markVisited(0);
      progress.markVisited(3);
      progress.markVisited(5);
      expect(progress.visitedPages.size).toBe(3);
      expect(progress.visitedPages.has(3)).toBe(true);
    });

    it.each([6, -1, 1.5])('ignores %s, which is not a page', (index) => {
      const progress = new ProgressState(createManifest(6), createConfig());
      progress.markVisited(index);
      expect(progress.visitedPages.size).toBe(0);
    });
  });

  describe('markChunk', () => {
    it.each([
      [6, 1],
      [1.5, 1],
      [0, 1.5],
    ])('ignores page %s chunk %s', (page, chunk) => {
      const progress = new ProgressState(createManifest(6), createConfig());
      progress.markChunk(page, chunk);
      expect(progress.chunkProgress.size).toBe(0);
    });
  });

  describe('quizCompleted', () => {
    it('stores quiz score', () => {
      const progress = new ProgressState(createManifest(0), createConfig());
      progress.quizCompleted(2, 85);
      expect(progress.quizScore(2)).toBe(85);
    });

    it('keeps the best score across attempts', () => {
      const progress = new ProgressState(createManifest(0), createConfig());
      progress.quizCompleted(2, 50);
      progress.quizCompleted(2, 90);
      progress.quizCompleted(2, 60);
      expect(progress.quizScore(2)).toBe(90);
    });

    it('saves and restores a best attempt with nothing to score', () => {
      const progress = new ProgressState(createManifest(3), createConfig());
      progress.quizCompleted(2, 100, [], false);
      expect(progress.toSaved().g).toEqual({ 2: { s: 100, u: 1 } });
      const restored = new ProgressState(createManifest(3), createConfig());
      restored.restoreFrom(progress.toSaved());
      expect(restored.quizUnscored(2)).toBe(true);
    });

    it('keeps a scored best attempt over an unscored tie', () => {
      const progress = new ProgressState(createManifest(3), createConfig());
      progress.quizCompleted(2, 100, [['q1', 'a']]);
      progress.quizCompleted(2, 100, [], false);
      expect(progress.quizUnscored(2)).toBe(false);
      expect(progress.toSaved().g).toMatchObject({ 2: { s: 100, a: 2 } });
      progress.quizCompleted(2, 100, [['q1', 'b']]);
      expect(progress.quizState(2).responses?.get('q1')).toBe('b');
    });

    it('keeps a lower scored attempt over a later unscored one', () => {
      const progress = new ProgressState(createManifest(3), createConfig());
      progress.quizCompleted(2, 60);
      progress.quizCompleted(2, 100, [], false);
      expect(progress.quizScore(2)).toBe(60);
      expect(progress.quizUnscored(2)).toBe(false);
    });

    it('replaces an unscored best with a lower scored attempt', () => {
      const progress = new ProgressState(createManifest(3), createConfig());
      progress.quizCompleted(2, 100, [], false);
      progress.quizCompleted(2, 80);
      expect(progress.quizScore(2)).toBe(80);
      expect(progress.quizUnscored(2)).toBe(false);
    });

    it('counts attempts per page', () => {
      const progress = new ProgressState(createManifest(0), createConfig());
      progress.quizCompleted(2, 50);
      progress.quizCompleted(2, 90);
      progress.quizCompleted(3, 70);
      expect(progress.quizState(2).attempts).toBe(2);
      expect(progress.quizState(3).attempts).toBe(1);
    });
  });

  describe('restoreFrom', () => {
    it('a later submit continues the restored attempt count', () => {
      const progress = new ProgressState(createManifest(3), createConfig());
      progress.restoreFrom({ g: { 2: { s: 90, a: 2 } } });
      progress.quizCompleted(2, 40);
      expect(progress.quizState(2).attempts).toBe(3);
      expect(progress.quizScore(2)).toBe(90);
    });

    it('assumes one attempt when the save omits the count', () => {
      const progress = new ProgressState(createManifest(3), createConfig());
      progress.restoreFrom({ g: { 2: { s: 90 } } });
      expect(progress.quizState(2).attempts).toBe(1);
    });

    it.each([
      [0, 1],
      [2.7, 3],
      ['3', 1],
      [Infinity, 1],
    ])('restores a saved attempt count of %s as %s', (a, expected) => {
      const progress = new ProgressState(createManifest(3), createConfig());
      progress.restoreFrom({ g: { 2: { s: 90, a } } });
      expect(progress.quizState(2).attempts).toBe(expected);
    });

    it('drops saved progress for pages the course does not have', () => {
      const progress = new ProgressState(createManifest(3), createConfig());
      progress.restoreFrom({
        v: [0, 3, 1.5, -1],
        c: { 3: 1, x: 2, '': 1, '1e0': 1 },
        g: { 3: { s: 90 }, NaN: { q: { q1: 100 } }, ' ': { s: 90 } },
      });
      expect(progress.toSaved()).toEqual({ v: [0] });
    });

    it('drops a saved chunk that is not a whole number', () => {
      const progress = new ProgressState(createManifest(3), createConfig());
      progress.restoreFrom({ c: { 0: 2.5, 1: 1 } });
      expect(progress.toSaved().c).toEqual({ 1: 1 });
    });

    it('clamps saved scores to 0-100', () => {
      const progress = new ProgressState(
        createManifest(3),
        createConfig({ success: { from: 'quiz' } }),
      );
      progress.restoreFrom({
        g: { 0: { s: 5000 }, 1: { q: { q1: -20 } } },
        p: 250,
      });
      expect(progress.quizScore(0)).toBe(100);
      expect(progress.pageScore(1)).toBe(0);
      expect(progress.reportedScore).toBe(100);
    });

    it('drops a saved quiz or question score that is not a number, keeping the rest', () => {
      const progress = new ProgressState(createManifest(3), createConfig());
      progress.restoreFrom({
        v: [0, '1'],
        g: {
          0: { s: null, a: 2 },
          1: { s: '80' },
          2: { q: { bad: '80', gone: [null, 1, 1], kept: 70 } },
        },
      });
      expect(progress.toSaved()).toEqual({
        v: [0],
        g: { 2: { q: { kept: 70 } } },
      });
    });

    it.each([7, 16, 2 ** 32 + 9])(
      'restores a question whose flags %i are not a saved value as ungraded',
      (flags) => {
        const progress = new ProgressState(createManifest(3), createConfig());
        progress.restoreFrom({
          g: { 0: { q: { q1: [80, 1, flags] } } },
        });
        expect(progress.toSaved().g).toEqual({ 0: { q: { q1: [80, 1, 0] } } });
      },
    );

    it('drops a saved unanswered question id that is not a string', () => {
      const progress = new ProgressState(
        createManifest(3, {}, { 0: { graded: true } }),
        createConfig(),
      );
      progress.restoreFrom({
        v: [0],
        g: { 0: { q: { q1: 100 }, w: [2, 'q2'] } },
      });
      expect(progress.toSaved().g).toEqual({
        0: { q: { q1: 100 }, w: ['q2'] },
      });

      progress.markStandaloneQuestion(0, 'q2', 100, true);
      expect(progress.awaitingScore(0)).toBe(false);
    });

    it.each([
      ['null records', { v: [0], c: null, g: null }, { v: [0] }],
      [
        'records of the wrong type',
        { v: [0], c: 3, g: [{ s: 80 }] },
        { v: [0] },
      ],
      [
        'a list or nested record of the wrong type',
        {
          v: 'nope',
          c: { 1: 2 },
          g: { 0: null, 1: { s: 80, q: [100], w: 'q1' } },
        },
        { v: [], c: { 1: 2 }, g: { 1: { s: 80 } } },
      ],
    ])('skips %s and keeps the rest', (_label, saved, expected) => {
      const progress = new ProgressState(createManifest(3), createConfig());
      progress.restoreFrom(saved);
      expect(progress.toSaved()).toEqual(expected);
    });
  });

  describe('toSaved / restoreFrom', () => {
    const manifest = createManifest(
      4,
      { 1: { graded: true } },
      { 2: { graded: true }, 3: { graded: true } },
    );
    const config = createConfig({
      completion: { mode: 'manual' },
      success: { from: 'quiz' },
      scoring: { passingScore: 50 },
    });
    const roundTrip = (progress: ProgressState, restoreConfig = config) => {
      const restored = new ProgressState(manifest, restoreConfig);
      restored.restoreFrom(progress.toSaved());
      return restored;
    };

    it('saves nothing but an empty visited list for fresh progress', () => {
      const progress = new ProgressState(manifest, config);
      expect(progress.toSaved()).toEqual({ v: [] });
    });

    it('round-trips visited pages, chunks and quiz results', () => {
      const progress = new ProgressState(manifest, config);
      progress.markVisited(0);
      progress.markVisited(1);
      progress.markChunk(0, 2);
      progress.quizCompleted(1, 40);
      progress.quizCompleted(1, 80);

      const saved = progress.toSaved();
      expect(saved.v).toEqual([0, 1]);
      expect(saved.c).toEqual({ 0: 2 });
      expect(saved.g).toEqual({ 1: { s: 80, a: 2 } });

      const restored = roundTrip(progress);
      expect([...restored.visitedPages]).toEqual([0, 1]);
      expect(restored.chunkProgress.get(0)).toBe(2);
      expect(restored.quizScore(1)).toBe(80);
      expect(restored.quizState(1).attempts).toBe(2);
      expect(restored.toSaved()).toEqual(saved);
    });

    it('saves a graded weight-1 question as its score and any other as a tuple', () => {
      const progress = new ProgressState(manifest, config);
      progress.markStandaloneQuestion(2, 'plain', 70, true);
      progress.markStandaloneQuestion(2, 'heavy', 90, true, 3);
      progress.markStandaloneQuestion(2, 'practice', 10, false);

      const saved = progress.toSaved();
      expect(saved.g?.[2]?.q).toEqual({
        plain: 70,
        heavy: [90, 3, 1],
        practice: [10, 1, 0],
      });

      const restored = roundTrip(progress);
      expect(restored.gradedUnits.get(2)?.questions).toEqual(
        progress.gradedUnits.get(2)?.questions,
      );
      expect(restored.toSaved()).toEqual(saved);
    });

    it('saves a question whose id is __proto__', () => {
      const progress = new ProgressState(manifest, config);
      progress.markStandaloneQuestion(2, '__proto__', 70, true);

      const saved = JSON.parse(JSON.stringify(progress.toSaved()));
      expect(Object.keys(saved.g[2].q)).toEqual(['__proto__']);
      expect(roundTrip(progress).pageScore(2)).toBe(70);
    });

    it('round-trips a manual completion', () => {
      const progress = new ProgressState(manifest, config);
      progress.markCompleteManually();

      const saved = progress.toSaved();
      expect(saved).toMatchObject({ m: 1 });

      const restored = roundTrip(progress);
      expect(restored.completionStatus).toBe('complete');
      expect(restored.toSaved()).toEqual(saved);
    });

    it('round-trips the completion, final score and pass a lowered score no longer gives', () => {
      const quizConfig = createConfig({
        completion: { mode: 'quiz' },
        success: { from: 'quiz' },
        scoring: { passingScore: 50 },
      });
      const progress = new ProgressState(manifest, quizConfig);
      progress.markStandaloneQuestion(2, 'q1', 100, true);
      progress.markStandaloneQuestion(3, 'q1', 100, true);
      progress.markStandaloneQuestion(3, 'q1', 0, true);

      const saved = progress.toSaved();
      expect(saved).toMatchObject({ s: 1, k: 1, p: 66.67 });

      const restored = roundTrip(progress, quizConfig);
      expect(restored.completionStatus).toBe('incomplete');
      expect(restored.reportedCompletionStatus).toBe('complete');
      expect(restored.gradedScoreFinal).toBe(true);
      expect(restored.successStatus).toBe('passed');
      expect(restored.reportedScore).toBe(66.67);
      expect(restored.toSaved()).toEqual(saved);
    });
  });

  describe('saved answers and retries', () => {
    const matching = [
      ['0', '2'],
      ['1', '0'],
      ['2', '1'],
    ];

    function roundTrip(progress: ProgressState, answerBudget?: number) {
      const saved = JSON.parse(JSON.stringify(progress.toSaved(answerBudget)));
      const restored = new ProgressState(createManifest(6), createConfig());
      restored.restoreFrom(saved);
      return { saved, restored };
    }

    it('saves a standalone answer and its retries after the score, weight and graded flag', () => {
      const progress = new ProgressState(createManifest(6), createConfig());
      progress.markStandaloneQuestion(0, 'plain', 100, true);
      progress.markStandaloneQuestion(0, 'retried', 0, true, 1, { retries: 2 });
      progress.markStandaloneQuestion(0, 'answered', 100, true, 1, {
        response: ['1'],
      });
      progress.markStandaloneQuestion(0, 'text', 0, false, 2, {
        retries: 1,
        response: 'Paris',
      });

      const { saved, restored } = roundTrip(progress);

      expect(saved.g[0].q).toEqual({
        plain: 100,
        retried: [0, 1, 1, 2],
        answered: [100, 1, 1, 0, [1]],
        text: [0, 2, 0, 1, 'Paris'],
      });
      expect(restored.standaloneResult(0, 'plain')).toEqual({
        score: 100,
        retries: 0,
        correct: true,
      });
      expect(restored.standaloneResult(0, 'retried')).toEqual({
        score: 0,
        retries: 2,
        correct: false,
      });
      expect(restored.standaloneResult(0, 'answered')).toEqual({
        score: 100,
        retries: 0,
        correct: true,
        response: ['1'],
      });
      expect(restored.standaloneResult(0, 'text')).toEqual({
        score: 0,
        retries: 1,
        correct: false,
        response: 'Paris',
      });
      expect(restored.standaloneResult(0, 'missing')).toBeUndefined();
      expect(restored.toSaved()).toEqual(saved);
    });

    it.each([
      ['whole-number ids as numbers', matching, '[[0,2],[1,0],[2,1]]'],
      ['a choice as numbers', ['3'], '[3]'],
      ['other ids as written', ['a', '1'], '["a","1"]'],
      ['a padded id as written', ['01'], '["01"]'],
      ['a performance step as written', [['step', 4]], '[["step",4]]'],
      ['whole numbers as strings', [2, 0], '["2","0"]'],
      ['paired whole numbers as strings', [[1, 2]], '[["1","2"]]'],
      ['a fraction as written', [1.5], '[1.5]'],
      ['a boolean as written', false, 'false'],
      ['numeric text as written', '42', '"42"'],
    ])('saves %s and restores what was submitted', (_, response, json) => {
      const progress = new ProgressState(createManifest(6), createConfig());
      progress.markStandaloneQuestion(0, 'q', 0, true, 1, { response });

      const { saved, restored } = roundTrip(progress);

      expect(JSON.stringify(saved.g[0].q.q[4])).toBe(json);
      expect(restored.standaloneResult(0, 'q')?.response).toEqual(response);
    });

    it('hands out a copy of the answer, so a widget cannot edit the saved one', () => {
      const progress = new ProgressState(createManifest(6), createConfig());
      progress.markStandaloneQuestion(0, 'q', 0, true, 1, { response: ['1'] });

      (progress.standaloneResult(0, 'q')!.response as string[]).push('2');

      expect(progress.standaloneResult(0, 'q')?.response).toEqual(['1']);
    });

    it('leaves out an answer that cannot be written as JSON', () => {
      const progress = new ProgressState(createManifest(6), createConfig());
      const circular: unknown[] = [];
      circular.push(circular);
      progress.markStandaloneQuestion(0, 'q', 0, true, 1, {
        response: circular,
      });

      expect(progress.standaloneResult(0, 'q')).toEqual({
        score: 0,
        retries: 0,
        correct: false,
      });
      expect(() => JSON.stringify(progress.toSaved())).not.toThrow();
    });

    it('ignores saved retries that are not a positive whole number', () => {
      const progress = new ProgressState(createManifest(6), createConfig());
      progress.restoreFrom({
        g: {
          0: { q: { a: [0, 1, 1, -1], b: [0, 1, 1, 1.5], c: [0, 1, 1, '2'] } },
        },
      });

      expect(
        ['a', 'b', 'c'].map((id) => progress.standaloneResult(0, id)?.retries),
      ).toEqual([0, 0, 0]);
    });

    it('saves the answers of the best quiz attempt, not the latest', () => {
      const progress = new ProgressState(createManifest(6), createConfig());
      progress.quizCompleted(2, 50, [
        ['a', ['0']],
        ['b', 'first'],
      ]);
      progress.quizCompleted(2, 100, [
        ['a', ['1']],
        ['b', 'best'],
      ]);
      progress.quizCompleted(2, 0, [
        ['a', ['2']],
        ['b', 'worst'],
      ]);

      const { saved, restored } = roundTrip(progress);

      expect(saved.g[2]).toEqual({ s: 100, a: 3, r: { a: [1], b: 'best' } });
      expect(Object.fromEntries(restored.quizState(2).responses ?? [])).toEqual(
        {
          a: ['1'],
          b: 'best',
        },
      );
      expect(restored.quizState(3).responses?.size).toBe(0);
    });

    it("saves the best attempt's question ids beside its answers, and drops them with the answers", () => {
      const progress = new ProgressState(createManifest(6), createConfig());
      progress.quizCompleted(2, 100, [['b', 'x']], true, ['b', 'a']);
      progress.quizCompleted(3, 100, [], true, ['c']);

      const { saved, restored } = roundTrip(progress);
      expect(saved.g[2]).toEqual({ s: 100, r: { b: 'x' }, o: ['b', 'a'] });
      expect(saved.g[3]).toEqual({ s: 100 });
      expect(restored.quizState(2).questionIds).toEqual(['b', 'a']);
      expect(restored.quizState(3).questionIds).toBeUndefined();

      const { saved: tight, restored: cut } = roundTrip(progress, 0);
      expect(tight.g[2]).toEqual({ s: 100 });
      expect(cut.quizState(2).questionIds).toBeUndefined();
    });

    it("leaves out the question ids when the answers' keys already list them in order", () => {
      const progress = new ProgressState(createManifest(6), createConfig());
      progress.quizCompleted(
        2,
        100,
        [
          ['b', 'x'],
          ['a', 'y'],
        ],
        true,
        ['b', 'a'],
      );
      progress.quizCompleted(
        3,
        100,
        [
          ['2', 'x'],
          ['1', 'y'],
        ],
        true,
        ['2', '1'],
      );

      const { saved, restored } = roundTrip(progress);
      expect(saved.g[2]).toEqual({ s: 100, r: { b: 'x', a: 'y' } });
      expect(restored.quizState(2).questionIds).toEqual(['b', 'a']);
      expect(saved.g[3].o).toEqual(['2', '1']);
      expect(restored.quizState(3).questionIds).toEqual(['2', '1']);
    });

    it('saves an unsubmitted draw until the attempt is submitted', () => {
      const progress = new ProgressState(createManifest(6), createConfig());
      progress.quizDraw(2, ['c', 'a']);

      const { saved, restored } = roundTrip(progress);
      expect(saved.g[2]).toEqual({ d: ['c', 'a'] });
      expect(restored.quizState(2).drawn).toEqual(['c', 'a']);
      expect(restored.quizState(2).attempts).toBe(0);
      expect(restored.quizScore(2)).toBeUndefined();
      expect(roundTrip(progress, 0).saved.g).toBeUndefined();

      progress.quizCompleted(2, 100, [], true, ['c', 'a']);
      expect(roundTrip(progress).saved.g[2]).toEqual({ s: 100 });
      expect(progress.quizState(2).drawn).toBeUndefined();
    });

    it('drops the saved answers when a better attempt has none', () => {
      const progress = new ProgressState(createManifest(6), createConfig());
      progress.quizCompleted(2, 50, [['a', ['0']]]);
      progress.quizCompleted(2, 100);

      expect(progress.toSaved().g).toEqual({ 2: { s: 100, a: 2 } });
    });

    it('saves that a standalone submit had no correct answer to judge by', () => {
      const progress = new ProgressState(createManifest(6), createConfig());
      progress.markStandaloneQuestion(0, 'poll', 0, false, 1, {
        response: 'agree',
        correct: null,
      });
      progress.markStandaloneQuestion(0, 'rated', 0, true, 1, {
        correct: null,
      });

      const { saved, restored } = roundTrip(progress);

      expect(saved.g[0].q).toEqual({
        poll: [0, 1, 2, 0, 'agree'],
        rated: [0, 1, 3],
      });
      expect(restored.standaloneResult(0, 'poll')).toEqual({
        score: 0,
        retries: 0,
        correct: null,
        response: 'agree',
      });
      expect(restored.standaloneResult(0, 'rated')?.correct).toBe(null);
      expect(restored.pageScore(0)).toBe(0);
    });

    it('saves that a standalone submit had nothing to score it by', () => {
      const progress = new ProgressState(createManifest(6), createConfig());
      progress.markStandaloneQuestion(0, 'survey', 100, true, 1, UNSCORED);

      const { saved, restored } = roundTrip(progress);

      expect(saved.g[0].q).toEqual({ survey: [100, 1, 19] });
      expect(restored.gradedUnits.get(0)?.questions?.get('survey')).toEqual(
        expect.objectContaining({ correct: null, unscored: true, final: true }),
      );
    });

    it('drops an unscored flag saved without its missing verdict', () => {
      const restored = new ProgressState(createManifest(6), createConfig());
      restored.restoreFrom({ v: [], g: { 0: { q: { a: [100, 1, 17] } } } });

      expect(restored.gradedUnits.get(0)?.questions?.get('a')).toEqual(
        expect.objectContaining({ graded: false, unscored: false }),
      );
    });

    it('saves a verdict that the score does not give', () => {
      const progress = new ProgressState(createManifest(6), createConfig());
      progress.markStandaloneQuestion(0, 'partial', 80, true, 1, {
        correct: true,
      });
      progress.markStandaloneQuestion(0, 'lenient', 100, true, 1, {
        correct: false,
      });

      const { saved, restored } = roundTrip(progress);

      expect(saved.g[0].q).toEqual({
        partial: [80, 1, 5],
        lenient: [100, 1, 5],
      });
      expect(restored.standaloneResult(0, 'partial')?.correct).toBe(true);
      expect(restored.standaloneResult(0, 'lenient')?.correct).toBe(false);
    });

    describe('when the save has no room', () => {
      function answered(drawn?: string[]) {
        const progress = new ProgressState(createManifest(6), createConfig());
        if (drawn) progress.quizDraw(1, drawn);
        progress.markStandaloneQuestion(0, 'essay', 100, true, 1, {
          retries: 1,
          response: 'x'.repeat(80),
        });
        progress.markStandaloneQuestion(0, 'choice', 100, true, 1, {
          response: ['1'],
        });
        progress.quizCompleted(2, 100, [
          ['a', matching],
          ['b', ['1']],
        ]);
        return progress;
      }

      it('keeps every score and retry count without the answers', () => {
        const { saved, restored } = roundTrip(answered(), 0);

        expect(saved.g).toEqual({
          0: { q: { essay: [100, 1, 1, 1], choice: 100 } },
          2: { s: 100 },
        });
        expect(restored.standaloneResult(0, 'essay')).toEqual({
          score: 100,
          retries: 1,
          correct: true,
        });
        expect(restored.quizState(2).responses?.size).toBe(0);
      });

      it('saves the answers that still fit, and a quiz only whole', () => {
        const { saved } = roundTrip(answered(), 30);

        expect(saved.g).toEqual({
          0: { q: { essay: [100, 1, 1, 1], choice: [100, 1, 1, 0, [1]] } },
          2: { s: 100 },
        });
      });

      it('never spends more than the budget', () => {
        const progress = answered();
        const bare = JSON.stringify(progress.toSaved(0)).length;

        for (let budget = 0; budget <= 200; budget++) {
          const size = JSON.stringify(progress.toSaved(budget)).length;
          expect(size - bare).toBeLessThanOrEqual(budget);
        }
        expect(progress.toSaved(200)).toEqual(progress.toSaved());
      });

      it("saves an unsubmitted draw only in the room every page's answers leave", () => {
        const answers = answered();
        const size = (budget?: number) =>
          JSON.stringify(answers.toSaved(budget)).length;
        const progress = answered(['c', 'a']);

        expect(roundTrip(progress, size() - size(0)).saved.g).toEqual(
          answers.toSaved().g,
        );
      });

      it('never spends more than the budget on a page saved only for its draw', () => {
        const empty = new ProgressState(createManifest(6), createConfig());
        for (const progress of [answered(), empty]) {
          progress.quizDraw(4, ['c', 'a']);
          const bare = JSON.stringify(progress.toSaved(0)).length;

          for (let budget = 0; budget <= 250; budget++) {
            const size = JSON.stringify(progress.toSaved(budget)).length;
            expect(size - bare).toBeLessThanOrEqual(budget);
          }
          expect(progress.toSaved(250)).toEqual(progress.toSaved());
        }
      });

      it('charges an answer only the bytes it adds to the save', () => {
        const standalone = new ProgressState(createManifest(6), createConfig());
        standalone.markStandaloneQuestion(
          0,
          'a-question-with-a-long-id',
          100,
          true,
          1,
          { response: ['1'] },
        );
        const quiz = new ProgressState(createManifest(6), createConfig());
        quiz.quizCompleted(2, 100, [
          ['a-question-with-a-long-id', matching],
          ['b', ['1']],
        ]);

        for (const progress of [standalone, quiz]) {
          const size = (budget?: number) =>
            JSON.stringify(progress.toSaved(budget)).length;
          const cost = size() - size(0);

          expect(cost).toBeGreaterThan(0);
          expect(progress.toSaved(cost)).toEqual(progress.toSaved());
          expect(progress.toSaved(cost - 1)).toEqual(progress.toSaved(0));
        }
      });
    });
  });

  describe('recalculateCompletion — percentage mode with quiz pages', () => {
    const setup = (quizPages: Record<number, { graded?: boolean }>) => {
      const manifest = createManifest(4, quizPages);
      const config = createConfig({
        completion: { mode: 'percentage', percentageThreshold: 100 },
      });
      const progress = new ProgressState(manifest, config);
      for (let i = 0; i < 4; i++) progress.markVisited(i);
      return progress;
    };

    it('stays incomplete while a visited quiz page is unsubmitted', () => {
      expect(setup({ 3: { graded: true } }).completionStatus).toBe(
        'incomplete',
      );
    });

    it('completes once the quiz is submitted, regardless of score', () => {
      const progress = setup({ 3: { graded: true } });
      progress.quizCompleted(3, 0);
      expect(progress.completionStatus).toBe('complete');
    });

    it('applies to ungraded quizzes too', () => {
      const progress = setup({ 2: { graded: false } });
      expect(progress.completionStatus).toBe('incomplete');
      progress.quizCompleted(2, 100);
      expect(progress.completionStatus).toBe('complete');
    });

    it('counts a quiz restored from saved state', () => {
      const progress = setup({ 1: { graded: true } });
      progress.restoreFrom({ g: { 1: { s: 80 } } });
      expect(progress.completionStatus).toBe('complete');
    });
  });

  describe('recalculateCompletion — percentage mode with declared graded pages', () => {
    const setup = () => {
      const progress = new ProgressState(
        createManifest(4, {}, { 3: { graded: true } }),
        createConfig({
          completion: { mode: 'percentage', percentageThreshold: 100 },
        }),
      );
      for (let i = 0; i < 4; i++) progress.markVisited(i);
      return progress;
    };

    it('stays incomplete while a visited graded page is unanswered', () => {
      expect(setup().completionStatus).toBe('incomplete');
    });

    it('completes once the graded page is answered, regardless of score', () => {
      const progress = setup();
      progress.markStandaloneQuestion(3, 'q1', 0, true);
      expect(progress.completionStatus).toBe('complete');
    });

    it('ignores a practice answer on the graded page', () => {
      const progress = setup();
      progress.markStandaloneQuestion(3, 'q1', 100, false);
      expect(progress.completionStatus).toBe('incomplete');
    });

    it('holds a declared graded page carrying a practice quiz', () => {
      const progress = new ProgressState(
        createManifest(4, { 3: { graded: false } }, { 3: { graded: true } }),
        createConfig({
          completion: { mode: 'percentage', percentageThreshold: 100 },
        }),
      );
      for (let i = 0; i < 4; i++) progress.markVisited(i);
      progress.quizCompleted(3, 100);
      expect(progress.completionStatus).toBe('incomplete');
      progress.markStandaloneQuestion(3, 'q1', 0, true);
      expect(progress.completionStatus).toBe('complete');
    });
  });

  describe('recalculateCompletion — percentage mode', () => {
    it('incomplete when below threshold', () => {
      const manifest = createManifest(10);
      const config = createConfig({
        completion: { mode: 'percentage', percentageThreshold: 80 },
      });
      const progress = new ProgressState(manifest, config);

      for (let i = 0; i < 7; i++) progress.markVisited(i);

      expect(progress.completionStatus).toBe('incomplete');
    });

    it('complete when at threshold', () => {
      const manifest = createManifest(10);
      const config = createConfig({
        completion: { mode: 'percentage', percentageThreshold: 80 },
      });
      const progress = new ProgressState(manifest, config);

      for (let i = 0; i < 8; i++) progress.markVisited(i);

      expect(progress.completionStatus).toBe('complete');
    });

    it('complete when above threshold', () => {
      const manifest = createManifest(10);
      const config = createConfig({
        completion: { mode: 'percentage', percentageThreshold: 80 },
      });
      const progress = new ProgressState(manifest, config);

      for (let i = 0; i < 10; i++) progress.markVisited(i);

      expect(progress.completionStatus).toBe('complete');
    });

    it('complete with 100% threshold when all pages visited', () => {
      const manifest = createManifest(5);
      const config = createConfig({
        completion: { mode: 'percentage', percentageThreshold: 100 },
      });
      const progress = new ProgressState(manifest, config);

      for (let i = 0; i < 5; i++) progress.markVisited(i);

      expect(progress.completionStatus).toBe('complete');
    });
  });

  describe('recalculateCompletion — quiz mode', () => {
    it('incomplete when no quizzes attempted', () => {
      const manifest = createManifest(5, {
        2: { graded: true },
        4: { graded: true },
      });
      const config = createConfig({ completion: { mode: 'quiz' } });
      const progress = new ProgressState(manifest, config);

      expect(progress.completionStatus).toBe('incomplete');
    });

    it('incomplete when average below passing score (unattempted count as 0)', () => {
      const manifest = createManifest(5, {
        2: { graded: true },
        4: { graded: true },
      });
      const config = createConfig({ completion: { mode: 'quiz' } });
      const progress = new ProgressState(manifest, config);

      progress.quizCompleted(2, 90);

      expect(progress.completionStatus).toBe('incomplete');
    });

    it('complete when average meets passing score', () => {
      const manifest = createManifest(5, {
        2: { graded: true },
        4: { graded: true },
      });
      const config = createConfig({ completion: { mode: 'quiz' } });
      const progress = new ProgressState(manifest, config);

      progress.quizCompleted(2, 90);
      progress.quizCompleted(4, 80);

      expect(progress.completionStatus).toBe('complete');
    });

    it('incomplete when no graded quizzes exist', () => {
      const manifest = createManifest(5);
      const config = createConfig({ completion: { mode: 'quiz' } });
      const progress = new ProgressState(manifest, config);

      expect(progress.completionStatus).toBe('incomplete');
    });
  });

  describe('recalculateSuccess', () => {
    it('is unknown when no graded quizzes exist', () => {
      const manifest = createManifest(5);
      const config = createConfig();
      const progress = new ProgressState(manifest, config);

      expect(progress.successStatus).toBe('unknown');
    });

    it('is unknown when graded quizzes exist but none attempted', () => {
      const manifest = createManifest(5, { 2: { graded: true } });
      const config = createConfig();
      const progress = new ProgressState(manifest, config);

      expect(progress.successStatus).toBe('unknown');
    });

    it('computes passed when average meets passing score', () => {
      const manifest = createManifest(5, {
        2: { graded: true },
        4: { graded: true },
      });
      const config = createConfig({ completion: { mode: 'quiz' } });
      const progress = new ProgressState(manifest, config);

      progress.quizCompleted(2, 80);
      progress.quizCompleted(4, 75);

      expect(progress.successStatus).toBe('passed');
    });

    it('computes failed when average below passing score', () => {
      const manifest = createManifest(5, {
        2: { graded: true },
        4: { graded: true },
      });
      const config = createConfig();
      const progress = new ProgressState(manifest, config);

      progress.quizCompleted(2, 80);
      progress.quizCompleted(4, 50);

      expect(progress.successStatus).toBe('failed');
    });

    it('stays unknown while a graded page is unscored', () => {
      const manifest = createManifest(5, {
        2: { graded: true },
        4: { graded: true },
      });
      const config = createConfig();
      const progress = new ProgressState(manifest, config);

      progress.quizCompleted(2, 80);

      expect(progress.successStatus).toBe('unknown');
      expect(progress.gradedScoreFinal).toBe(false);
      expect(progress.gradedScore).toEqual({ average: 40, attempted: true });
    });

    it('decides once completion is reached, counting unscored graded pages as 0', () => {
      const manifest = createManifest(5, {
        2: { graded: true },
        4: { graded: true },
      });
      const config = createConfig({
        completion: { mode: 'percentage', percentageThreshold: 80 },
      });
      const progress = new ProgressState(manifest, config);

      progress.quizCompleted(2, 80);
      for (const i of [0, 1, 2]) progress.markVisited(i);
      expect(progress.successStatus).toBe('unknown');

      progress.markVisited(3);
      expect(progress.completionStatus).toBe('complete');
      expect(progress.gradedScoreFinal).toBe(true);
      expect(progress.successStatus).toBe('failed');
    });

    it('stays unknown on completion when the course has no graded pages', () => {
      const progress = new ProgressState(
        createManifest(2),
        createConfig({
          completion: { mode: 'percentage', percentageThreshold: 50 },
        }),
      );

      progress.markVisited(0);

      expect(progress.completionStatus).toBe('complete');
      expect(progress.gradedScoreFinal).toBe(false);
      expect(progress.successStatus).toBe('unknown');
    });

    it('holds a pass until the course completes', () => {
      const manifest = createManifest(5, { 2: { graded: true } });
      const progress = new ProgressState(manifest, createConfig());

      progress.quizCompleted(2, 90);
      expect(progress.gradedScoreFinal).toBe(true);
      expect(progress.successStatus).toBe('unknown');

      for (let i = 0; i < 5; i++) progress.markVisited(i);
      expect(progress.successStatus).toBe('passed');
    });

    it('ignores non-graded quizzes', () => {
      const manifest = createManifest(5, {
        1: { graded: false },
        3: { graded: true },
      });
      const config = createConfig({ completion: { mode: 'quiz' } });
      const progress = new ProgressState(manifest, config);

      progress.quizCompleted(1, 100);
      progress.quizCompleted(3, 80);

      expect(progress.successStatus).toBe('passed');
    });

    it('decides once the last graded quiz is scored', () => {
      const manifest = createManifest(10, {
        2: { graded: true },
        5: { graded: true },
        8: { graded: true },
      });
      const config = createConfig();
      const progress = new ProgressState(manifest, config);

      progress.quizCompleted(2, 95);
      progress.quizCompleted(8, 80);
      expect(progress.successStatus).toBe('unknown');

      progress.quizCompleted(5, 0);
      expect(progress.gradedScoreFinal).toBe(true);
      expect(progress.successStatus).toBe('failed');
    });

    const threeGradedPages = () =>
      new ProgressState(
        createManifest(
          4,
          {},
          { 1: { graded: true }, 2: { graded: true }, 3: { graded: true } },
        ),
        createConfig({
          completion: { mode: 'quiz' },
          scoring: { passingScore: 60 },
        }),
      );

    it('keeps following the score after a changed answer undoes completion, but holds the reported completion and pass', () => {
      const progress = threeGradedPages();

      progress.markStandaloneQuestion(1, 'q1', 100, true);
      progress.markStandaloneQuestion(2, 'q1', 100, true);
      expect(progress.completionStatus).toBe('complete');
      expect(progress.successStatus).toBe('passed');

      progress.markStandaloneQuestion(2, 'q1', 0, true);

      expect(progress.completionStatus).toBe('incomplete');
      expect(progress.reportedCompletionStatus).toBe('complete');
      expect(progress.gradedScoreFinal).toBe(true);
      expect(progress.successStatus).toBe('passed');
    });

    it('drops a saved pass the course can no longer give', () => {
      const progress = new ProgressState(
        createManifest(1, { 0: { graded: true } }),
        createConfig({
          completion: { mode: 'quiz' },
          success: { from: 'none' },
        }),
      );
      progress.restoreFrom({ g: { 0: { s: 40 } }, s: 1, k: 1, p: 75 });

      expect(progress.successStatus).toBe('unknown');
      expect(progress.reportedScore).toBe(40);
    });

    it('restores a final graded score from a previous session', () => {
      const progress = threeGradedPages();

      progress.markStandaloneQuestion(1, 'q1', 100, true);
      progress.markStandaloneQuestion(2, 'q1', 0, true);
      expect(progress.gradedScoreFinal).toBe(false);

      progress.restoreFrom({ s: 1 });

      expect(progress.gradedScoreFinal).toBe(true);
      expect(progress.successStatus).toBe('failed');
    });
  });

  describe('markStandaloneQuestion', () => {
    it('stores a question score under its page', () => {
      const progress = new ProgressState(createManifest(0), createConfig());
      progress.markStandaloneQuestion(3, 'q1', 80, false);
      expect(progress.gradedUnits.get(3)?.questions?.get('q1')?.score).toBe(80);
    });

    it('replaces previous score for the same question id', () => {
      const progress = new ProgressState(createManifest(0), createConfig());
      progress.markStandaloneQuestion(3, 'q1', 50, true);
      progress.markStandaloneQuestion(3, 'q1', 90, true);
      expect(progress.gradedUnits.get(3)?.questions?.get('q1')?.score).toBe(90);
      expect(progress.gradedUnits.get(3)?.questions?.size).toBe(1);
    });

    it('keeps multiple questions on the same page', () => {
      const progress = new ProgressState(createManifest(0), createConfig());
      progress.markStandaloneQuestion(3, 'q1', 80, true);
      progress.markStandaloneQuestion(3, 'q2', 100, true);
      expect(progress.pageScore(3)).toBe(90);
    });

    it.each([
      [150, 100],
      [-5, 0],
      [Number.NaN, 0],
    ])('clamps a score of %j to %s', (score, expected) => {
      const progress = new ProgressState(createManifest(0), createConfig());
      progress.markStandaloneQuestion(3, 'q1', score, true);
      expect(progress.gradedUnits.get(3)?.questions?.get('q1')?.score).toBe(
        expected,
      );
    });
  });

  describe('standalone page score', () => {
    it('averages the graded question scores on the page', () => {
      const progress = new ProgressState(createManifest(0), createConfig());
      progress.markStandaloneQuestion(3, 'q1', 60, true);
      progress.markStandaloneQuestion(3, 'q2', 80, true);
      progress.markStandaloneQuestion(3, 'q3', 100, true);
      expect(progress.pageScore(3)).toBe(80);
    });

    it('weights each question, Σ(w·score)/Σ(w), to 2 decimal places', () => {
      const progress = new ProgressState(createManifest(0), createConfig());
      progress.markStandaloneQuestion(3, 'q1', 100, true, 2);
      progress.markStandaloneQuestion(3, 'q2', 0, true, 1);
      expect(progress.pageScore(3)).toBe(66.67);
    });

    it('skips ungraded practice answers', () => {
      const progress = new ProgressState(createManifest(0), createConfig());
      progress.markStandaloneQuestion(3, 'graded', 100, true);
      progress.markStandaloneQuestion(3, 'practice', 0, false);
      expect(progress.pageScore(3)).toBe(100);
    });

    it('is undefined on a page of ungraded practice answers', () => {
      const progress = new ProgressState(createManifest(0), createConfig());
      progress.markStandaloneQuestion(3, 'practice', 80, false);
      expect(progress.pageScore(3)).toBeUndefined();
    });

    it('leaves out unscored answers, and scores a page of only those 100', () => {
      const progress = new ProgressState(createManifest(0), createConfig());
      progress.markStandaloneQuestion(3, 'survey', 100, true, 1, UNSCORED);
      expect(progress.pageScore(3)).toBe(100);

      progress.markStandaloneQuestion(3, 'wrong', 0, true);
      expect(progress.pageScore(3)).toBe(0);
    });

    it('warns once a graded page has nothing to score it by', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const manifest = createManifest(4, {}, { 3: { graded: true } });
      const progress = new ProgressState(manifest, createConfig());
      progress.registerStandaloneQuestion(3, 'survey', { graded: true });
      progress.registerStandaloneQuestion(3, 'reflection', { graded: true });

      progress.markStandaloneQuestion(3, 'survey', 100, true, 1, UNSCORED);
      expect(warn).not.toHaveBeenCalled();
      progress.markStandaloneQuestion(3, 'reflection', 100, true, 1, UNSCORED);
      expect(warn).toHaveBeenCalledOnce();
      expect(warn.mock.calls[0][0]).toMatch(/this page is graded/);

      const restored = new ProgressState(manifest, createConfig());
      restored.restoreFrom(JSON.parse(JSON.stringify(progress.toSaved())));
      restored.markStandaloneQuestion(3, 'practice', 0, false);
      expect(warn).toHaveBeenCalledOnce();
    });

    it('warns when a removed score() leaves a graded page nothing to score it by', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const manifest = createManifest(4, {}, { 3: { graded: true } });
      const progress = new ProgressState(manifest, createConfig());
      progress.markStandaloneQuestion(3, 'rated', 40, true, 1, {
        correct: null,
        retries: 0,
      });
      expect(warn).not.toHaveBeenCalled();

      progress.registerStandaloneQuestion(3, 'rated', { graded: true });
      expect(warn).toHaveBeenCalledOnce();
      expect(warn.mock.calls[0][0]).toMatch(/useQuestion\("rated"\)/);
    });

    it('does not warn on a graded page with a scored answer', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const manifest = createManifest(4, {}, { 3: { graded: true } });
      const progress = new ProgressState(manifest, createConfig());
      progress.markStandaloneQuestion(3, 'wrong', 0, true);
      progress.markStandaloneQuestion(3, 'survey', 100, true, 1, UNSCORED);
      expect(warn).not.toHaveBeenCalled();
    });

    it('flags a page score with nothing to score it by as unscored', () => {
      const manifest = createManifest(4, { 1: { graded: true } });
      const progress = new ProgressState(manifest, createConfig());
      expect(progress.pageUnscored(1)).toBe(false);
      expect(progress.pageUnscored(3)).toBe(false);

      progress.quizCompleted(1, 100, [], false);
      progress.markStandaloneQuestion(3, 'survey', 100, true, 1, UNSCORED);
      progress.markStandaloneQuestion(3, 'practice', 0, false);
      expect(progress.pageUnscored(1)).toBe(true);
      expect(progress.pageUnscored(3)).toBe(true);

      const restored = new ProgressState(manifest, createConfig());
      restored.restoreFrom(JSON.parse(JSON.stringify(progress.toSaved())));
      expect(restored.pageUnscored(1)).toBe(true);
      expect(restored.pageUnscored(3)).toBe(true);

      progress.quizCompleted(1, 50);
      progress.markStandaloneQuestion(3, 'wrong', 0, true);
      expect(progress.pageUnscored(1)).toBe(false);
      expect(progress.pageUnscored(3)).toBe(false);
    });

    it('treats a non-positive or non-finite weight as 1', () => {
      const progress = new ProgressState(createManifest(0), createConfig());
      progress.markStandaloneQuestion(3, 'q1', 100, true, 0);
      progress.markStandaloneQuestion(3, 'q2', 0, true, -5);
      progress.markStandaloneQuestion(3, 'q3', 50, true, Infinity);
      expect(progress.pageScore(3)).toBe(50);
    });
  });

  describe('pageScore', () => {
    it('returns undefined until something is answered on the page', () => {
      const progress = new ProgressState(createManifest(0), createConfig());
      expect(progress.pageScore(3)).toBeUndefined();
    });

    it('returns the weighted standalone mean on a page with no quiz', () => {
      const progress = new ProgressState(createManifest(0), createConfig());
      progress.markStandaloneQuestion(3, 'q1', 100, true, 3);
      progress.markStandaloneQuestion(3, 'q2', 0, true, 1);
      expect(progress.pageScore(3)).toBe(75);
    });

    it('stays undefined on a page of practice questions', () => {
      const progress = new ProgressState(createManifest(0), createConfig());
      progress.markStandaloneQuestion(3, 'q1', 40, false);
      progress.markStandaloneQuestion(3, 'q2', 60, false);
      expect(progress.pageScore(3)).toBeUndefined();
    });

    it('ignores a practice answer beside a graded one', () => {
      const progress = new ProgressState(createManifest(0), createConfig());
      progress.markStandaloneQuestion(1, 'graded', 100, true);
      progress.markStandaloneQuestion(1, 'practice', 0, false);
      expect(progress.pageScore(1)).toBe(100);
    });

    it('prefers the quiz score when the page has a graded quiz', () => {
      const progress = new ProgressState(
        createManifest(5, { 2: { graded: true } }),
        createConfig(),
      );
      progress.markStandaloneQuestion(2, 'q1', 0, true);
      progress.quizCompleted(2, 85);
      expect(progress.pageScore(2)).toBe(85);
    });

    it('ignores a practice quiz on a page that declares graded: true', () => {
      const progress = new ProgressState(
        createManifest(5, { 2: {} }, { 2: { graded: true } }),
        createConfig(),
      );
      progress.markStandaloneQuestion(2, 'q1', 100, true);
      progress.quizCompleted(2, 10);
      expect(progress.pageScore(2)).toBe(100);
    });

    it('matches gradedScore when a practice quiz sits beside a graded question', () => {
      const progress = new ProgressState(
        createManifest(5, { 2: {} }, { 2: { graded: true } }),
        createConfig(),
      );
      progress.markStandaloneQuestion(2, 'q1', 100, true);
      progress.quizCompleted(2, 10);
      expect(progress.pageScore(2)).toBe(100);
      expect(progress.gradedScore.average).toBe(100);
    });

    it('ignores the score of an ungraded practice quiz', () => {
      const progress = new ProgressState(
        createManifest(5, { 2: {} }),
        createConfig(),
      );
      progress.quizCompleted(2, 60);
      expect(progress.pageScore(2)).toBeUndefined();
    });
  });

  describe('registerStandaloneQuestion', () => {
    it('reweights a restored answer without changing its score', () => {
      const progress = new ProgressState(createManifest(0), createConfig());
      progress.markStandaloneQuestion(3, 'q1', 100, true, 3);
      progress.markStandaloneQuestion(3, 'q2', 0, true, 1);
      progress.registerStandaloneQuestion(3, 'q1', { graded: true, weight: 1 });

      expect(progress.gradedUnits.get(3)?.questions?.get('q1')).toEqual({
        score: 100,
        weight: 1,
        graded: true,
        retries: 0,
        correct: true,
        unscored: false,
        final: true,
      });
      expect(progress.pageScore(3)).toBe(50);
    });

    it('treats a restored bare score as weight 1 until the page is reopened', () => {
      const progress = new ProgressState(createManifest(0), createConfig());
      progress.markStandaloneQuestion(3, 'q1', 100, true);
      expect(progress.gradedUnits.get(3)?.questions?.get('q1')?.weight).toBe(1);

      progress.registerStandaloneQuestion(3, 'q1', { graded: true, weight: 3 });
      expect(progress.gradedUnits.get(3)?.questions?.get('q1')?.weight).toBe(3);
    });

    it('corrects a graded flag that drifted since the answer was saved', () => {
      const progress = new ProgressState(createManifest(0), createConfig());
      progress.markStandaloneQuestion(3, 'q1', 100, true, 1);
      progress.registerStandaloneQuestion(3, 'q1', {
        graded: false,
        weight: 1,
      });

      expect(progress.gradedUnits.get(3)?.questions?.get('q1')?.graded).toBe(
        false,
      );
      expect(progress.pageScore(3)).toBeUndefined();
    });

    it.each([
      [1, true],
      [3, false],
      [NaN, true],
    ])(
      'resaves a wrong answer final as maxRetries %d now gives',
      (maxRetries, final) => {
        const progress = new ProgressState(createManifest(0), createConfig());
        progress.markStandaloneQuestion(3, 'q1', 0, true, 1, {
          retries: 1,
          final: !final,
        });
        progress.registerStandaloneQuestion(3, 'q1', {
          graded: true,
          weight: 1,
          maxRetries,
        });

        expect(progress.gradedUnits.get(3)?.questions?.get('q1')?.final).toBe(
          final,
        );
      },
    );

    it('scores a restored answer with no verdict, or leaves it out, as score() is now added or removed', () => {
      const progress = new ProgressState(createManifest(0), createConfig());
      progress.markStandaloneQuestion(3, 'survey', 100, true, 1, UNSCORED);
      progress.markStandaloneQuestion(3, 'rated', 40, true, 1, {
        correct: null,
        retries: 0,
      });
      progress.markStandaloneQuestion(3, 'wrong', 0, true);

      progress.registerStandaloneQuestion(3, 'survey', {
        graded: true,
        weight: 1,
        customScore: true,
      });
      progress.registerStandaloneQuestion(3, 'rated', {
        graded: true,
        weight: 1,
      });

      const questions = progress.gradedUnits.get(3)?.questions;
      expect(questions?.get('survey')).toEqual(
        expect.objectContaining({ unscored: false }),
      );
      expect(questions?.get('rated')).toEqual(
        expect.objectContaining({ unscored: true, final: true }),
      );
      expect(progress.pageScore(3)).toBe(50);
    });

    it('normalizes an unusable weight and ignores an unanswered question', () => {
      const progress = new ProgressState(createManifest(0), createConfig());
      progress.markStandaloneQuestion(3, 'q1', 100, true, 3);
      progress.registerStandaloneQuestion(3, 'q1', {
        graded: true,
        weight: -2,
      });
      expect(progress.gradedUnits.get(3)?.questions?.get('q1')?.weight).toBe(1);

      progress.registerStandaloneQuestion(3, 'unanswered', {
        graded: true,
        weight: 5,
      });
      progress.registerStandaloneQuestion(9, 'q1', { graded: true, weight: 5 });
      expect(progress.gradedUnits.get(3)?.questions?.has('unanswered')).toBe(
        false,
      );
      expect(progress.gradedUnits.has(9)).toBe(false);
    });
  });

  describe('pages answered question by question', () => {
    const onePage = () => {
      const progress = new ProgressState(
        createManifest(1, {}, { 0: { graded: true } }),
        createConfig(),
      );
      progress.registerStandaloneQuestion(0, 'q-heavy', {
        graded: true,
        weight: 3,
      });
      progress.registerStandaloneQuestion(0, 'q-light', {
        graded: true,
        weight: 1,
      });
      progress.registerStandaloneQuestion(0, 'q-practice', { graded: false });
      progress.markVisited(0);
      return progress;
    };

    it('holds completion, the score and the pass until every graded question is answered', () => {
      const progress = onePage();

      progress.markStandaloneQuestion(0, 'q-heavy', 100, true, 3);

      expect(progress.pageScore(0)).toBe(100);
      expect(progress.awaitingScore(0)).toBe(true);
      expect(progress.completionStatus).toBe('incomplete');
      expect(progress.gradedScoreFinal).toBe(false);
      expect(progress.successStatus).toBe('unknown');

      progress.markStandaloneQuestion(0, 'q-light', 0, true, 1);

      expect(progress.completionStatus).toBe('complete');
      expect(progress.successStatus).toBe('passed');
      expect(progress.reportedScore).toBe(75);
    });

    it('carries the unanswered questions across a resume', () => {
      const saved = onePage();
      saved.markStandaloneQuestion(0, 'q-heavy', 100, true, 3);
      expect(saved.toSaved().g?.[0]?.w).toEqual(['q-light']);

      const progress = new ProgressState(
        createManifest(1, {}, { 0: { graded: true } }),
        createConfig(),
      );
      progress.restoreFrom(saved.toSaved());

      expect(progress.toSaved().g?.[0]?.w).toEqual(['q-light']);
      expect(progress.awaitingScore(0)).toBe(true);
      expect(progress.completionStatus).toBe('incomplete');
    });

    it('drops a restored question the page no longer registers once it mounts', () => {
      const progress = new ProgressState(
        createManifest(1, {}, { 0: { graded: true } }),
        createConfig(),
      );
      progress.restoreFrom({
        v: [0],
        g: {
          0: { q: { 'q-heavy': [100, 3, 1] }, w: ['q-light', 'q-removed'] },
        },
      });
      progress.registerStandaloneQuestion(0, 'q-heavy', {
        graded: true,
        weight: 3,
      });
      progress.registerStandaloneQuestion(0, 'q-light', {
        graded: true,
        weight: 1,
      });
      progress.pageMounted(0);

      expect(progress.toSaved().g?.[0]?.w).toEqual(['q-light']);

      progress.markStandaloneQuestion(0, 'q-light', 0, true, 1);

      expect(progress.completionStatus).toBe('complete');
    });

    it('holds a page open for a listed question that has not rendered yet', () => {
      const progress = new ProgressState(
        createManifest(1, {}, { 0: { graded: true, questions: ['q1', 'q2'] } }),
        createConfig({ completion: { mode: 'quiz' } }),
      );
      progress.markVisited(0);
      progress.registerStandaloneQuestion(0, 'q1', { graded: true });
      progress.markStandaloneQuestion(0, 'q1', 100, true);

      expect(progress.awaitingScore(0)).toBe(true);
      expect(progress.reportedCompletionStatus).toBe('incomplete');
      expect(progress.successStatus).toBe('unknown');

      progress.registerStandaloneQuestion(0, 'q2', { graded: true });
      progress.markStandaloneQuestion(0, 'q2', 0, true);

      expect(progress.gradedScoreFinal).toBe(true);
      expect(progress.reportedScore).toBe(50);
      expect(progress.successStatus).toBe('failed');
    });

    it('keeps a listed question expected when a resumed page mounts without it', () => {
      const manifest = createManifest(
        1,
        {},
        { 0: { graded: true, questions: ['q1', 'q2'] } },
      );
      const saved = new ProgressState(manifest, createConfig());
      saved.markStandaloneQuestion(0, 'q1', 100, true);
      expect(saved.toSaved().g?.[0]?.w).toBeUndefined();

      const progress = new ProgressState(manifest, createConfig());
      progress.restoreFrom({ g: { 0: { q: { q1: 100 }, w: ['q2'] } } });
      progress.registerStandaloneQuestion(0, 'q1', { graded: true });
      progress.pageMounted(0);

      expect(progress.awaitingScore(0)).toBe(true);
    });
  });

  describe('recalculateSuccess — standalone graded questions', () => {
    it('includes pages with graded standalone questions', () => {
      const manifest = createManifest(5, {}, { 2: { graded: true } });
      const config = createConfig({ completion: { mode: 'quiz' } });
      const progress = new ProgressState(manifest, config);

      progress.markStandaloneQuestion(2, 'q1', 80, true);

      expect(progress.successStatus).toBe('passed');
    });

    it('uses the page average for standalone questions', () => {
      const manifest = createManifest(5, {}, { 2: { graded: true } });
      const config = createConfig();
      const progress = new ProgressState(manifest, config);

      progress.markStandaloneQuestion(2, 'q1', 60, true);
      progress.markStandaloneQuestion(2, 'q2', 60, true);

      expect(progress.successStatus).toBe('failed');
    });

    it('non-graded standalone questions do not affect success', () => {
      const manifest = createManifest(5);
      const config = createConfig();
      const progress = new ProgressState(manifest, config);

      progress.markStandaloneQuestion(2, 'q1', 100, false);

      expect(progress.successStatus).toBe('unknown');
    });

    it('mixes pageConfig graded quizzes with graded standalone pages', () => {
      const manifest = createManifest(
        5,
        { 1: { graded: true } },
        { 3: { graded: true } },
      );
      const config = createConfig({ completion: { mode: 'quiz' } });
      const progress = new ProgressState(manifest, config);

      progress.quizCompleted(1, 100);
      progress.markStandaloneQuestion(3, 'q1', 60, true);

      // Average: (100 + 60) / 2 = 80 → passed
      expect(progress.successStatus).toBe('passed');
    });

    it('pageConfig quiz score takes precedence on a page that also has standalone questions', () => {
      const manifest = createManifest(5, { 2: { graded: true } });
      const config = createConfig({ completion: { mode: 'quiz' } });
      const progress = new ProgressState(manifest, config);

      progress.quizCompleted(2, 90);
      progress.markStandaloneQuestion(2, 'q1', 0, true);

      // Page 2 contributes 90 (the pageConfig quiz score), not 0
      expect(progress.successStatus).toBe('passed');
    });

    it('graded standalone page does not double-count when also a graded pageConfig quiz', () => {
      const manifest = createManifest(5, { 2: { graded: true } });
      const config = createConfig({ completion: { mode: 'quiz' } });
      const progress = new ProgressState(manifest, config);

      progress.quizCompleted(2, 80);
      progress.markStandaloneQuestion(2, 'q1', 80, true);

      // Should be average over 1 page (page 2), not 2 entries
      expect(progress.successStatus).toBe('passed');
      // (Implicit: we trust passed @ 80 ≥ 70; the regression we guard against
      // is the average becoming sum/2 vs sum/1.)
    });
  });

  describe('gradedScore — LMS-reported score', () => {
    it('is unattempted when nothing graded is recorded', () => {
      const manifest = createManifest(5, { 1: { graded: true } });
      const progress = new ProgressState(manifest, createConfig());

      expect(progress.gradedScore.attempted).toBe(false);
    });

    it('includes graded standalone questions', () => {
      const manifest = createManifest(5, {}, { 2: { graded: true } });
      const progress = new ProgressState(manifest, createConfig());

      progress.markStandaloneQuestion(2, 'q1', 80, true);

      expect(progress.gradedScore).toEqual({ average: 80, attempted: true });
    });

    it('excludes non-graded standalone questions', () => {
      const manifest = createManifest(5);
      const progress = new ProgressState(manifest, createConfig());

      progress.markStandaloneQuestion(2, 'q1', 100, false);

      expect(progress.gradedScore.attempted).toBe(false);
    });

    it('ignores a practice answer sharing a page with a graded question', () => {
      const manifest = createManifest(5, {}, { 2: { graded: true } });
      const progress = new ProgressState(manifest, createConfig());

      progress.markStandaloneQuestion(2, 'graded', 100, true);
      progress.markStandaloneQuestion(2, 'practice', 0, false);

      expect(progress.gradedScore.average).toBe(100);
    });

    it('averages quizzes and graded standalone pages together', () => {
      const manifest = createManifest(
        5,
        { 1: { graded: true } },
        { 3: { graded: true } },
      );
      const progress = new ProgressState(manifest, createConfig());

      progress.quizCompleted(1, 100);
      progress.markStandaloneQuestion(3, 'q1', 60, true);

      // (100 + 60) / 2 = 80
      expect(progress.gradedScore.average).toBe(80);
    });

    it('weights pages by pageConfig.weight', () => {
      const manifest = createManifest(
        5,
        { 1: { graded: true } },
        { 1: { weight: 30 }, 3: { graded: true, weight: 70 } },
      );
      const progress = new ProgressState(manifest, createConfig());

      progress.quizCompleted(1, 100);
      progress.markStandaloneQuestion(3, 'q1', 50, true);

      // (100*30 + 50*70) / 100 = 65
      expect(progress.gradedScore.average).toBe(65);
    });

    it('treats a non-positive weight as 1', () => {
      const manifest = createManifest(
        5,
        { 1: { graded: true }, 2: { graded: true } },
        { 1: { weight: 0 }, 2: { weight: Number.NaN } },
      );
      const progress = new ProgressState(manifest, createConfig());

      progress.quizCompleted(1, 100);
      progress.quizCompleted(2, 60);

      expect(progress.gradedScore.average).toBe(80);
    });

    it('weights a declared-graded page in even when it was never attempted', () => {
      const manifest = createManifest(
        5,
        {},
        {
          1: { graded: true, weight: 25 },
          3: { graded: true, weight: 75 },
        },
      );
      const progress = new ProgressState(manifest, createConfig());

      progress.markStandaloneQuestion(1, 'q1', 100, true);

      expect(progress.gradedScore.average).toBe(25);
      expect(progress.successStatus).toBe('unknown');
    });

    it('ignores an undeclared page even once a graded question is answered on it', () => {
      const manifest = createManifest(
        5,
        {},
        { 1: { graded: true, weight: 90 }, 3: { weight: 10 } },
      );
      const progress = new ProgressState(
        manifest,
        createConfig({ completion: { mode: 'quiz' } }),
      );

      progress.markStandaloneQuestion(1, 'q1', 100, true);
      progress.markStandaloneQuestion(3, 'q1', 0, true);

      expect(progress.pageScore(3)).toBe(0);
      expect(progress.gradedScore.average).toBe(100);
      expect(progress.successStatus).toBe('passed');
    });

    it('reports nothing when no page declares graded', () => {
      const progress = new ProgressState(createManifest(5), createConfig());

      progress.markStandaloneQuestion(2, 'q1', 0, true);

      expect(progress.gradedScore.attempted).toBe(false);
      expect(progress.successStatus).toBe('unknown');
    });

    const threeGradedQuizzes = createManifest(3, {
      0: { graded: true },
      1: { graded: true },
      2: { graded: true },
    });

    it('judges pass/fail on the 2-decimal average it reports', () => {
      const progress = new ProgressState(
        threeGradedQuizzes,
        createConfig({
          completion: { mode: 'quiz' },
          scoring: { passingScore: 66.66667 },
        }),
      );

      progress.quizCompleted(0, 100);
      progress.quizCompleted(1, 100);
      progress.quizCompleted(2, 0);

      expect(progress.gradedScore.average).toBe(66.67);
      expect(progress.successStatus).toBe('passed');
    });

    it('fails an average that would round up to the pass mark', () => {
      const progress = new ProgressState(threeGradedQuizzes, createConfig());

      progress.quizCompleted(0, 67);
      progress.quizCompleted(1, 67);
      progress.quizCompleted(2, 75);

      expect(progress.gradedScore.average).toBe(69.67);
      expect(progress.successStatus).toBe('failed');
    });
  });

  describe('optional graded pages (required: false)', () => {
    const examWithOptionalPractice = () =>
      new ProgressState(
        createManifest(
          5,
          {},
          {
            1: { graded: true, weight: 75 },
            3: { graded: true, required: false, weight: 100 },
          },
        ),
        createConfig({ completion: { mode: 'quiz' } }),
      );

    it('counts an optional page once scored, but never takes back a pass', () => {
      const progress = examWithOptionalPractice();

      progress.markStandaloneQuestion(1, 'q1', 100, true);

      expect(progress.gradedScore.average).toBe(100);
      expect(progress.successStatus).toBe('passed');

      progress.markStandaloneQuestion(3, 'q1', 0, true);

      expect(progress.gradedScore.average).toBe(42.86);
      expect(progress.reportedScore).toBe(100);
      expect(progress.successStatus).toBe('passed');
    });

    it('reports the best score from the pass on, and still a higher one', () => {
      const progress = examWithOptionalPractice();

      progress.markStandaloneQuestion(1, 'q1', 80, true);
      progress.markStandaloneQuestion(3, 'q1', 0, true);

      expect(progress.gradedScore.average).toBe(34.29);
      expect(progress.reportedScore).toBe(80);

      progress.markStandaloneQuestion(3, 'q1', 100, true);

      expect(progress.reportedScore).toBe(91.43);
    });

    it('keeps a fixed verdict once a re-grade undoes the completion', () => {
      const manifest = createManifest(
        4,
        { 0: { graded: true }, 1: { graded: true } },
        { 1: { required: false } },
      );
      const progress = new ProgressState(
        manifest,
        createConfig({
          completion: { mode: 'quiz' },
          success: { from: 'fixed', status: 'passed' },
        }),
      );

      progress.quizCompleted(0, 100);

      expect(progress.successStatus).toBe('passed');

      progress.quizCompleted(1, 0);

      expect(progress.completionStatus).toBe('incomplete');
      expect(progress.successStatus).toBe('passed');
    });

    it('cannot complete on the quiz average with no required page to judge', () => {
      const manifest = createManifest(
        5,
        { 1: { graded: true }, 3: { graded: true } },
        { 1: { required: false }, 3: { required: false } },
      );
      const progress = new ProgressState(
        manifest,
        createConfig({ completion: { mode: 'quiz' } }),
      );

      progress.quizCompleted(1, 100);

      expect(progress.gradedScore.average).toBe(100);
      expect(progress.completionStatus).toBe('incomplete');
      expect(progress.successStatus).toBe('unknown');
    });

    it('latches nothing on the partial totals a replay passes through', () => {
      const manifest = createManifest(
        3,
        { 0: { graded: true }, 1: { graded: true }, 2: { graded: true } },
        {
          0: { weight: 50 },
          1: { required: false, weight: 100 },
          2: { weight: 10 },
        },
      );
      const progress = new ProgressState(
        manifest,
        createConfig({ completion: { mode: 'quiz' } }),
      );

      progress.restoreFrom({ g: { 0: { s: 100 }, 1: { s: 0 } } });

      expect(progress.reportedCompletionStatus).toBe('incomplete');
      expect(progress.gradedScoreFinal).toBe(false);
    });
  });

  describe('recalculateCompletion — quiz mode includes graded standalone', () => {
    it('graded standalone pages count toward completion in quiz mode', () => {
      const manifest = createManifest(5, {}, { 2: { graded: true } });
      const config = createConfig({ completion: { mode: 'quiz' } });
      const progress = new ProgressState(manifest, config);

      progress.markStandaloneQuestion(2, 'q1', 80, true);

      expect(progress.completionStatus).toBe('complete');
    });
  });

  describe('verdictFinal', () => {
    const quizMode = createConfig({ completion: { mode: 'quiz' } });

    it('waits for a failing quiz to use its last attempt', () => {
      const progress = new ProgressState(
        createManifest(2, { 0: { graded: true } }),
        quizMode,
      );

      progress.quizCompleted(0, 40);
      progress.quizCompleted(0, 50);
      expect(progress.verdictFinal).toBe(false);

      progress.quizCompleted(0, 30);
      expect(progress.successStatus).toBe('failed');
      expect(progress.verdictFinal).toBe(true);
    });

    it('never takes a failing quiz with no attempt limit as final', () => {
      const manifest = createManifest(1, { 0: { graded: true } });
      delete manifest.pages[0].quiz!.maxAttempts;
      const progress = new ProgressState(manifest, quizMode);
      progress.quizCompleted(0, 40);
      expect(progress.verdictFinal).toBe(false);
    });

    it('takes a quiz scored 100 as final with attempts left', () => {
      const progress = new ProgressState(
        createManifest(2, { 0: { graded: true } }),
        quizMode,
      );
      progress.quizCompleted(0, 100);
      expect(progress.verdictFinal).toBe(true);
    });

    it('waits for an unanswered optional graded page', () => {
      const progress = new ProgressState(
        createManifest(
          2,
          { 0: { graded: true } },
          { 1: { graded: true, required: false } },
        ),
        quizMode,
      );
      for (let i = 0; i < 3; i++) progress.quizCompleted(0, 40);
      expect(progress.verdictFinal).toBe(false);

      progress.markStandaloneQuestion(1, 'q1', 0, true, 1, { final: true });
      expect(progress.verdictFinal).toBe(true);
    });

    it('waits for every graded question on a standalone page to run out of retries', () => {
      const progress = new ProgressState(
        createManifest(1, {}, { 0: { graded: true, questions: ['q1', 'q2'] } }),
        quizMode,
      );

      progress.markStandaloneQuestion(0, 'q1', 0, true, 1, { final: true });
      expect(progress.verdictFinal).toBe(false);

      progress.markStandaloneQuestion(0, 'q2', 0, true);
      expect(progress.verdictFinal).toBe(false);

      progress.markStandaloneQuestion(0, 'q2', 0, true, 1, { final: true });
      expect(progress.verdictFinal).toBe(true);
    });

    it('saves a question out of retries and restores it final', () => {
      const manifest = createManifest(1, {}, { 0: { graded: true } });
      const progress = new ProgressState(manifest, quizMode);
      progress.markStandaloneQuestion(0, 'wrong', 0, true, 1, { final: true });
      progress.markStandaloneQuestion(0, 'right', 100, true);
      progress.markStandaloneQuestion(0, 'practice', 0, false, 1, {
        final: true,
      });

      const saved = progress.toSaved();
      expect(saved.g?.[0].q).toEqual({
        wrong: [0, 1, 9],
        right: 100,
        practice: [0, 1, 0],
      });

      const restored = new ProgressState(manifest, quizMode);
      restored.restoreFrom(JSON.parse(JSON.stringify(saved)));
      expect(restored.verdictFinal).toBe(true);
    });
  });
});
