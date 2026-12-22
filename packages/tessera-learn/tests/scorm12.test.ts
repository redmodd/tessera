import { describe, it, expect, vi, beforeEach, type Mocked } from 'vitest';
import {
  SCORM12Adapter,
  type SCORM12API,
} from '../src/runtime/adapters/scorm12.js';
import type { SavedState } from '../src/runtime/persistence.js';
import { validateAgent } from '../src/runtime/xapi/agent-rules.js';
import {
  createConfig,
  flush,
  noDeadline,
  printed,
  scorm12Api,
  scorm2004Api,
  stubLmsFrame,
  useFakeTimers,
  valuesUnder,
} from './helpers.js';

describe('SCORM12Adapter.connect', () => {
  it('connects to an API on a parent frame', async () => {
    const api = scorm12Api();
    stubLmsFrame({ API: api });
    await SCORM12Adapter.connect(createConfig())!.init();
    expect(api.LMSInitialize).toHaveBeenCalled();
  });

  it('connects to an API on the opener chain', async () => {
    const api = scorm12Api();
    const opener: Record<string, unknown> = { API: api };
    opener.parent = opener;
    const win: Record<string, unknown> = { opener };
    win.parent = win;
    win.top = win;
    vi.stubGlobal('window', win);
    await SCORM12Adapter.connect(createConfig())!.init();
    expect(api.LMSInitialize).toHaveBeenCalled();
  });

  it('connects to an API on the opener of a popup the course is framed in', async () => {
    const api = scorm12Api();
    const opener: Record<string, unknown> = { API: api };
    opener.parent = opener;
    const popup: Record<string, unknown> = { opener };
    popup.parent = popup;
    vi.stubGlobal('window', { parent: popup, top: popup, opener: null });
    await SCORM12Adapter.connect(createConfig())!.init();
    expect(api.LMSInitialize).toHaveBeenCalled();
  });

  it('connects to an API on the opener of a framed course window', async () => {
    const api = scorm12Api();
    const opener: Record<string, unknown> = { API: api };
    opener.parent = opener;
    const lms: Record<string, unknown> = { opener: null };
    lms.parent = lms;
    vi.stubGlobal('window', { parent: lms, top: lms, opener });
    await SCORM12Adapter.connect(createConfig())!.init();
    expect(api.LMSInitialize).toHaveBeenCalled();
  });

  it('returns null when the opener has closed', () => {
    const win: Record<string, unknown> = { opener: { parent: null } };
    win.parent = win;
    win.top = win;
    vi.stubGlobal('window', win);
    expect(SCORM12Adapter.connect(createConfig())).toBeNull();
  });

  it("prefers an API on the course's frame chain over the opener's", async () => {
    const api = scorm12Api();
    const openerApi = scorm12Api();
    const opener: Record<string, unknown> = { API: openerApi };
    opener.parent = opener;
    const popup: Record<string, unknown> = { API: api, opener };
    popup.parent = popup;
    vi.stubGlobal('window', { parent: popup, top: popup, opener: null });
    await SCORM12Adapter.connect(createConfig())!.init();
    expect(api.LMSInitialize).toHaveBeenCalled();
    expect(openerApi.LMSInitialize).not.toHaveBeenCalled();
  });

  it('skips a cross-origin frame named like the API', async () => {
    const api = scorm12Api();
    stubLmsFrame({ API: api });
    (window as unknown as Record<string, unknown>).API = {
      get LMSInitialize(): never {
        throw new DOMException('Blocked', 'SecurityError');
      },
    };
    await SCORM12Adapter.connect(createConfig())!.init();
    expect(api.LMSInitialize).toHaveBeenCalled();
  });

  it('climbs past a cross-origin frame', async () => {
    const api = scorm12Api();
    const lms: Record<string, unknown> = { API: api };
    lms.parent = lms;
    const crossOrigin = {
      parent: lms,
      get API(): never {
        throw new DOMException('Blocked', 'SecurityError');
      },
    };
    vi.stubGlobal('window', { parent: crossOrigin });
    await SCORM12Adapter.connect(createConfig())!.init();
    expect(api.LMSInitialize).toHaveBeenCalled();
  });

  it('skips a same-named global that is not the API', async () => {
    const api = scorm12Api();
    stubLmsFrame({ API: api });
    (window as unknown as Record<string, unknown>).API = { id: 'API' };
    await SCORM12Adapter.connect(createConfig())!.init();
    expect(api.LMSInitialize).toHaveBeenCalled();
  });

  it('returns null when no frame exposes the API', () => {
    stubLmsFrame({ API_1484_11: scorm2004Api() });
    expect(SCORM12Adapter.connect(createConfig())).toBeNull();
  });
});

describe('SCORM12Adapter', () => {
  let api: Mocked<SCORM12API>;
  let adapter: SCORM12Adapter;

  beforeEach(() => {
    api = scorm12Api();
    adapter = new SCORM12Adapter(api, createConfig());
  });

  // ---- lifecycle / init ----

  it('calls LMSInitialize on init', async () => {
    await adapter.init();
    expect(api.LMSInitialize).toHaveBeenCalledWith('');
  });

  it('rejects with the LMS error when LMSInitialize is refused', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    let code = '0';
    api.LMSInitialize.mockImplementation(() => {
      code = '101';
      return 'false';
    });
    api.LMSGetValue.mockImplementation(() => {
      code = '301';
      return '';
    });
    api.LMSGetLastError.mockImplementation(() => code);
    api.LMSGetErrorString.mockReturnValue('General Exception');
    api.LMSGetDiagnostic.mockReturnValue('LMS unavailable');
    await expect(adapter.init()).rejects.toThrow(
      'LMS refused Initialize (LMS error 101: General Exception — LMS unavailable)',
    );
  });

  it('rejects when a refusing LMS never reports an error code', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    api.LMSInitialize.mockReturnValue('false');
    await expect(adapter.init()).rejects.toThrow('LMS refused Initialize');
  });

  it.each([
    ['an undefined status', undefined, '0'],
    ['a null status', null, '0'],
    ['an empty error code', 'incomplete', ''],
  ])(
    'rejects when a refusing LMS answers with %s',
    async (_label, status, code) => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      api.LMSInitialize.mockReturnValue('false');
      api.LMSGetValue.mockReturnValue(status as string);
      api.LMSGetLastError.mockReturnValue(code);
      await expect(adapter.init()).rejects.toThrow('LMS refused Initialize');
    },
  );

  it('reads suspend_data on init', async () => {
    const state: SavedState = {
      b: 3,
      v: [0, 1, 2, 3],
      g: { '2': { s: 80 } },
      d: 100,
    };
    api.LMSGetValue.mockImplementation((key) =>
      key === 'cmi.suspend_data' ? JSON.stringify(state) : '',
    );
    await adapter.init();
    expect(adapter.getState()).toEqual(state);
  });

  it('returns null state when no suspend_data', async () => {
    await adapter.init();
    expect(adapter.getState()).toBeNull();
  });

  it('returns null state for corrupted suspend_data', async () => {
    api.LMSGetValue.mockReturnValue('{broken');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await adapter.init();
    expect(adapter.getState()).toBeNull();
    expect(warn).toHaveBeenCalledWith(
      expect.stringMatching(/not valid JSON/),
      expect.any(Error),
    );
  });

  // ---- saveState / suspend_data ----

  it('saves state to suspend_data via queue', async () => {
    await adapter.init();
    const state: SavedState = {
      b: 5,
      v: [0, 1, 2, 3, 4, 5],
      d: 200,
    };
    adapter.saveState(state);
    await flush();
    expect(api.LMSSetValue).toHaveBeenCalledWith(
      'cmi.suspend_data',
      JSON.stringify(state),
    );
  });

  it('saves text outside ASCII as escapes that read back as written', async () => {
    await adapter.init();
    const state: SavedState = {
      b: 0,
      v: [0],
      d: 0,
      u: { t: 'Grün "ß" \\ 日本 مرحبا 😀 \ud83d' },
    };
    adapter.saveState(state);
    await flush();
    const written = vi
      .mocked(api.LMSSetValue)
      .mock.calls.find(([key]) => key === 'cmi.suspend_data')![1];

    expect(written).toMatch(/^[\x20-\x7e]+$/);
    expect(written).toContain('Gr\\u00fcn');
    expect(JSON.parse(written)).toEqual(state);
  });

  it('writes cmi.core.lesson_location from SavedState.b on saveState', async () => {
    await adapter.init();
    adapter.saveState({ b: 4, v: [0, 1, 2, 3, 4], d: 50 });
    await flush();
    expect(api.LMSSetValue).toHaveBeenCalledWith(
      'cmi.core.lesson_location',
      '4',
    );
  });

  describe('suspend_data size guard', () => {
    it('warns once when serialized state exceeds 4096 bytes', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      await adapter.init();
      const big = { padding: 'x'.repeat(4200) };
      const state: SavedState = { b: 0, v: [], d: 0, u: { big } };
      adapter.saveState(state);
      adapter.saveState(state);
      await flush();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toMatch(/SCORM 1\.2 limit of 4096/);
    });

    it('counts the limit on the escaped save, as the session does', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      await adapter.init();
      const state: SavedState = {
        b: 0,
        v: [],
        d: 0,
        u: { t: '東'.repeat(1000) },
      };
      expect(
        new TextEncoder().encode(JSON.stringify(state)).length,
      ).toBeLessThan(4096);
      adapter.saveState(state);
      await flush();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toMatch(/is 60\d\d bytes/);
    });

    it('does not warn for state under the limit', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      await adapter.init();
      adapter.saveState({ b: 0, v: [0], d: 0 });
      await flush();
      expect(warn).not.toHaveBeenCalled();
    });

    it('still writes the oversize value to the LMS', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      await adapter.init();
      const state: SavedState = {
        b: 0,
        v: [],
        d: 0,
        u: { big: 'y'.repeat(4200) },
      };
      adapter.saveState(state);
      await flush();
      expect(api.LMSSetValue).toHaveBeenCalledWith(
        'cmi.suspend_data',
        JSON.stringify(state),
      );
    });
  });

  describe('LMS-supplied mastery_score', () => {
    async function masteryFrom(value: string) {
      api = scorm12Api({ 'cmi.student_data.mastery_score': value });
      adapter = new SCORM12Adapter(api, createConfig());
      await adapter.init();
      return adapter.getMasteryScore();
    }

    it('scales cmi.student_data.mastery_score to [0, 1]', async () => {
      expect(await masteryFrom('60')).toBe(0.6);
      expect(await masteryFrom('0')).toBe(0);
      expect(await masteryFrom('100')).toBe(1);
    });

    it.each(['', ' '])('ignores a blank mastery_score %j', async (value) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      expect(await masteryFrom(value)).toBeNull();
      expect(warn).not.toHaveBeenCalledWith(
        expect.stringContaining('cmi.student_data.mastery_score'),
      );
    });

    it.each(['abc', '-1', '101'])(
      'ignores and warns on mastery_score %j',
      async (value) => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        expect(await masteryFrom(value)).toBeNull();
        expect(warn).toHaveBeenCalledWith(
          expect.stringContaining('cmi.student_data.mastery_score'),
        );
      },
    );

    it('ignores a mastery_score the LMS returns as null', async () => {
      api.LMSGetValue.mockImplementation((key) =>
        key === 'cmi.student_data.mastery_score'
          ? (null as unknown as string)
          : '',
      );
      await adapter.init();
      expect(adapter.getMasteryScore()).toBeNull();
    });

    it('ignores a mastery_score read that throws', async () => {
      api.LMSGetValue.mockImplementation((key) => {
        if (key === 'cmi.student_data.mastery_score') throw new Error('boom');
        return '';
      });
      await adapter.init();
      expect(adapter.getMasteryScore()).toBeNull();
    });
  });

  // ---- lesson_status ----

  describe('lesson_status reconciliation', () => {
    const lessonStatusWrites = () =>
      api.LMSSetValue.mock.calls
        .filter(([k]) => k === 'cmi.core.lesson_status')
        .map(([, v]) => v);
    const lastLessonStatus = () => lessonStatusWrites().at(-1);

    it('sets incomplete when completion is incomplete', async () => {
      adapter.setCompletionStatus('incomplete');
      adapter.commit();
      await flush();
      expect(api.LMSSetValue).toHaveBeenCalledWith(
        'cmi.core.lesson_status',
        'incomplete',
      );
    });

    it('sets completed when completion is complete', async () => {
      adapter.setCompletionStatus('complete');
      adapter.commit();
      await flush();
      expect(api.LMSSetValue).toHaveBeenCalledWith(
        'cmi.core.lesson_status',
        'completed',
      );
    });

    it('success status takes priority over completion', async () => {
      adapter.setCompletionStatus('complete');
      adapter.setSuccessStatus('passed');
      adapter.commit();
      await flush();
      expect(lastLessonStatus()).toBe('passed');
    });

    it('holds failed at incomplete until the course completes', async () => {
      adapter.setSuccessStatus('failed');
      adapter.setCompletionStatus('incomplete');
      adapter.commit();
      await flush();
      expect(lastLessonStatus()).toBe('incomplete');

      adapter.setCompletionStatus('complete');
      adapter.commit();
      await flush();
      expect(lastLessonStatus()).toBe('failed');
    });

    it('releases a held failed once the verdict is final', async () => {
      adapter.setSuccessStatus('failed');
      adapter.commit();
      await flush();
      expect(lastLessonStatus()).toBe('incomplete');

      adapter.setSuccessStatus('failed', true);
      adapter.commit();
      await flush();
      expect(lastLessonStatus()).toBe('failed');
    });

    it('writes one combined lesson_status per commit', async () => {
      adapter.setCompletionStatus('complete');
      adapter.setSuccessStatus('failed');
      adapter.commit();
      await flush();
      expect(lessonStatusWrites()).toEqual(['failed']);
    });

    it('skips a lesson_status equal to the last one written', async () => {
      adapter.setSuccessStatus('passed');
      adapter.commit();
      adapter.setScore(95);
      adapter.setSuccessStatus('passed');
      adapter.commit();
      await flush();
      expect(lessonStatusWrites()).toEqual(['passed']);
    });
  });

  // ---- duration / commit / terminate ----

  it('sets duration in HHHH:MM:SS format via queue', async () => {
    adapter.setDuration(3661);
    await flush();
    expect(api.LMSSetValue).toHaveBeenCalledWith(
      'cmi.core.session_time',
      '0001:01:01.00',
    );
  });

  it('commits via LMSCommit through queue', async () => {
    adapter.commit();
    await flush();
    expect(api.LMSCommit).toHaveBeenCalledWith('');
  });

  it('terminate drains queue then commits and finishes synchronously', () => {
    // Enqueue some operations
    adapter.setScore(90);
    adapter.setDuration(100);

    // Terminate should drain the queue, then commit + finish
    adapter.terminate();

    // Score and duration should have been flushed
    expect(api.LMSSetValue).toHaveBeenCalledWith('cmi.core.score.raw', '90');
    expect(api.LMSSetValue).toHaveBeenCalledWith(
      'cmi.core.session_time',
      '0000:01:40.00',
    );
    // Commit and Finish called synchronously
    expect(api.LMSCommit).toHaveBeenCalledWith('');
    expect(api.LMSFinish).toHaveBeenCalledWith('');
  });

  it('terminate is idempotent', () => {
    adapter.terminate();
    adapter.terminate();
    expect(api.LMSFinish).toHaveBeenCalledTimes(1);
  });

  it('exit finishes the session without leaving the page', async () => {
    await adapter.init();
    await adapter.exit(noDeadline);
    expect(api.LMSFinish).toHaveBeenCalledTimes(1);
    expect(adapter.returnToLMS()).toBe(false);
  });

  it('drops writes after LMSFinish', async () => {
    await adapter.init();
    adapter.terminate();
    api.LMSSetValue.mockClear();
    api.LMSCommit.mockClear();

    adapter.setCompletionStatus('complete');
    adapter.commit();
    await flush();

    expect(api.LMSSetValue).not.toHaveBeenCalled();
    expect(api.LMSCommit).not.toHaveBeenCalled();
  });

  // ---- queue ----

  it('operations are queued sequentially', async () => {
    const order: string[] = [];
    api.LMSSetValue.mockImplementation((key) => {
      order.push(key);
      return 'true';
    });

    adapter.saveState({ b: 0, v: [], d: 0 });
    adapter.setScore(85);

    await flush();

    // suspend_data should come before score fields
    const suspendIdx = order.indexOf('cmi.suspend_data');
    const scoreIdx = order.indexOf('cmi.core.score.raw');
    expect(suspendIdx).toBeLessThan(scoreIdx);
  });

  it('retries on failed LMSSetValue via queue', async () => {
    let callCount = 0;
    api.LMSSetValue.mockImplementation(() => {
      callCount++;
      return callCount >= 3 ? 'true' : 'false';
    });

    useFakeTimers();
    adapter.setScore(85);
    await vi.runAllTimersAsync();
    expect(callCount).toBeGreaterThanOrEqual(3);
  });

  // ---- interactions ----

  describe('reportInteraction', () => {
    const interaction0 = () =>
      valuesUnder(api.LMSSetValue.mock.calls, 'cmi.interactions.0');

    it('writes no description, which SCORM 1.2 lacks', async () => {
      adapter.reportInteraction(
        'q1',
        { type: 'true-false', response: true },
        null,
        'Is it?',
      );
      await flush();
      expect(interaction0()).not.toHaveProperty('description');
    });

    it('writes choice interaction with student_response and HH:MM:SS time', async () => {
      adapter.reportInteraction(
        'q1',
        { type: 'choice', response: ['a', 'b'], correct: ['a'] },
        false,
      );
      await flush();
      expect(interaction0()).toMatchObject({
        id: 'q1',
        type: 'choice',
        student_response: 'a,b',
        'correct_responses.0.pattern': 'a',
        result: 'wrong',
        time: expect.stringMatching(/^\d{2}:\d{2}:\d{2}$/),
      });
    });

    it('slugs non-alphanumeric choice identifiers (SCORM 1.2 CMIIdentifier)', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      adapter.reportInteraction(
        'q1',
        {
          type: 'choice',
          response: ['88 Earth days', 'Iron-rich dust'],
          correct: ['88 Earth days'],
        },
        true,
      );
      await flush();
      expect(interaction0()).toMatchObject({
        student_response: '88_Earth_days,Iron_rich_dust',
        'correct_responses.0.pattern': '88_Earth_days',
      });
    });

    it('records the interaction id by the SCORM id rule', async () => {
      adapter.reportInteraction(
        'café 東',
        { type: 'true-false', response: true },
        null,
      );
      await flush();
      expect(interaction0()).toMatchObject({ id: 'cafe_u6771' });
    });

    it('encodes true-false as t/f per SCORM 1.2', async () => {
      adapter.reportInteraction(
        'tf1',
        { type: 'true-false', response: true, correct: false },
        false,
      );
      await flush();
      expect(interaction0()).toMatchObject({
        student_response: 't',
        'correct_responses.0.pattern': 'f',
      });
    });

    it('uses plain . and , delimiters for matching pairs', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      adapter.reportInteraction(
        'm1',
        {
          type: 'matching',
          response: [
            ['Phobos', 'Mars'],
            ['Europa', 'Jupiter'],
          ],
          correct: [
            ['Phobos', 'Mars'],
            ['Europa', 'Jupiter'],
          ],
        },
        true,
      );
      await flush();
      expect(interaction0()).toMatchObject({
        student_response: 'Phobos.Mars,Europa.Jupiter',
        'correct_responses.0.pattern': 'Phobos.Mars,Europa.Jupiter',
      });
    });

    it('maps choice response/correct to option indexes when options is supplied', async () => {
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
        student_response: '2',
        'correct_responses.0.pattern': '2',
      });
    });

    it('maps matching pairs to indexes via optionPairs', async () => {
      adapter.reportInteraction(
        'm1',
        {
          type: 'matching',
          response: [['Phobos', 'Mars']],
          correct: [['Phobos', 'Mars']],
          optionPairs: {
            left: ['Phobos', 'Europa'],
            right: ['Mars', 'Jupiter'],
          },
        },
        true,
      );
      await flush();
      expect(interaction0()).toMatchObject({
        student_response: '0.0',
        'correct_responses.0.pattern': '0.0',
      });
    });

    it('maps options that carry text by their id', async () => {
      adapter.reportInteraction(
        'q1',
        {
          type: 'choice',
          response: ['b'],
          correct: ['a'],
          options: [
            { id: 'a', text: 'Stop' },
            { id: 'b', text: 'Yield' },
          ],
        },
        false,
      );
      await flush();
      expect(interaction0()).toMatchObject({
        student_response: '1',
        'correct_responses.0.pattern': '0',
      });
    });

    it('skips a null option when mapping ids to indexes', async () => {
      adapter.reportInteraction(
        'q1',
        {
          type: 'choice',
          response: ['b'],
          correct: ['b'],
          options: ['a', null as never, 'b'],
        },
        true,
      );
      await flush();
      expect(interaction0()).toMatchObject({
        student_response: '2',
        'correct_responses.0.pattern': '2',
      });
    });

    it('encodes option indexes past 9 as one base-36 character', async () => {
      const options = Array.from({ length: 12 }, (_, i) => `opt${i}`);
      adapter.reportInteraction(
        'q1',
        { type: 'choice', response: ['opt10'], correct: ['opt11'], options },
        false,
      );
      await flush();
      expect(interaction0()).toMatchObject({
        student_response: 'a',
        'correct_responses.0.pattern': 'b',
      });
    });

    it('encodes matching index ids past 9 as base-36', async () => {
      const ids = Array.from({ length: 11 }, (_, i) => String(i));
      const pairs = ids.map((id): [string, string] => [id, id]);
      adapter.reportInteraction(
        'm1',
        {
          type: 'matching',
          response: pairs,
          correct: pairs,
          optionPairs: { left: ids, right: ids },
        },
        true,
      );
      await flush();
      const expected = '0.0,1.1,2.2,3.3,4.4,5.5,6.6,7.7,8.8,9.9,a.a';
      expect(interaction0()).toMatchObject({
        student_response: expected,
        'correct_responses.0.pattern': expected,
      });
    });

    it('omits only the field whose option index exceeds 35', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const options = Array.from({ length: 40 }, (_, i) => `opt${i}`);
      adapter.reportInteraction(
        'q1',
        { type: 'choice', response: ['opt36'], correct: ['opt2'], options },
        false,
      );
      await flush();
      const fields = interaction0();
      expect(fields).toMatchObject({
        id: 'q1',
        type: 'choice',
        result: 'wrong',
        'correct_responses.0.pattern': '2',
      });
      expect(fields).not.toHaveProperty('student_response');
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining(
          '"q1" is left out of the LMS record: option 37',
        ),
      );
    });

    it('omits a field whose id is not in options instead of slugging it', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      adapter.reportInteraction(
        'q1',
        {
          type: 'choice',
          response: ['r'],
          correct: ['blue'],
          options: ['red', 'blue'],
        },
        false,
      );
      await flush();
      const fields = interaction0();
      expect(fields).toMatchObject({ 'correct_responses.0.pattern': '1' });
      expect(fields).not.toHaveProperty('student_response');
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('"r" is not in its options'),
      );
    });

    it('slugs and warns about multi-character ids when options is not supplied', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      adapter.reportInteraction(
        'q1',
        { type: 'choice', response: ['speed-limit'], correct: ['speed-limit'] },
        true,
      );
      await flush();
      expect(interaction0()).toMatchObject({
        student_response: 'speed_limit',
        'correct_responses.0.pattern': 'speed_limit',
      });
      expect(warn).toHaveBeenCalledOnce();
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining(
          '"q1" sends the id "speed-limit" without options',
        ),
      );
    });

    it('warns about a multi-character matching id sent without optionPairs', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      adapter.reportInteraction(
        'm1',
        { type: 'matching', response: [['a', '10']], correct: [['a', 'b']] },
        false,
      );
      await flush();
      expect(interaction0()).toMatchObject({ student_response: 'a.10' });
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('"m1" sends the id "10" without options'),
      );
    });

    it('does not warn about one-character ids sent without options', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      adapter.reportInteraction(
        'q1',
        { type: 'choice', response: ['a', 'b'], correct: ['a'] },
        false,
      );
      await flush();
      expect(warn).not.toHaveBeenCalled();
    });

    it('warns about a one-character id outside 0-9 and a-z sent without options', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      adapter.reportInteraction(
        'q1',
        { type: 'choice', response: ['b'], correct: ['A'] },
        false,
      );
      await flush();
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('"q1" sends the id "A" without options'),
      );
    });

    it('warns when two step names record as one id', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      adapter.reportInteraction(
        'route',
        {
          type: 'performance',
          response: [
            ['a b', 'x'],
            ['a-b', 'y'],
          ],
        },
        null,
      );
      await flush();
      expect(interaction0()).toMatchObject({ student_response: 'a_b.x,a_b.y' });
      expect(warn).toHaveBeenCalledOnce();
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining(
          'interaction "route" records the ids "a b" and "a-b" both as "a_b"',
        ),
      );
    });

    it('warns when ids sent without options also record as one id', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      adapter.reportInteraction(
        'q1',
        { type: 'choice', response: ['a b'], correct: ['a-b'] },
        false,
      );
      await flush();
      expect(warn.mock.calls).toEqual([
        [expect.stringContaining('"q1" sends the id "a b" without options')],
        [
          expect.stringContaining(
            'records the ids "a b" and "a-b" both as "a_b"',
          ),
        ],
      ]);
    });

    it('warns once when two likert values record the same', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      adapter.reportInteraction(
        'l1',
        { type: 'likert', response: '-1', correct: '+1' },
        false,
      );
      await flush();
      expect(interaction0()).toMatchObject({ student_response: '1' });
      expect(warn).toHaveBeenCalledOnce();
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining(
          'interaction "l1" records the ids "-1" and "+1" both as "1"',
        ),
      );
    });

    it('does not warn about a likert value it sends as written', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      adapter.reportInteraction(
        'l1',
        { type: 'likert', response: 'strongly_agree', correct: 'agree' },
        false,
      );
      await flush();
      expect(warn).not.toHaveBeenCalled();
    });

    it('does not warn when a matching left id and right id record the same', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      adapter.reportInteraction(
        'm1',
        { type: 'matching', response: [['!a', 'a']] },
        null,
      );
      await flush();
      expect(warn).not.toHaveBeenCalled();
    });

    it('drops correct_responses for numeric ranges (SCORM 1.2 has no range pattern)', async () => {
      adapter.reportInteraction(
        'n1',
        { type: 'numeric', response: 22, correct: { min: 19, max: 25 } },
        true,
      );
      await flush();
      const v = interaction0();
      expect(v.student_response).toBe('22');
      expect(v['correct_responses.0.pattern']).toBeUndefined();
      // result still tells the LMS pass/fail
      expect(v.result).toBe('correct');
    });

    it('keeps numeric correct_responses when min == max (single value)', async () => {
      adapter.reportInteraction(
        'n2',
        { type: 'numeric', response: 7, correct: { min: 7, max: 7 } },
        true,
      );
      await flush();
      const v = interaction0();
      expect(v['correct_responses.0.pattern']).toBe('7');
    });

    it('writes one pattern per fill-in alternative', async () => {
      adapter.reportInteraction(
        'fi1',
        { type: 'fill-in', response: 'blue', correct: ['blue', 'Blue'] },
        true,
      );
      await flush();
      expect(interaction0()).toMatchObject({
        'correct_responses.0.pattern': 'blue',
        'correct_responses.1.pattern': 'Blue',
      });
    });

    it('emits no case_matters prefix (SCORM 1.2 has no such syntax)', async () => {
      adapter.reportInteraction(
        'fi2',
        {
          type: 'fill-in',
          response: 'Paris',
          correct: ['Paris'],
          caseMatters: true,
        },
        true,
      );
      await flush();
      const v = interaction0();
      expect(v['correct_responses.0.pattern']).toBe('Paris');
    });

    it('maps long-fill-in to fill-in (SCORM 1.2 has no long-fill-in type)', async () => {
      adapter.reportInteraction(
        'lf1',
        {
          type: 'long-fill-in',
          response: 'a long answer',
          correct: ['a long answer'],
        },
        true,
      );
      await flush();
      const v = interaction0();
      expect(v.type).toBe('fill-in');
    });

    it('cuts a long response and drops an over-long correct answer', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const long = 'a'.repeat(254) + '😀b';
      adapter.reportInteraction(
        'lf2',
        { type: 'long-fill-in', response: long, correct: [long] },
        true,
      );
      await flush();
      const v = interaction0();
      expect(v.student_response).toBe('a'.repeat(254));
      expect(v['correct_responses.0.pattern']).toBeUndefined();
      expect(warn).toHaveBeenCalledWith(
        expect.stringMatching(
          /response of interaction "lf2".*at most 255; the LMS gets the first 254 characters\./,
        ),
      );
      expect(warn).toHaveBeenCalledWith(
        expect.stringMatching(/"lf2" has 1 correct answer\(s\) over the 255/),
      );
    });

    it.each([
      ['an emoji sequence', 252, '\u{1F469}\u200D\u{1F4BB}'],
      ['a combining accent', 254, 'e\u0301'],
    ])('keeps %s whole when cutting a response', async (_, n, tail) => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      adapter.reportInteraction(
        'f4',
        { type: 'fill-in', response: 'a'.repeat(n) + tail },
        null,
      );
      await flush();
      expect(interaction0().student_response).toBe('a'.repeat(n));
    });

    it('drops over-long correct answers before taking the first 10', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const short = Array.from({ length: 11 }, (_, n) => `a${n}`);
      adapter.reportInteraction(
        'f3',
        {
          type: 'fill-in',
          response: 'a0',
          correct: ['x'.repeat(256), ...short],
        },
        true,
      );
      await flush();
      const v = interaction0();
      short.slice(0, 10).forEach((answer, n) => {
        expect(v[`correct_responses.${n}.pattern`]).toBe(answer);
      });
      expect(v['correct_responses.10.pattern']).toBeUndefined();
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('"f3" has 1 correct answer(s) over the 255'),
      );
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining(
          '"f3" has 11 correct answers short enough to record, but this export standard records at most 10',
        ),
      );
    });

    it('cuts a choice response on a whole id', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      adapter.reportInteraction(
        'c1',
        { type: 'choice', response: ['a'.repeat(200), 'b'.repeat(200)] },
        null,
      );
      await flush();
      expect(interaction0().student_response).toBe('a'.repeat(200));
    });

    it('cuts a performance response on a whole step', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const steps: Array<[string, string]> = Array.from(
        { length: 40 },
        (_, k) => [`s${k}`, 'value'],
      );
      adapter.reportInteraction(
        'p1',
        { type: 'performance', response: steps },
        null,
      );
      await flush();
      expect(interaction0().student_response).toBe(
        steps
          .slice(0, 26)
          .map(([s, v]) => `${s}.${v}`)
          .join(','),
      );
    });

    it('cuts the answer of a performance step too long to fit whole', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      adapter.reportInteraction(
        'p2',
        {
          type: 'performance',
          response: [
            ['step_1', 'a'.repeat(300)],
            ['step_2', 'done'],
          ],
        },
        null,
      );
      await flush();
      expect(interaction0().student_response).toBe(`step_1.${'a'.repeat(248)}`);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('"p2" is 319 characters'),
      );
    });

    it('cuts on a whole step when step answers hold commas', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const steps: Array<[string, string]> = Array.from(
        { length: 40 },
        (_, k) => [`s${k}`, 'v, lu'],
      );
      adapter.reportInteraction(
        'p3',
        { type: 'performance', response: steps },
        null,
      );
      await flush();
      expect(interaction0().student_response).toBe(
        steps
          .slice(0, 26)
          .map(([s, v]) => `${s}.${v}`)
          .join(','),
      );
    });

    it('cuts the answer of a first step that holds a comma', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      adapter.reportInteraction(
        'p4',
        { type: 'performance', response: [['s1', `left, ${'x'.repeat(300)}`]] },
        null,
      );
      await flush();
      expect(interaction0().student_response).toBe(
        `s1.left, ${'x'.repeat(246)}`,
      );
    });

    it('maps other to fill-in', async () => {
      adapter.reportInteraction(
        'o1',
        { type: 'other', response: 'x', correct: 'x' },
        true,
      );
      await flush();
      const v = interaction0();
      expect(v.type).toBe('fill-in');
    });

    it('writes result=correct for correct answers', async () => {
      adapter.reportInteraction(
        'q1',
        { type: 'true-false', response: true, correct: true },
        true,
      );
      await flush();
      const v = interaction0();
      expect(v.result).toBe('correct');
    });

    it('omits correct_responses and result when not provided', async () => {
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

    it('reuses the index of an interaction whose id the LMS rejects', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      let code = '0';
      api.LMSSetValue.mockImplementation((key, value) => {
        code = value === 'q1' ? '201' : '0';
        return code === '0' ? 'true' : 'false';
      });
      api.LMSGetLastError.mockImplementation(() => code);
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
      expect(api.LMSSetValue.mock.calls.map(([key]) => key)).toEqual([
        'cmi.interactions.0.id',
        'cmi.interactions.0.id',
        'cmi.interactions.0.type',
        'cmi.interactions.0.correct_responses.0.pattern',
        'cmi.interactions.0.student_response',
        'cmi.interactions.0.result',
        'cmi.interactions.0.time',
      ]);
      expect(api.LMSSetValue).toHaveBeenCalledWith(
        'cmi.interactions.0.id',
        'q2',
      );
    });
  });

  // ---- error logging (parity with cmi5) ----

  describe('error logging parity with cmi5', () => {
    it('warns when cmi.interactions._count is non-numeric (would clobber prior records)', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      api.LMSGetValue.mockImplementation((key) =>
        key === 'cmi.interactions._count' ? 'NaN' : '',
      );
      await adapter.init();
      const messages = printed(warn);
      expect(messages).toMatch(/cmi\.interactions\._count/);
      expect(messages).toMatch(/overwrite prior session records/);
    });

    it('warns when LMSCommit fails during terminate', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      await adapter.init();
      api.LMSCommit.mockReturnValue('false');
      api.LMSGetLastError.mockReturnValue('101');
      api.LMSGetErrorString.mockReturnValue('General Exception');
      adapter.terminate();
      const messages = printed(warn);
      expect(messages).toMatch(/Commit.*during terminate/);
      expect(messages).toMatch(/101/);
    });

    it('warns when LMSFinish fails during terminate', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      await adapter.init();
      api.LMSFinish.mockReturnValue('false');
      api.LMSGetLastError.mockReturnValue('101');
      api.LMSGetErrorString.mockReturnValue('General Exception');
      adapter.terminate();
      const messages = printed(warn);
      expect(messages).toMatch(/Terminate.*during terminate/);
    });

    it.each([
      ['101', 'General Exception', /failed after retries/],
      ['405', 'Incorrect Data Type', /not retrying/],
    ])(
      'SetValue failure %s names the cmi key and includes diagnostic',
      async (code, message, outcome) => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        await adapter.init();
        api.LMSSetValue.mockReturnValue('false');
        api.LMSGetLastError.mockReturnValue(code);
        api.LMSGetErrorString.mockReturnValue(message);
        api.LMSGetDiagnostic.mockReturnValue(
          'student_response invalid CMIFeedback',
        );
        useFakeTimers();
        adapter.setScore(85);
        await vi.runAllTimersAsync();
        const messages = printed(warn);
        expect(messages).toMatch(/cmi\.core\.score\.raw/);
        expect(messages).toContain(code);
        expect(messages).toContain(message);
        expect(messages).toMatch(/student_response invalid CMIFeedback/);
        expect(messages).toMatch(outcome);
      },
    );
  });

  describe('deriveActor', () => {
    const activityId = 'https://example.com/courses/1';

    it('builds an Identified Agent from cmi.core.student_id / student_name', () => {
      const withLearner = new SCORM12Adapter(
        scorm12Api({
          'cmi.core.student_id': 'student-42',
          'cmi.core.student_name': 'Ada Lovelace',
        }),
        createConfig(),
      );
      const actor = withLearner.deriveActor(activityId);
      expect(actor).toEqual({
        account: { homePage: 'https://example.com', name: 'student-42' },
        name: 'Ada Lovelace',
        objectType: 'Agent',
      });
      expect(validateAgent(actor)).toBeNull();
    });

    it('honors an actorAccountHomePage override', () => {
      const withLearner = new SCORM12Adapter(
        scorm12Api({ 'cmi.core.student_id': 'sid' }),
        createConfig(),
      );
      expect(
        withLearner.deriveActor(activityId, 'https://lms.example.com')?.account
          ?.homePage,
      ).toBe('https://lms.example.com');
    });

    it('returns null when the LMS has no learner id', () => {
      expect(adapter.deriveActor(activityId)).toBeNull();
    });
  });
});
