import { describe, it, expect, vi } from 'vitest';
import {
  withRetry,
  callSyncOrWarn,
  WriteQueue,
} from '../src/runtime/adapters/retry.js';
import { flush, useFakeTimers } from './helpers.js';

const reporter = (code: () => unknown = () => '') => ({
  code,
  message: () => '',
  diagnostic: () => '',
});
const retry = (fn: () => unknown, errorReporter = reporter()) =>
  withRetry(fn, errorReporter, 'Initialize');

describe('withRetry', () => {
  it('returns true on first success', async () => {
    const fn = vi.fn().mockReturnValue('true');
    const result = await retry(fn);
    expect(result).toBe(true);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('returns true for any truthy non-"false" result', async () => {
    expect(await retry(() => 'true')).toBe(true);
    expect(await retry(() => 1)).toBe(true);
    expect(await retry(() => 'ok')).toBe(true);
    expect(await retry(() => undefined)).toBe(true);
    expect(await retry(() => null)).toBe(true);
  });

  it('retries on false return value', async () => {
    const fn = vi
      .fn()
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce('true');
    const result = await retry(fn);
    expect(result).toBe(true);
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('retries on "false" string return value', async () => {
    const fn = vi.fn().mockReturnValueOnce('false').mockReturnValueOnce('true');
    const result = await retry(fn);
    expect(result).toBe(true);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('retries on thrown error', async () => {
    const fn = vi
      .fn()
      .mockImplementationOnce(() => {
        throw new Error('fail');
      })
      .mockReturnValueOnce('true');
    const result = await retry(fn);
    expect(result).toBe(true);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('retries even when the LMS reports a data-model error code', async () => {
    const fn = vi.fn().mockReturnValueOnce('false').mockReturnValueOnce('true');
    const result = await retry(
      fn,
      reporter(() => '301'),
    );
    expect(result).toBe(true);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('returns false after all retries exhausted', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fn = vi.fn().mockReturnValue(false);
    const result = await retry(fn);
    expect(result).toBe(false);
    expect(fn).toHaveBeenCalledTimes(3);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('LMS call failed after retries'),
    );
  });
});

describe('callSyncOrWarn', () => {
  it.each([
    ['true', 0],
    [false, 1],
    ['false', 1],
  ])('returning %j warns %i times', (result, times) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    callSyncOrWarn(() => result, 'Commit', reporter());
    expect(warn).toHaveBeenCalledTimes(times);
  });

  it('warns instead of throwing', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    callSyncOrWarn(
      () => {
        throw new Error('fail');
      },
      'Commit',
      reporter(),
    );
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe('WriteQueue', () => {
  function expectEmpty(queue: WriteQueue, calls: unknown[]): void {
    const before = [...calls];
    queue.drainSync();
    expect(calls).toEqual(before);
  }

  it('flushes operations sequentially', async () => {
    const order: number[] = [];
    const queue = new WriteQueue(reporter());

    queue.enqueue(() => {
      order.push(1);
      return 'true';
    }, 'cmi.location');
    queue.enqueue(() => {
      order.push(2);
      return 'true';
    }, 'cmi.location');
    queue.enqueue(() => {
      order.push(3);
      return 'true';
    }, 'cmi.location');

    await flush();
    expect(order).toEqual([1, 2, 3]);
    expectEmpty(queue, order);
  });

  it.each(['351', 351])(
    'drops a write the LMS rejects with data-model error %j and flushes the rest',
    async (rejected) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const calls: string[] = [];
      let code: unknown = '0';

      const queue = new WriteQueue(reporter(() => code));

      queue.enqueue(() => {
        calls.push('a');
        return 'true';
      }, 'cmi.location');
      queue.enqueue(() => {
        calls.push('b');
        code = rejected;
        return 'false';
      }, 'cmi.interactions.1.id');
      queue.enqueue(() => {
        calls.push('c');
        code = '0';
        return 'true';
      }, 'cmi.location');

      await flush();

      expect(calls).toEqual(['a', 'b', 'c']);
      expectEmpty(queue, calls);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('[cmi.interactions.1.id] (LMS error 351'),
      );
    },
  );

  it.each([
    ['a general error', '101'],
    ['a commit failure reported as a numeric 391', 391],
    ['a code outside the SCORM error tables', '250'],
    ['no error code', ''],
  ])(
    'keeps a write that fails with %s and retries it on the next trigger',
    async (_, code) => {
      useFakeTimers();
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const calls: string[] = [];
      let failing = true;

      const queue = new WriteQueue(reporter(() => code));

      queue.enqueue(() => {
        calls.push('b');
        return failing ? 'false' : 'true';
      }, 'cmi.location');
      queue.enqueue(() => {
        calls.push('c');
        return 'true';
      }, 'cmi.location');

      await vi.runAllTimersAsync();

      expect(calls).toEqual(['b', 'b', 'b']);

      failing = false;
      calls.length = 0;
      queue.enqueue(() => {
        calls.push('d');
        return 'true';
      }, 'cmi.location');

      await vi.runAllTimersAsync();

      expect(calls).toEqual(['b', 'c', 'd']);
      expectEmpty(queue, calls);
    },
  );

  it('drainSync executes all pending operations synchronously', () => {
    const calls: number[] = [];
    const queue = new WriteQueue(reporter());

    // Add items without letting async flush run
    queue.enqueue(() => {
      calls.push(1);
      return 'true';
    }, 'cmi.location');
    queue.enqueue(() => {
      calls.push(2);
      return 'true';
    }, 'cmi.location');

    // Drain synchronously (simulates page unload)
    queue.drainSync();

    expect(calls).toEqual([1, 2]);
    expectEmpty(queue, calls);
  });

  it('drainSync continues past failures', () => {
    const calls: string[] = [];
    const queue = new WriteQueue(reporter());

    queue.enqueue(() => {
      calls.push('a');
      return false; // fails — async flush is now mid-backoff
    }, 'cmi.location');
    queue.enqueue(() => {
      calls.push('b');
      return 'true';
    }, 'cmi.location');

    queue.drainSync();

    // 'a' is retried by drainSync (it was caught mid-backoff, which won't
    // fire during unload — so we re-run it sync). Then 'b' runs.
    expect(calls).toEqual(['a', 'a', 'b']);
    expectEmpty(queue, calls);
  });

  it('drainSync warns with the LMS error for each write that fails at unload', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const queue = new WriteQueue(reporter(() => '101'));

    queue.enqueue(() => 'false', 'cmi.location');
    queue.enqueue(() => 'false', 'cmi.exit');
    queue.drainSync();

    for (const key of ['cmi.location', 'cmi.exit']) {
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining(`[${key}] during terminate (LMS error 101`),
      );
    }
  });

  it('drainSync re-runs the in-flight entry caught mid-backoff', async () => {
    const calls: string[] = [];
    const queue = new WriteQueue(reporter());

    let firstAttempt = true;
    queue.enqueue(() => {
      calls.push('a');
      if (firstAttempt) {
        firstAttempt = false;
        return false; // fail first attempt — async flush sleeps 100ms
      }
      return 'true';
    }, 'cmi.location');

    // Let the first attempt run and the queue settle into backoff.
    await flush();
    expect(calls).toEqual(['a']);

    queue.drainSync();
    // drainSync sees the entry is in-flight (mid-backoff) and retries it
    // synchronously. This time it succeeds.
    expect(calls).toEqual(['a', 'a']);
    expectEmpty(queue, calls);
  });

  it('does not run a drained entry again when a write follows the drain', async () => {
    useFakeTimers();
    const calls: string[] = [];
    const queue = new WriteQueue(reporter());

    queue.enqueue(() => {
      calls.push('a');
      return calls.length > 1;
    }, 'cmi.location');
    queue.drainSync();
    queue.enqueue(() => {
      calls.push('b');
      return 'true';
    }, 'cmi.location');

    await vi.runAllTimersAsync();
    expect(calls).toEqual(['a', 'a', 'b']);
  });
});
