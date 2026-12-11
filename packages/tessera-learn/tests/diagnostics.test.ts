import { describe, it, expect } from 'vitest';
import {
  applyA11ySettings,
  dropA11yDiagnostics,
  normalizeA11y,
} from '../src/plugin/validation/a11y.js';
import {
  Diagnostics,
  formatDiagnostic,
} from '../src/plugin/validation/diagnostics.js';

const ID = 'tessera/heading-order';

function headingWarning(): Diagnostics {
  const d = new Diagnostics();
  d.within('pages/a.svelte', () => d.warn('skips a level', ID));
  return d;
}

describe('Diagnostics', () => {
  it('prints the rule ID, then the source, then the message', () => {
    const [warning] = headingWarning().warnings;
    expect(warning).toEqual({
      id: ID,
      source: 'pages/a.svelte',
      message: 'skips a level',
    });
    expect(formatDiagnostic(warning)).toBe(
      '[tessera/heading-order] pages/a.svelte: skips a level',
    );
    expect(formatDiagnostic({ message: 'no pages' })).toBe('no pages');
  });

  it('keeps the source of a warning promoted to an error', () => {
    const d = headingWarning();
    const promoted = d.warnings[0];
    applyA11ySettings(d, normalizeA11y({ level: 'error' }));
    expect(d.warnings).toEqual([]);
    expect(d.errors).toEqual([promoted]);
    expect(d.mayStand('pages/a.svelte')).toBe(true);
    expect(d.mayStand('pages/b.svelte')).toBe(false);
  });

  it('does not take bracketed message text for a rule ID', () => {
    const d = new Diagnostics();
    d.warn(`[${ID}] is not a known field`);
    applyA11ySettings(d, normalizeA11y({ level: 'error', ignore: [ID] }));
    dropA11yDiagnostics(d);
    expect(d.warnings).toHaveLength(1);
  });
});
