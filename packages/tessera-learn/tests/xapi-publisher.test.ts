// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { XAPIPublisher, lrsFetch } from '../src/runtime/xapi/publisher.js';
import {
  validateAgent,
  validateAuthCredential,
} from '../src/runtime/xapi/agent-rules.js';
import {
  XAPIConfigError,
  XAPIStatementError,
} from '../src/runtime/xapi/validation.js';
import { XAPIClient } from '../src/runtime/xapi/client.js';
import type { XAPIAgent } from '../src/runtime/xapi/types.js';
import { flush, noDeadline, respond, useFakeTimers } from './helpers.js';

const mockFetch = vi.fn();

function basicOpts(
  overrides: Partial<ConstructorParameters<typeof XAPIPublisher>[0]> = {},
) {
  return {
    endpoint: 'https://lrs.example.com/xapi/',
    auth: 'tok',
    actor: { mbox: 'mailto:test@example.com', objectType: 'Agent' as const },
    activityId: 'https://example.com/courses/1',
    ...overrides,
  };
}

function verbIds(body: string): string[] {
  const parsed = JSON.parse(body);
  return (Array.isArray(parsed) ? parsed : [parsed]).map((s) => s.verb.id);
}

async function initPublisher(overrides: Parameters<typeof basicOpts>[0] = {}) {
  const pub = new XAPIPublisher(basicOpts(overrides));
  await pub.init();
  return pub;
}

beforeEach(() => {
  vi.stubGlobal('fetch', mockFetch);
});

describe('validateAgent', () => {
  it('accepts a well-formed mbox actor', () => {
    expect(validateAgent({ mbox: 'mailto:a@b.c' })).toBeNull();
  });
  it('rejects a non-object', () => {
    expect(validateAgent(null)).toMatch(/object/);
  });
  it('rejects an actor with zero IFIs', () => {
    expect(validateAgent({ name: 'a' })).toMatch(/Identified Agent/);
  });
  it('rejects two IFIs', () => {
    expect(
      validateAgent({ mbox: 'mailto:a@b.c', openid: 'https://e.com/u' }),
    ).toMatch(/exactly one IFI/);
  });
  it('rejects malformed mbox', () => {
    expect(validateAgent({ mbox: 'a@b.c' })).toMatch(/mailto:/);
  });
  it('rejects malformed mbox_sha1sum', () => {
    expect(validateAgent({ mbox_sha1sum: 'abc' })).toMatch(/40-character hex/);
  });
  it('accepts a well-formed account', () => {
    expect(
      validateAgent({
        account: { homePage: 'https://lms.example.com', name: 'user1' },
      }),
    ).toBeNull();
  });
  it('rejects a Group (with `member`)', () => {
    expect(validateAgent({ member: [{ mbox: 'mailto:a@b.c' }] })).toMatch(
      /Group/,
    );
  });
});

describe('validateAuthCredential', () => {
  it('accepts a plain credential', () => {
    expect(validateAuthCredential('tok')).toBeNull();
  });
  it('rejects empty', () => {
    expect(validateAuthCredential('')).toMatch(/non-empty/);
  });
  it('rejects "Basic " prefix', () => {
    expect(validateAuthCredential('Basic tok')).toMatch(/Drop the/);
  });
  it('rejects "Bearer " prefix (non-goal in v1)', () => {
    expect(validateAuthCredential('Bearer tok')).toMatch(/not supported/);
  });
});

describe('XAPIPublisher — construction', () => {
  it.each(['ftp://x', 'http://'])(
    'throws when endpoint %s is not an absolute http(s) URL',
    (endpoint) => {
      expect(() => new XAPIPublisher(basicOpts({ endpoint }))).toThrow(
        /http\(s\)/,
      );
    },
  );
  it('throws when endpoint is missing', () => {
    expect(() => new XAPIPublisher(basicOpts({ endpoint: '' as any }))).toThrow(
      /endpoint/,
    );
  });
  it('normalizes endpoint trailing slash', async () => {
    mockFetch.mockResolvedValue(respond(204));
    const pub = await initPublisher({
      endpoint: 'https://lrs.example.com/xapi' as any,
    });
    await pub.sendStatement({ verb: { id: 'http://verb/x' } });
    expect(mockFetch.mock.calls[0][0]).toBe(
      'https://lrs.example.com/xapi/statements',
    );
  });
});

describe('XAPIPublisher — buildStatement', () => {
  it('mints a UUID', async () => {
    const pub = await initPublisher();
    const s1 = pub.buildStatement({ verb: { id: 'http://verb/a' } });
    const s2 = pub.buildStatement({ verb: { id: 'http://verb/a' } });
    expect(s1.id).not.toBe(s2.id);
    expect(s1.id).toMatch(/^[0-9a-f-]{36}$/i);
  });
  it('honors a caller-supplied id', async () => {
    const pub = await initPublisher();
    const s = pub.buildStatement(
      { verb: { id: 'http://verb/a' } },
      { id: 'fixed-id-123' },
    );
    expect(s.id).toBe('fixed-id-123');
  });
  it('defaults object to activityId Activity', async () => {
    const pub = await initPublisher();
    const s = pub.buildStatement({ verb: { id: 'http://verb/a' } });
    expect(s.object).toEqual({
      id: 'https://example.com/courses/1',
      objectType: 'Activity',
    });
  });
  it('attaches grouping[] = [activityId] in context', async () => {
    const pub = await initPublisher();
    const s = pub.buildStatement({ verb: { id: 'http://verb/a' } });
    expect(s.context?.contextActivities?.grouping).toEqual([
      { id: 'https://example.com/courses/1' },
    ]);
  });
  it('leaves grouping out when the activity is already the parent', async () => {
    const pub = await initPublisher();
    const course = { id: 'https://example.com/courses/1' };
    const s = pub.buildStatement({
      verb: { id: 'http://verb/a' },
      context: { contextActivities: { parent: [course] } },
    });
    expect(s.context?.contextActivities).toEqual({ parent: [course] });
  });
  it('sends activityDefinition on the default object only', async () => {
    const definition = { name: { 'en-US': 'Course' } };
    const pub = await initPublisher({ activityDefinition: definition });
    expect(
      pub.buildStatement({ verb: { id: 'http://verb/a' } }).object.definition,
    ).toEqual(definition);
    expect(
      pub.buildStatement({
        verb: { id: 'http://verb/a' },
        object: { id: 'https://example.com/other' },
      }).object.definition,
    ).toBeUndefined();
  });
  it('attaches cmi5 sessionid extension under cmi5Mode', async () => {
    const pub = await initPublisher({ cmi5Mode: true, sessionId: 'sess-42' });
    const s = pub.buildStatement({ verb: { id: 'http://verb/a' } });
    expect(
      s.context?.extensions?.[
        'https://w3id.org/xapi/cmi5/context/extensions/sessionid'
      ],
    ).toBe('sess-42');
  });
  it('omits cmi5 sessionid extension when not in cmi5 mode', async () => {
    const pub = await initPublisher();
    const s = pub.buildStatement({ verb: { id: 'http://verb/a' } });
    expect(s.context?.extensions).toBeUndefined();
  });
  it('preserves caller-supplied context.extensions', async () => {
    const pub = await initPublisher({ cmi5Mode: true });
    const s = pub.buildStatement({
      verb: { id: 'http://verb/a' },
      context: { extensions: { 'http://my/ext': 'value' } },
    });
    expect(s.context?.extensions?.['http://my/ext']).toBe('value');
    expect(
      s.context?.extensions?.[
        'https://w3id.org/xapi/cmi5/context/extensions/sessionid'
      ],
    ).toBeDefined();
  });
  it('throws when called before init resolves a function-form actor', () => {
    const pub = new XAPIPublisher(
      basicOpts({ actor: async () => ({ mbox: 'mailto:a@b.c' }) }),
    );
    expect(() => pub.buildStatement({ verb: { id: 'http://verb/a' } })).toThrow(
      /init/,
    );
  });
});

describe('XAPIPublisher — sendStatement validation', () => {
  it('rejects missing verb.id', async () => {
    const pub = await initPublisher();
    await expect(pub.sendStatement({ verb: { id: '' } })).rejects.toThrow(
      XAPIStatementError,
    );
  });
  it('rejects missing object.id when object supplied', async () => {
    const pub = await initPublisher();
    await expect(
      pub.sendStatement({
        verb: { id: 'http://verb/a' },
        object: { id: '' },
      }),
    ).rejects.toThrow(XAPIStatementError);
  });
  it('rejects score.scaled out of range', async () => {
    const pub = await initPublisher();
    await expect(
      pub.sendStatement({
        verb: { id: 'http://verb/a' },
        result: { score: { scaled: 1.5 } },
      }),
    ).rejects.toThrow(XAPIStatementError);
  });
  it('rejects a statement that is not JSON-serializable and keeps sending', async () => {
    mockFetch.mockResolvedValue(respond(204));
    const pub = await initPublisher();
    await expect(
      pub.sendStatement({
        verb: { id: 'http://verb/a' },
        result: { extensions: { 'http://ext/big': 1n } },
      }),
    ).rejects.toThrow(XAPIStatementError);

    const r = await pub.sendStatement({ verb: { id: 'http://verb/b' } });

    expect(r.destinations[0].ok).toBe(true);
    await expect(pub.drained()).resolves.toBeUndefined();
  });
  it('accepts score.scaled in [-1, 1]', async () => {
    mockFetch.mockResolvedValue(respond(204));
    const pub = await initPublisher();
    const r = await pub.sendStatement({
      verb: { id: 'http://verb/a' },
      result: { score: { scaled: -0.5 } },
    });
    expect(r.destinations[0].ok).toBe(true);
  });
});

describe('XAPIPublisher — send + retry', () => {
  it('reports ok on 204', async () => {
    mockFetch.mockResolvedValue(respond(204));
    const pub = await initPublisher();
    const r = await pub.sendStatement({ verb: { id: 'http://verb/a' } });
    expect(r.destinations[0]).toMatchObject({ ok: true, status: 204 });
  });

  it('treats 409 as success (idempotent replay)', async () => {
    mockFetch.mockResolvedValue(respond(409));
    const pub = await initPublisher();
    const r = await pub.sendStatement({ verb: { id: 'http://verb/a' } });
    expect(r.destinations[0]).toMatchObject({ ok: true, status: 409 });
  });

  it('retries on 5xx and eventually succeeds', async () => {
    mockFetch
      .mockResolvedValueOnce(respond(503))
      .mockResolvedValueOnce(respond(503))
      .mockResolvedValue(respond(204));
    const pub = await initPublisher();
    const r = await pub.sendStatement({ verb: { id: 'http://verb/a' } });
    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(r.destinations[0].ok).toBe(true);
  });

  it('short-circuits on 4xx (no retry)', async () => {
    mockFetch.mockResolvedValue(respond(400));
    const pub = await initPublisher();
    const r = await pub.sendStatement({ verb: { id: 'http://verb/a' } });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(r.destinations[0]).toMatchObject({ ok: false, status: 400 });
  });

  it('surfaces the LRS response body in the error message on non-2xx', async () => {
    // Without the body, debugging cmi5 rejections is opaque — the LRS
    // returns rich text like "Forbidden cmi5 defined statement: ..."
    // and dropping it on the floor turns every 403 into "LRS responded
    // 403" with no actionable hint.
    mockFetch.mockResolvedValue(
      respond(
        403,
        'Forbidden cmi5 defined statement: context.contextActivities.grouping does not contain Publisher Activity',
      ),
    );
    const pub = await initPublisher();
    const r = await pub.sendStatement({ verb: { id: 'http://verb/a' } });
    expect(r.destinations[0].ok).toBe(false);
    expect(r.destinations[0].status).toBe(403);
    expect(r.destinations[0].error?.message).toContain('Publisher Activity');
  });

  it('per-statement retry: false sends once and reports outcome', async () => {
    mockFetch.mockResolvedValue(respond(503));
    const pub = await initPublisher();
    const r = await pub.sendStatement(
      { verb: { id: 'http://verb/a' } },
      { retry: false },
    );
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(r.destinations[0]).toMatchObject({ ok: false, status: 503 });
  });

  it('returns the fully-formed statement with actor + timestamp filled', async () => {
    mockFetch.mockResolvedValue(respond(204));
    const pub = await initPublisher();
    const r = await pub.sendStatement({ verb: { id: 'http://verb/a' } });
    expect(r.statement.actor).toEqual({
      mbox: 'mailto:test@example.com',
      objectType: 'Agent',
    });
    expect(r.statement.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(r.statement.id).toBe(r.statementId);
  });
});

describe('XAPIPublisher — auth header', () => {
  it('attaches Basic <token> Authorization header', async () => {
    mockFetch.mockResolvedValue(respond(204));
    const pub = await initPublisher({ auth: 'mytoken' });
    await pub.sendStatement({ verb: { id: 'http://verb/a' } });
    const headers = mockFetch.mock.calls[0][1].headers;
    expect(headers.get('Authorization')).toBe('Basic mytoken');
    expect(headers.get('X-Experience-API-Version')).toBe('1.0.3');
  });

  it('omits Authorization header when auth is empty string', async () => {
    mockFetch.mockResolvedValue(respond(204));
    const pub = await initPublisher({ auth: '' });
    await pub.sendStatement({ verb: { id: 'http://verb/a' } });
    const headers = mockFetch.mock.calls[0][1].headers;
    expect(headers.get('Authorization')).toBeNull();
  });
});

describe('XAPIPublisher — function-form auth and 401 handling', () => {
  it('resolves a function-form auth on first send', async () => {
    mockFetch.mockResolvedValue(respond(204));
    const resolver = vi.fn().mockResolvedValue('resolved-tok');
    const pub = await initPublisher({ auth: resolver });
    await pub.sendStatement({ verb: { id: 'http://verb/a' } });
    expect(resolver).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0][1].headers.get('Authorization')).toBe(
      'Basic resolved-tok',
    );
  });

  it('caches the resolved token across sends', async () => {
    mockFetch.mockResolvedValue(respond(204));
    const resolver = vi.fn().mockResolvedValue('tok-v1');
    const pub = await initPublisher({ auth: resolver });
    await pub.sendStatement({ verb: { id: 'http://verb/a' } });
    await pub.sendStatement({ verb: { id: 'http://verb/b' } });
    expect(resolver).toHaveBeenCalledTimes(1);
  });

  it('on 401 with function-form auth, re-resolves and retries the request once', async () => {
    mockFetch
      .mockResolvedValueOnce(respond(401))
      .mockResolvedValue(respond(204));
    const resolver = vi
      .fn()
      .mockResolvedValueOnce('stale-tok')
      .mockResolvedValueOnce('fresh-tok');
    const pub = await initPublisher({ auth: resolver });
    const r = await pub.sendStatement({ verb: { id: 'http://verb/a' } });
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(resolver).toHaveBeenCalledTimes(2);
    expect(r.destinations[0].ok).toBe(true);
  });

  it('surfaces the LRS response body when the retry after a 401 fails', async () => {
    mockFetch
      .mockResolvedValueOnce(respond(401))
      .mockResolvedValue(respond(403, 'Forbidden for this agent'));
    const pub = await initPublisher({ auth: vi.fn().mockResolvedValue('tok') });
    const r = await pub.sendStatement({ verb: { id: 'http://verb/a' } });
    expect(r.destinations[0]).toMatchObject({ ok: false, status: 403 });
    expect(r.destinations[0].error?.message).toBe(
      'LRS responded 403: Forbidden for this agent',
    );
  });

  it('keeps retrying when the resend after a 401 hits a network error', async () => {
    useFakeTimers();
    mockFetch
      .mockResolvedValueOnce(respond(401))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValue(respond(204));
    const pub = await initPublisher({ auth: vi.fn().mockResolvedValue('tok') });
    const sent = pub.sendStatement({ verb: { id: 'http://verb/a' } });
    await vi.advanceTimersByTimeAsync(600_000);
    await expect(sent).resolves.toMatchObject({ destinations: [{ ok: true }] });
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it('stops without retrying when the auth resolver fails after a 401', async () => {
    mockFetch.mockResolvedValue(respond(401));
    const resolver = vi
      .fn()
      .mockResolvedValueOnce('tok')
      .mockRejectedValue(new Error('token endpoint down'));
    const pub = await initPublisher({ auth: resolver });
    const r = await pub.sendStatement({ verb: { id: 'http://verb/a' } });
    expect(r.destinations[0]).toMatchObject({ ok: false, status: 401 });
    expect(r.destinations[0].error?.message).toMatch(/token endpoint down/);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('on two consecutive 401s, marks auth dead', async () => {
    mockFetch.mockResolvedValue(respond(401));
    const resolver = vi.fn().mockResolvedValue('tok');
    const pub = await initPublisher({ auth: resolver });
    const r1 = await pub.sendStatement({ verb: { id: 'http://verb/a' } });
    expect(r1.destinations[0]).toMatchObject({ ok: false, status: 401 });
    // Subsequent send should fail-fast without hitting fetch.
    mockFetch.mockClear();
    const r2 = await pub.sendStatement({ verb: { id: 'http://verb/b' } });
    expect(mockFetch).not.toHaveBeenCalled();
    expect(r2.destinations[0].ok).toBe(false);
  });

  it('dead-flag persists for the publisher lifetime — subsequent sends never hit fetch', async () => {
    // First send: two 401s mark dead. Anything after must short-circuit
    // before fetch is touched — the test asserts that explicitly.
    mockFetch.mockResolvedValue(respond(401));
    const resolver = vi.fn().mockResolvedValue('tok');
    const pub = await initPublisher({ auth: resolver });
    const r1 = await pub.sendStatement({ verb: { id: 'http://verb/a' } });
    expect(mockFetch).toHaveBeenCalledTimes(2); // initial + one re-resolve attempt
    expect(r1.destinations[0]).toMatchObject({ ok: false, status: 401 });

    // Pretend the LRS would accept us now — the publisher must not
    // discover that, because the dead-flag short-circuits before fetch.
    mockFetch.mockReset();
    mockFetch.mockResolvedValue(respond(204));

    const r2 = await pub.sendStatement({ verb: { id: 'http://verb/b' } });
    expect(mockFetch).not.toHaveBeenCalled();
    expect(r2.destinations[0].ok).toBe(false);
    expect(r2.destinations[0].error?.message).toMatch(/twice in a row/);
    expect(r2.destinations[0].error?.message).toMatch(/Reload the runtime/);

    const r3 = await pub.sendStatement({ verb: { id: 'http://verb/c' } });
    expect(mockFetch).not.toHaveBeenCalled();
    expect(r3.destinations[0].ok).toBe(false);
  });

  it('rejects if the auth resolver throws', async () => {
    mockFetch.mockResolvedValue(respond(204));
    const resolver = vi.fn().mockRejectedValue(new Error('network'));
    const pub = await initPublisher({ auth: resolver });
    const r = await pub.sendStatement({ verb: { id: 'http://verb/a' } });
    expect(r.destinations[0].ok).toBe(false);
    expect(r.destinations[0].error?.message).toMatch(/auth resolver/);
  });

  it.each([undefined, ''])(
    'rejects without a request if the auth resolver returns %j',
    async (credential) => {
      const pub = await initPublisher({ auth: async () => credential as any });
      const r = await pub.sendStatement(
        { verb: { id: 'http://verb/a' } },
        { retry: false },
      );
      expect(r.destinations[0].error?.message).toBe(
        'xapi.auth: must be a non-empty string',
      );
      expect(mockFetch).not.toHaveBeenCalled();
    },
  );

  it('rejects if the auth resolver returns the "Basic " prefix', async () => {
    mockFetch.mockResolvedValue(respond(204));
    const resolver = vi.fn().mockResolvedValue('Basic tok');
    const pub = await initPublisher({ auth: resolver });
    const r = await pub.sendStatement({ verb: { id: 'http://verb/a' } });
    expect(r.destinations[0].ok).toBe(false);
  });
});

describe('XAPIPublisher — function-form actor', () => {
  it('resolves an actor function during init', async () => {
    const resolver = vi.fn().mockResolvedValue({ mbox: 'mailto:resolved@e.c' });
    const pub = await initPublisher({ actor: resolver });
    expect(pub.getActor()).toEqual({ mbox: 'mailto:resolved@e.c' });
    expect(resolver).toHaveBeenCalledTimes(1);
  });

  it('throws if the resolved actor fails the Identified Agent rule', async () => {
    const pub = new XAPIPublisher(
      basicOpts({ actor: () => ({ name: 'no-ifi' }) as any }),
    );
    await expect(pub.init()).rejects.toThrow(XAPIConfigError);
  });

  it('throws if the resolver throws', async () => {
    const pub = new XAPIPublisher(
      basicOpts({ actor: () => Promise.reject(new Error('noauth')) }),
    );
    await expect(pub.init()).rejects.toThrow(/actor resolver/);
  });
});

describe('XAPIPublisher — queue ordering', () => {
  it('sends statements in FIFO order even when later sends are slower', async () => {
    const order: string[] = [];
    mockFetch.mockImplementation(async (_url, opts) => {
      const body = JSON.parse(opts.body);
      const verb = body.verb.id;
      order.push(verb);
      return respond(204);
    });
    const pub = await initPublisher();
    pub.sendStatement({ verb: { id: 'http://verb/1' } });
    pub.sendStatement({ verb: { id: 'http://verb/2' } });
    pub.sendStatement({ verb: { id: 'http://verb/3' } });
    await flush();
    expect(order).toEqual(['http://verb/1', 'http://verb/2', 'http://verb/3']);
  });
});

describe('XAPIPublisher — chainTask + markUnloading', () => {
  it('chainTask preserves order with statement sends', async () => {
    const order: string[] = [];
    mockFetch.mockImplementation(async () => {
      order.push('send');
      return respond(204);
    });
    const pub = await initPublisher();
    pub.sendStatement({ verb: { id: 'http://verb/1' } });
    pub.chainTask(async () => {
      order.push('task');
    });
    pub.sendStatement({ verb: { id: 'http://verb/2' } });
    await flush();
    expect(order).toEqual(['send', 'task', 'send']);
  });

  it('markUnloading flips keepalive on subsequent sends', async () => {
    mockFetch.mockResolvedValue(respond(204));
    const pub = await initPublisher();
    pub.markUnloading();
    await pub.sendStatement({ verb: { id: 'http://verb/x' } });
    expect(mockFetch.mock.calls[0][1].keepalive).toBe(true);
  });

  it('markRestored returns subsequent sends to plain fetches', async () => {
    mockFetch.mockResolvedValue(respond(204));
    const pub = await initPublisher();
    pub.markUnloading();
    pub.markRestored();
    await pub.sendStatement({ verb: { id: 'http://verb/x' } });
    expect(mockFetch.mock.calls[0][1].keepalive).toBe(false);
  });

  const stateUrl = 'https://lrs.example.com/xapi/activities/state';
  const keepalivePut = (kib: number) => ({
    method: 'PUT',
    body: 'x'.repeat(kib * 1024),
    keepalive: true,
  });

  it('counts a keepalive request against the quota until its response body ends', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let endBody!: () => void;
    const body = new ReadableStream({
      start: (controller) => {
        endBody = () => controller.close();
      },
    });
    mockFetch
      .mockResolvedValueOnce(new Response(body))
      .mockResolvedValue(respond(204));

    await lrsFetch(stateUrl, keepalivePut(40));
    await lrsFetch(stateUrl, keepalivePut(40));
    endBody();
    await flush();
    await lrsFetch(stateUrl, keepalivePut(40));

    expect(mockFetch.mock.calls.map(([, init]) => init.keepalive)).toEqual([
      true,
      false,
      true,
    ]);
    expect(warn).toHaveBeenCalledOnce();
  });

  it('counts the keepalive quota in UTF-8 bytes', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockFetch.mockResolvedValue(respond(204));
    await lrsFetch('https://lrs.example.com/xapi/statements', {
      method: 'POST',
      body: 'é'.repeat(32 * 1024 + 1),
      keepalive: true,
    });
    expect(mockFetch.mock.calls[0][1].keepalive).toBe(false);
  });

  it('holdClosingQuota holds nothing for a closing batch too large for keepalive', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockFetch.mockResolvedValue(respond(204));
    const pub = await initPublisher();
    pub.markUnloading();
    const final = {
      verb: { id: 'http://verb/final' },
      result: { response: 'x'.repeat(64 * 1024) },
    };

    pub.holdClosingQuota(final, () => void lrsFetch(stateUrl, keepalivePut(1)));
    await pub.sendFinal(final);

    expect(mockFetch.mock.calls.map(([, init]) => init.keepalive)).toEqual([
      true,
      false,
    ]);
  });

  it('holdClosingQuota holds nothing for a closing batch that cannot fit beside keepalive requests in flight', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const inFlight = Promise.withResolvers<Response>();
    mockFetch
      .mockReturnValueOnce(inFlight.promise)
      .mockResolvedValue(respond(204));
    const pub = await initPublisher();
    pub.markUnloading();
    const held = lrsFetch(stateUrl, keepalivePut(40));
    const final = {
      verb: { id: 'http://verb/final' },
      result: { response: 'x'.repeat(30 * 1024) },
    };

    pub.holdClosingQuota(final, () => void lrsFetch(stateUrl, keepalivePut(1)));
    await pub.sendFinal(final);
    inFlight.resolve(respond(204));
    await held;

    expect(mockFetch.mock.calls.map(([, init]) => init.keepalive)).toEqual([
      true,
      true,
      false,
    ]);
  });

  it('sendFinal posts in-flight and unstarted statements and the final one as one keepalive batch before returning', async () => {
    mockFetch
      .mockReturnValueOnce(new Promise(() => {}))
      .mockResolvedValue(respond(204));
    const pub = await initPublisher();
    const inflight = pub.sendStatement({
      verb: { id: 'http://verb/in-flight' },
    });
    await flush();
    const queued = pub.sendStatement({ verb: { id: 'http://verb/queued' } });

    const final = pub.sendFinal({ verb: { id: 'http://verb/final' } });

    expect(mockFetch).toHaveBeenCalledTimes(2);
    const [, init] = mockFetch.mock.calls[1];
    expect(init.keepalive).toBe(true);
    expect(verbIds(init.body)).toEqual([
      'http://verb/in-flight',
      'http://verb/queued',
      'http://verb/final',
    ]);
    await expect(final).resolves.toMatchObject({ ok: true });
    await expect(inflight).resolves.toMatchObject({
      destinations: [{ ok: true }],
    });
    await expect(queued).resolves.toMatchObject({
      destinations: [{ ok: true }],
    });
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('sendFinal takes a statement waiting to retry into its batch', async () => {
    useFakeTimers();
    mockFetch
      .mockResolvedValueOnce(respond(503))
      .mockResolvedValue(respond(204));
    const pub = await initPublisher();
    const retrying = pub.sendStatement({ verb: { id: 'http://verb/retry' } });
    await vi.advanceTimersByTimeAsync(0);

    await pub.sendFinal({ verb: { id: 'http://verb/final' } });
    await vi.advanceTimersByTimeAsync(600_000);

    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(verbIds(mockFetch.mock.calls[1][1].body)).toEqual([
      'http://verb/retry',
      'http://verb/final',
    ]);
    await expect(retrying).resolves.toMatchObject({
      destinations: [{ ok: true }],
    });
  });

  it('sendFinal with nothing queued posts a single statement', async () => {
    mockFetch.mockResolvedValue(respond(204));
    const pub = await initPublisher();
    await pub.sendFinal({ verb: { id: 'http://verb/final' } });
    expect(JSON.parse(mockFetch.mock.calls[0][1].body).verb.id).toBe(
      'http://verb/final',
    );
  });

  it('sendFinal retries a 5xx', async () => {
    useFakeTimers();
    mockFetch
      .mockResolvedValueOnce(respond(503))
      .mockResolvedValue(respond(204));
    const pub = await initPublisher();
    const final = pub.sendFinal({ verb: { id: 'http://verb/final' } });
    await vi.advanceTimersByTimeAsync(600_000);

    await expect(final).resolves.toMatchObject({ ok: true });
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('sendFinal resends each statement, then the final one alone, when the batch is rejected', async () => {
    let calls = 0;
    mockFetch.mockImplementation((_url: string, init: RequestInit) => {
      if (++calls === 1) return new Promise(() => {});
      return Promise.resolve(
        verbIds(init.body as string).includes('http://verb/bad')
          ? respond(400)
          : respond(204),
      );
    });
    const pub = await initPublisher();
    void pub.sendStatement({ verb: { id: 'http://verb/head' } });
    await flush();
    const good = pub.sendStatement({ verb: { id: 'http://verb/good' } });
    const bad = pub.sendStatement({ verb: { id: 'http://verb/bad' } });

    const final = await pub.sendFinal({ verb: { id: 'http://verb/final' } });

    expect(final.ok).toBe(true);
    expect(
      mockFetch.mock.calls
        .slice(1)
        .map(([, init]: any[]) => verbIds(init.body)),
    ).toEqual([
      [
        'http://verb/head',
        'http://verb/good',
        'http://verb/bad',
        'http://verb/final',
      ],
      ['http://verb/head'],
      ['http://verb/good'],
      ['http://verb/bad'],
      ['http://verb/final'],
    ]);
    await expect(good).resolves.toMatchObject({ destinations: [{ ok: true }] });
    await expect(bad).resolves.toMatchObject({
      destinations: [{ ok: false, status: 400 }],
    });
  });

  it('sendFinal resends each statement, then the final one alone, when a batch carrying an earlier statement gets a 409', async () => {
    useFakeTimers();
    let calls = 0;
    mockFetch.mockImplementation((_url: string, init: RequestInit) => {
      if (++calls === 1) return Promise.reject(new TypeError('reset'));
      return Promise.resolve(
        verbIds(init.body as string).includes('http://verb/retry')
          ? respond(409)
          : respond(204),
      );
    });
    const pub = await initPublisher();
    const retrying = pub.sendStatement({ verb: { id: 'http://verb/retry' } });
    await vi.advanceTimersByTimeAsync(0);

    const final = await pub.sendFinal({ verb: { id: 'http://verb/final' } });

    expect(final).toMatchObject({ ok: true });
    expect(
      mockFetch.mock.calls
        .slice(1)
        .map(([, init]: any[]) => verbIds(init.body)),
    ).toEqual([
      ['http://verb/retry', 'http://verb/final'],
      ['http://verb/retry'],
      ['http://verb/final'],
    ]);
    await expect(retrying).resolves.toMatchObject({
      destinations: [{ ok: true, status: 409 }],
    });
  });
});

describe('XAPIClient — fan-out', () => {
  function makePub(
    endpoint: string,
    actor: XAPIAgent = { mbox: 'mailto:a@b.c' },
  ) {
    return new XAPIPublisher({
      endpoint,
      auth: 'tok',
      actor,
      activityId: 'https://example.com/c',
    });
  }

  it('fans out one statement to every destination with a shared id', async () => {
    mockFetch.mockResolvedValue(respond(204));
    const p1 = makePub('https://lrs1.example.com/xapi/');
    const p2 = makePub('https://lrs2.example.com/xapi/');
    await p1.init();
    await p2.init();
    const client = new XAPIClient([p1, p2]);
    const r = await client.sendStatement({ verb: { id: 'http://verb/a' } });
    expect(r.destinations).toHaveLength(2);
    expect(r.destinations.map((d) => d.endpoint).sort()).toEqual([
      'https://lrs1.example.com/xapi/',
      'https://lrs2.example.com/xapi/',
    ]);
    // Two POSTs, both with the same statement id.
    const ids = mockFetch.mock.calls.map((c) => JSON.parse(c[1].body).id);
    expect(new Set(ids).size).toBe(1);
    expect(r.statementId).toBe(ids[0]);
  });

  it('isolates failures — one destination 5xx does not affect another', async () => {
    mockFetch.mockImplementation(async (url) => {
      if (String(url).startsWith('https://lrs1.')) return respond(503);
      return respond(204);
    });
    const p1 = makePub('https://lrs1.example.com/xapi/');
    const p2 = makePub('https://lrs2.example.com/xapi/');
    await p1.init();
    await p2.init();
    const client = new XAPIClient([p1, p2]);
    const r = await client.sendStatement(
      { verb: { id: 'http://verb/a' } },
      { retry: false },
    );
    const o1 = r.destinations.find((d) => d.endpoint.includes('lrs1'));
    const o2 = r.destinations.find((d) => d.endpoint.includes('lrs2'));
    expect(o1?.ok).toBe(false);
    expect(o2?.ok).toBe(true);
  });

  it("returns the first publisher's actor / activityId / sessionId", async () => {
    const p1 = new XAPIPublisher({
      endpoint: 'https://lrs1.example.com/xapi/',
      auth: 't',
      actor: { mbox: 'mailto:primary@e.c' },
      activityId: 'https://example.com/primary',
      sessionId: 'sess-primary',
    });
    const p2 = new XAPIPublisher({
      endpoint: 'https://lrs2.example.com/xapi/',
      auth: 't',
      actor: { mbox: 'mailto:secondary@e.c' },
      activityId: 'https://example.com/secondary',
      sessionId: 'sess-secondary',
    });
    await p1.init();
    await p2.init();
    const client = new XAPIClient([p1, p2]);
    expect(client.getActor()).toEqual({ mbox: 'mailto:primary@e.c' });
    expect(client.getActivityId()).toBe('https://example.com/primary');
    expect(client.getSessionId()).toBe('sess-primary');
  });

  it('rejects validation failures synchronously before any HTTP traffic', async () => {
    const p1 = makePub('https://lrs1.example.com/xapi/');
    await p1.init();
    const client = new XAPIClient([p1]);
    await expect(client.sendStatement({ verb: { id: '' } })).rejects.toThrow(
      XAPIStatementError,
    );
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('flush waits for queued sends on every destination', async () => {
    const launchPub = makePub('https://cmi5.example.com/xapi/');
    const independentPub = makePub('https://analytics.example.com/xapi/');
    await launchPub.init();
    await independentPub.init();
    const client = new XAPIClient([launchPub, independentPub]);
    const launchSending = Promise.withResolvers<Response>();
    const analyticsSending = Promise.withResolvers<Response>();
    mockFetch.mockImplementation((url: string) =>
      url.includes('analytics')
        ? analyticsSending.promise
        : launchSending.promise,
    );
    void client.sendStatement({ verb: { id: 'http://verb/closing' } });

    let flushed = false;
    const flushing = client.flush(noDeadline).then(() => (flushed = true));
    launchSending.resolve(respond(204));
    await flush();
    expect(flushed).toBe(false);

    analyticsSending.resolve(respond(204));
    await flushing;
    expect(flushed).toBe(true);
  });

  it('flush gives up on a stalled destination at the deadline', async () => {
    const pub = makePub('https://analytics.example.com/xapi/');
    await pub.init();
    const client = new XAPIClient([pub]);
    mockFetch.mockReturnValue(new Promise(() => {}));
    void client.sendStatement({ verb: { id: 'http://verb/closing' } });

    await client.flush(Promise.resolve());
  });

  it('after the shared launch publisher sends Terminated, drops author sends to it but still sends to independent destinations', async () => {
    mockFetch.mockResolvedValue(respond(204));
    const launchPub = new XAPIPublisher({
      endpoint: 'https://cmi5.example.com/xapi/',
      auth: 'tok',
      actor: { mbox: 'mailto:a@b.c' },
      activityId: 'https://example.com/c',
      cmi5Mode: true,
    });
    const independentPub = makePub('https://analytics.example.com/xapi/');
    await launchPub.init();
    await independentPub.init();
    const client = new XAPIClient([launchPub, independentPub]);
    client.markUnloading();
    await launchPub.sendFinal({ verb: { id: 'http://verb/terminated' } });
    mockFetch.mockClear();

    const r = await client.sendStatement({ verb: { id: 'http://verb/late' } });

    const launchOutcome = r.destinations.find((d) =>
      d.endpoint.includes('cmi5'),
    );
    const indepOutcome = r.destinations.find((d) =>
      d.endpoint.includes('analytics'),
    );
    expect(launchOutcome?.ok).toBe(false);
    expect(launchOutcome?.error?.message).toMatch(
      /Terminated was already sent/,
    );
    expect(indepOutcome?.ok).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(String(mockFetch.mock.calls[0][0])).toContain('analytics');
    expect(mockFetch.mock.calls[0][1].keepalive).toBe(true);
  });
});

describe('useXAPI registry', () => {
  it('returns null when no publisher is registered', async () => {
    const { useXAPI, registerXAPIClient } =
      await import('../src/runtime/xapi/registry.js');
    registerXAPIClient(null);
    expect(useXAPI()).toBeNull();
  });

  it('returns the registered client', async () => {
    const { useXAPI, registerXAPIClient } =
      await import('../src/runtime/xapi/registry.js');
    const p = new XAPIPublisher(basicOpts());
    await p.init();
    const client = new XAPIClient([p]);
    registerXAPIClient(client);
    expect(useXAPI()).toBe(client);
    registerXAPIClient(null); // reset
  });
});
