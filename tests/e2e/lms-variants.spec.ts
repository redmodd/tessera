import { expect, type Page } from '@playwright/test';
import { type ChildProcess } from 'node:child_process';
import {
  cmi5LaunchURL,
  installCmi5Mock,
  installScorm12Mock,
  installScorm2004Mock,
  installXapiMock,
  test,
  xapiLaunchURL,
} from './lms-mocks.js';
import {
  answerGradedQuiz,
  answerMatching,
  clickExitCourse,
  findStatements,
  interactionField,
  interactionWrites,
  navigateToPage,
  openQuiz,
  reportedQuestionCount,
  retryGradedQuizWithQ1Wrong,
  scormData,
  startPreview,
  waitForServer,
  waitForTesseraContent,
} from './helpers.js';
import type { Standard } from './global-setup.js';

/**
 * SCORM 1.2 roundtrips that `free` cannot host.
 *
 * The timing tests need graded review/never quizzes, and cmi.core.score.raw is
 * the *course* score — adding graded quizzes to `free` would move it for every
 * assertion in lms-roundtrip.spec.ts — so they run against the quiz-timing
 * fixture.
 */

async function launchQuiz(page: Page, base: string, title: string) {
  await page.goto(base);
  await waitForTesseraContent(page);
  await openQuiz(page, title);
}

test.describe.serial('quiz reporting timing — review and never', () => {
  const PORT = 5310;
  const BASE = `http://localhost:${PORT}`;
  let preview: ChildProcess;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    preview = startPreview('quiz-timing', 'scorm12', PORT);
    const page = await browser.newPage();
    try {
      await waitForServer(page, BASE);
    } finally {
      await page.close();
    }
  });

  test.afterAll(() => preview?.kill('SIGTERM'));
  test.beforeEach(async ({ page }) => installScorm12Mock(page));

  test('Review mode reports nothing until Submit, then every question at once', async ({
    page,
  }) => {
    await launchQuiz(page, BASE, 'Review Timing Quiz');

    const primary = page.locator('.tessera-quiz-nav .tessera-btn-primary');

    // Q1 — MultipleChoice, "Mercury" is index 1.
    await page
      .locator('.tessera-quiz-question-wrapper.active .tessera-mc-option')
      .nth(1)
      .click();
    await expect(primary).toHaveText(/Next/);
    await page.waitForTimeout(300);
    expect(await interactionWrites(page)).toEqual([]);
    await primary.click();

    // Q2 — FillInTheBlank. Blurring the input commits nothing, so the log
    // must still be empty after it.
    const input = page.locator(
      '.tessera-quiz-question-wrapper.active input[type="text"]',
    );
    await input.fill('H2O');
    await input.blur();
    await page.waitForTimeout(300);
    expect(await interactionWrites(page)).toEqual([]);
    await primary.click();

    // Q3 — Matching. Completing the last answer must not flip the button into
    // a reveal, and must not report anything on its own.
    await answerMatching(page, { '1': 'One', '2': 'Two', '3': 'Three' });

    const submit = page.locator('.tessera-quiz-btn-submit');
    await submit.waitFor({ state: 'visible', timeout: 5000 });
    await page.waitForTimeout(300);
    expect(await interactionWrites(page)).toEqual([]);

    await submit.click();
    await page.waitForSelector('.tessera-quiz-results', { timeout: 5000 });

    // One index per question, all of them written by the single Submit.
    await expect
      .poll(() => reportedQuestionCount(page), { timeout: 5000 })
      .toBe(3);
  });

  test('Never mode has no reveal path and reports only on Submit', async ({
    page,
  }) => {
    await launchQuiz(page, BASE, 'Never Timing Quiz');

    const primary = page.locator('.tessera-quiz-nav .tessera-btn-primary');

    // Q1 — "7 continents" is index 2. Never mode offers no reveal, so the
    // button stays Next rather than becoming a mid-quiz Submit.
    await page
      .locator('.tessera-quiz-question-wrapper.active .tessera-mc-option')
      .nth(2)
      .click();
    await expect(primary).toHaveText(/Next/);
    await primary.click();

    await page
      .locator('.tessera-quiz-question-wrapper.active input[type="text"]')
      .fill('Tokyo');

    const submit = page.locator('.tessera-quiz-btn-submit');
    await submit.waitFor({ state: 'visible', timeout: 5000 });
    await page.waitForTimeout(300);
    expect(await interactionWrites(page)).toEqual([]);

    await submit.click();
    await page.waitForSelector('.tessera-quiz-results', { timeout: 5000 });

    await expect
      .poll(() => reportedQuestionCount(page), { timeout: 5000 })
      .toBe(2);
  });

  test('questions whose ids collide at runtime both render and report separately', async ({
    page,
  }) => {
    await launchQuiz(page, BASE, 'Id Collision Quiz');

    // The shell keys its {#each} on the question id, and Svelte throws on a
    // duplicate key in production, so a collision that survives registration
    // white-screens the page instead of rendering it.
    await expect(page.locator('.tessera-quiz-question-wrapper')).toHaveCount(2);

    const primary = page.locator('.tessera-quiz-nav .tessera-btn-primary');

    await page
      .locator('.tessera-quiz-question-wrapper.active .tessera-mc-option')
      .nth(1)
      .click();
    await primary.click();
    await primary.click();
    await page
      .locator('.tessera-quiz-question-wrapper.active .tessera-mc-option')
      .nth(0)
      .click();
    await primary.click();

    const submit = page.locator('.tessera-quiz-btn-submit');
    await submit.waitFor({ state: 'visible', timeout: 5000 });
    await submit.click();
    await page.waitForSelector('.tessera-quiz-results', { timeout: 5000 });

    // Second registration is renamed, so the two answers land in their own
    // interaction records rather than overwriting each other.
    await expect
      .poll(() => interactionField(page, 'id'), { timeout: 5000 })
      .toEqual(['dupid', 'dupid_2']);
  });
});

interface BankLaunch {
  /** Each question the LMS has received an answer for, in order, and whether it was correct. */
  reports(): Promise<{ id: string; correct: boolean }[]>;
  /** The Bank Quiz page's entry in the saved state the LMS holds. */
  saved(): Promise<any>;
}

interface BankMode {
  standard: Standard;
  port: number;
  launch(page: Page, base: string): Promise<BankLaunch>;
}

const BANK_PAGE = '3';

function scormBankLaunch(page: Page): BankLaunch {
  return {
    async reports() {
      const data = await scormData(page);
      return Object.keys(data)
        .filter((k) => /^cmi\.interactions\.\d+\.id$/.test(k))
        .map((k) => ({
          id: data[k],
          correct: data[k.replace(/id$/, 'result')] === 'correct',
        }));
    },
    async saved() {
      const raw = (await scormData(page))['cmi.suspend_data'];
      return raw ? JSON.parse(raw).g?.[BANK_PAGE] : undefined;
    },
  };
}

function lrsBankLaunch(
  statements: any[],
  documents: Map<string, string>,
): BankLaunch {
  return {
    reports: async () =>
      findStatements(statements, 'answered').map((s) => ({
        id: s.object.id.split('#').pop(),
        correct: s.result?.success === true,
      })),
    saved: async () =>
      JSON.parse(documents.get('tessera-state') ?? 'null')?.g?.[BANK_PAGE],
  };
}

const BANK_MODES: BankMode[] = [
  {
    standard: 'scorm12',
    port: 5317,
    async launch(page, base) {
      await installScorm12Mock(page);
      await page.goto(base);
      return scormBankLaunch(page);
    },
  },
  {
    standard: 'scorm2004',
    port: 5320,
    async launch(page, base) {
      await installScorm2004Mock(page);
      await page.goto(base);
      return scormBankLaunch(page);
    },
  },
  {
    standard: 'cmi5',
    port: 5318,
    async launch(page, base) {
      const documents = new Map<string, string>();
      const statements = await installCmi5Mock(page, { documents });
      await page.goto(cmi5LaunchURL(base));
      return lrsBankLaunch(statements, documents);
    },
  },
  {
    standard: 'xapi',
    port: 5319,
    async launch(page, base) {
      const documents = new Map<string, string>();
      const statements = await installXapiMock(page, { documents });
      await page.goto(xapiLaunchURL(base));
      return lrsBankLaunch(statements, documents);
    },
  },
];

for (const mode of BANK_MODES) {
  test.describe.serial(`bank quiz: ${mode.standard}`, () => {
    const BASE = `http://localhost:${mode.port}`;
    let preview: ChildProcess;

    test.beforeAll(async ({ browser }) => {
      test.setTimeout(120_000);
      preview = startPreview('quiz-timing', mode.standard, mode.port);
      const page = await browser.newPage();
      try {
        await waitForServer(page, BASE);
      } finally {
        await page.close();
      }
    });

    test.afterAll(() => preview?.kill('SIGTERM'));

    test('keeps its draw across a reload, reports only the drawn questions with their own results, and resumes them, in order, for review', async ({
      page,
    }) => {
      const lms = await mode.launch(page, BASE);
      await waitForTesseraContent(page);
      await openQuiz(page, 'Bank Quiz');
      const heading = page.locator('.tessera-content h1');
      const active = page.locator('.tessera-quiz-question-wrapper.active');
      const primary = page.locator('.tessera-quiz-nav .tessera-btn-primary');
      const idOf = (text: string) => `bank_${text.match(/\d/)?.[0] ?? 'intro'}`;
      const drawn = () =>
        page
          .locator('.tessera-quiz-question-wrapper .tessera-question-text')
          .allTextContents()
          .then((texts) => texts.map((text) => idOf(text.trim())));

      await expect(heading).toHaveText('Bank Quiz');
      await expect(page.locator('.tessera-quiz-progress-text')).toContainText(
        'of 3',
      );
      const before = await drawn();
      expect(before).toHaveLength(3);
      expect(before).toContain('bank_intro');
      await expect
        .poll(async () => (await lms.saved())?.d, { timeout: 5000 })
        .toEqual(before);

      await page.reload();
      await expect(heading).toHaveText('Bank Quiz');
      await expect.poll(drawn, { timeout: 5000 }).toEqual(before);

      // The second question asked is answered wrong.
      const asked: string[] = [];
      for (let i = 0; i < 3; i++) {
        asked.push(
          idOf(
            (await active.locator('.tessera-question-text').innerText()).trim(),
          ),
        );
        await active
          .locator('.tessera-mc-option')
          .nth(i === 1 ? 1 : 0)
          .click();
        await primary.click();
      }
      await expect(page.locator('.tessera-quiz-results')).toBeVisible({
        timeout: 5000,
      });
      expect(asked).toEqual(before);

      await expect
        .poll(() => lms.reports(), { timeout: 5000 })
        .toEqual(asked.map((id, i) => ({ id, correct: i !== 1 })));
      await expect
        .poll(async () => Object.keys((await lms.saved())?.r ?? {}), {
          timeout: 5000,
        })
        .toEqual(asked);
      expect((await lms.saved()).d).toBeUndefined();

      await page.reload();
      await expect(heading).toHaveText('Bank Quiz');
      await page.getByRole('button', { name: 'Review Answers' }).click();
      const reviewed: { id: string; correct: boolean }[] = [];
      for (let i = 0; i < 3; i++) {
        reviewed.push({
          id: idOf(
            (await active.locator('.tessera-question-text').innerText()).trim(),
          ),
          correct: await active
            .locator('.tessera-question-result')
            .evaluate((el) => el.classList.contains('correct')),
        });
        await primary.click();
      }
      expect(reviewed).toEqual(
        asked.map((id, i) => ({ id, correct: i !== 1 })),
      );
    });
  });
}

/**
 * `free` with completion.mode 'quiz'. SCORM 1.2 folds completion and success
 * into lesson_status, so 2004 is the standard that can show the quiz alone
 * completing the course.
 */
test.describe.serial('completion.mode quiz', () => {
  const PORT = 5311;
  const BASE = `http://localhost:${PORT}`;
  let preview: ChildProcess;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    preview = startPreview('completion-quiz', 'scorm2004', PORT);
    const page = await browser.newPage();
    try {
      await waitForServer(page, BASE);
    } finally {
      await page.close();
    }
  });

  test.afterAll(() => preview?.kill('SIGTERM'));
  test.beforeEach(async ({ page, lmsData }) =>
    installScorm2004Mock(page, lmsData),
  );

  test('passing the graded quiz completes the course with pages left unvisited', async ({
    page,
  }) => {
    await page.goto(BASE);
    await waitForTesseraContent(page);

    const totalPages = await page.locator('.tessera-nav-page').count();

    await openQuiz(page, 'Graded Assessment');

    await answerGradedQuiz(page);

    await expect
      .poll(() => scormData(page))
      .toMatchObject({
        'cmi.completion_status': 'completed',
        'cmi.success_status': 'passed',
      });

    const data = await scormData(page);
    const visited = JSON.parse(data['cmi.suspend_data']).v as number[];
    expect(visited.length).toBeLessThan(totalPages);
  });

  test('failing the graded quiz out of attempts ends the attempt on exit', async ({
    page,
  }) => {
    await page.goto(BASE);
    await waitForTesseraContent(page);
    await openQuiz(page, 'Graded Assessment');

    await answerGradedQuiz(page, { q1Correct: false });
    await retryGradedQuizWithQ1Wrong(page);
    await retryGradedQuizWithQ1Wrong(page);
    await expect(
      page.locator('.tessera-quiz-attempts-exhausted'),
    ).toBeVisible();

    await clickExitCourse(page);
    await expect(page.locator('.tessera-session-ended')).toContainText(
      'Session ended',
    );

    expect(await scormData(page)).toMatchObject({
      'cmi.success_status': 'failed',
      'cmi.completion_status': 'incomplete',
      'cmi.exit': 'normal',
    });
  });

  test.describe('scaled_passing_score from the exported manifest', () => {
    test.use({
      lmsData: async ({ request }, use) => {
        const xml = await (await request.get(`${BASE}/imsmanifest.xml`)).text();
        const [, measure] = xml.match(
          /<imsss:minNormalizedMeasure>(.*?)<\/imsss:minNormalizedMeasure>/,
        )!;
        await use({ 'cmi.scaled_passing_score': measure });
      },
    });

    test('the LMS judges a 66.67 failed against the declared pass mark, as the course does', async ({
      page,
    }) => {
      await page.goto(BASE);
      await waitForTesseraContent(page);
      await openQuiz(page, 'Graded Assessment');

      await answerGradedQuiz(page, { q1Correct: false });

      await expect
        .poll(() => scormData(page))
        .toMatchObject({
          'cmi.success_status': 'failed',
          'cmi.score.scaled': '0.6667',
        });
      expect(
        await page.evaluate(() =>
          (window as any).API_1484_11.GetValue('cmi.success_status'),
        ),
      ).toBe('failed');
    });
  });
});

test.describe.serial('weighted standalone questions', () => {
  const PORT = 5312;
  const BASE = `http://localhost:${PORT}`;
  let preview: ChildProcess;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    preview = startPreview('standalone-weight', 'scorm12', PORT);
    const page = await browser.newPage();
    try {
      await waitForServer(page, BASE);
    } finally {
      await page.close();
    }
  });

  test.afterAll(() => preview?.kill('SIGTERM'));
  test.beforeEach(async ({ page }) => installScorm12Mock(page));

  test('weight pulls the page score and a survey is left out: 75, not 50 or 60', async ({
    page,
  }) => {
    await page.goto(BASE);
    await waitForTesseraContent(page);

    await page
      .locator('[data-question-id="q-heavy"] input[type="radio"]')
      .nth(1)
      .check();
    await page
      .locator('[data-question-id="q-light"] input[type="radio"]')
      .nth(0)
      .check();
    await page
      .locator('[data-question-id="q-survey"] input[type="radio"]')
      .nth(2)
      .check();

    await expect
      .poll(() => scormData(page))
      .toMatchObject({ 'cmi.core.score.raw': '75' });
  });
});

test.describe.serial('per-page weights in the course rollup', () => {
  const PORT = 5313;
  const BASE = `http://localhost:${PORT}`;
  let preview: ChildProcess;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    preview = startPreview('page-weight', 'scorm12', PORT);
    const page = await browser.newPage();
    try {
      await waitForServer(page, BASE);
    } finally {
      await page.close();
    }
  });

  test.afterAll(() => preview?.kill('SIGTERM'));
  test.beforeEach(async ({ page }) => installScorm12Mock(page));

  async function answerCheckQuiz(page: Page, optionIndex: number) {
    await page
      .locator('.tessera-quiz-question-wrapper.active .tessera-mc-option')
      .nth(optionIndex)
      .click();
    await page.locator('.tessera-quiz-btn-submit').click();
  }

  async function courseScore(page: Page) {
    return (await scormData(page))['cmi.core.score.raw'];
  }

  async function lessonStatus(page: Page) {
    return (await scormData(page))['cmi.core.lesson_status'];
  }

  async function answerFirstExamQuestion(page: Page, optionIndex: number) {
    await navigateToPage(page, 'Final Exam');
    await page
      .locator('[data-question-id="q-exam"] input[type="radio"]')
      .nth(optionIndex)
      .check();
  }

  async function answerRevealedExamQuestion(page: Page, optionIndex: number) {
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.locator('.tessera-mc-option').nth(optionIndex).click();
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
  }

  async function answerExam(page: Page, correct: boolean) {
    await answerFirstExamQuestion(page, correct ? 2 : 0);
    await answerRevealedExamQuestion(page, correct ? 1 : 0);
  }

  async function saved(page: Page) {
    return JSON.parse((await scormData(page))['cmi.suspend_data']);
  }

  async function answerPractice(page: Page, optionIndex: number) {
    await navigateToPage(page, 'Practice');
    await answerCheckQuiz(page, optionIndex);
  }

  test('weights the exam 75 to the quiz 25, and holds the pass and its score when a later optional page drags the average down', async ({
    page,
  }) => {
    await page.goto(BASE);
    await waitForTesseraContent(page);

    await answerCheckQuiz(page, 0);
    await answerExam(page, true);

    await expect.poll(() => courseScore(page), { timeout: 5000 }).toBe('75');
    expect(await lessonStatus(page)).toBe('passed');

    await answerPractice(page, 0);

    await expect
      .poll(async () => (await saved(page)).g?.['2']?.s, { timeout: 5000 })
      .toBe(0);
    expect((await saved(page)).p).toBe(75);
    expect(await courseScore(page)).toBe('75');
    expect(await lessonStatus(page)).toBe('passed');
  });

  test('the score reaches the LMS once every required page is scored', async ({
    page,
  }) => {
    await page.goto(BASE);
    await waitForTesseraContent(page);

    await answerCheckQuiz(page, 1);
    await page.waitForSelector('.tessera-quiz-results');
    expect(await courseScore(page)).toBeFalsy();

    await answerExam(page, false);

    await expect.poll(() => courseScore(page), { timeout: 5000 }).toBe('25');
    expect(await lessonStatus(page)).toBe('incomplete');
  });

  test('a graded question behind a reveal holds the exam open until answered', async ({
    page,
  }) => {
    await page.goto(BASE);
    await waitForTesseraContent(page);

    await answerCheckQuiz(page, 1);
    await answerFirstExamQuestion(page, 2);

    await expect
      .poll(async () => (await saved(page)).g?.['1']?.q?.['q-exam'], {
        timeout: 5000,
      })
      .toBeTruthy();
    expect(await courseScore(page)).toBeFalsy();
    expect(await lessonStatus(page)).not.toBe('passed');

    await answerRevealedExamQuestion(page, 1);

    await expect.poll(() => courseScore(page), { timeout: 5000 }).toBe('100');
    expect(await lessonStatus(page)).toBe('passed');
  });
});
