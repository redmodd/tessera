// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { createAdapter } from '../src/runtime/adapters/index.js';
import { WebAdapter } from '../src/runtime/adapters/web.js';
import { SCORM12Adapter } from '../src/runtime/adapters/scorm12.js';
import { SCORM2004Adapter } from '../src/runtime/adapters/scorm2004.js';
import { CMI5Adapter } from '../src/runtime/adapters/cmi5.js';
import { XAPIAdapter } from '../src/runtime/adapters/xapi.js';
import type { CourseConfig } from '../src/runtime/types.js';
import {
  createConfig,
  manifestOf,
  scorm12Api,
  scorm2004Api,
  setLaunchParams,
} from './helpers.js';

const manifest = manifestOf('intro');

function makeConfig(standard?: string): CourseConfig {
  return createConfig({
    export: { standard } as CourseConfig['export'],
  });
}

describe('createAdapter', () => {
  it('returns WebAdapter for standard "web"', () => {
    const adapter = createAdapter(makeConfig('web'), manifest);
    expect(adapter).toBeInstanceOf(WebAdapter);
  });

  it('returns WebAdapter for undefined standard', () => {
    const adapter = createAdapter(makeConfig(), manifest);
    expect(adapter).toBeInstanceOf(WebAdapter);
  });

  it('returns SCORM12Adapter when API is found', () => {
    vi.stubGlobal('API', scorm12Api());
    const adapter = createAdapter(makeConfig('scorm12'), manifest);
    expect(adapter).toBeInstanceOf(SCORM12Adapter);
  });

  it('returns SCORM2004Adapter when API_1484_11 is found', () => {
    vi.stubGlobal('API_1484_11', scorm2004Api());
    const adapter = createAdapter(makeConfig('scorm2004'), manifest);
    expect(adapter).toBeInstanceOf(SCORM2004Adapter);
  });

  it('returns CMI5Adapter when launch params are present', () => {
    setLaunchParams({
      fetch: 'https://lms.example.com/fetch',
      endpoint: 'https://lms.example.com/xapi/',
      activityId: 'https://example.com/course/1',
      actor: JSON.stringify({ mbox: 'mailto:test@example.com' }),
      registration: 'reg-123',
    });
    const adapter = createAdapter(makeConfig('cmi5'), manifest);
    expect(adapter).toBeInstanceOf(CMI5Adapter);
  });

  it('returns XAPIAdapter when xapi launch params are present', () => {
    setLaunchParams({
      endpoint: 'https://lrs.example.com/xapi/',
      auth: 'Zm9vOmJhcg==',
      actor: JSON.stringify({ mbox: 'mailto:test@example.com' }),
      activity_id: 'urn:tessera:au:abc',
    });
    const adapter = createAdapter(makeConfig('xapi'), manifest);
    expect(adapter).toBeInstanceOf(XAPIAdapter);
  });

  it.each([
    ['scorm12', 'no SCORM 1.2 API object found'],
    ['scorm2004', 'no SCORM 2004 API object found'],
    ['cmi5', 'one or more cmi5 launch parameters'],
    ['xapi', 'one or more xAPI launch parameters'],
  ])('warns and falls back to WebAdapter for %s without an LMS', (id, text) => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const adapter = createAdapter(makeConfig(id), manifest);
    expect(adapter).toBeInstanceOf(WebAdapter);
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining(text));
  });
});
