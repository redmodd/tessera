import { test, expect } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { variantDir } from './global-setup.js';
import {
  startPreview,
  waitForServer,
  waitForTesseraContent,
} from './helpers.js';

test.describe('Export — Serve Built Output', () => {
  test('built dist/ serves and course loads with navigation', async ({
    page,
  }) => {
    const port = 5190;
    const url = `http://localhost:${port}`;
    const preview = startPreview('free', 'web', port);
    try {
      await waitForServer(page, url);
      await page.goto(url);
      await waitForTesseraContent(page);

      // Course content loads
      const heading = page.locator('.tessera-content h1');
      await expect(heading).toContainText('Welcome');

      // Sidebar present
      await expect(page.locator('.tessera-sidebar')).toBeVisible();
      await expect(page.locator('.tessera-sidebar')).toContainText(
        'Conclusion: Café 中文 🎓',
      );

      // Navigation works
      const nextBtn = page.locator('.tessera-page-nav-btn', {
        hasText: 'Next',
      });
      await expect(nextBtn).toBeEnabled();
      await nextBtn.click();
      await expect(heading).toHaveText('Course Objectives');
    } finally {
      preview.kill('SIGTERM');
    }
  });
});

test.describe('Export — LMS packages', () => {
  test('SCORM 1.2 build writes imsmanifest.xml and a ZIP', () => {
    const scormDir = variantDir('free', 'scorm12');
    const xml = readFileSync(
      resolve(scormDir, 'dist', 'imsmanifest.xml'),
      'utf-8',
    );
    expect(xml).toContain('<schemaversion>1.2</schemaversion>');
    expect(xml).toContain('E2E Test Course');
    expect(readdirSync(resolve(scormDir, 'exports'))).toEqual([
      expect.stringMatching(/\.zip$/),
    ]);
  });

  test('SCORM 2004 build writes a 2004 imsmanifest.xml', () => {
    const xml = readFileSync(
      resolve(variantDir('free', 'scorm2004'), 'dist', 'imsmanifest.xml'),
      'utf-8',
    );
    expect(xml).toContain('<schemaversion>2004 4th Edition</schemaversion>');
    expect(xml).toContain('E2E Test Course');
  });

  test('cmi5 build writes cmi5.xml', () => {
    const xml = readFileSync(
      resolve(variantDir('free', 'cmi5'), 'dist', 'cmi5.xml'),
      'utf-8',
    );
    expect(xml).toContain('courseStructure');
    expect(xml).toContain('E2E Test Course');
  });

  test('xAPI build writes tincan.xml', () => {
    const xml = readFileSync(
      resolve(variantDir('free', 'xapi'), 'dist', 'tincan.xml'),
      'utf-8',
    );
    expect(xml).toContain('tincan.xsd');
    expect(xml).toContain('E2E Test Course');
  });

  for (const { standard, name, port } of [
    { standard: 'scorm12', name: 'SCORM 1.2', port: 5196 },
    { standard: 'scorm2004', name: 'SCORM 2004', port: 5197 },
    { standard: 'cmi5', name: 'cmi5', port: 5198 },
    { standard: 'xapi', name: 'xAPI 1.0.3', port: 5199 },
  ] as const) {
    test(`${name} build opened outside an LMS shows the launch error`, async ({
      page,
    }) => {
      const url = `http://localhost:${port}`;
      const preview = startPreview('free', standard, port);
      try {
        await waitForServer(page, url);
        await page.goto(url);
        await expect(page.getByRole('alert')).toContainText(
          'open the course again from where you launched it',
        );
        await expect(page.locator('details')).toContainText(
          `this course is configured for ${name} but`,
        );
        await expect(page.locator('details')).toContainText(
          'run `pnpm dev <course>` instead',
        );
        await expect(page.locator('.tessera-content')).toHaveCount(0);
      } finally {
        preview.kill('SIGTERM');
      }
    });
  }
});
