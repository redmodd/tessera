// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { SCORM12Adapter } from '../src/runtime/adapters/scorm12.js';
import type { SavedState } from '../src/runtime/persistence.js';
import {
  createReal12Lms,
  relaunch12,
  writtenValues,
  type RealLms12,
} from './helpers/real-lms.js';
import { createConfig, flush, useFakeTimers } from './helpers.js';

describe('SCORM12Adapter against scorm-again', () => {
  let lms: RealLms12;
  let adapter: SCORM12Adapter;

  function start(): Promise<void> {
    lms = createReal12Lms();
    adapter = new SCORM12Adapter(lms.api, createConfig());
    return adapter.init();
  }

  it('starts and loads saved state when the session is already open', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const state: SavedState = { b: 1, v: [0, 1], d: 10 };
    lms = createReal12Lms();
    lms.raw.loadFromFlattenedJSON({
      'cmi.suspend_data': JSON.stringify(state),
    });
    lms.raw.LMSInitialize('');
    adapter = new SCORM12Adapter(lms.api, createConfig());
    await adapter.init();
    expect(adapter.getState()).toEqual(state);
  });

  it('a full happy-path session produces no rejected writes', async () => {
    await start();
    adapter.saveState({ b: 3, v: [0, 1, 2, 3], g: { '2': { s: 80 } }, d: 100 });
    adapter.setScore(85);
    adapter.setCompletionStatus('complete');
    adapter.setSuccessStatus('passed');
    adapter.setDuration(3661);
    adapter.reportInteraction(
      'q1',
      { type: 'choice', response: ['a', 'b'], correct: ['a'] },
      false,
    );
    adapter.commit();
    await flush();
    expect(lms.errors).toEqual([]);
  });

  it('stores a valid score the runtime reads back', async () => {
    await start();
    adapter.setScore(85);
    await flush();
    expect(lms.errors).toEqual([]);
    expect(lms.raw.LMSGetValue('cmi.core.score.raw')).toBe('85');
    expect(lms.raw.LMSGetValue('cmi.core.score.min')).toBe('0');
    expect(lms.raw.LMSGetValue('cmi.core.score.max')).toBe('100');
  });

  it('real(10,7) rounding keeps a fractional score in the data model', async () => {
    await start();
    adapter.setScore((7 / 11) * 100);
    await flush();
    expect(lms.errors).toEqual([]);
    expect(lms.raw.LMSGetValue('cmi.core.score.raw')).toBe('63.6363636');
  });

  it('lesson_status vocabulary is accepted (completed / passed)', async () => {
    await start();
    adapter.setCompletionStatus('complete');
    adapter.setSuccessStatus('passed');
    adapter.commit();
    await flush();
    expect(lms.errors).toEqual([]);
    // success takes priority over completion in lesson_status
    expect(lms.raw.LMSGetValue('cmi.core.lesson_status')).toBe('passed');
  });

  it('persists suspend_data + lesson_location the runtime reads back', async () => {
    await start();
    const state: SavedState = { b: 4, v: [0, 1, 2, 3, 4], d: 50 };
    adapter.saveState(state);
    await flush();
    expect(lms.errors).toEqual([]);
    expect(lms.raw.LMSGetValue('cmi.suspend_data')).toBe(JSON.stringify(state));
    expect(lms.raw.LMSGetValue('cmi.core.lesson_location')).toBe('4');
  });

  it('accepts exit + session_time vocabulary', async () => {
    await start();
    adapter.setExit('suspend');
    adapter.setDuration(3661);
    await flush();
    expect(lms.errors).toEqual([]);
  });

  describe('interactions (write-only — verified via log + empty errors)', () => {
    it.each([
      [
        'choice',
        { type: 'choice', response: ['a', 'b'], correct: ['a'] },
        false,
      ],
      [
        'true-false',
        { type: 'true-false', response: true, correct: false },
        false,
      ],
      [
        'matching',
        {
          type: 'matching',
          response: [['Phobos', 'Mars']],
          correct: [['Phobos', 'Mars']],
        },
        true,
      ],
      [
        'numeric',
        { type: 'numeric', response: 22, correct: { min: 19, max: 25 } },
        true,
      ],
      [
        'numeric',
        { type: 'numeric', response: 22, correct: { min: 19 } },
        true,
      ],
      [
        'performance',
        {
          type: 'performance',
          response: [['s', '3']],
          correct: [['s', '1[:]5']],
        },
        true,
      ],
      ['likert', { type: 'likert', response: 'agree' }, null],
    ] as const)(
      'a %s interaction is accepted by the data model',
      async (_label, interaction, correct) => {
        await start();
        adapter.reportInteraction('q1', interaction as never, correct);
        await flush();
        expect(lms.errors).toEqual([]);
        const written = writtenValues(lms.log, 'cmi.interactions.0');
        expect(written.id).toBe('q1');
        expect(written.type).toBeDefined();
      },
    );
  });

  it('a resumed session reads prior suspend_data and continues interaction indexing', async () => {
    // First session: save state + report one interaction, then terminate.
    await start();
    const state: SavedState = {
      b: 2,
      v: [0, 1, 2],
      g: { '1': { s: 90 } },
      d: 120,
    };
    adapter.saveState(state);
    adapter.reportInteraction(
      'q1',
      { type: 'true-false', response: true, correct: true },
      true,
    );
    await flush();
    adapter.terminate();
    expect(lms.errors).toEqual([]);

    // Second session: a fresh runtime seeded with the persisted record, the
    // way a real LMS restores state on re-launch.
    lms = relaunch12(lms);
    const resumed = new SCORM12Adapter(lms.api, createConfig());
    await resumed.init();
    expect(resumed.getState()).toEqual(state);
    // New interaction must not clobber index 0 — _count was 1, so it lands at 1.
    resumed.reportInteraction(
      'q2',
      { type: 'choice', response: ['a'], correct: ['a'] },
      true,
    );
    await flush();
    expect(lms.errors).toEqual([]);
    const written = writtenValues(lms.log, 'cmi.interactions.1');
    expect(written.id).toBe('q2');
  });

  it('the wrapper has teeth: an out-of-range score is flagged', async () => {
    await start();
    // The adapter does not clamp score.raw to 0..100; 150 is out of the SCORM
    // 1.2 range and a real LMS rejects it (405). The always-true mock never
    // would.
    useFakeTimers();
    adapter.setScore(150);
    await vi.runAllTimersAsync();
    expect(lms.errors.some((e) => e.key === 'cmi.core.score.raw')).toBe(true);
    expect(lms.errors[0].code).toBe('405');
  });
});
