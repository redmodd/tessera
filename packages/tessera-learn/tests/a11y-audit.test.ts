import { EventEmitter } from 'node:events';
import type { Browser } from 'playwright';
import { describe, it, expect, vi } from 'vitest';
import {
  auditFindings,
  axeTags,
  axeIgnoreRules,
  installChromium,
  isMissingBrowserError,
  isMissingDepsError,
  launchWithInstall,
  mapNodeDetail,
  mapViolation,
} from '../src/plugin/a11y/audit.js';

type AxeResult = Parameters<typeof mapViolation>[0];
type AxeNode = Parameters<typeof mapNodeDetail>[0];

const axeNode = (node: Partial<AxeNode>): AxeNode => ({
  html: '',
  target: [],
  any: [],
  all: [],
  none: [],
  ...node,
});

const axeRule = (rule: Partial<AxeResult>): AxeResult => ({
  id: 'rule',
  description: 'd',
  help: 'h',
  helpUrl: 'u',
  tags: [],
  nodes: [],
  ...rule,
});

const spawn = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:child_process')>()),
  spawn,
}));

describe('axeTags', () => {
  it('maps each standard to its cumulative tag list', () => {
    expect(axeTags('wcag2a')).toEqual(['wcag2a']);
    expect(axeTags('wcag2aa')).toEqual(['wcag2a', 'wcag2aa']);
    expect(axeTags('wcag21aa')).toEqual([
      'wcag2a',
      'wcag2aa',
      'wcag21a',
      'wcag21aa',
    ]);
  });
});

describe('axeIgnoreRules', () => {
  it('keeps only bare axe rule IDs, dropping tessera/ and a11y_ namespaces', () => {
    const ignore = [
      'tessera/image-alt',
      'a11y_missing_attribute',
      'image-alt',
      'color-contrast',
    ];
    expect(axeIgnoreRules(ignore)).toEqual(['image-alt', 'color-contrast']);
  });
});

describe('mapNodeDetail', () => {
  it('joins the target selector, keeps the html, and collapses the summary', () => {
    expect(
      mapNodeDetail(
        axeNode({
          target: ['.how-to-play', '.hint'],
          html: '<p class="hint">Tap a sign</p>',
          failureSummary:
            'Fix any of the following:\n  Element has insufficient color contrast of 3.1',
        }),
      ),
    ).toEqual({
      target: '.how-to-play .hint',
      html: '<p class="hint">Tap a sign</p>',
      summary:
        'Fix any of the following: Element has insufficient color contrast of 3.1',
    });
  });

  it('joins a shadow DOM selector', () => {
    expect(
      mapNodeDetail(axeNode({ target: [['x-host', '.inner']] })).target,
    ).toBe('x-host .inner');
  });

  it('truncates over-long html and tolerates a missing summary', () => {
    const result = mapNodeDetail(axeNode({ html: 'x'.repeat(500) }));
    expect(result.summary).toBe('');
    expect(result.html).toHaveLength(200);
    expect(result.html.endsWith('…')).toBe(true);
  });
});

describe('mapViolation', () => {
  it('keeps the count and expands per-node detail', () => {
    const result = mapViolation(
      axeRule({
        id: 'color-contrast',
        impact: 'serious',
        help: 'Elements must meet minimum color contrast ratio thresholds',
        helpUrl: 'https://example.test/color-contrast',
        nodes: [
          axeNode({
            target: ['.hint'],
            html: '<p class="hint">x</p>',
            failureSummary: 'Expected contrast ratio of 4.5:1',
          }),
        ],
      }),
    );
    expect(result.nodes).toBe(1);
    expect(result.elements).toEqual([
      {
        target: '.hint',
        html: '<p class="hint">x</p>',
        summary: 'Expected contrast ratio of 4.5:1',
      },
    ]);
  });

  it('normalizes a missing impact to null', () => {
    const result = mapViolation(axeRule({ id: 'region' }));
    expect(result.impact).toBeNull();
    expect(result.elements).toEqual([]);
  });
});

describe('auditFindings', () => {
  it('adds a prohibited label from incomplete, and nothing else from it', () => {
    const rule = (id: string) => axeRule({ id });
    const ids = auditFindings({
      violations: [rule('color-contrast')],
      incomplete: [rule('aria-prohibited-attr'), rule('color-contrast')],
    }).map((v) => v.id);
    expect(ids).toEqual(['color-contrast', 'aria-prohibited-attr']);
  });
});

describe('isMissingBrowserError', () => {
  it('matches Playwright "Executable doesn\'t exist" errors', () => {
    expect(
      isMissingBrowserError(
        "browserType.launch: Executable doesn't exist at /home/.cache/ms-playwright/chromium-1/chrome",
      ),
    ).toBe(true);
  });

  it('matches messages telling you to run playwright install', () => {
    expect(
      isMissingBrowserError(
        'Please run the following command to download new browsers:\nnpx playwright install',
      ),
    ).toBe(true);
  });

  it('does not match unrelated errors', () => {
    expect(isMissingBrowserError('connect ECONNREFUSED 127.0.0.1:5173')).toBe(
      false,
    );
  });
});

const MISSING_BROWSER = "Executable doesn't exist at /cache/chromium/chrome";
const MISSING_DEPS =
  'browserType.launch: Host system is missing dependencies to run browsers.\n' +
  'Please install them with the following command:\n' +
  '    sudo pnpm exec playwright install-deps';

describe('isMissingDepsError', () => {
  it('matches a host-deps failure that also names playwright install-deps', () => {
    expect(isMissingDepsError(MISSING_DEPS)).toBe(true);
    expect(isMissingBrowserError(MISSING_DEPS)).toBe(true);
    expect(isMissingDepsError(MISSING_BROWSER)).toBe(false);
  });
});

describe('launchWithInstall', () => {
  it('returns the browser on first try without installing (common path)', async () => {
    const install = vi.fn(async () => true);
    const browser = { id: 'b' } as unknown as Browser;
    const result = await launchWithInstall({
      launch: vi.fn(async () => browser),
      install,
    });
    expect(result).toEqual({ ok: true, browser });
    expect(install).not.toHaveBeenCalled();
  });

  it('installs then retries the launch when the browser is missing', async () => {
    const browser = { id: 'b' } as unknown as Browser;
    const launch = vi
      .fn()
      .mockRejectedValueOnce(new Error(MISSING_BROWSER))
      .mockResolvedValueOnce(browser);
    const install = vi.fn(async () => true);
    vi.spyOn(console, 'log').mockImplementation(() => {});

    const result = await launchWithInstall({ launch, install });

    expect(result).toEqual({ ok: true, browser });
    expect(install).toHaveBeenCalledTimes(1);
    expect(launch).toHaveBeenCalledTimes(2);
  });

  it('falls back to the instructional message when the install fails', async () => {
    const launch = vi.fn().mockRejectedValue(new Error(MISSING_BROWSER));
    const install = vi.fn(async () => false);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    const result = await launchWithInstall({ launch, install });

    expect(result).toEqual({ ok: false, code: 1 });
    expect(launch).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0][0]).toContain('playwright install chromium');
  });

  it('guards a failed retry launch instead of throwing, with the Linux hint', async () => {
    const launch = vi
      .fn()
      .mockRejectedValueOnce(new Error(MISSING_BROWSER))
      .mockRejectedValueOnce(new Error('libnss3.so: cannot open'));
    const install = vi.fn(async () => true);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    const result = await launchWithInstall({ launch, install, isLinux: true });

    expect(result).toEqual({ ok: false, code: 1 });
    const msg = error.mock.calls[0][0];
    expect(msg).toContain('failed to launch');
    expect(msg).toContain('--with-deps');
    expect(msg).toContain('libnss3.so: cannot open');
  });

  it('points back at the install (not --with-deps) when the binary is still missing after install', async () => {
    const launch = vi.fn().mockRejectedValue(new Error(MISSING_BROWSER));
    const install = vi.fn(async () => true);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    const result = await launchWithInstall({ launch, install, isLinux: true });

    expect(result).toEqual({ ok: false, code: 1 });
    const msg = error.mock.calls[0][0];
    expect(msg).toContain('playwright install chromium');
    expect(msg).not.toContain('--with-deps');
  });

  it('omits the --with-deps hint off Linux', async () => {
    const launch = vi
      .fn()
      .mockRejectedValueOnce(new Error(MISSING_BROWSER))
      .mockRejectedValueOnce(new Error('boom'));
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    await launchWithInstall({
      launch,
      install: async () => true,
      isLinux: false,
    });

    expect(error.mock.calls[0][0]).not.toContain('--with-deps');
  });

  it('rethrows a non-missing-browser error without installing', async () => {
    const launch = vi.fn().mockRejectedValue(new Error('boom'));
    const install = vi.fn(async () => true);

    await expect(launchWithInstall({ launch, install })).rejects.toThrow(
      'boom',
    );
    expect(install).not.toHaveBeenCalled();
  });

  it('reports the --with-deps fix without installing when system deps are missing', async () => {
    const launch = vi.fn().mockRejectedValue(new Error(MISSING_DEPS));
    const install = vi.fn(async () => true);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    const result = await launchWithInstall({ launch, install, isLinux: true });

    expect(result).toEqual({ ok: false, code: 1 });
    expect(install).not.toHaveBeenCalled();
    expect(launch).toHaveBeenCalledTimes(1);
    const msg = error.mock.calls[0][0];
    expect(msg).toContain('--with-deps');
    expect(msg).not.toContain("still isn't installed");
  });

  it('shows --with-deps, not a reinstall, when the retry fails on missing deps', async () => {
    const launch = vi
      .fn()
      .mockRejectedValueOnce(new Error(MISSING_BROWSER))
      .mockRejectedValueOnce(new Error(MISSING_DEPS));
    const install = vi.fn(async () => true);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    const result = await launchWithInstall({ launch, install, isLinux: true });

    expect(result).toEqual({ ok: false, code: 1 });
    expect(install).toHaveBeenCalledTimes(1);
    const msg = error.mock.calls[0][0];
    expect(msg).toContain('--with-deps');
    expect(msg).not.toContain("still isn't installed");
  });
});

function fakeChild(behavior: 'exit0' | 'exit1' | 'error' | 'timeout') {
  const child = Object.assign(new EventEmitter(), { killed: false });
  setImmediate(() => {
    if (behavior === 'error') {
      child.emit('error', new Error('spawn ENOENT'));
    } else if (behavior === 'timeout') {
      child.killed = true;
      child.emit('exit', null, 'SIGKILL');
    } else {
      child.emit('exit', behavior === 'exit0' ? 0 : 1, null);
    }
  });
  spawn.mockReturnValueOnce(child);
}

describe('installChromium', () => {
  it('runs the resolved playwright bin with the current Node binary', async () => {
    fakeChild('exit0');
    const ok = await installChromium('/workspace');

    expect(ok).toBe(true);
    const [command, args, options] = spawn.mock.lastCall!;
    expect(command).toBe(process.execPath);
    expect(args[0]).toMatch(/cli\.js$/);
    expect(args.slice(1)).toEqual(['install', 'chromium']);
    expect(options.cwd).toBe('/workspace');
  });

  it('returns false on a non-zero exit', async () => {
    fakeChild('exit1');
    expect(await installChromium('/workspace')).toBe(false);
  });

  it('logs a breadcrumb and returns false on a spawn error', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    fakeChild('error');

    expect(await installChromium('/workspace')).toBe(false);
    expect(error.mock.calls[0][0]).toContain('spawn ENOENT');
  });

  it('passes a 10-minute SIGKILL timeout to spawn and reports a timed-out install', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    fakeChild('timeout');

    expect(await installChromium('/workspace')).toBe(false);
    const [, , options] = spawn.mock.lastCall!;
    expect(options).toMatchObject({
      timeout: 10 * 60_000,
      killSignal: 'SIGKILL',
    });
    expect(error.mock.calls[0][0]).toContain('timed out after 10 min');
  });
});
