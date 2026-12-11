import type { Manifest } from '../plugin/manifest.js';
import { isPageIndex, type CourseConfig } from './types.js';
import { ProgressState } from './progress.svelte.js';
import { resolveAccess, type AccessFn } from './access.js';

export function isPageComplete(
  index: number,
  manifest: Manifest,
  progress: ProgressState,
  config: CourseConfig,
): boolean {
  const page = manifest.pages[index];
  if (!page) return false;

  if (progress.awaitingScore(index)) return false;

  if (!page.quiz) {
    return progress.visitedPages.has(index);
  }

  if (!page.quiz.gatesProgress) return progress.quizScore(index) !== undefined;

  return (progress.quizScore(index) ?? 0) >= config.scoring.passingScore;
}

export type PageModuleMap = Record<string, () => Promise<unknown>>;

export class NavigationState {
  readonly manifest: Manifest;
  #progress: ProgressState;
  #config: CourseConfig;
  #pageModules: PageModuleMap | null = null;
  // Audit mode unlocks every page so the Tier-2 auditor can render and scan
  // each one's DOM. Safe because gating is a runtime-only UX affordance — the
  // whole course already ships client-side (see access.ts).
  #auditMode: boolean;
  #canAccess: AccessFn | undefined;
  currentPageIndex = $state(0);

  canGoPrev = $derived(this.canAccessIndex(this.currentPageIndex - 1));

  canGoNext = $derived(this.canAccessIndex(this.currentPageIndex + 1));

  // Keeps the Set's identity while membership is unchanged, so readers of
  // canAccessIndex (author effects via useNavigation) don't re-run on every
  // progress change. Plain field: writing $state inside a derived is an error.
  #prevLockedSet: Set<number> | null = null;
  #lockedSet = $derived.by(() => {
    const next = this.#computeLockedSet();
    const prev = this.#prevLockedSet;
    if (prev && prev.size === next.size && [...next].every((i) => prev.has(i)))
      return prev;
    this.#prevLockedSet = next;
    return next;
  });

  constructor(
    manifest: Manifest,
    progress: ProgressState,
    config: CourseConfig,
    {
      auditMode = false,
      canAccess,
    }: { auditMode?: boolean; canAccess?: AccessFn } = {},
  ) {
    this.manifest = manifest;
    this.#progress = progress;
    this.#config = config;
    this.#auditMode = auditMode;
    this.#canAccess = canAccess;
  }

  setPageModules(modules: PageModuleMap) {
    this.#pageModules = modules;
  }

  /**
   * Warm the browser module cache for a page chunk. Idempotent — repeated
   * calls for the same index hit the existing cache. Bails on locked pages
   * so callers don't need to guard.
   */
  prefetch(index: number) {
    if (!this.#pageModules || !this.canAccessIndex(index)) return;
    const page = this.manifest.pages[index];
    void this.#pageModules[page.importPath]?.();
  }

  canAccessIndex(index: number): boolean {
    return (
      isPageIndex(index, this.manifest.totalPages) &&
      (this.#auditMode || !this.#lockedSet.has(index))
    );
  }

  goToPage(index: number) {
    if (this.canAccessIndex(index)) this.currentPageIndex = index;
  }

  goNext() {
    this.goToPage(this.currentPageIndex + 1);
  }

  goPrev() {
    this.goToPage(this.currentPageIndex - 1);
  }

  // Resolve the access predicate once (course.runtime.js canAccess, or the
  // free / sequential preset) and evaluate it per page. Runs once per state
  // change; the presets are the single source of truth for the gating rules.
  #computeLockedSet(): Set<number> {
    const total = this.manifest.totalPages;
    const locked = new Set<number>();
    // A plain copy for the predicate; reading it still tracks the LMS
    // mastery-score override written to the $state config.
    const config = $state.snapshot(this.#config);
    const access = this.#canAccess ?? resolveAccess(config);
    for (let i = 0; i < total; i++) {
      if (
        !access({
          pageIndex: i,
          page: this.manifest.pages[i],
          manifest: this.manifest,
          progress: this.#progress,
          config,
        })
      ) {
        locked.add(i);
      }
    }
    return locked;
  }
}
