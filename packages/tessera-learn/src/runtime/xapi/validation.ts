import type { PartialStatement } from './types.js';
import { errorMessage } from '../errors.js';
import { isRecord } from '../types.js';

/** A destination's config, or its auth or actor resolver, is at fault. */
export class XAPIConfigError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'XAPIConfigError';
  }
}

/** The publisher refused a send that has nothing wrong with its config. */
export class XAPISendError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'XAPISendError';
  }
}

/** `sendStatement` rejects with this for partial-statement misuse. */
export class XAPIStatementError extends Error {
  statement: PartialStatement;
  constructor(message: string, statement: PartialStatement) {
    super(message);
    this.name = 'XAPIStatementError';
    this.statement = statement;
  }
}

/**
 * Validate a partial statement at the boundary. Four checks: verb.id,
 * object.id when supplied, score.scaled when supplied, and that it
 * serializes to JSON, since a throw inside the send queue would stall every
 * later send. Anything else passes through; the LRS gives clearer errors
 * than we can.
 *
 * Called from both the client (so a fan-out send fails once before any
 * destination's `buildStatement` runs) and the publisher (so a single-
 * destination caller bypassing the client is still validated).
 */
export function validatePartialStatement(partial: PartialStatement): void {
  if (!isRecord(partial)) {
    throw new XAPIStatementError(
      'sendStatement: partial statement must be an object',
      partial,
    );
  }
  if (typeof partial.verb?.id !== 'string' || !partial.verb.id) {
    throw new XAPIStatementError(
      'sendStatement: verb.id is required and must be a non-empty string',
      partial,
    );
  }
  if (
    partial.object !== undefined &&
    (typeof partial.object?.id !== 'string' || !partial.object.id)
  ) {
    throw new XAPIStatementError(
      'sendStatement: object.id must be a non-empty string when object is supplied',
      partial,
    );
  }
  const scaled = partial.result?.score?.scaled;
  if (
    scaled !== undefined &&
    (!Number.isFinite(scaled) || scaled < -1 || scaled > 1)
  ) {
    throw new XAPIStatementError(
      `sendStatement: result.score.scaled must be a number in [-1, 1], got ${scaled}`,
      partial,
    );
  }
  try {
    JSON.stringify(partial);
  } catch (err) {
    throw new XAPIStatementError(
      `sendStatement: statement must be JSON-serializable (${errorMessage(err)})`,
      partial,
    );
  }
}
