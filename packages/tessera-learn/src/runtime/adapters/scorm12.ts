import { scorm12Type } from '../interaction-format.js';
import type {
  CompletionStatus,
  ExitMode,
  SavedState,
  SuccessStatus,
} from '../persistence.js';
import type { CourseConfig, Verdict } from '../types.js';
import {
  BaseScormAdapter,
  findLMSAPI,
  type ScormDialect,
} from './scorm-base.js';
import { formatHHMMSS, formatReal107 } from './format.js';
import { STANDARDS } from '../standards.js';

/**
 * SCORM 1.2 API interface.
 */
export interface SCORM12API {
  LMSInitialize(param: string): string;
  LMSFinish(param: string): string;
  LMSGetValue(element: string): string;
  LMSSetValue(element: string, value: string): string;
  LMSCommit(param: string): string;
  LMSGetLastError(): string;
  LMSGetErrorString(errorCode: string): string;
  LMSGetDiagnostic(errorCode: string): string;
}

const SCORM12_DIALECT: ScormDialect<SCORM12API> = {
  profile: STANDARDS.scorm12,
  apiName: 'API',
  initializeMethod: 'LMSInitialize',
  sessionTimeKey: 'cmi.core.session_time',
  masteryKey: 'cmi.student_data.mastery_score',
  masteryRange: [0, 100],
  formatDuration: formatHHMMSS,
  interactionFields: {
    responseField: 'student_response',
    timestampField: 'time',
    timestamp: () => new Date().toTimeString().slice(0, 8),
    typeValue: scorm12Type,
    incorrectLabel: 'wrong',
  },
  initialize: (api) => api.LMSInitialize(''),
  terminate: (api) => api.LMSFinish(''),
  getValue: (api, key) => api.LMSGetValue(key),
  setValue: (api, key, value) => api.LMSSetValue(key, value),
  commit: (api) => api.LMSCommit(''),
  getLastError: (api) => api.LMSGetLastError(),
  getErrorString: (api, code) => api.LMSGetErrorString(code),
  getDiagnostic: (api, code) => api.LMSGetDiagnostic(code),
};

/**
 * SCORM 1.2 persistence adapter.
 *
 * Uses a sequential write queue for all LMS SetValue/Commit calls.
 * On terminate, the queue is drained synchronously (single attempt)
 * since async retries cannot complete during page unload.
 *
 * SCORM 1.2 collapses completion + success into a single `lesson_status`
 * field, so the two setters only record their values and `commit()` writes
 * the combined result if it changed, so one commit never shows `completed`
 * before `failed`. LMSes read `failed` as a finished attempt, so it waits for
 * completion or a final verdict.
 */
export class SCORM12Adapter extends BaseScormAdapter<SCORM12API> {
  #completionStatus: 'completed' | 'incomplete' = 'incomplete';
  #successStatus: Verdict | null = null;
  #verdictFinal = false;
  #writtenStatus: Verdict | 'completed' | 'incomplete' | null = null;

  static connect(config: CourseConfig): SCORM12Adapter | null {
    const api = findLMSAPI(SCORM12_DIALECT);
    return api ? new SCORM12Adapter(api, config) : null;
  }

  constructor(api: SCORM12API, config: CourseConfig) {
    super(api, SCORM12_DIALECT, config);
  }

  // SCORM 1.2 has no "already initialized" error, but lesson_status always has
  // a value in an open session.
  protected sessionOpen(): boolean {
    return (
      Boolean(this.read('cmi.core.lesson_status')) &&
      this.lastErrorCode() === '0'
    );
  }

  override saveState(state: SavedState): void {
    super.saveState(state);
    // §3.4.5.3 — bookmark for LMS "Resume from page N" affordances.
    this.set('cmi.core.lesson_location', String(state.b));
  }

  setScore(score: number): void {
    this.set('cmi.core.score.raw', formatReal107(score));
    this.set('cmi.core.score.min', '0');
    this.set('cmi.core.score.max', '100');
  }

  setCompletionStatus(status: CompletionStatus): void {
    this.#completionStatus = status === 'complete' ? 'completed' : 'incomplete';
  }

  setSuccessStatus(status: SuccessStatus, final = false): void {
    // SCORM 1.2 has no "unknown" lesson_status, so null leaves it to
    // completion status.
    this.#successStatus = status === 'unknown' ? null : status;
    this.#verdictFinal = final;
  }

  override commit(): void {
    this.#flushLessonStatus();
    super.commit();
  }

  #flushLessonStatus(): void {
    const held =
      this.#successStatus === 'failed' &&
      this.#completionStatus === 'incomplete' &&
      !this.#verdictFinal;
    const status = held
      ? 'incomplete'
      : (this.#successStatus ?? this.#completionStatus);
    if (status === this.#writtenStatus) return;
    this.#writtenStatus = status;
    this.set('cmi.core.lesson_status', status);
  }

  setExit(mode: ExitMode): void {
    // SCORM 1.2 §4.2.2 vocabulary: time-out, suspend, logout, "" (normal).
    this.set('cmi.core.exit', mode === 'suspend' ? 'suspend' : '');
  }
}

export { SCORM12Adapter as Adapter };
