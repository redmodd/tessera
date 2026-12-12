// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { flushSync } from 'svelte';
import Sidebar from '../src/components/Sidebar.svelte';
import { mountInBody } from './helpers/mount.js';
import { setNavContext } from '../src/runtime/contexts.js';

function mountSidebar({
  slugs = ['welcome'],
  canAccessIndex = (_i: number): boolean => true,
  config = { title: 'Demo' } as object,
} = {}) {
  const pages = slugs.map((slug, index) => ({
    index,
    title: `Page ${index}`,
    slug,
    importPath: `/pages/intro/lesson-${index}/${slug}.svelte`,
    quiz: null,
  }));
  const manifest = {
    sections: [
      {
        title: 'Intro',
        slug: 'intro',
        lessons: pages.map((p) => ({
          title: `Lesson ${p.index}`,
          slug: `lesson-${p.index}`,
          pages: [p],
        })),
      },
    ],
    pages,
  };
  const nav = {
    currentPageIndex: 0,
    canAccessIndex,
    prefetch: () => {},
    goToPage: () => {},
  };
  return mountInBody(Sidebar, {
    props: {},
    setup: () => setNavContext({ nav, manifest, config } as any),
  }).target;
}

describe('Sidebar', () => {
  it('clicking a section title collapses and re-expands its pages', () => {
    const target = mountSidebar();

    const toggle = target.querySelector('.tessera-nav-section-title')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(target.querySelector('.tessera-nav-page')).not.toBeNull();

    toggle.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    flushSync();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(target.querySelector('.tessera-nav-page')).toBeNull();

    toggle.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    flushSync();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(target.querySelector('.tessera-nav-page')).not.toBeNull();
  });

  it('renders the course title and resolves a $assets logo', () => {
    const target = mountSidebar({
      config: { title: 'Demo', branding: { logo: '$assets/logo.png' } },
    });

    expect(target.querySelector('.tessera-sidebar-title')!.textContent).toBe(
      'Demo',
    );
    expect(
      target.querySelector('.tessera-sidebar-logo')!.getAttribute('src'),
    ).toBe('./assets/logo.png');
  });

  it('locks pages by index when two lessons share a page slug', () => {
    const target = mountSidebar({
      slugs: ['01-overview', '01-overview'],
      canAccessIndex: (i) => i !== 1,
    });

    const buttons = target.querySelectorAll('.tessera-nav-page');
    expect(buttons[0].getAttribute('aria-disabled')).toBe(null);
    expect(buttons[1].getAttribute('aria-disabled')).toBe('true');
  });
});
