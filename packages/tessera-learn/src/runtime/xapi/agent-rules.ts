/** xAPI agent and Basic credential rules, shared by the runtime and the build-time validator. */
import { isRecord } from '../types.js';

/** Join a field label with a validator suffix: `.foo` chains, others get `: `. */
export function joinFieldError(label: string, suffix: string): string {
  return suffix.startsWith('.') ? `${label}${suffix}` : `${label}: ${suffix}`;
}

/**
 * Validate that a candidate is an Identified Agent per xAPI 1.0.3.
 * Returns null on success or an error suffix for `joinFieldError` on failure.
 */
export function validateAgent(a: unknown): string | null {
  if (!isRecord(a)) {
    return 'must be an object';
  }
  if (Array.isArray(a.member) && a.member.length > 0) {
    return 'is a Group (has `member`); v1 supports Identified Agents only';
  }
  if (a.objectType !== undefined && a.objectType !== 'Agent') {
    return '.objectType must be "Agent"';
  }
  const count = [a.mbox, a.mbox_sha1sum, a.openid, a.account].filter(
    (v) => v !== undefined,
  ).length;
  if (count === 0) {
    return 'must have one of mbox, mbox_sha1sum, openid, or account (Identified Agent rule)';
  }
  if (count > 1) {
    return 'must have exactly one IFI (mbox / mbox_sha1sum / openid / account), not multiple';
  }
  if (a.mbox !== undefined) {
    if (typeof a.mbox !== 'string' || !a.mbox.startsWith('mailto:')) {
      return '.mbox must be a string starting with "mailto:"';
    }
  }
  if (a.mbox_sha1sum !== undefined) {
    if (
      typeof a.mbox_sha1sum !== 'string' ||
      !/^[0-9a-f]{40}$/i.test(a.mbox_sha1sum)
    ) {
      return '.mbox_sha1sum must be a 40-character hex string';
    }
  }
  if (a.openid !== undefined) {
    if (typeof a.openid !== 'string' || !a.openid) {
      return '.openid must be a non-empty string';
    }
    try {
      new URL(a.openid);
    } catch {
      return '.openid must be an absolute URI';
    }
  }
  if (a.account !== undefined) {
    const acc = a.account;
    if (!isRecord(acc)) {
      return '.account must be an object with homePage and name';
    }
    if (typeof acc.homePage !== 'string' || !acc.homePage) {
      return '.account.homePage must be a non-empty string';
    }
    try {
      new URL(acc.homePage);
    } catch {
      return '.account.homePage must be an absolute URL';
    }
    if (typeof acc.name !== 'string' || !acc.name) {
      return '.account.name must be a non-empty string';
    }
  }
  return null;
}

export function isBearerCredential(auth: string): boolean {
  return /^bearer\s/i.test(auth);
}

/**
 * Validate a Basic-auth credential string (the value after "Basic ").
 * v1 supports Basic only. Bearer is a hard error so OAuth users see the
 * non-goal explicitly.
 */
export function validateAuthCredential(auth: unknown): string | null {
  if (typeof auth !== 'string' || !auth) {
    return 'must be a non-empty string';
  }
  if (/^basic\s/i.test(auth)) {
    return "must be the Basic credential value only, not the full header. Drop the 'Basic ' prefix.";
  }
  if (isBearerCredential(auth)) {
    return 'must be a Basic credential; Bearer/OAuth credentials are not supported.';
  }
  return null;
}
