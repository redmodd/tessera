/**
 * Surfaces LMSGetLastError / LMSGetErrorString / LMSGetDiagnostic so failure
 * logs can name the cause instead of a generic "LMS call failed". SCORM
 * Cloud uses the diagnostic to name the offending data-model element.
 */
export interface LMSErrorReporter {
  code(): unknown;
  message(code: string): string;
  diagnostic(code: string): string;
}

/** Attempt count for LMS retry loops (one initial + two retries). */
export const RETRY_ATTEMPTS = 3;

/** Exponential backoff (0-indexed): 100, 200, 400, … ms. */
export function backoffMs(attempt: number): number {
  return 100 * Math.pow(2, attempt);
}

// SCORM SetValue may return string "false" or boolean false; everything else is success.
export function lmsCallSucceeded(result: unknown): boolean {
  return result !== false && result !== 'false';
}

function readLastErrorCode(reporter: LMSErrorReporter): string {
  try {
    return String(reporter.code() ?? '');
  } catch {
    return '';
  }
}

const PERMANENT_LMS_ERRORS = new Set([
  132, 133, 142, 143, 201, 301, 351, 401, 402, 403, 404, 405, 406, 407, 408,
]);

type CallContext = string | (() => string);

function formatContext(context: CallContext): string {
  return ` [${typeof context === 'function' ? context() : context}]`;
}

function formatLMSErrorDetail(
  errorReporter: LMSErrorReporter,
  code: string,
): string {
  if (!code || code === '0') return '';
  let msg = '';
  let diag = '';
  try {
    msg = errorReporter.message(code);
  } catch {}
  try {
    diag = errorReporter.diagnostic(code);
  } catch {}
  let detail = ` (LMS error ${code}`;
  if (msg) detail += `: ${msg}`;
  if (diag && diag !== msg) detail += ` — ${diag}`;
  detail += ')';
  return detail;
}

/** Sync call that warns with the LMS error code on failure (terminate-path). */
export function callSyncOrWarn(
  fn: () => unknown,
  context: CallContext,
  errorReporter: LMSErrorReporter,
): void {
  try {
    if (lmsCallSucceeded(fn())) return;
  } catch (err) {
    console.warn(
      `Tessera: LMS call threw${formatContext(context)} during terminate`,
      err,
    );
    return;
  }
  const code = readLastErrorCode(errorReporter);
  console.warn(
    `Tessera: LMS call failed${formatContext(context)} during terminate${formatLMSErrorDetail(errorReporter, code)}`,
  );
}

/**
 * Retry wrapper for LMS API calls.
 * Makes up to RETRY_ATTEMPTS attempts with exponential backoff.
 * Returns true if the call eventually succeeded, false otherwise.
 *
 * The SCORM `GetLastError` / `GetErrorString` pair is read after each
 * failure and surfaced in the final warning so production triage can name
 * the real failure
 * (e.g., "101 General Exception" or "102 General Initialization Failure").
 *
 * Note: During page unload (pagehide/beforeunload), only the first
 * synchronous attempt will execute — async retries with setTimeout
 * won't run because the page is being torn down. This is acceptable
 * for SCORM adapters where the underlying API calls are synchronous.
 */
export async function withRetry(
  fn: () => unknown,
  errorReporter: LMSErrorReporter,
  context: string,
): Promise<boolean> {
  return (await retryLoop(fn, errorReporter, context)) === 'ok';
}

type RetryOutcome = 'ok' | 'failed' | 'rejected' | 'aborted';

/** Set by WriteQueue, which also drops a write the LMS permanently rejects. */
interface QueueHooks {
  onBackoff(): void;
  /** Return false to abandon the retry loop. */
  onResume(): boolean;
}

async function retryLoop(
  fn: () => unknown,
  errorReporter: LMSErrorReporter,
  context: CallContext,
  queueHooks?: QueueHooks,
): Promise<RetryOutcome> {
  let lastErrCode = '';
  let threw = false;
  let lastError: unknown;
  for (let attempt = 0; attempt < RETRY_ATTEMPTS; attempt++) {
    threw = false;
    try {
      if (lmsCallSucceeded(fn())) return 'ok';
    } catch (err) {
      threw = true;
      lastError = err;
    }
    lastErrCode = readLastErrorCode(errorReporter);
    if (queueHooks && !threw && PERMANENT_LMS_ERRORS.has(Number(lastErrCode))) {
      console.warn(
        `Tessera: LMS rejected the call${formatContext(context)}${formatLMSErrorDetail(errorReporter, lastErrCode)}, not retrying`,
      );
      return 'rejected';
    }
    if (attempt < RETRY_ATTEMPTS - 1) {
      queueHooks?.onBackoff();
      await new Promise((r) => setTimeout(r, backoffMs(attempt)));
      if (queueHooks && !queueHooks.onResume()) return 'aborted';
    }
  }
  if (threw) {
    console.warn(
      `Tessera: LMS call threw${formatContext(context)} on final retry`,
      lastError,
    );
  }
  console.warn(
    `Tessera: LMS call failed after retries${formatContext(context)}${formatLMSErrorDetail(errorReporter, lastErrCode)}, continuing without persistence`,
  );
  return 'failed';
}

interface QueueEntry {
  fn: () => unknown;
  context: CallContext;
}

/**
 * Sequential write queue for LMS operations.
 * Enqueues operations and flushes them sequentially with retry.
 * An operation the LMS rejects with a permanent error is logged and dropped
 * so it cannot block the writes queued behind it. Any other failure stops
 * the queue and is retried on the next flush trigger.
 */
export class WriteQueue {
  #queue: QueueEntry[] = [];
  #flushing = false;
  /**
   * The entry whose failed attempt the flush is waiting to retry. The backoff
   * timer won't fire during unload, so drainSync takes the entry back.
   */
  #inFlight: QueueEntry | null = null;

  readonly #errorReporter: LMSErrorReporter;

  constructor(errorReporter: LMSErrorReporter) {
    this.#errorReporter = errorReporter;
  }

  /**
   * Enqueue an operation and trigger a flush.
   */
  enqueue(fn: () => unknown, context: CallContext): void {
    this.#queue.push({ fn, context });
    if (!this.#flushing) {
      void this.#flush();
    }
  }

  /**
   * Flush the queue sequentially. An operation the LMS rejects with a
   * permanent error is dropped after one attempt. Any other failure is
   * re-inserted at the front after retries and the flush stops, so the
   * next trigger (or drainSync) runs it again.
   */
  async #flush(): Promise<void> {
    this.#flushing = true;

    while (this.#queue.length > 0) {
      const entry = this.#queue.shift()!;
      const outcome = await retryLoop(
        entry.fn,
        this.#errorReporter,
        entry.context,
        {
          onBackoff: () => {
            this.#inFlight = entry;
          },
          onResume: () => {
            if (this.#inFlight !== entry) return false;
            this.#inFlight = null;
            return true;
          },
        },
      );

      if (outcome === 'failed') {
        this.#queue.unshift(entry);
        break;
      }
    }

    this.#flushing = false;
  }

  /**
   * Synchronously drain the queue (best-effort, single attempt each).
   * Used during page unload where async operations cannot complete.
   */
  drainSync(): void {
    if (this.#inFlight) {
      this.#queue.unshift(this.#inFlight);
      this.#inFlight = null;
    }
    while (this.#queue.length > 0) {
      const entry = this.#queue.shift()!;
      callSyncOrWarn(entry.fn, entry.context, this.#errorReporter);
    }
  }
}
