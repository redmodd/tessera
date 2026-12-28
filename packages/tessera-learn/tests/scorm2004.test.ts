import { describe, it, expect, vi, beforeEach, type Mocked } from 'vitest';
import {
  SCORM2004Adapter,
  type SCORM2004API,
} from '../src/runtime/adapters/scorm2004.js';
import type { SavedState } from '../src/runtime/persistence.js';
import {
  createConfig,
  flush,
  noDeadline,
  scorm12Api,
  scorm2004Api,
  stubLmsFrame,
  valuesUnder,
} from './helpers.js';

describe('SCORM2004Adapter.connect', () => {
  it('connects to an API on a parent frame', async () => {
    const api = scorm2004Api();
    stubLmsFrame({ API_1484_11: api });
    await SCORM2004Adapter.connect(createConfig())!.init();
    expect(api.Initialize).toHaveBeenCalled();
  });

  it('returns null when no frame exposes the API', () => {
    stubLmsFrame({ API: scorm12Api() });
    expect(SCORM2004Adapter.connect(createConfig())).toBeNull();
  });
});

describe('SCORM2004Adapter', () => {
  let api: Mocked<SCORM2004API>;
  let adapter: SCORM2004Adapter;

  beforeEach(() => {
    api = scorm2004Api();
    adapter = new SCORM2004Adapter(api, createConfig());
  });

  it('calls Initialize on init', async () => {
    await adapter.init();
    expect(api.Initialize).toHaveBeenCalledWith('');
  });

  it('rejects with the LMS error when the session has already ended', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    api.Initialize.mockReturnValue('false');
    api.GetLastError.mockReturnValue('104');
    api.GetErrorString.mockReturnValue('Content Instance Terminated');
    await expect(adapter.init()).rejects.toThrow(
      '[tessera] LMS refused Initialize (LMS error 104: Content Instance Terminated)',
    );
  });

  it('rejects when the LMS reports an ended session as already initialized', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    api.Initialize.mockReturnValue('false');
    api.GetLastError.mockReturnValue('103');
    api.GetErrorString.mockReturnValue('Already Initialized');
    api.GetValue.mockReturnValue('');
    await expect(adapter.init()).rejects.toThrow(
      '[tessera] LMS refused Initialize (LMS error 103: Already Initialized)',
    );
  });

  it('reads suspend_data on init', async () => {
    const state: SavedState = {
      b: 3,
      v: [0, 1, 2, 3],
      g: { '2': { s: 80 } },
      d: 100,
    };
    api.GetValue.mockImplementation((key) =>
      key === 'cmi.suspend_data' ? JSON.stringify(state) : '',
    );
    await adapter.init();
    expect(adapter.getState()).toEqual(state);
  });

  it('returns null state when no suspend_data', async () => {
    await adapter.init();
    expect(adapter.getState()).toBeNull();
  });

  it('returns null state for corrupted data', async () => {
    api.GetValue.mockReturnValue('{broken');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await adapter.init();
    expect(adapter.getState()).toBeNull();
    expect(warn).toHaveBeenCalledWith(
      expect.stringMatching(/not valid JSON/),
      expect.any(Error),
    );
  });

  it('saves state to suspend_data via queue', async () => {
    await adapter.init();
    const state: SavedState = {
      b: 5,
      v: [0, 1, 2, 3, 4, 5],
      d: 200,
    };
    adapter.saveState(state);
    await flush();
    expect(api.SetValue).toHaveBeenCalledWith(
      'cmi.suspend_data',
      JSON.stringify(state),
    );
  });

  describe('suspend_data size guard', () => {
    it('warns once when serialized state exceeds 64000 bytes', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      await adapter.init();
      const state: SavedState = {
        b: 0,
        v: [],
        d: 0,
        u: { big: 'x'.repeat(64100) },
      };
      adapter.saveState(state);
      adapter.saveState(state);
      await flush();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toMatch(/SCORM 2004 limit of 64000/);
    });

    it('does not warn at the SCORM 1.2 threshold (would warn under 1.2)', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      await adapter.init();
      adapter.saveState({
        b: 0,
        v: [],
        d: 0,
        u: { big: 'y'.repeat(5000) },
      });
      await flush();
      expect(warn).not.toHaveBeenCalled();
    });
  });

  it('rounds fractional scores to real(10,7) — no >7-digit decimal trips 406', async () => {
    // 7 / 11 * 100 = 63.6363636363... → raw must not exceed 7 fractional digits
    adapter.setScore((7 / 11) * 100);
    await flush();
    expect(api.SetValue).toHaveBeenCalledWith('cmi.score.raw', '63.6363636');
    expect(api.SetValue).toHaveBeenCalledWith('cmi.score.scaled', '0.6363636');
  });

  it('clamps cmi.score.scaled to the spec-defined [-1,1] band', async () => {
    adapter.setScore(150);
    await flush();
    expect(api.SetValue).toHaveBeenCalledWith('cmi.score.scaled', '1');
  });

  it('sets completion_status to completed', async () => {
    adapter.setCompletionStatus('complete');
    await flush();
    expect(api.SetValue).toHaveBeenCalledWith(
      'cmi.completion_status',
      'completed',
    );
  });

  it('sets completion_status to incomplete', async () => {
    adapter.setCompletionStatus('incomplete');
    await flush();
    expect(api.SetValue).toHaveBeenCalledWith(
      'cmi.completion_status',
      'incomplete',
    );
  });

  it('sets success_status to passed', async () => {
    adapter.setSuccessStatus('passed');
    await flush();
    expect(api.SetValue).toHaveBeenCalledWith('cmi.success_status', 'passed');
  });

  it('sets success_status to failed', async () => {
    adapter.setSuccessStatus('failed');
    await flush();
    expect(api.SetValue).toHaveBeenCalledWith('cmi.success_status', 'failed');
  });

  it('sets duration in ISO 8601 format via queue', async () => {
    adapter.setDuration(3661);
    await flush();
    expect(api.SetValue).toHaveBeenCalledWith('cmi.session_time', 'PT1H1M1S');
  });

  it('commits via Commit through queue', async () => {
    adapter.commit();
    await flush();
    expect(api.Commit).toHaveBeenCalledWith('');
  });

  it('terminate drains queue then commits and terminates synchronously', () => {
    adapter.setScore(90);
    adapter.setDuration(100);

    adapter.terminate();

    expect(api.SetValue).toHaveBeenCalledWith('cmi.score.raw', '90');
    expect(api.SetValue).toHaveBeenCalledWith('cmi.session_time', 'PT1M40S');
    expect(api.Commit).toHaveBeenCalledWith('');
    expect(api.Terminate).toHaveBeenCalledWith('');
  });

  it('terminate is idempotent', () => {
    adapter.terminate();
    adapter.terminate();
    expect(api.Terminate).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['suspend', 'suspendAll'],
    ['normal', 'exitAll'],
  ] as const)(
    'exit with cmi.exit=%s asks the LMS for %s before Terminate',
    async (mode, request) => {
      await adapter.init();
      const order: string[] = [];
      api.SetValue.mockImplementation((key, value) => {
        order.push(`${key}=${value}`);
        return 'true';
      });
      api.Terminate.mockImplementation(() => {
        order.push('Terminate');
        return 'true';
      });

      adapter.setExit(mode);
      await adapter.exit(noDeadline);

      expect(order.slice(-2)).toEqual([
        `adl.nav.request=${request}`,
        'Terminate',
      ]);
    },
  );

  it('operations are queued sequentially', async () => {
    const order: string[] = [];
    api.SetValue.mockImplementation((key) => {
      order.push(key);
      return 'true';
    });

    adapter.saveState({ b: 0, v: [], d: 0 });
    adapter.setScore(85);

    await flush();

    const suspendIdx = order.indexOf('cmi.suspend_data');
    const scoreIdx = order.indexOf('cmi.score.raw');
    expect(suspendIdx).toBeLessThan(scoreIdx);
  });

  it('writes cmi.location from SavedState.b on saveState', async () => {
    await adapter.init();
    adapter.saveState({ b: 7, v: [0, 1, 2, 3, 4, 5, 6, 7], d: 100 });
    await flush();
    expect(api.SetValue).toHaveBeenCalledWith('cmi.location', '7');
  });

  it('writes cmi.progress_measure=1 when setCompletionStatus is complete', async () => {
    await adapter.init();
    adapter.setCompletionStatus('complete');
    await flush();
    expect(api.SetValue).toHaveBeenCalledWith('cmi.progress_measure', '1');
  });

  it('does not write progress_measure when status is incomplete', async () => {
    await adapter.init();
    adapter.setCompletionStatus('incomplete');
    await flush();
    const progressCalls = api.SetValue.mock.calls.filter(
      ([k]) => k === 'cmi.progress_measure',
    );
    expect(progressCalls).toHaveLength(0);
  });

  describe('cmi.mode honoring (browse / review launches)', () => {
    function launchIn(mode: 'review' | 'browse'): void {
      api.GetValue.mockImplementation((key) =>
        key === 'cmi.mode' ? mode : '',
      );
    }
    function settersDidNotFire(): void {
      const writes = api.SetValue.mock.calls.map(([k]) => k);
      expect(writes).not.toContain('cmi.score.raw');
      expect(writes).not.toContain('cmi.completion_status');
      expect(writes).not.toContain('cmi.success_status');
      expect(writes).not.toContain('cmi.session_time');
      expect(writes).not.toContain('cmi.exit');
      expect(writes).not.toContain('cmi.suspend_data');
      expect(writes).not.toContain('cmi.location');
    }

    it('refuses every learner-record write in review mode', async () => {
      launchIn('review');
      await adapter.init();
      adapter.setScore(85);
      adapter.setCompletionStatus('complete');
      adapter.setSuccessStatus('passed');
      adapter.setDuration(100);
      adapter.setExit('normal');
      adapter.saveState({ b: 3, v: [0, 1, 2, 3], d: 100 });
      adapter.reportInteraction(
        'q1',
        { type: 'true-false', response: true },
        true,
      );
      await flush();
      settersDidNotFire();
    });

    it('refuses every learner-record write in browse mode', async () => {
      launchIn('browse');
      await adapter.init();
      adapter.setScore(85);
      adapter.setCompletionStatus('complete');
      adapter.saveState({ b: 3, v: [], d: 0 });
      await flush();
      settersDidNotFire();
    });
  });

  describe('LMS-supplied thresholds', () => {
    async function masteryFrom(value: string) {
      api = scorm2004Api({ 'cmi.scaled_passing_score': value });
      adapter = new SCORM2004Adapter(api, createConfig());
      await adapter.init();
      return adapter.getMasteryScore();
    }

    it('reads cmi.scaled_passing_score and exposes via getMasteryScore()', async () => {
      expect(await masteryFrom('0.7')).toBe(0.7);
    });

    it('reads a negative cmi.scaled_passing_score as a pass mark of 0', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      expect(await masteryFrom('-0.5')).toBe(0);
      expect(warn).not.toHaveBeenCalled();
    });

    it('ignores and warns on an out-of-range threshold', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      expect(await masteryFrom('1.5')).toBeNull();
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('cmi.scaled_passing_score'),
      );
    });
  });

  describe('reportInteraction', () => {
    const interaction0 = () =>
      valuesUnder(api.SetValue.mock.calls, 'cmi.interactions.0');

    it('writes the question text as the description, tagged with the course language and cut to 250 characters', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      adapter = new SCORM2004Adapter(api, createConfig({ language: 'fr' }));
      adapter.reportInteraction(
        'q1',
        { type: 'true-false', response: true },
        null,
        'Is it?',
      );
      adapter.reportInteraction(
        'q2',
        { type: 'true-false', response: true },
        null,
        'x'.repeat(260),
      );
      adapter.reportInteraction(
        'q3',
        { type: 'true-false', response: true },
        null,
        '{lang=fr} Vrai?',
      );
      await flush();
      const at = (n: number) =>
        valuesUnder(api.SetValue.mock.calls, `cmi.interactions.${n}`);
      expect(at(0).description).toBe('{lang=fr}Is it?');
      expect(at(1).description).toBe('{lang=fr}' + 'x'.repeat(250));
      expect(at(2)).not.toHaveProperty('description');
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toMatch(
        /description of interaction "q3" is left out/,
      );
    });

    it.each([
      ['fr-CA', 'fr-CA'],
      ['zh-Hant-TW', 'zh-Hant-TW'],
      ['de-CH-1901', 'de-CH-1901'],
      ['ca-ES-valencia', 'ca-ES'],
      ['en-US-x-twain', 'en-US'],
      ['en-x-ab', 'en'],
      ['en-u-ca-gregory', 'en'],
      ['de-DE-u-co-phonebk', 'de-DE'],
      ['en-a-bbb-x-a-ccc', 'en'],
    ])(
      'tags the description of a %s course with {lang=%s}, which Moodle accepts',
      async (language, tag) => {
        adapter = new SCORM2004Adapter(api, createConfig({ language }));
        adapter.reportInteraction(
          'q1',
          { type: 'true-false', response: true },
          null,
          'Vrai?',
        );
        await flush();
        const { description } = interaction0();
        expect(description).toBe(`{lang=${tag}}Vrai?`);
        // Moodle's SCORM 2004 CMILangString250, anchored.
        expect(description).toMatch(
          /^\{lang=[a-zA-Z]{2,3}(-[a-zA-Z0-9-]{2,8})?\}[^{].{0,250}$/,
        );
      },
    );

    it('replaces whitespace in the interaction id', async () => {
      adapter.reportInteraction(
        'my question',
        { type: 'true-false', response: true },
        null,
      );
      await flush();
      expect(interaction0()).toMatchObject({ id: 'my_question' });
    });

    it('warns when two question ids record as the same interaction id', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const report = (id: string) =>
        adapter.reportInteraction(
          id,
          { type: 'true-false', response: true },
          null,
        );
      report('q_1');
      report('q_1');
      expect(warn).not.toHaveBeenCalled();
      report('q 1');
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toMatch(
        /interactions "q_1" and "q 1" both record as "q_1" under SCORM 2004/,
      );
    });

    it('writes choice interaction fields', async () => {
      adapter.reportInteraction(
        'q1',
        { type: 'choice', response: ['a', 'b'], correct: ['a'] },
        false,
      );
      await flush();
      expect(interaction0()).toMatchObject({
        id: 'q1',
        type: 'choice',
        learner_response: 'a[,]b',
        'correct_responses.0.pattern': 'a',
        result: 'incorrect',
        // Zone-free, second-resolution, see formatISO8601Timestamp tests.
        timestamp: expect.stringMatching(
          /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/,
        ),
      });
    });

    it('writes true-false interaction', async () => {
      adapter.reportInteraction(
        'tf1',
        { type: 'true-false', response: true, correct: true },
        true,
      );
      await flush();
      expect(interaction0()).toMatchObject({
        type: 'true-false',
        learner_response: 'true',
        'correct_responses.0.pattern': 'true',
        result: 'correct',
      });
    });

    it('writes fill-in interaction', async () => {
      adapter.reportInteraction(
        'fi1',
        { type: 'fill-in', response: 'Paris', correct: ['Paris', 'paris'] },
        true,
      );
      await flush();
      expect(interaction0()).toMatchObject({
        type: 'fill-in',
        learner_response: 'Paris',
        'correct_responses.0.pattern': 'Paris',
        'correct_responses.1.pattern': 'paris',
      });
    });

    it('prefixes fill-in patterns with case_matters when set', async () => {
      adapter.reportInteraction(
        'fi2',
        {
          type: 'fill-in',
          response: 'Paris',
          correct: ['Paris', 'paris'],
          caseMatters: true,
        },
        true,
      );
      await flush();
      expect(interaction0()).toMatchObject({
        'correct_responses.0.pattern': '{case_matters=true}Paris',
        'correct_responses.1.pattern': '{case_matters=true}paris',
      });
    });

    it('omits the prefix when caseMatters is false', async () => {
      adapter.reportInteraction(
        'fi3',
        {
          type: 'fill-in',
          response: 'Paris',
          correct: ['Paris', 'paris'],
          caseMatters: false,
        },
        true,
      );
      await flush();
      expect(interaction0()).toMatchObject({
        'correct_responses.0.pattern': 'Paris',
        'correct_responses.1.pattern': 'paris',
      });
    });

    it('writes a single pattern for long-fill-in (2004 allows only one)', async () => {
      adapter.reportInteraction(
        'lf1',
        {
          type: 'long-fill-in',
          response: 'answer one',
          correct: ['answer one', 'answer two'],
        },
        true,
      );
      await flush();
      const v = interaction0();
      expect(v['correct_responses.0.pattern']).toBe('answer one');
      expect(v['correct_responses.1.pattern']).toBeUndefined();
    });

    it('writes a long-fill-in response past 255 characters in full', async () => {
      const long = 'a'.repeat(300);
      adapter.reportInteraction(
        'lf2',
        { type: 'long-fill-in', response: long, correct: [long] },
        true,
      );
      await flush();
      const v = interaction0();
      expect(v.learner_response).toBe(long);
      expect(v['correct_responses.0.pattern']).toBe(long);
    });

    it('caps fill-in patterns at the 10 allowed by the RTE', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      adapter.reportInteraction(
        'fi4',
        {
          type: 'fill-in',
          response: 'a0',
          correct: Array.from({ length: 12 }, (_, n) => `a${n}`),
        },
        true,
      );
      await flush();
      const v = interaction0();
      expect(v['correct_responses.9.pattern']).toBe('a9');
      expect(v['correct_responses.10.pattern']).toBeUndefined();
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining(
          '"fi4" has 12 correct answers but this export standard records at most 10',
        ),
      );
    });

    it('writes matching interaction', async () => {
      adapter.reportInteraction(
        'm1',
        {
          type: 'matching',
          response: [
            ['a', '1'],
            ['b', '2'],
          ],
          correct: [
            ['a', '1'],
            ['b', '2'],
          ],
        },
        true,
      );
      await flush();
      expect(interaction0()).toMatchObject({
        type: 'matching',
        learner_response: 'a[.]1[,]b[.]2',
        'correct_responses.0.pattern': 'a[.]1[,]b[.]2',
      });
    });

    it('writes sequencing interaction', async () => {
      adapter.reportInteraction(
        's1',
        {
          type: 'sequencing',
          response: ['x', 'y', 'z'],
          correct: ['x', 'y', 'z'],
        },
        true,
      );
      await flush();
      expect(interaction0()).toMatchObject({
        type: 'sequencing',
        learner_response: 'x[,]y[,]z',
      });
    });

    it('folds response and correct identifiers to letters, digits and underscores', async () => {
      adapter.reportInteraction(
        's2',
        {
          type: 'sequencing',
          response: ['Sputnik 1 launched', 'Apollo 8\'s "Earthrise" photo'],
          correct: ['Sputnik 1 launched', 'Apollo 8\'s "Earthrise" photo'],
        },
        true,
      );
      await flush();
      const recorded = 'Sputnik_1_launched[,]Apollo_8_s_Earthrise_photo';
      expect(interaction0()).toMatchObject({
        learner_response: recorded,
        'correct_responses.0.pattern': recorded,
      });
    });

    it('ignores `options` and keeps named identifiers (no index mapping for SCORM 2004)', async () => {
      adapter.reportInteraction(
        'q1',
        {
          type: 'choice',
          response: ['speed-limit'],
          correct: ['speed-limit'],
          options: ['stop', 'yield', 'speed-limit', 'merge'],
        },
        true,
      );
      await flush();
      expect(interaction0()).toMatchObject({
        learner_response: 'speed_limit',
        'correct_responses.0.pattern': 'speed_limit',
      });
    });

    it('writes numeric interaction', async () => {
      adapter.reportInteraction(
        'n1',
        { type: 'numeric', response: 7, correct: { min: 5, max: 10 } },
        true,
      );
      await flush();
      expect(interaction0()).toMatchObject({
        type: 'numeric',
        learner_response: '7',
        'correct_responses.0.pattern': '5[:]10',
      });
    });

    it('writes performance interaction', async () => {
      adapter.reportInteraction(
        'p1',
        {
          type: 'performance',
          response: [
            ['stepA', 1],
            ['stepB', 'x'],
          ],
          correct: [
            ['stepA', 1],
            ['stepB', 'x'],
          ],
        },
        true,
      );
      await flush();
      expect(interaction0()).toMatchObject({
        type: 'performance',
        learner_response: 'stepA[.]1[,]stepB[.]x',
      });
    });

    it('omits correct_responses when no correct provided', async () => {
      adapter.reportInteraction(
        'q1',
        { type: 'likert', response: 'agree' },
        null,
      );
      await flush();
      const v = interaction0();
      expect(v['correct_responses.0.pattern']).toBeUndefined();
      expect(v.result).toBeUndefined();
    });

    it('increments index across multiple interactions', async () => {
      adapter.reportInteraction(
        'q1',
        { type: 'other', response: 'a', correct: 'a' },
        true,
      );
      adapter.reportInteraction(
        'q2',
        { type: 'other', response: 'b', correct: 'b' },
        true,
      );
      await flush();
      expect(api.SetValue).toHaveBeenCalledWith('cmi.interactions.0.id', 'q1');
      expect(api.SetValue).toHaveBeenCalledWith('cmi.interactions.1.id', 'q2');
    });

    it('reuses the index of an interaction whose id the LMS rejects', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      let code = '0';
      api.SetValue.mockImplementation((key, value) => {
        code = value === 'q1' ? '351' : '0';
        return code === '0' ? 'true' : 'false';
      });
      api.GetLastError.mockImplementation(() => code);
      adapter.reportInteraction(
        'q1',
        { type: 'other', response: 'a', correct: 'a' },
        true,
      );
      adapter.reportInteraction(
        'q2',
        { type: 'other', response: 'b', correct: 'b' },
        true,
      );
      await flush();
      expect(api.SetValue.mock.calls.map(([key]) => key)).toEqual([
        'cmi.interactions.0.id',
        'cmi.interactions.0.id',
        'cmi.interactions.0.type',
        'cmi.interactions.0.correct_responses.0.pattern',
        'cmi.interactions.0.learner_response',
        'cmi.interactions.0.result',
        'cmi.interactions.0.timestamp',
      ]);
      expect(api.SetValue).toHaveBeenCalledWith('cmi.interactions.0.id', 'q2');
    });
  });

  describe('deriveActor', () => {
    it('reads cmi.learner_id / cmi.learner_name', () => {
      const withLearner = new SCORM2004Adapter(
        scorm2004Api({
          'cmi.learner_id': 'learner-7',
          'cmi.learner_name': 'Grace Hopper',
        }),
        createConfig(),
      );
      expect(withLearner.deriveActor('https://example.com/courses/1')).toEqual({
        account: { homePage: 'https://example.com', name: 'learner-7' },
        name: 'Grace Hopper',
        objectType: 'Agent',
      });
    });
  });
});
