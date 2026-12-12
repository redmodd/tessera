import type { CourseConfig, Manifest } from '../types.js';
import type { BaseAdapter } from './base.js';
import { WebAdapter } from './web.js';
import * as scorm12 from './scorm12.js';
import * as scorm2004 from './scorm2004.js';
import * as cmi5 from './cmi5.js';
import * as xapi from './xapi.js';
import { standardProfile, type LMSStandard } from '../standards.js';

const LMS_ADAPTERS: Record<
  LMSStandard,
  { Adapter: { connect(config: CourseConfig): BaseAdapter | null } }
> = {
  scorm12,
  scorm2004,
  cmi5,
  xapi,
};

/**
 * The dev server's adapter selector. A missing LMS API warns and falls back to
 * `WebAdapter` so authors can iterate locally. Builds generate their own
 * `createAdapter` (`tessera:adapter` in the plugin), which throws instead.
 */
export function createAdapter(
  config: CourseConfig,
  options: { manifest?: Manifest } = {},
): BaseAdapter {
  const profile = standardProfile(config.export?.standard);
  if (profile?.packaged) {
    const adapter = LMS_ADAPTERS[profile.id].Adapter.connect(config);
    if (adapter) return adapter;
    console.warn(
      `Tessera (dev): ${profile.warnLabel} not found — falling back to localStorage`,
    );
  }
  return new WebAdapter(config, options.manifest);
}
