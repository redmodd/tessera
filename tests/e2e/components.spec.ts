import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {
  expectAxeClean,
  expectContrast,
  navigateToPage,
  waitForTesseraContent,
} from './helpers.js';

async function openCourse(page: Page) {
  await page.goto('/');
  await waitForTesseraContent(page);
}

async function openFresh(page: Page, title: string, ready: string) {
  await openCourse(page);
  await navigateToPage(page, title);
  await page.waitForSelector(ready);
}

test.describe('Component — Accordion', () => {
  test.beforeEach(({ page }) =>
    openFresh(page, 'Accordion & Carousel', '.tessera-accordion'),
  );

  test('a plain class in styles/ overrides the scoped component rule', async ({
    page,
  }) => {
    await expect(page.locator('.tessera-accordion')).toHaveCSS(
      'border-radius',
      '12px',
    );
  });

  test('accordion items toggle with click', async ({ page }) => {
    const firstTrigger = page.locator('.tessera-accordion-trigger').first();
    const firstPanel = page.locator('.tessera-accordion-panel').first();

    // Initially closed
    await expect(firstTrigger).toHaveAttribute('aria-expanded', 'false');
    await expect(firstPanel).toHaveAttribute('inert');

    // Click to open
    await firstTrigger.click();
    await expect(firstTrigger).toHaveAttribute('aria-expanded', 'true');
    await expect(firstPanel).not.toHaveAttribute('inert');

    // Click again to close
    await firstTrigger.click();
    await expect(firstTrigger).toHaveAttribute('aria-expanded', 'false');
    await expect(firstPanel).toHaveAttribute('inert');
  });

  test('only one accordion item open at a time', async ({ page }) => {
    const triggers = page.locator('.tessera-accordion-trigger');

    // Open first item
    await triggers.nth(0).click();
    await expect(triggers.nth(0)).toHaveAttribute('aria-expanded', 'true');

    // Open second item — first should close
    await triggers.nth(1).click();
    await expect(triggers.nth(1)).toHaveAttribute('aria-expanded', 'true');
    await expect(triggers.nth(0)).toHaveAttribute('aria-expanded', 'false');
  });

  test('accordion keyboard navigation — Enter and Space', async ({ page }) => {
    const firstTrigger = page.locator('.tessera-accordion-trigger').first();

    await firstTrigger.focus();
    await page.keyboard.press('Enter');
    await expect(firstTrigger).toHaveAttribute('aria-expanded', 'true');

    await page.keyboard.press('Space');
    await expect(firstTrigger).toHaveAttribute('aria-expanded', 'false');
  });
});

test.describe('Component — Carousel', () => {
  test.beforeEach(({ page }) =>
    openFresh(page, 'Accordion & Carousel', '.tessera-carousel'),
  );

  test('carousel shows first slide and navigation dots', async ({ page }) => {
    const dots = page.locator('.tessera-carousel-dot');
    const dotCount = await dots.count();
    expect(dotCount).toBe(3);

    // First dot should be active
    await expect(dots.nth(0)).toHaveClass(/active/);
  });

  test('carousel prev/next buttons navigate slides and announce', async ({
    page,
  }) => {
    const dots = page.locator('.tessera-carousel-dot');
    const status = page.locator('.tessera-carousel [aria-live="polite"]');
    const nextArrow = page.getByRole('button', { name: 'Next slide' });
    await nextArrow.click();
    await expect(dots.nth(1)).toHaveClass(/active/);
    await expect(status).toHaveText('Slide 2 of 3');

    await dots.nth(0).click();
    await expect(status).toHaveText('');
    await nextArrow.click();
    await expect(status).toHaveText('Slide 2 of 3');
  });

  test('carousel arrow keeps focus at the last slide', async ({ page }) => {
    const nextArrow = page.getByRole('button', { name: 'Next slide' });
    await nextArrow.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await expect(nextArrow).toBeFocused();
    await expect(nextArrow).toHaveAttribute('aria-disabled', 'true');
    await page.keyboard.press('Enter');
    await expect(page.locator('.tessera-carousel-dot').nth(2)).toHaveClass(
      /active/,
    );
  });

  test('carousel Tab stops: the arrows, then the current slide, then one dot', async ({
    page,
  }) => {
    const focused = page.locator('.tessera-carousel :focus');
    async function expectTabStops(names: string[]) {
      await page.locator('.tessera-accordion-trigger').last().focus();
      for (const name of names) {
        await page.keyboard.press('Tab');
        await expect(focused).toHaveAccessibleName(name);
      }
      await page.keyboard.press('Tab');
      await expect(focused).toHaveCount(0);
    }

    await expectTabStops(['Previous slide', 'Next slide', 'Slide 1']);

    await page.getByRole('button', { name: 'Next slide' }).click();
    await expectTabStops([
      'Previous slide',
      'Next slide',
      'Hide slide 2',
      'Slide 2',
    ]);
  });

  test('carousel dots follow the tabs pattern', async ({ page }) => {
    const dots = page.locator('.tessera-carousel-dot');
    const status = page.locator('.tessera-carousel [aria-live="polite"]');
    const slideFor = async (dot: number) =>
      page.locator(
        `[id="${await dots.nth(dot).getAttribute('aria-controls')}"]`,
      );

    for (let i = 0; i < 3; i++) {
      await expect(await slideFor(i)).toHaveAttribute('role', 'tabpanel');
      await expect(await slideFor(i)).toHaveAttribute(
        'aria-labelledby',
        (await dots.nth(i).getAttribute('id'))!,
      );
    }
    await expect(await slideFor(0)).not.toHaveAttribute('inert');
    await expect(await slideFor(1)).toHaveAttribute('inert');
    await expect(status).toHaveText('');

    await dots.nth(0).focus();
    await page.keyboard.press('ArrowRight');
    await expect(dots.nth(1)).toBeFocused();
    await expect(dots.nth(1)).toHaveAttribute('aria-selected', 'true');
    await expect(await slideFor(1)).not.toHaveAttribute('inert');
    await expect(await slideFor(0)).toHaveAttribute('inert');
    await expect(status).toHaveText('');

    await page.keyboard.press('End');
    await expect(dots.nth(2)).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(dots.nth(0)).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(dots.nth(2)).toBeFocused();
    await page.keyboard.press('Home');
    await expect(dots.nth(0)).toBeFocused();
    await expect(status).toHaveText('');
  });

  test('carousel dot arrow keys start from the focused dot', async ({
    page,
  }) => {
    const dots = page.locator('.tessera-carousel-dot');
    await dots.nth(0).focus();
    // Clicking without moving focus, as Safari does.
    await page
      .getByRole('button', { name: 'Next slide' })
      .dispatchEvent('click');
    await expect(dots.nth(0)).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(dots.nth(1)).toBeFocused();
    await expect(dots.nth(1)).toHaveAttribute('aria-selected', 'true');
  });

  test('carousel moves focus to the dot when the focused slide is hidden', async ({
    page,
  }) => {
    const nextArrow = page.getByRole('button', { name: 'Next slide' });
    await nextArrow.click();
    await page.getByRole('button', { name: 'Hide slide 2' }).focus();
    // Clicking without moving focus, as Safari does.
    await nextArrow.dispatchEvent('click');
    await expect(page.locator('.tessera-carousel-dot').nth(2)).toBeFocused();
    await expect(
      page.locator('.tessera-carousel [aria-live="polite"]'),
    ).toHaveText('');
  });

  test('carousel moves focus to the new dot when the focused slide unmounts', async ({
    page,
  }) => {
    await page.getByRole('button', { name: 'Next slide' }).click();
    await page.getByRole('button', { name: 'Hide slide 2' }).focus();
    await page.keyboard.press('Enter');
    const dots = page.locator('.tessera-carousel-dot');
    await expect(dots).toHaveCount(2);
    await expect(dots.nth(1)).toBeFocused();
    await expect(
      page.locator('.tessera-carousel-slide:not([inert])'),
    ).toContainText('Slide 3');
  });
});

test.describe('Component — Callout', () => {
  test.beforeEach(({ page }) =>
    openFresh(page, 'Callouts & Images', '.tessera-callout'),
  );

  test('each icon stands out from its background', async ({ page }) => {
    const icons = page.locator('.tessera-callout svg');
    await expect(icons).toHaveCount(4);
    await expectContrast(icons, 3);
  });

  test('keeps its colors when a theme color in course CSS is unparseable', async ({
    page,
  }) => {
    const callouts = page.locator('.tessera-callout');
    const colors = () =>
      callouts.evaluateAll((els) =>
        els.map((el) => {
          const { backgroundColor, borderLeftColor } = getComputedStyle(el);
          return { backgroundColor, borderLeftColor };
        }),
      );
    const before = await colors();
    expect(before).toHaveLength(4);
    await page.addStyleTag({
      content:
        ':root { --tessera-bg: #12345; --tessera-success: #12345; --tessera-error: #12345; --tessera-warning: #12345; }',
    });
    await expect.poll(colors).toEqual(before);
  });
});

test.describe('Component — RevealModal', () => {
  test.beforeEach(({ page }) =>
    openFresh(page, 'Modal, Video & Audio', '.tessera-reveal-trigger'),
  );

  test('clicking trigger opens modal and locks page scroll', async ({
    page,
  }) => {
    await page.locator('.tessera-reveal-trigger').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.locator('html')).toHaveCSS('overflow', 'hidden');
  });

  test('modal text follows the theme text color', async ({ page }) => {
    await page.addStyleTag({
      content: ':root { --tessera-text: rgb(1, 2, 3) }',
    });
    await page.locator('.tessera-reveal-trigger').click();
    await expect(page.locator('.tessera-modal-body p').first()).toHaveCSS(
      'color',
      'rgb(1, 2, 3)',
    );
  });

  test('a plain dialog is centered, themed and locks page scroll', async ({
    page,
  }) => {
    await page.addStyleTag({
      content: ':root { --tessera-text: rgb(1, 2, 3) }',
    });
    await page.evaluate(() => {
      const dialog = document.createElement('dialog');
      dialog.textContent = 'Exit the course?';
      document.body.append(dialog);
      dialog.showModal();
    });
    const dialog = page.getByRole('dialog');
    await expect(dialog).toHaveCSS('color', 'rgb(1, 2, 3)');
    await expect(page.locator('html')).toHaveCSS('overflow', 'hidden');
    const box = (await dialog.boundingBox())!;
    const { width } = page.viewportSize()!;
    expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThan(10);
  });

  test('a text trigger opens the modal from the keyboard', async ({ page }) => {
    const trigger = page.getByRole('button', { name: 'Click to reveal' });
    await trigger.focus();
    await expect(trigger).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('dialog', { name: 'More Details' }),
    ).toBeVisible();
  });

  test('Escape closes modal and unlocks page scroll', async ({ page }) => {
    await page.locator('.tessera-reveal-trigger').click();
    await expect(page.getByRole('dialog')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).not.toBeVisible();
    await expect(page.locator('html')).toHaveCSS('overflow', 'visible');
  });

  test('focus never reaches the page behind the modal', async ({ page }) => {
    await page.locator('.tessera-reveal-trigger').click();
    const close = page.locator('.tessera-modal-close');
    await expect(close).toBeFocused();

    // Past either end, a modal dialog may hand focus to the browser UI
    // (activeElement is body); the next press must bring it back inside.
    const focusAt = () => {
      const el = document.activeElement;
      if (!el || el === document.body) return 'body';
      return el.closest('dialog.tessera-modal') ? 'dialog' : 'outside';
    };
    for (const key of ['Tab', 'Shift+Tab']) {
      await close.focus();
      const stops = [];
      for (let i = 0; i < 6; i++) {
        await page.keyboard.press(key);
        stops.push(await page.evaluate(focusAt));
      }
      expect(stops).not.toContain('outside');
      expect(stops.join()).not.toContain('body,body');
    }
  });

  test('clicking the backdrop closes it', async ({ page }) => {
    await page.locator('.tessera-reveal-trigger').click();
    await expect(page.getByRole('dialog')).toBeVisible();

    // The centered <dialog> box doesn't reach the viewport corner; a click
    // there lands on the ::backdrop, whose target is the dialog element.
    await page.mouse.click(5, 5);
    await expect(page.getByRole('dialog')).not.toBeVisible();
  });
});

test.describe('Component — Video', () => {
  test.beforeEach(({ page }) =>
    openFresh(page, 'Modal, Video & Audio', '.tessera-video'),
  );

  test('the native player holds a 16:9 box before loading', async ({
    page,
  }) => {
    const box = await page
      .locator('video[aria-label="Sample video"]')
      .boundingBox();
    expect(box!.width / box!.height).toBeCloseTo(16 / 9, 2);
  });

  test('a poster shows before play and sizes the box', async ({ page }) => {
    const video = page.locator('video[aria-label="Sample video with poster"]');
    await expect(video).toHaveAttribute('poster', './assets/test.png');
    await expect
      .poll(async () => {
        const box = await video.boundingBox();
        return box!.width / box!.height;
      })
      .toBeCloseTo(640 / 485, 2);
  });
});

test.describe('Component — Sorting', () => {
  test.beforeEach(({ page }) =>
    openFresh(page, 'Modal, Video & Audio', '.tessera-sorting-card'),
  );

  test('cards stay readable when a course sets a light text color', async ({
    page,
  }) => {
    await page.addStyleTag({ content: 'body { color: white }' });
    const card = page.locator('.tessera-sorting-card');
    await expect(card).toHaveCSS('color', 'rgb(31, 41, 55)');
    await card.click();
    await page.locator('.tessera-sorting-target-label').first().click();
    await expect(page.locator('.tessera-sorting-placed-item')).toHaveCSS(
      'color',
      'rgb(31, 41, 55)',
    );
  });

  test('a focused card shows the focus halo over its shadow, selected or not', async ({
    page,
  }) => {
    const card = page.locator('.tessera-sorting-card');
    const halo = 'rgb(255, 255, 255) 0px 0px 0px 4px';
    // Tab away and back so the focus counts as keyboard focus in every browser.
    await card.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(card).toHaveCSS(
      'box-shadow',
      `${halo}, rgba(0, 0, 0, 0.08) 0px 2px 8px 0px`,
    );
    await page.keyboard.press('Enter');
    await expect(card).toHaveClass(/selected/);
    await expect(card).toHaveCSS(
      'box-shadow',
      `${halo}, rgba(0, 0, 0, 0.15) 0px 4px 16px 0px`,
    );
  });

  test('a click anywhere on a target places the card, and placed cards return to the deck', async ({
    page,
  }) => {
    const sorting = page.locator('.tessera-sorting');
    const card = sorting.locator('.tessera-sorting-card');
    const counter = sorting.locator('.tessera-sorting-counter');
    const fruit = sorting.locator('.tessera-sorting-target').first();

    await card.click();
    await fruit.getByRole('button', { name: /^Fruit/ }).click();
    await expect(counter).toHaveText('2 of 3 to sort');

    // With no card selected, placed items sit above the target button.
    await fruit
      .locator('.tessera-sorting-item-text')
      .click({ trial: true, timeout: 2000 });

    // force skips Playwright's own hit check: the real pointer must land on
    // the target button stretched over the placed item.
    await card.click();
    await fruit.locator('.tessera-sorting-placed-item').click({ force: true });
    await expect(counter).toHaveText('1 of 3 to sort');
    await expect(fruit.locator('.tessera-sorting-placed-item')).toHaveCount(2);

    await fruit
      .getByRole('button', { name: /^Return/ })
      .first()
      .click();
    await expect(counter).toHaveText('2 of 3 to sort');
    await expect(fruit.locator('.tessera-sorting-placed-item')).toHaveCount(1);
  });

  test('dragging the card onto a target places it', async ({ page }) => {
    const sorting = page.locator('.tessera-sorting');
    const fruit = sorting.locator('.tessera-sorting-target').first();

    // The page can't scroll mid-drag, so start with the target on screen.
    await fruit.scrollIntoViewIfNeeded();
    await sorting.locator('.tessera-sorting-card').dragTo(fruit);
    await expect(sorting.locator('.tessera-sorting-counter')).toHaveText(
      '2 of 3 to sort',
    );
    await expect(fruit.locator('.tessera-sorting-placed-item')).toHaveCount(1);
  });

  test('the label fills the card inside its border', async ({ page }) => {
    // Firefox before 147 starts a drag only from a button's content.
    const card = page.locator('.tessera-sorting-card');
    await card.scrollIntoViewIfNeeded();
    const onLabel = await card.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      return [
        [r.left + 3, cy],
        [r.right - 3, cy],
        [cx, r.top + 3],
        [cx, r.bottom - 3],
      ].map(([x, y]) =>
        document
          .elementFromPoint(x, y)!
          .classList.contains('tessera-sorting-card-label'),
      );
    });
    expect(onLabel).toEqual([true, true, true, true]);
  });

  test('passes axe audit before and after checking', async ({ page }) => {
    const sorting = page.locator('.tessera-sorting');
    const fruit = sorting.getByRole('button', { name: /^Fruit/ });
    const audit = () =>
      expectAxeClean(new AxeBuilder({ page }).include('.tessera-sorting'));

    const placeOnFruit = async () => {
      await sorting.locator('.tessera-sorting-card').click();
      await fruit.click();
    };

    await placeOnFruit();
    await placeOnFruit();
    await audit();
    await placeOnFruit();
    await sorting.getByRole('button', { name: 'Submit' }).click();
    await expect(sorting.locator('.tessera-question-review')).toBeVisible();
    await expect(sorting.getByText('(incorrect)')).toHaveCount(1);
    await audit();
  });
});

test.describe('Component Accessibility', () => {
  test.beforeEach(({ page }) => openCourse(page));

  test('Callout & Image page passes axe audit', async ({ page }) => {
    await navigateToPage(page, 'Callouts & Images');
    await page.waitForSelector('.tessera-callout');

    await expectAxeClean(new AxeBuilder({ page }).include('.tessera-content'));
  });

  test('Accordion & Carousel page passes axe audit', async ({ page }) => {
    await navigateToPage(page, 'Accordion & Carousel');
    await page.waitForSelector('.tessera-accordion');

    await expectAxeClean(new AxeBuilder({ page }).include('.tessera-content'));
  });

  test('Modal, Video & Audio page passes axe audit', async ({ page }) => {
    await navigateToPage(page, 'Modal, Video & Audio');
    await page.waitForSelector('.tessera-audio');

    await expectAxeClean(
      new AxeBuilder({ page }).include('.tessera-content').exclude('iframe'),
    );
  });

  test('RevealModal passes axe audit when open', async ({ page }) => {
    await navigateToPage(page, 'Modal, Video & Audio');
    await page.waitForSelector('.tessera-reveal-trigger');

    await page.locator('.tessera-reveal-trigger').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    // The fade-in animation interpolates opacity from 0→1 over 200ms; wait for
    // it to settle so axe doesn't read mid-animation colors as low-contrast.
    await expect(dialog).toHaveCSS('opacity', '1');

    await expectAxeClean(
      new AxeBuilder({ page }).include('.tessera-modal-content'),
    );
  });
});
