// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { XAPIAdapter } from '../src/runtime/adapters/xapi.js';
import type {
  Interaction,
  InteractionOption,
} from '../src/runtime/interaction.js';
import {
  createConfig,
  flush,
  noDeadline,
  postedStatements,
  requests,
  respond,
  setLaunchParams,
  setXAPILaunch,
  XAPI_LAUNCH,
} from './helpers.js';

const fetchMock = vi.fn();

const calls = (path: string) => requests(fetchMock, path);

const posted = () => postedStatements(fetchMock);

async function sentActor(actor: unknown) {
  setXAPILaunch({ actor: JSON.stringify(actor) });
  const adapter = new XAPIAdapter(createConfig());
  await adapter.init();
  adapter.setCompletionStatus('complete');
  adapter.commit();
  await flush();
  return posted()[0].actor;
}

/** An adapter past its launch, with the launch requests cleared. */
async function launchedAdapter(config = createConfig()) {
  setXAPILaunch();
  const adapter = new XAPIAdapter(config);
  await adapter.init();
  await flush();
  fetchMock.mockClear();
  return adapter;
}

const ACCOUNT = {
  homePage: 'http://cloud.scorm.com',
  name: 'APPID|learner@example.com',
};
const TIN_CAN_ACCOUNT = [
  {
    accountServiceHomePage: ACCOUNT.homePage,
    accountName: ACCOUNT.name,
  },
];

describe('XAPIAdapter.connect', () => {
  it('connects when all params are present', () => {
    setXAPILaunch();
    expect(XAPIAdapter.connect(createConfig())).toBeInstanceOf(XAPIAdapter);
  });

  it.each(['endpoint', 'auth', 'actor', 'activity_id'] as const)(
    'returns null when %s is missing',
    (param) => {
      const { [param]: _, ...rest } = XAPI_LAUNCH;
      setLaunchParams(rest);
      expect(XAPIAdapter.connect(createConfig())).toBeNull();
    },
  );

  it('returns null when activity_id is empty', () => {
    setXAPILaunch({ activity_id: '' });
    expect(XAPIAdapter.connect(createConfig())).toBeNull();
  });

  it('returns null for a cmi5 launch, which names the activity activityId', () => {
    const { activity_id, ...rest } = XAPI_LAUNCH;
    setLaunchParams({ ...rest, activityId: activity_id });
    expect(XAPIAdapter.connect(createConfig())).toBeNull();
  });
});

describe('XAPIAdapter', () => {
  beforeEach(() => {
    fetchMock.mockImplementation(async () => respond(404));
    vi.stubGlobal('fetch', fetchMock);
  });

  it('parses snake_case Tin Can launch params and sends the version header', async () => {
    setXAPILaunch({ registration: '2d8b1e1e-0000-4000-8000-000000000000' });
    const adapter = new XAPIAdapter(createConfig());
    await adapter.init();
    adapter.setCompletionStatus('complete');
    adapter.commit();
    await flush();
    const [send] = calls('/statements');
    expect(send).toBeTruthy();
    const headers = send[1].headers as Headers;
    expect(headers.get('X-Experience-API-Version')).toBe('1.0.3');
    expect(headers.get('Authorization')).toBe('Basic Zm9vOmJhcg==');
  });

  it('reshapes an array-shaped launch actor into an Agent', async () => {
    setXAPILaunch({
      actor: JSON.stringify({
        name: ['Learner Name'],
        account: TIN_CAN_ACCOUNT,
        objectType: 'Agent',
      }),
    });
    const adapter = new XAPIAdapter(createConfig());
    await adapter.init();
    await adapter.loadState();
    adapter.setCompletionStatus('complete');
    adapter.commit();
    await flush();
    expect(posted()[0].actor).toEqual({
      name: 'Learner Name',
      account: ACCOUNT,
      objectType: 'Agent',
    });
    const [[stateUrl]] = calls('activities/state');
    expect(String(stateUrl)).toContain(encodeURIComponent('"homePage"'));
  });

  it.each([
    [
      'reshapes a Person with several IFIs down to its account',
      {
        objectType: 'Person',
        name: ['Learner Name'],
        mbox: ['mailto:learner@example.com'],
        account: TIN_CAN_ACCOUNT,
      },
      { objectType: 'Agent', name: 'Learner Name', account: ACCOUNT },
    ],
    [
      'keeps the account when a Person-shaped actor is labelled Agent',
      {
        objectType: 'Agent',
        name: ['Learner Name'],
        mbox: ['mailto:learner@example.com'],
        account: TIN_CAN_ACCOUNT,
      },
      { objectType: 'Agent', name: 'Learner Name', account: ACCOUNT },
    ],
    [
      'normalizes a member-less Group launch actor to an Agent',
      { objectType: 'Group', name: 'Learner Name', account: ACCOUNT },
      { objectType: 'Agent', name: 'Learner Name', account: ACCOUNT },
    ],
    [
      'maps account key aliases on an unwrapped account object',
      {
        objectType: 'Agent',
        name: 'Learner Name',
        account: TIN_CAN_ACCOUNT[0],
      },
      { objectType: 'Agent', name: 'Learner Name', account: ACCOUNT },
    ],
    [
      'falls through to the mbox_sha1sum when the mbox has no mailto: scheme',
      {
        objectType: 'Person',
        mbox: ['learner@example.com'],
        mbox_sha1sum: ['a'.repeat(40)],
      },
      { objectType: 'Agent', mbox_sha1sum: 'a'.repeat(40) },
    ],
    [
      'drops a non-string name',
      {
        objectType: 'Person',
        name: [{ given: 'Jo' }],
        account: [{ accountServiceHomePage: 'http://lms', accountName: 'l1' }],
      },
      { objectType: 'Agent', account: { homePage: 'http://lms', name: 'l1' } },
    ],
    [
      'falls through to the mbox when the account has no homePage',
      {
        objectType: 'Person',
        name: ['Learner Name'],
        mbox: ['mailto:learner@example.com'],
        account: [{ accountName: 'APPID|learner@example.com' }],
      },
      {
        objectType: 'Agent',
        name: 'Learner Name',
        mbox: 'mailto:learner@example.com',
      },
    ],
    [
      'falls through to the mbox when the account is null',
      { account: null, mbox: 'mailto:learner@example.com' },
      { mbox: 'mailto:learner@example.com' },
    ],
    [
      'falls through to the mbox when the account homePage is not a URL',
      {
        objectType: 'Person',
        mbox: ['mailto:learner@example.com'],
        account: [{ accountServiceHomePage: '/lms', accountName: 'learner' }],
      },
      { objectType: 'Agent', mbox: 'mailto:learner@example.com' },
    ],
    [
      'drops keys the LMS invented, including a non-array member',
      {
        objectType: 'Group',
        member: { mbox: 'mailto:other@example.com' },
        mbox: 'mailto:learner@example.com',
        lmsUserId: 42,
      },
      { objectType: 'Agent', mbox: 'mailto:learner@example.com' },
    ],
    [
      'drops an empty member array instead of reading it as a Group',
      {
        objectType: 'Group',
        member: [],
        account: { homePage: 'http://cloud.scorm.com', name: 'APPID|l' },
      },
      {
        objectType: 'Agent',
        account: { homePage: 'http://cloud.scorm.com', name: 'APPID|l' },
      },
    ],
  ])('%s', async (_, actor, expected) => {
    expect(await sentActor(actor)).toEqual(expected);
  });

  it('sends nothing after init rejects an actor it cannot reshape', async () => {
    setXAPILaunch({ actor: JSON.stringify({ name: 'Learner Name' }) });
    const adapter = new XAPIAdapter(createConfig());
    await expect(adapter.init()).rejects.toThrow(/actor/);
    adapter.setCompletionStatus('complete');
    adapter.commit();
    await flush();
    expect(calls('/statements')).toHaveLength(0);
  });

  it('throws on malformed actor JSON', async () => {
    setXAPILaunch({ actor: 'not-json' });
    await expect(new XAPIAdapter(createConfig()).init()).rejects.toThrow(
      /actor/,
    );
  });

  it('rejects a launch actor that is an array', async () => {
    setXAPILaunch({ actor: JSON.stringify([{ mbox: 'mailto:a@b.c' }]) });
    await expect(new XAPIAdapter(createConfig()).init()).rejects.toThrow(
      /launch parameter 'actor' is malformed \(actor must be an object\)/,
    );
  });

  it('rejects a launch actor left with no IFI, blaming the launch param', async () => {
    setXAPILaunch({
      actor: JSON.stringify({ objectType: 'Person', name: ['Learner Name'] }),
    });
    await expect(new XAPIAdapter(createConfig()).init()).rejects.toThrow(
      /launch parameter 'actor' is malformed \(actor: must have one of mbox/,
    );
    expect(calls('/xapi')).toHaveLength(0);
  });

  it('rejects a relative endpoint before any request', async () => {
    setXAPILaunch({ endpoint: '/lrs' });
    await expect(new XAPIAdapter(createConfig()).init()).rejects.toThrow(
      /launch parameter 'endpoint' is not an absolute http\(s\) URL/,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(['Basic ', 'Basic'])(
    'rejects an auth param of %j, which carries only the scheme, before any request',
    async (auth) => {
      setXAPILaunch({ auth });
      await expect(XAPIAdapter.connect(createConfig())!.init()).rejects.toThrow(
        /launch parameter 'auth' must be a non-empty string/,
      );
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it('stops State API writes after the actor fails validation', async () => {
    setXAPILaunch({ actor: JSON.stringify({ name: 'Learner Name' }) });
    const adapter = new XAPIAdapter(createConfig());
    await expect(adapter.init()).rejects.toThrow(/actor/);
    adapter.saveState({ page: 1 } as never);
    await flush();
    expect(calls('activities/state')).toHaveLength(0);
  });

  it('sends a scored statement when the score changes without a Passed/Failed', async () => {
    const adapter = await launchedAdapter();

    adapter.setScore(50);
    adapter.setSuccessStatus('failed');
    adapter.commit();
    await flush();

    adapter.setScore(53.3);
    adapter.setSuccessStatus('failed');
    adapter.commit();
    await flush();

    const bodies = posted();
    expect(bodies.map((b) => b.verb.id)).toEqual([
      'http://adlnet.gov/expapi/verbs/failed',
      'http://adlnet.gov/expapi/verbs/scored',
    ]);
    expect(bodies[0].result.score.scaled).toBe(0.5);
    expect(bodies[1].result.score.scaled).toBe(0.533);
  });

  it('sends the cumulative time on every statement, Terminated included', async () => {
    setXAPILaunch();
    const adapter = new XAPIAdapter(createConfig());
    await adapter.init();
    await adapter.loadState();
    await flush();
    fetchMock.mockClear();
    fetchMock.mockImplementation(async () => respond(200, '[]'));

    adapter.setDuration(50, 150);
    adapter.setScore(80);
    adapter.commit();
    adapter.setCompletionStatus('complete');
    adapter.setSuccessStatus('passed');
    adapter.terminate();
    await flush();

    expect(
      posted().map((s) => [s.verb.display['en-US'], s.result.duration]),
    ).toEqual([
      ['scored', 'PT2M30S'],
      ['completed', 'PT2M30S'],
      ['passed', 'PT2M30S'],
      ['terminated', 'PT2M30S'],
    ]);
  });

  it('builds status statements on commit, whatever order the setters ran in', async () => {
    setXAPILaunch();
    const adapter = new XAPIAdapter(createConfig());
    await adapter.init();
    await adapter.loadState();
    await flush();
    fetchMock.mockClear();
    fetchMock.mockImplementation(async () => respond(200, '[]'));

    adapter.setSuccessStatus('passed');
    adapter.setCompletionStatus('complete');
    adapter.setDuration(30, 90);
    adapter.setScore(70);
    adapter.commit();
    await flush();

    expect(posted().map((s) => [s.verb.display['en-US'], s.result])).toEqual([
      ['completed', { completion: true, duration: 'PT1M30S' }],
      [
        'passed',
        { success: true, duration: 'PT1M30S', score: { scaled: 0.7 } },
      ],
    ]);
  });

  it('sends no duration while the saved state is unread', async () => {
    const adapter = await launchedAdapter();
    fetchMock.mockImplementation(async () => respond(200, '[]'));

    adapter.setDuration(50, 50);
    adapter.setScore(80);
    adapter.commit();
    adapter.setCompletionStatus('complete');
    adapter.setSuccessStatus('passed');
    adapter.terminate();
    await flush();

    expect(posted().map((s) => [s.verb.display['en-US'], s.result])).toEqual([
      ['scored', { score: { scaled: 0.8 } }],
      ['completed', { completion: true }],
      ['passed', { success: true, score: { scaled: 0.8 } }],
      ['terminated', undefined],
    ]);
  });

  it('does not re-send the resumed score on launch', async () => {
    const adapter = await launchedAdapter();
    adapter.seedLifecycle('incomplete', 'failed', 60);

    adapter.setScore(60);
    adapter.setSuccessStatus('failed');
    adapter.commit();
    await flush();

    expect(posted()).toHaveLength(0);
  });

  it('percent-encodes the question id in the Answered object id', async () => {
    const adapter = await launchedAdapter();

    adapter.reportInteraction(
      'Question 1#é',
      { type: 'choice', response: ['a'], correct: ['a'] },
      true,
    );
    await flush();

    expect(posted()[0].object.id).toBe(
      'urn:tessera:au:abc#Question%201%23%C3%A9',
    );
  });

  it('sends the question text in the course language and puts the course in parent on Answered', async () => {
    const adapter = await launchedAdapter(createConfig({ language: 'fr' }));

    adapter.reportInteraction(
      'q1',
      { type: 'choice', response: ['a'], correct: ['a'] },
      true,
      'Pick a',
    );
    await flush();

    const [answered] = posted();
    expect(answered.object.definition.description).toEqual({ fr: 'Pick a' });
    expect(answered.context.contextActivities).toEqual({
      parent: [{ id: 'urn:tessera:au:abc' }],
    });
  });

  it.each<[Interaction, Record<string, unknown>]>([
    [
      {
        type: 'choice',
        response: ['0'],
        options: [{ id: '0', text: '3' }, '1'],
      },
      { choices: [{ id: '0', description: { fr: '3' } }, { id: '1' }] },
    ],
    [
      {
        type: 'choice',
        response: ['0'],
        options: [{ id: '0', text: 4 as never }],
      },
      { choices: [{ id: '0', description: { fr: '4' } }] },
    ],
    [
      {
        type: 'sequencing',
        response: ['b', 'a'],
        options: [
          { id: 'a', text: 'First' },
          { id: 'b', text: 'Second' },
        ],
      },
      {
        choices: [
          { id: 'a', description: { fr: 'First' } },
          { id: 'b', description: { fr: 'Second' } },
        ],
      },
    ],
    [
      {
        type: 'matching',
        response: [['0', '0']],
        optionPairs: {
          left: [{ id: '0', text: 'Hydrogen' }],
          right: [{ id: '0', text: 'H' }],
        },
      },
      {
        source: [{ id: '0', description: { fr: 'Hydrogen' } }],
        target: [{ id: '0', description: { fr: 'H' } }],
      },
    ],
    [
      {
        type: 'likert',
        response: 'agree',
        options: [{ id: 'agree', text: 'Agree' }],
      },
      { scale: [{ id: 'agree', description: { fr: 'Agree' } }] },
    ],
    [
      {
        type: 'performance',
        response: [['mix', 2]],
        options: [{ id: 'mix', text: 'Mix the batter' }],
      },
      { steps: [{ id: 'mix', description: { fr: 'Mix the batter' } }] },
    ],
  ])(
    'sends %o option text as interaction components',
    async (interaction, lists) => {
      const adapter = await launchedAdapter(createConfig({ language: 'fr' }));

      adapter.reportInteraction('q1', interaction, null);
      await flush();

      expect(posted()[0].object.definition).toMatchObject(lists);
    },
  );

  it.each<[string, InteractionOption[]]>([
    [
      'repeat',
      [
        { id: 'a', text: 'Yes' },
        { id: 'a', text: 'No' },
      ],
    ],
    ['are missing', [{ text: 'Yes' } as never]],
    ['include a null option', ['a', null as never]],
    ['are not in an array', 'ab' as never],
    ['are in an object', { a: 'Yes' } as never],
    ['are an empty string', '' as never],
  ])('leaves out a component list whose ids %s', async (_, options) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const adapter = await launchedAdapter();

    adapter.reportInteraction(
      'q1',
      { type: 'choice', response: ['a'], options },
      null,
    );
    await flush();

    expect(posted()[0].object.definition.choices).toBeUndefined();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('"q1" leaves its choices list out'),
    );
  });

  it('leaves out an empty component list', async () => {
    const adapter = await launchedAdapter();

    adapter.reportInteraction(
      'q1',
      { type: 'choice', response: [], options: [] },
      null,
    );
    await flush();

    expect(posted()[0].object.definition).not.toHaveProperty('choices');
  });

  it('sends the course name and description on the course activity', async () => {
    setXAPILaunch();
    const adapter = XAPIAdapter.connect(
      createConfig({
        title: 'Safety 101',
        description: 'Shop floor basics',
        language: 'fr',
      }),
    )!;
    await adapter.init();
    await flush();

    expect(posted()[0].object).toEqual({
      id: 'urn:tessera:au:abc',
      objectType: 'Activity',
      definition: {
        type: 'http://adlnet.gov/expapi/activities/course',
        name: { fr: 'Safety 101' },
        description: { fr: 'Shop floor basics' },
      },
    });
  });

  it('exit sends Terminated and stays on the page', async () => {
    setXAPILaunch();
    const adapter = new XAPIAdapter(createConfig());
    await adapter.init();
    await flush();

    await adapter.exit(noDeadline);
    expect(posted().map((s) => s.verb.id)).toContain(
      'http://adlnet.gov/expapi/verbs/terminated',
    );
    expect(adapter.returnToLMS()).toBe(false);
  });
});
