// LMS doubles backed by scorm-again that validate writes against the spec.
import { onTestFinished } from 'vitest';
import { Scorm12API } from 'scorm-again/scorm12';
import { Scorm2004API } from 'scorm-again/scorm2004';
import type { SCORM12API } from '../../src/runtime/adapters/scorm12.js';
import type { SCORM2004API } from '../../src/runtime/adapters/scorm2004.js';
import { valuesUnder } from '../helpers.js';

export interface CapturedError {
  key: string;
  code: string;
}

const errorCapture =
  (lastError: () => string, errors: CapturedError[]) =>
  (key: string, ret: string) => {
    const code = lastError();
    if (ret !== 'true' || code !== '0') errors.push({ key, code });
  };

interface RealLms<TApi, TRaw> {
  api: TApi;
  raw: TRaw;
  errors: CapturedError[];
  log: string[][];
  dispose(): void;
}

export type RealLms12 = RealLms<SCORM12API, Scorm12API>;
export type RealLms2004 = RealLms<SCORM2004API, Scorm2004API>;

const SETTINGS = {
  autocommit: false,
  lmsCommitUrl: undefined,
  logLevel: 'NONE',
} as const;

export function createReal12Lms(): RealLms12 {
  const raw = new Scorm12API({ ...SETTINGS });
  const errors: CapturedError[] = [];
  const log: string[][] = [];

  const capture = errorCapture(() => raw.LMSGetLastError(), errors);

  const api: SCORM12API = {
    LMSInitialize: (s) => {
      const r = raw.LMSInitialize(s);
      log.push(['LMSInitialize', s]);
      capture('Initialize', r);
      return r;
    },
    LMSFinish: (s) => {
      const r = raw.LMSFinish(s);
      log.push(['LMSFinish', s]);
      capture('Finish', r);
      return r;
    },
    LMSGetValue: (k) => {
      const v = raw.LMSGetValue(k);
      log.push(['LMSGetValue', k, v]);
      return v;
    },
    LMSSetValue: (k, v) => {
      const r = raw.LMSSetValue(k, v);
      log.push(['LMSSetValue', k, v]);
      capture(k, r);
      return r;
    },
    LMSCommit: (s) => {
      const r = raw.LMSCommit(s);
      log.push(['LMSCommit', s]);
      capture('Commit', r);
      return r;
    },
    LMSGetLastError: () => raw.LMSGetLastError(),
    LMSGetErrorString: (c) => raw.LMSGetErrorString(c),
    LMSGetDiagnostic: (c) => raw.LMSGetDiagnostic(c),
  };

  const dispose = () => {
    try {
      if (!raw.isTerminated()) raw.LMSFinish('');
    } catch {
      /* already torn down */
    }
  };
  onTestFinished(dispose);
  return { api, raw, errors, log, dispose };
}

export function createReal2004Lms(): RealLms2004 {
  const raw = new Scorm2004API({
    ...SETTINGS,
    accumulateSessionTimeOnTerminate: true,
  });
  const errors: CapturedError[] = [];
  const log: string[][] = [];

  const capture = errorCapture(() => raw.GetLastError(), errors);

  const api: SCORM2004API = {
    Initialize: (s) => {
      const r = raw.Initialize(s);
      log.push(['Initialize', s]);
      capture('Initialize', r);
      return r;
    },
    Terminate: (s) => {
      const r = raw.Terminate(s);
      log.push(['Terminate', s]);
      capture('Terminate', r);
      return r;
    },
    GetValue: (k) => {
      const v = raw.GetValue(k);
      log.push(['GetValue', k, v]);
      return v;
    },
    SetValue: (k, v) => {
      const r = raw.SetValue(k, v);
      log.push(['SetValue', k, v]);
      capture(k, r);
      return r;
    },
    Commit: (s) => {
      const r = raw.Commit(s);
      log.push(['Commit', s]);
      capture('Commit', r);
      return r;
    },
    GetLastError: () => raw.GetLastError(),
    GetErrorString: (c) => raw.GetErrorString(c),
    GetDiagnostic: (c) => raw.GetDiagnostic(c),
  };

  const dispose = () => {
    try {
      if (!raw.isTerminated()) raw.Terminate('');
    } catch {
      /* already torn down */
    }
  };
  onTestFinished(dispose);
  return { api, raw, errors, log, dispose };
}

// Simulate an LMS re-launch (resume): snapshot the committed CMI off the
// finished instance and seed a fresh one with it, as an LMS restores a record
// on the next attempt.
export function relaunch12(prev: RealLms12): RealLms12 {
  const snapshot = prev.raw.getFlattenedCMI();
  prev.dispose();
  const next = createReal12Lms();
  next.raw.loadFromFlattenedJSON(snapshot);
  return next;
}

export function relaunch2004(prev: RealLms2004): RealLms2004 {
  const snapshot = prev.raw.getFlattenedCMI();
  prev.dispose();
  const next = createReal2004Lms();
  next.raw.loadFromFlattenedJSON(snapshot);
  return next;
}

export function writtenValues(
  log: string[][],
  prefix: string,
): Record<string, string> {
  return valuesUnder(
    log
      .filter(([method]) => method === 'LMSSetValue' || method === 'SetValue')
      .map(([, key, value]) => [key, value]),
    prefix,
  );
}
