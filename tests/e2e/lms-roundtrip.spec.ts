import { expect, type Page, type Request } from '@playwright/test';
import { type ChildProcess } from 'node:child_process';
import {
  installCmi5Mock,
  installScorm12Mock,
  installScorm2004Mock,
  cmi5LaunchURL,
  test,
  xapiLaunchURL,
} from './lms-mocks.js';
import {
  answerGradedQuiz,
  answerGradedQuizAfterQ1,
  bfcacheRoundTrip,
  clickExitCourse,
  exitCourse,
  findStatement,
  findStatements,
  finishFreeCourse,
  interactionField,
  interactionWrites,
  navigateToPage,
  openQuiz,
  reportedQuestionCount,
  retryGradedQuizWithQ1Wrong,
  scormData,
  scormLog,
  startPreview,
  waitForServer,
  waitForStatement,
  waitForTesseraContent,
} from './helpers.js';

/** The graded quiz's questions, in order, as the learner reads them. */
const QUIZ_TEXT = [
  'What is 2 + 2?',
  'What color is the sky on a clear day?',
  'Match the numbers with their words.',
];

const components = (texts: string[]) =>
  texts.map((text, i) => ({ id: String(i), description: { en: text } }));

/** The graded quiz's options as LRS interaction components, per question. */
const QUIZ_COMPONENTS = [
  { choices: components(['3', '4', '5', '6']) },
  {},
  {
    source: components(['1', '2', '3']),
    target: components(['One', 'Two', 'Three']),
  },
];

const COMPONENT_LISTS = ['choices', 'scale', 'source', 'target', 'steps'];

const componentLists = (definition: object = {}) =>
  Object.fromEntries(
    Object.entries(definition).filter(([key]) => COMPONENT_LISTS.includes(key)),
  );

async function expectRestoreToEndSession(page: Page): Promise<void> {
  await expect(page.locator('.tessera-exit-btn')).toBeVisible();
  await bfcacheRoundTrip(page);
  await expect(
    page.getByRole('heading', { name: 'Session ended' }),
  ).toBeVisible();
}

// A page killed without pagehide keeps only what was committed.
async function expectCommitted(
  page: Page,
  write: string[],
  commit: string,
): Promise<void> {
  await expect
    .poll(async () => {
      const log = await scormLog(page);
      const at = log.findLastIndex((entry) =>
        write.every((part, i) => entry[i] === part),
      );
      return at >= 0 && log.slice(at).some(([fn]) => fn === commit);
    })
    .toBe(true);
}

async function expectNoScormCallsAfter(page: Page, finish: string) {
  const log = await scormLog(page);
  const end = log.findIndex(([fn]) => fn === finish);
  expect(end).toBeGreaterThan(-1);
  expect(log.slice(end + 1)).toEqual([]);
}

async function expectNoStatementsAfterTerminated(
  page: Page,
  statements: any[],
) {
  const terminated = await waitForStatement(statements, 'terminated');
  await page.waitForTimeout(300);
  expect(statements.at(-1)).toBe(terminated);
}

async function expectPagehideAbortsResumeGet(
  page: Page,
  launchURL: string,
  isResumeGet: (req: Request) => boolean,
  { statements, statePuts }: { statements: any[]; statePuts: string[] },
): Promise<void> {
  await page.clock.install();
  const resumeGet = page.waitForRequest(isResumeGet);
  await page.goto(launchURL);
  await resumeGet;
  await page.clock.fastForward(1_100);
  const aborted = page.waitForEvent('requestfailed', {
    predicate: isResumeGet,
    timeout: 2000,
  });
  await exitCourse(page);
  await aborted;

  await expectNoStatementsAfterTerminated(page, statements);
  expect(statePuts).toEqual([]);
}

const withAnHourSpent = (saved: string): string =>
  JSON.stringify({ ...JSON.parse(saved), d: 3600 });

// Chromium allows this many bytes of keepalive request bodies in flight per page.
const KEEPALIVE_QUOTA = 64 * 1024;

/** Pagehide with the page's timers paused, so a failed send can't retry, as on a closed tab. */
async function exitWithTimersPaused(page: Page): Promise<void> {
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1000);
  await exitCourse(page);
}

/** The runtime's warnings about requests sent without keepalive. */
function keepaliveWarnings(page: Page): string[] {
  const warnings: string[] = [];
  page.on('console', (msg) => {
    if (msg.text().includes('without keepalive')) warnings.push(msg.text());
  });
  return warnings;
}

/** Saved state that fits the keepalive quota alone, but not beside the closing statement batch. */
const withNearKeepaliveQuota = (saved: string): string => {
  const state = { ...JSON.parse(saved), u: { notes: '' } };
  state.u.notes = 'x'.repeat(
    KEEPALIVE_QUOTA - 256 - JSON.stringify(state).length,
  );
  return JSON.stringify(state);
};

async function expectAnHourOnVerdictAndCompletion(
  page: Page,
  statements: any[],
): Promise<void> {
  await openQuiz(page, 'Graded Assessment');
  await answerGradedQuiz(page);
  await finishFreeCourse(page);
  for (const verb of ['passed', 'completed']) {
    await expect
      .poll(() => findStatement(statements, verb)?.result.duration ?? '', {
        timeout: 5000,
      })
      .toMatch(/^PT1H/);
  }
}

// ---------------------------------------------------------------------------
// SCORM 1.2
// ---------------------------------------------------------------------------

test.describe.serial('LMS round-trip — SCORM 1.2', () => {
  const PORT = 5192;
  const BASE = `http://localhost:${PORT}`;
  let preview: ChildProcess;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    preview = startPreview('free', 'scorm12', PORT);
    const page = await browser.newPage();
    try {
      await waitForServer(page, BASE);
    } finally {
      await page.close();
    }
  });

  test.afterAll(async () => {
    preview?.kill('SIGTERM');
  });

  test.beforeEach(async ({ page, lmsData }) => {
    await installScorm12Mock(page, lmsData);
  });

  test.afterEach(async ({ page }) => {
    const errors = await page.evaluate(
      () => (window as { __scormErrors?: unknown[] }).__scormErrors ?? [],
    );
    expect(errors).toEqual([]);
  });

  test('Initialize fires and course boots against mock API', async ({
    page,
  }) => {
    await page.goto(BASE);
    await waitForTesseraContent(page);

    const log = await scormLog(page);
    const verbs = log.map((entry) => entry[0]);
    expect(verbs).toContain('LMSInitialize');
    expect(log).toContainEqual([
      'LMSGetValue',
      'cmi.suspend_data',
      expect.any(String),
    ]);
  });

  test('commits suspend at launch and normal on completion, before the session ends', async ({
    page,
  }) => {
    await page.goto(BASE);
    await waitForTesseraContent(page);
    await expectCommitted(
      page,
      ['LMSSetValue', 'cmi.core.exit', 'suspend'],
      'LMSCommit',
    );

    await openQuiz(page, 'Graded Assessment');
    await answerGradedQuiz(page);
    await finishFreeCourse(page);
    await expectCommitted(
      page,
      ['LMSSetValue', 'cmi.core.exit', ''],
      'LMSCommit',
    );
  });

  test('commits the bookmark when the page changes', async ({ page }) => {
    await page.clock.install();
    await page.goto(BASE);
    await waitForTesseraContent(page);

    await navigateToPage(page, 'Objectives');
    // Past the ten seconds the launch commit holds the next one back.
    await page.clock.fastForward(10_000);

    await expectCommitted(
      page,
      ['LMSSetValue', 'cmi.core.lesson_location', '1'],
      'LMSCommit',
    );
  });

  test('Navigation writes suspend_data containing bookmark and visited pages', async ({
    page,
  }) => {
    await page.goto(BASE);
    await waitForTesseraContent(page);

    await navigateToPage(page, 'Objectives');
    await navigateToPage(page, 'Callouts & Images');

    // Poll suspend_data until all three visits are reflected — the writeQueue is
    // async and the final `markVisited` may land after the navigation completes.
    await expect
      .poll(
        async () => {
          const raw = (await scormData(page))['cmi.suspend_data'];
          if (!raw) return 0;
          try {
            const state = JSON.parse(raw);
            return Array.isArray(state.v) ? state.v.length : 0;
          } catch {
            return 0;
          }
        },
        { timeout: 5000 },
      )
      .toBeGreaterThanOrEqual(3);

    const data = await scormData(page);
    const state = JSON.parse(data['cmi.suspend_data']);
    expect(state).toHaveProperty('b');
    expect(state.b).toBeGreaterThan(0); // not on first page
  });

  test('Re-launch: reload uses suspend_data to restore bookmark', async ({
    page,
  }) => {
    await page.goto(BASE);
    await waitForTesseraContent(page);

    await navigateToPage(page, 'Callouts & Images');

    await expect
      .poll(() => scormLog(page))
      .toContainEqual(['LMSSetValue', 'cmi.suspend_data', expect.any(String)]);

    // Simulate re-launch by reloading the page. sessionStorage preserves mock
    // data across the reload, which is what the LMS would do.
    await page.reload();
    await waitForTesseraContent(page);

    // After re-launch we should land on the same page the learner left on.
    await expect(page.locator('.tessera-content h1')).toContainText(
      'Callouts & Images',
    );
  });

  test('Completing a graded quiz writes the score and holds lesson_status at incomplete', async ({
    page,
  }) => {
    await page.goto(BASE);
    await waitForTesseraContent(page);

    await openQuiz(page, 'Graded Assessment');

    // Q1: "What is 2 + 2?" → option index 1 ("4")
    await page
      .locator('.tessera-quiz-question-wrapper.active .tessera-mc-option')
      .nth(1)
      .click();

    await page.waitForTimeout(300);
    expect(await interactionWrites(page)).toEqual([]);

    const primary = page.locator('.tessera-quiz-nav .tessera-btn-primary');
    await primary.click(); // immediate feedback
    await expect
      .poll(() => interactionWrites(page).then((w) => w.length), {
        timeout: 5000,
      })
      .toBeGreaterThan(0);
    await expect(primary).toHaveText('Next Question');
    await primary.click(); // continue

    await answerGradedQuizAfterQ1(page);
    const submit = page.locator('.tessera-quiz-btn-submit');

    // Every answer was revealed, so every answer is already reported.
    await expect
      .poll(() => reportedQuestionCount(page), { timeout: 5000 })
      .toBe(3);

    await submit.click();
    await page.waitForSelector('.tessera-quiz-results', { timeout: 5000 });

    await expect
      .poll(() => scormData(page))
      .toMatchObject({
        'cmi.core.score.raw': '100',
        'cmi.core.score.min': '0',
        'cmi.core.score.max': '100',
        // Passing the quiz does not finish a percentage course, and SCORM 1.2
        // has one field: "passed" here would read as finished.
        'cmi.core.lesson_status': 'incomplete',
      });

    // Per-question Interaction writes land before the final score, so by now
    // each built-in must have emitted cmi.interactions.<n>.id / .type.
    expect(await interactionField(page, 'type')).toEqual([
      'choice',
      'fill-in',
      'matching',
    ]);
    expect(await interactionField(page, 'description')).toEqual([]);

    expect(await interactionField(page, 'id')).toEqual([
      'two_plus_two',
      'sky_color',
      'number_words',
    ]);
  });

  test('a failing score out of quiz attempts reports failed', async ({
    page,
  }) => {
    await page.goto(BASE);
    await waitForTesseraContent(page);
    await openQuiz(page, 'Graded Assessment');

    await answerGradedQuiz(page, { q1Correct: false });
    await expect
      .poll(() => scormData(page))
      .toMatchObject({ 'cmi.core.lesson_status': 'incomplete' });
    await retryGradedQuizWithQ1Wrong(page);
    await retryGradedQuizWithQ1Wrong(page);
    await expect(
      page.locator('.tessera-quiz-attempts-exhausted'),
    ).toBeVisible();

    await expect
      .poll(() => scormData(page))
      .toMatchObject({
        'cmi.core.lesson_status': 'failed',
        'cmi.core.score.raw': '66.67',
      });

    // Pages are left to visit, so the attempt stays open.
    await exitCourse(page);

    expect(await scormData(page)).toMatchObject({
      'cmi.core.lesson_status': 'failed',
      'cmi.core.exit': 'suspend',
    });
  });

  test('Exit flushes session_time in HHHH:MM:SS.SS format and calls LMSFinish', async ({
    page,
  }) => {
    await page.goto(BASE);
    await waitForTesseraContent(page);

    await navigateToPage(page, 'Objectives');
    await page.waitForTimeout(1100); // accumulate at least one whole second

    await exitCourse(page);

    // Assert the adapter's written format from the call log: scorm-again
    // normalizes session_time on storage, so the snapshot is not verbatim.
    const log = await scormLog(page);
    const sessionTimeWrite = log.findLast(
      (entry) =>
        entry[0] === 'LMSSetValue' && entry[1] === 'cmi.core.session_time',
    );
    expect(sessionTimeWrite?.[2]).toMatch(/^\d{4}:\d{2}:\d{2}\.\d{2}$/);
    expect(sessionTimeWrite?.[2]).not.toBe('0000:00:00.00');
    expect(log.some((entry) => entry[0] === 'LMSFinish')).toBe(true);
  });

  test('the exit dialog locks page scroll while open', async ({ page }) => {
    await page.goto(BASE);
    await page.locator('.tessera-exit-btn').click();
    await expect(page.locator('html')).toHaveCSS('overflow', 'hidden');

    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.locator('html')).toHaveCSS('overflow', 'visible');
  });

  test('Exit course button suspends, finishes once, and ends the session', async ({
    page,
  }) => {
    await page.goto(BASE);
    await waitForTesseraContent(page);

    await clickExitCourse(page);
    await expect(page.locator('.tessera-session-ended')).toContainText(
      'Session ended',
    );
    await exitCourse(page);

    const log = await scormLog(page);
    expect(log).toContainEqual(['LMSSetValue', 'cmi.core.exit', 'suspend']);
    expect(log.filter((entry) => entry[0] === 'LMSFinish')).toHaveLength(1);
  });

  test('a page restored from the back/forward cache ends the session and stops writing', async ({
    page,
  }) => {
    await page.goto(BASE);
    await expectRestoreToEndSession(page);

    await expectNoScormCallsAfter(page, 'LMSFinish');
  });

  test.describe('LMS mastery_score', () => {
    test.use({ lmsData: { 'cmi.student_data.mastery_score': '60' } });

    test('a 66.67 passes against mastery_score 60 despite passingScore 70', async ({
      page,
    }) => {
      await page.goto(BASE);
      await waitForTesseraContent(page);
      await openQuiz(page, 'Graded Assessment');

      await answerGradedQuiz(page, { q1Correct: false });
      await finishFreeCourse(page);

      await expect
        .poll(() => scormData(page))
        .toMatchObject({
          'cmi.core.lesson_status': 'passed',
          'cmi.core.score.raw': '66.67',
        });
    });
  });

  test.describe('LMS mastery_score above the score', () => {
    test.use({
      lmsData: {
        'cmi.core.credit': 'credit',
        'cmi.student_data.mastery_score': '67',
      },
    });

    test('the LMS rescores a held 66.67 failed against mastery_score 67 on exit', async ({
      page,
    }) => {
      await page.goto(BASE);
      await waitForTesseraContent(page);
      await openQuiz(page, 'Graded Assessment');

      await answerGradedQuiz(page, { q1Correct: false });

      await expect
        .poll(() => scormData(page))
        .toMatchObject({
          'cmi.core.lesson_status': 'incomplete',
          'cmi.core.score.raw': '66.67',
        });

      await exitCourse(page);

      expect(await scormData(page)).toMatchObject({
        'cmi.core.lesson_status': 'failed',
        'cmi.core.score.raw': '66.67',
      });
    });
  });
});

// ---------------------------------------------------------------------------
// SCORM 2004
// ---------------------------------------------------------------------------

test.describe.serial('LMS round-trip — SCORM 2004', () => {
  const PORT = 5193;
  const BASE = `http://localhost:${PORT}`;
  let preview: ChildProcess;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    preview = startPreview('free', 'scorm2004', PORT);
    const page = await browser.newPage();
    try {
      await waitForServer(page, BASE);
    } finally {
      await page.close();
    }
  });

  test.afterAll(async () => {
    preview?.kill('SIGTERM');
  });

  test.beforeEach(async ({ page, lmsData }) => {
    await installScorm2004Mock(page, lmsData);
  });

  test.afterEach(async ({ page }) => {
    const errors = await page.evaluate(
      () => (window as { __scormErrors?: unknown[] }).__scormErrors ?? [],
    );
    expect(errors).toEqual([]);
  });

  test('Initialize + GetValue(cmi.suspend_data) fires on boot', async ({
    page,
  }) => {
    await page.goto(BASE);
    await waitForTesseraContent(page);

    const log = await scormLog(page);
    const verbs = log.map((entry) => entry[0]);
    expect(verbs).toContain('Initialize');

    const gets = log
      .filter((entry) => entry[0] === 'GetValue')
      .map((entry) => entry[1]);
    expect(gets).toContain('cmi.suspend_data');
  });

  test('commits suspend at launch and normal on completion, before the session ends', async ({
    page,
  }) => {
    await page.goto(BASE);
    await waitForTesseraContent(page);
    await expectCommitted(page, ['SetValue', 'cmi.exit', 'suspend'], 'Commit');

    await openQuiz(page, 'Graded Assessment');
    await answerGradedQuiz(page);
    await finishFreeCourse(page);
    await expectCommitted(page, ['SetValue', 'cmi.exit', 'normal'], 'Commit');
  });

  test('commits the bookmark when the page changes', async ({ page }) => {
    await page.clock.install();
    await page.goto(BASE);
    await waitForTesseraContent(page);

    await navigateToPage(page, 'Objectives');
    // Past the ten seconds the launch commit holds the next one back.
    await page.clock.fastForward(10_000);

    await expectCommitted(page, ['SetValue', 'cmi.location', '1'], 'Commit');
  });

  test('Re-launch via reload restores bookmark from suspend_data', async ({
    page,
  }) => {
    await page.goto(BASE);
    await waitForTesseraContent(page);

    await navigateToPage(page, 'Accordion & Carousel');

    await expect
      .poll(() => scormLog(page))
      .toContainEqual(['SetValue', 'cmi.suspend_data', expect.any(String)]);

    await page.reload();
    await waitForTesseraContent(page);
    await expect(page.locator('.tessera-content h1')).toContainText(
      'Accordion & Carousel',
    );
  });

  test('Graded quiz writes the score and holds passed until the course completes', async ({
    page,
  }) => {
    await page.goto(BASE);
    await waitForTesseraContent(page);

    await openQuiz(page, 'Graded Assessment');

    await answerGradedQuiz(page);

    await expect
      .poll(() => scormData(page))
      .toMatchObject({
        'cmi.score.raw': '100',
        'cmi.score.scaled': '1',
        // This course completes on percentage, so the pass waits; the
        // completion-quiz variant in lms-variants.spec.ts completes on it.
        'cmi.success_status': 'unknown',
        'cmi.completion_status': 'incomplete',
      });

    // Per-question Interaction writes: 2004 emits the SCORM vocab verbatim.
    expect(await interactionField(page, 'type')).toEqual([
      'choice',
      'fill-in',
      'matching',
    ]);
    expect(await interactionField(page, 'description')).toEqual(
      QUIZ_TEXT.map((text) => `{lang=en}${text}`),
    );
    const pairs = '1.1[.]1.One[,]2.2[.]2.Two[,]3.3[.]3.Three';
    expect(await interactionField(page, 'learner_response')).toEqual([
      '2.4',
      'blue',
      pairs,
    ]);
    expect(await interactionField(page, 'correct_responses.0.pattern')).toEqual(
      ['2.4', 'blue', pairs],
    );

    expect(await interactionField(page, 'id')).toEqual([
      'two_plus_two',
      'sky_color',
      'number_words',
    ]);
  });

  test('Exit flushes session_time in ISO 8601 format and calls Terminate', async ({
    page,
  }) => {
    await page.goto(BASE);
    await waitForTesseraContent(page);

    await navigateToPage(page, 'Objectives');
    await page.waitForTimeout(1100);

    await exitCourse(page);

    const data = await scormData(page);
    expect(data['cmi.session_time']).toMatch(/^PT(\d+H)?(\d+M)?(\d+S)?$/);
    expect(data['cmi.session_time']).not.toBe('PT0S');

    const log = await scormLog(page);
    expect(log.some((entry) => entry[0] === 'Terminate')).toBe(true);
  });

  test('Exit course button requests suspendAll, then terminates once', async ({
    page,
  }) => {
    await page.goto(BASE);
    await waitForTesseraContent(page);

    await clickExitCourse(page);
    await expect(page.locator('.tessera-session-ended')).toContainText(
      'Session ended',
    );
    await exitCourse(page);

    const log = await scormLog(page);
    const request = log.findIndex(
      ([fn, key]) => fn === 'SetValue' && key === 'adl.nav.request',
    );
    expect(log[request]).toEqual(['SetValue', 'adl.nav.request', 'suspendAll']);
    expect(
      log.slice(request).filter(([fn]) => fn === 'Terminate'),
    ).toHaveLength(1);
  });

  test('a page restored from the back/forward cache ends the session and stops writing', async ({
    page,
  }) => {
    await page.goto(BASE);
    await expectRestoreToEndSession(page);

    await expectNoScormCallsAfter(page, 'Terminate');
  });

  test.describe('LMS scaled_passing_score', () => {
    test.use({ lmsData: { 'cmi.scaled_passing_score': '0.6' } });

    test('a 66.67 passes against scaled_passing_score 0.6 despite passingScore 70', async ({
      page,
    }) => {
      await page.goto(BASE);
      await waitForTesseraContent(page);
      await openQuiz(page, 'Graded Assessment');

      await answerGradedQuiz(page, { q1Correct: false });
      await finishFreeCourse(page);

      await expect
        .poll(() => scormData(page))
        .toMatchObject({
          'cmi.success_status': 'passed',
          'cmi.score.raw': '66.67',
          'cmi.score.scaled': '0.6667',
        });
    });
  });
});

// ---------------------------------------------------------------------------
// CMI5 — xAPI statements via mocked fetch + statement endpoint
// ---------------------------------------------------------------------------

test.describe.serial('LMS round-trip — CMI5', () => {
  const PORT = 5194;
  const BASE = `http://localhost:${PORT}`;
  let preview: ChildProcess;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    preview = startPreview('free', 'cmi5', PORT);
    const page = await browser.newPage();
    try {
      await waitForServer(page, BASE);
    } finally {
      await page.close();
    }
  });

  test.afterAll(async () => {
    preview?.kill('SIGTERM');
  });

  test('launch with CMI5 params sends Initialized statement', async ({
    page,
  }) => {
    const statements = await installCmi5Mock(page);
    let tokenRequests = 0;
    page.on('request', (req) => {
      if (req.url() === 'http://cmi5-mock.test/fetch') tokenRequests++;
    });

    await page.goto(cmi5LaunchURL(BASE));
    await waitForTesseraContent(page);

    // Give the adapter a moment to fire the Initialized statement
    await page.waitForTimeout(500);

    // Find an Initialized statement
    const initStmt = findStatement(statements, 'initialized');
    expect(initStmt).toBeTruthy();
    expect(initStmt.actor?.account?.name).toBe('learner-1');
    expect(initStmt.object?.id).toBe('http://tessera.test/activity/course-1');
    expect(initStmt.context?.registration).toBe('test-registration-123');
    expect(tokenRequests).toBe(1);
  });

  test('passing a graded quiz sends a Passed statement once the course completes', async ({
    page,
  }) => {
    const statements = await installCmi5Mock(page);

    await page.goto(cmi5LaunchURL(BASE));
    await waitForTesseraContent(page);

    await openQuiz(page, 'Graded Assessment');

    await answerGradedQuiz(page);

    await waitForStatement(statements, 'scored');
    expect(findStatement(statements, 'passed')).toBeUndefined();

    // Per-question xAPI `answered` statements: one per built-in, carrying the
    // SCORM interaction vocabulary on the activity definition.
    const answered = findStatements(statements, 'answered');
    expect(answered).toHaveLength(3);
    expect(answered.map((s) => s.object?.definition?.interactionType)).toEqual([
      'choice',
      'fill-in',
      'matching',
    ]);
    for (const s of answered) {
      expect(String(s.object?.id)).toMatch(
        /^http:\/\/tessera\.test\/activity\/course-1#/,
      );
      expect(s.result?.response).toBeTruthy();
      expect(s.context?.contextActivities?.parent).toEqual([
        { id: 'http://tessera.test/activity/course-1' },
      ]);
    }
    expect(answered.map((s) => s.object?.definition?.description?.en)).toEqual(
      QUIZ_TEXT,
    );
    expect(answered.map((s) => componentLists(s.object?.definition))).toEqual(
      QUIZ_COMPONENTS,
    );

    await finishFreeCourse(page);

    await expect
      .poll(() => findStatement(statements, 'passed'), { timeout: 5000 })
      .toMatchObject({ result: { success: true, score: { scaled: 1 } } });
  });

  test('a launch whose token is already spent tells the learner to launch again', async ({
    page,
  }) => {
    await installCmi5Mock(page);
    await page.route('http://cmi5-mock.test/fetch', (route) =>
      route.fulfill({
        json: {
          'error-code': '1',
          'error-text': 'Single use token already fetched',
        },
      }),
    );
    await page.goto(cmi5LaunchURL(BASE));

    await expect(page.getByRole('alert')).toContainText(
      'open the course again from where you launched it',
    );
    await expect(page.getByRole('button')).toHaveCount(0);
    await expect(page.locator('details')).toContainText(
      'Single use token already fetched',
    );
  });

  test('Exit course sends Terminated, then returns to the LaunchData returnURL', async ({
    page,
  }) => {
    const RETURN_URL = 'http://cmi5-mock.test/return';
    const statements = await installCmi5Mock(page, {
      launchData: { returnURL: RETURN_URL },
    });
    let terminatedBeforeReturn = false;
    await page.route(RETURN_URL, async (route) => {
      terminatedBeforeReturn = !!findStatement(statements, 'terminated');
      await route.fulfill({ contentType: 'text/html', body: '<h1>LMS</h1>' });
    });

    await page.goto(cmi5LaunchURL(BASE));
    await waitForTesseraContent(page);

    await clickExitCourse(page);
    await page.waitForURL(RETURN_URL);

    expect(terminatedBeforeReturn).toBe(true);
  });

  test('a resumed session reports the time so far on Passed and Completed, and its own length on Terminated', async ({
    page,
  }) => {
    const documents = new Map<string, string>();
    await installCmi5Mock(page, { documents });
    await page.goto(cmi5LaunchURL(BASE));
    await waitForTesseraContent(page);
    await navigateToPage(page, 'Accordion & Carousel');
    await expect
      .poll(() => JSON.parse(documents.get('tessera-state') ?? '{}').b)
      .toBeGreaterThan(0);
    const saved = withAnHourSpent(documents.get('tessera-state')!);

    // On a second page, so the first one's exit save cannot replace `saved`.
    const resumed = await page.context().newPage();
    const statements = await installCmi5Mock(resumed, {
      documents: new Map([['tessera-state', saved]]),
    });
    await resumed.goto(cmi5LaunchURL(BASE));
    await waitForTesseraContent(resumed);

    await expectAnHourOnVerdictAndCompletion(resumed, statements);
    await exitCourse(resumed);
    const terminated = await waitForStatement(statements, 'terminated');
    expect(terminated.result.duration).not.toContain('H');
  });

  test('pagehide sends Terminated and the exit state when together they pass the keepalive quota', async ({
    page,
  }) => {
    const documents = new Map<string, string>();
    await installCmi5Mock(page, { documents });
    await page.goto(cmi5LaunchURL(BASE));
    await waitForTesseraContent(page);
    await navigateToPage(page, 'Accordion & Carousel');
    await expect
      .poll(() => JSON.parse(documents.get('tessera-state') ?? '{}').b)
      .toBeGreaterThan(0);
    const saved = withNearKeepaliveQuota(documents.get('tessera-state')!);

    // On a second page, so the first one's exit save cannot replace `saved`.
    const resumed = await page.context().newPage();
    const resumedDocuments = new Map([['tessera-state', saved]]);
    const statements = await installCmi5Mock(resumed, {
      documents: resumedDocuments,
    });
    const warnings = keepaliveWarnings(resumed);
    await resumed.goto(cmi5LaunchURL(BASE));
    await waitForTesseraContent(resumed);

    await exitWithTimersPaused(resumed);
    await waitForStatement(statements, 'terminated');
    await expect
      .poll(() => resumedDocuments.get('tessera-state-exit')?.length ?? 0)
      .toBeGreaterThan(KEEPALIVE_QUOTA - 2048);
    expect(warnings).toEqual([expect.stringContaining('xAPI PUT')]);
  });

  test('Exit course after a failed save stores a large exit state, then sends Terminated with keepalive before returning', async ({
    page,
  }) => {
    const documents = new Map<string, string>();
    await installCmi5Mock(page, { documents });
    await page.goto(cmi5LaunchURL(BASE));
    await waitForTesseraContent(page);
    await navigateToPage(page, 'Accordion & Carousel');
    await expect
      .poll(() => JSON.parse(documents.get('tessera-state') ?? '{}').b)
      .toBeGreaterThan(0);
    const saved = withNearKeepaliveQuota(documents.get('tessera-state')!);

    const RETURN_URL = 'http://cmi5-mock.test/return';
    const resumed = await page.context().newPage();
    const resumedDocuments = new Map([['tessera-state', saved]]);
    const statements = await installCmi5Mock(resumed, {
      documents: resumedDocuments,
      launchData: { returnURL: RETURN_URL },
    });
    await resumed.route(
      (url) => url.searchParams.get('stateId') === 'tessera-state',
      (route) =>
        route.request().method() === 'PUT'
          ? route.fulfill({ status: 500 })
          : route.fallback(),
    );
    let exitStateBeforeTerminated = false;
    let terminatedBeforeReturn = false;
    resumed.on('request', (req) => {
      if (
        req.url().includes('/statements') &&
        req.postData()?.includes('/terminated')
      ) {
        exitStateBeforeTerminated = resumedDocuments.has('tessera-state-exit');
      }
    });
    await resumed.route(RETURN_URL, async (route) => {
      terminatedBeforeReturn = !!findStatement(statements, 'terminated');
      await route.fulfill({ contentType: 'text/html', body: '<h1>LMS</h1>' });
    });
    const warnings = keepaliveWarnings(resumed);
    await resumed.goto(cmi5LaunchURL(BASE));
    await waitForTesseraContent(resumed);

    await clickExitCourse(resumed);
    await resumed.waitForURL(RETURN_URL);

    expect(resumedDocuments.get('tessera-state-exit')?.length).toBeGreaterThan(
      KEEPALIVE_QUOTA - 2048,
    );
    expect(exitStateBeforeTerminated).toBe(true);
    expect(terminatedBeforeReturn).toBe(true);
    expect(warnings).toEqual([expect.stringContaining('xAPI PUT')]);
  });

  test('a page restored from the back/forward cache ends the session and stops sending', async ({
    page,
  }) => {
    const statements = await installCmi5Mock(page);

    await page.goto(cmi5LaunchURL(BASE));
    await expectRestoreToEndSession(page);

    await expectNoStatementsAfterTerminated(page, statements);
  });

  test('pagehide while the resume GET is pending aborts it, sends Terminated with the session time, and writes no state', async ({
    page,
  }) => {
    const statements = await installCmi5Mock(page);
    const statePuts: string[] = [];
    const isResumeGet = (req: Request) =>
      req.url().includes('/xapi/activities/state') &&
      !req.url().includes('stateId=LMS.LaunchData') &&
      req.method() === 'GET';
    await page.route(
      'http://cmi5-mock.test/xapi/activities/state**',
      async (route) => {
        const req = route.request();
        if (isResumeGet(req)) return;
        if (req.method() === 'PUT') statePuts.push(req.postData() ?? '');
        await route.fallback();
      },
    );

    await expectPagehideAbortsResumeGet(
      page,
      cmi5LaunchURL(BASE),
      isResumeGet,
      { statements, statePuts },
    );
    expect(findStatement(statements, 'terminated').result.duration).toMatch(
      /^PT[1-9]\d*S$/,
    );
  });
});

// ---------------------------------------------------------------------------
// Plain xAPI ("Tin Can") — launch params straight off the URL, no fetch token
// ---------------------------------------------------------------------------

test.describe.serial('LMS round-trip — xAPI', () => {
  const PORT = 5195;
  const BASE = `http://localhost:${PORT}`;
  let preview: ChildProcess;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    preview = startPreview('free', 'xapi', PORT);
    const page = await browser.newPage();
    try {
      await waitForServer(page, BASE);
    } finally {
      await page.close();
    }
  });

  test.afterAll(async () => {
    preview?.kill('SIGTERM');
  });

  /**
   * Route the mock LRS. `statements` and `headers` collect what the statements
   * endpoint receives and `statePuts` the state writes; `stateGet` scripts the
   * resume read (404 by default, null leaves it unanswered).
   */
  async function routeLRS(
    page: Page,
    {
      statements = [],
      headers = [],
      stateGet = { status: 404, body: '{}' },
      statePuts = [],
    }: {
      statements?: any[];
      headers?: Array<Record<string, string>>;
      stateGet?: { status: number; body: string } | null;
      statePuts?: string[];
    },
  ): Promise<void> {
    await page.route('http://xapi-mock.test/**', async (route) => {
      const req = route.request();
      const url = req.url();
      if (url.includes('/xapi/statements')) {
        headers.push(req.headers());
        if (req.method() === 'POST' || req.method() === 'PUT') {
          try {
            statements.push(...[JSON.parse(req.postData() ?? '{}')].flat());
          } catch {}
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(['stmt-id']),
        });
        return;
      }
      if (url.includes('/xapi/activities/state')) {
        if (req.method() === 'PUT') {
          statePuts.push(req.postData() ?? '');
          await route.fulfill({ status: 204, body: '' });
          return;
        }
        if (!stateGet) return;
        await route.fulfill({
          status: stateGet.status,
          contentType: 'application/json',
          body: stateGet.body,
        });
        return;
      }
      await route.fulfill({ status: 200, body: '{}' });
    });
  }

  test('resumes the bookmarked page from a populated State API', async ({
    page,
  }) => {
    // The blob is produced by a real save so it carries the fixture's own
    // structure fingerprint, which the resume gate now requires.
    const stateGet = { status: 404, body: '{}' };
    const statePuts: string[] = [];
    await routeLRS(page, { stateGet, statePuts });

    await page.goto(xapiLaunchURL(BASE));
    await waitForTesseraContent(page);
    await navigateToPage(page, 'Accordion & Carousel');
    await expect
      .poll(() => JSON.parse(statePuts.at(-1) ?? '{}').b)
      .toBeGreaterThan(0);

    const saved = statePuts.at(-1)!;
    expect(JSON.parse(saved).f).toBeTruthy();
    stateGet.status = 200;
    stateGet.body = saved;

    await page.goto(xapiLaunchURL(BASE));
    await waitForTesseraContent(page);

    await expect(page.locator('.tessera-content h1')).toContainText(
      'Accordion & Carousel',
    );
  });

  test('pagehide sends Terminated when it and the exit state together pass the keepalive quota', async ({
    page,
  }) => {
    const statePuts: string[] = [];
    await routeLRS(page, { statePuts });
    await page.goto(xapiLaunchURL(BASE));
    await waitForTesseraContent(page);
    await navigateToPage(page, 'Accordion & Carousel');
    await expect
      .poll(() => JSON.parse(statePuts.at(-1) ?? '{}').b)
      .toBeGreaterThan(0);
    const saved = withNearKeepaliveQuota(statePuts.at(-1)!);

    // On a second page, so the first one's Terminated cannot pass for this one's.
    const resumed = await page.context().newPage();
    const statements: any[] = [];
    await routeLRS(resumed, {
      stateGet: { status: 200, body: saved },
      statements,
    });
    const warnings = keepaliveWarnings(resumed);
    await resumed.goto(xapiLaunchURL(BASE));
    await waitForTesseraContent(resumed);
    const exitPut = resumed.waitForRequest(
      (req) =>
        req.method() === 'PUT' &&
        new URL(req.url()).searchParams.get('stateId') === 'tessera-state-exit',
    );

    await exitWithTimersPaused(resumed);
    await waitForStatement(statements, 'terminated');
    expect((await exitPut).postData()?.length ?? 0).toBeGreaterThan(
      KEEPALIVE_QUOTA - 2048,
    );
    expect(warnings).toEqual([expect.stringContaining('xAPI PUT')]);
  });

  test('a resumed session reports the time so far on every statement, Terminated included', async ({
    page,
  }) => {
    const statePuts: string[] = [];
    await routeLRS(page, { statePuts });
    await page.goto(xapiLaunchURL(BASE));
    await waitForTesseraContent(page);
    await navigateToPage(page, 'Accordion & Carousel');
    await expect
      .poll(() => JSON.parse(statePuts.at(-1) ?? '{}').b)
      .toBeGreaterThan(0);
    const saved = withAnHourSpent(statePuts.at(-1)!);

    // On a second page, so the first one's Terminated stays out of `statements`.
    const resumed = await page.context().newPage();
    const statements: any[] = [];
    await routeLRS(resumed, {
      statements,
      stateGet: { status: 200, body: saved },
    });
    await resumed.goto(xapiLaunchURL(BASE));
    await waitForTesseraContent(resumed);

    await expectAnHourOnVerdictAndCompletion(resumed, statements);
    await exitCourse(resumed);
    const terminated = await waitForStatement(statements, 'terminated');
    expect(terminated.result.duration).toMatch(/^PT1H/);
  });

  test('a failed resume GET still launches the course and never overwrites state', async ({
    page,
  }) => {
    const statePuts: string[] = [];
    await routeLRS(page, { stateGet: { status: 500, body: '{}' }, statePuts });

    await page.goto(xapiLaunchURL(BASE));
    await waitForTesseraContent(page);
    await expect(page.locator('.tessera-content h1')).toContainText('Welcome');

    // Navigating is what normally triggers a save.
    await navigateToPage(page, 'Objectives');
    await page.waitForTimeout(500);
    expect(statePuts).toHaveLength(0);
  });

  test('pagehide while the resume GET is pending aborts it, sends Terminated without a total, and writes no state', async ({
    page,
  }) => {
    const statements: any[] = [];
    const statePuts: string[] = [];
    await routeLRS(page, { stateGet: null, statePuts, statements });
    const isStateGet = (req: Request) =>
      req.url().includes('/xapi/activities/state') && req.method() === 'GET';

    await expectPagehideAbortsResumeGet(page, xapiLaunchURL(BASE), isStateGet, {
      statements,
      statePuts,
    });
    expect(findStatement(statements, 'terminated').result).toBeUndefined();
  });

  test('launch sends Initialized with the 1.0.3 version header and verbatim Basic auth', async ({
    page,
  }) => {
    const statements: any[] = [];
    const headers: Array<Record<string, string>> = [];
    await routeLRS(page, { statements, headers });

    await page.goto(xapiLaunchURL(BASE));
    await waitForTesseraContent(page);
    await page.waitForTimeout(500);

    const initStmt = findStatement(statements, 'initialized');
    expect(initStmt).toBeTruthy();
    expect(initStmt.actor?.account?.name).toBe('learner-1');
    expect(initStmt.object).toEqual({
      id: 'http://tessera.test/activity/course-1',
      objectType: 'Activity',
      definition: {
        type: 'http://adlnet.gov/expapi/activities/course',
        name: { en: 'E2E Test Course' },
        description: {
          en: 'A comprehensive course for end-to-end testing',
        },
      },
    });
    expect(initStmt.context?.registration).toBe('test-registration-xapi');

    // Every statement request declares xAPI 1.0.3 and the Basic credential
    // (the launch `auth` header value, with its scheme normalized).
    expect(headers.length).toBeGreaterThan(0);
    expect(
      headers.every((h) => h['x-experience-api-version'] === '1.0.3'),
    ).toBe(true);
    expect(
      headers.every((h) => h['authorization'] === 'Basic dGVzdDp0ZXN0'),
    ).toBe(true);
  });

  test('passing a graded quiz sends Passed + Answered once the course completes, and pagehide sends Terminated', async ({
    page,
  }) => {
    const statements: any[] = [];
    const headers: Array<Record<string, string>> = [];
    await routeLRS(page, { statements, headers });

    await page.goto(xapiLaunchURL(BASE));
    await waitForTesseraContent(page);

    await openQuiz(page, 'Graded Assessment');

    await page
      .locator('.tessera-quiz-question-wrapper.active .tessera-mc-option')
      .nth(1)
      .click();

    const answeredSoFar = () => findStatements(statements, 'answered');
    await page.waitForTimeout(300);
    expect(answeredSoFar()).toEqual([]);

    const primary = page.locator('.tessera-quiz-nav .tessera-btn-primary');
    await primary.click();
    await expect.poll(() => answeredSoFar().length, { timeout: 5000 }).toBe(1);
    await expect(primary).toHaveText('Next Question');
    await primary.click();

    await answerGradedQuizAfterQ1(page);
    const submit = page.locator('.tessera-quiz-btn-submit');

    // Every answer was revealed, so every answer is already reported.
    await expect.poll(() => answeredSoFar().length, { timeout: 5000 }).toBe(3);

    await submit.click();
    await page.waitForSelector('.tessera-quiz-results', { timeout: 5000 });

    await waitForStatement(statements, 'scored');
    expect(findStatement(statements, 'passed')).toBeUndefined();

    const answered = answeredSoFar();
    expect(answered).toHaveLength(3);
    expect(answered.map((s) => s.object?.definition?.interactionType)).toEqual([
      'choice',
      'fill-in',
      'matching',
    ]);
    expect(answered.map((s) => s.object?.definition?.description?.en)).toEqual(
      QUIZ_TEXT,
    );
    expect(answered.map((s) => componentLists(s.object?.definition))).toEqual(
      QUIZ_COMPONENTS,
    );

    await finishFreeCourse(page);

    // Plain xAPI carries the launch registration but none of cmi5's Defined-
    // Statement context (no cmi5/moveOn Category Activity).
    await expect
      .poll(() => findStatement(statements, 'passed'), { timeout: 5000 })
      .toMatchObject({
        result: { success: true, score: { scaled: 1 } },
        context: { registration: 'test-registration-xapi' },
      });
    expect(
      findStatement(statements, 'passed').context?.contextActivities?.category,
    ).toBeUndefined();

    await exitCourse(page);
    await waitForStatement(statements, 'terminated');
  });

  test('a page restored from the back/forward cache ends the session and stops sending', async ({
    page,
  }) => {
    const statements: any[] = [];
    await routeLRS(page, { statements });

    await page.goto(xapiLaunchURL(BASE));
    await expectRestoreToEndSession(page);

    await expectNoStatementsAfterTerminated(page, statements);
  });
});
