/**
 * The missing-API error a packaged build's generated adapter module throws.
 * Kept free of adapter imports so it pulls no other adapter into the bundle.
 */

import { STANDARDS, type LMSStandard } from '../standards.js';

export class LMSAdapterError extends Error {
  standard: LMSStandard;
  constructor(standard: LMSStandard, message: string) {
    super(message);
    this.name = 'LMSAdapterError';
    this.standard = standard;
  }
}

export function missingApiError(standard: LMSStandard): LMSAdapterError {
  const { name, missingDetail } = STANDARDS[standard];
  return new LMSAdapterError(
    standard,
    `Tessera: this course is configured for ${name} but ${missingDetail} ` +
      `The course must be launched from an LMS that provides the ${name} runtime. ` +
      `If you are testing locally, run \`npm run dev\` instead, or set export.standard to "web".`,
  );
}
