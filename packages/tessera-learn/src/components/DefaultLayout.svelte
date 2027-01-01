<script>
  import { tick } from 'svelte';
  import {
    useCourse,
    useNavigation,
    useProgress,
  } from '../runtime/hooks.svelte.js';
  import Icon from './Icon.svelte';
  import Sidebar from './Sidebar.svelte';

  let { page } = $props();
  const nav = useNavigation();
  const progress = useProgress();
  const course = useCourse();

  let sidebarOpen = $state(false);
  let overlay = $state(false);
  let hamburger = $state();
  let sidebar = $state();
  let main = $state();
  let exitDialog = $state();

  const progressPercent = $derived(
    nav.pages.length > 0
      ? Math.round((progress.completedPages / nav.pages.length) * 100)
      : 0,
  );

  async function toggleSidebar() {
    if (sidebarOpen) return closeSidebar();
    sidebarOpen = true;
    await tick();
    (
      sidebar.querySelector('[aria-current="page"]') ??
      sidebar.querySelector('button')
    )?.focus();
  }

  function closeSidebar() {
    if (!sidebarOpen) return;
    sidebarOpen = false;
    hamburger.focus();
  }

  // The menu button shows only while the stylesheet makes the sidebar an
  // overlay, so its size tracks that breakpoint wherever CSS puts it.
  function closeWhenMenuHides(button) {
    const observer = new ResizeObserver(([entry]) => {
      overlay = entry.contentRect.width > 0;
      if (!overlay) sidebarOpen = false;
      else if (!sidebarOpen && sidebar.contains(document.activeElement)) {
        button.focus();
      }
    });
    observer.observe(button);
    return () => observer.disconnect();
  }

  // Following the link would add a #hash history entry. <main> is focusable
  // only while focused: otherwise every click on page text would focus it,
  // which keeps a new page's heading from taking focus.
  function skipToContent(e) {
    e.preventDefault();
    main.tabIndex = -1;
    main.addEventListener('blur', () => main.removeAttribute('tabindex'), {
      once: true,
    });
    main.focus();
  }

  // Arrow keys change page only while no control has focus: the page itself,
  // or a heading or result that focus was moved to. Form fields, media and
  // editable text are named here because their tabIndex can be -1 (set by
  // code, or by WebKit for media and editable text). What the runtime focused
  // on a page change is never a control, even inside a quiz, until the quiz
  // moves focus itself.
  const DIALOG = 'dialog, [role="dialog"]';

  function controlHasFocus(el) {
    if (el.hasAttribute('data-tessera-page-focus')) return false;
    return (
      el.tabIndex >= 0 ||
      el.matches('input, textarea, select') ||
      el.isContentEditable ||
      !!el.closest(`video, audio, ${DIALOG}, .tessera-quiz`)
    );
  }

  function onKeydown(e) {
    if (e.defaultPrevented || !(e.target instanceof Element)) return;

    if (e.key === 'Escape') {
      if (sidebarOpen && !e.target.closest(DIALOG)) {
        closeSidebar();
        e.preventDefault();
      }
      return;
    }

    if (controlHasFocus(e.target)) return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat) return;

    if (e.key === 'ArrowLeft') {
      nav.prev();
      e.preventDefault();
    }
    if (e.key === 'ArrowRight') {
      nav.next();
      e.preventDefault();
    }
  }
</script>

<svelte:window onkeydown={onKeydown} />

<a
  class="tessera-skip-link"
  href="#tessera-main"
  inert={sidebarOpen}
  onclick={skipToContent}
>
  Skip to content
</a>

<button
  type="button"
  bind:this={hamburger}
  {@attach closeWhenMenuHides}
  class="tessera-hamburger"
  aria-label={sidebarOpen ? 'Close navigation' : 'Open navigation'}
  aria-expanded={sidebarOpen}
  onclick={toggleSidebar}
>
  <span class="tessera-hamburger-lines">
    <span class="tessera-hamburger-line"></span>
    <span class="tessera-hamburger-line"></span>
    <span class="tessera-hamburger-line"></span>
  </span>
</button>

{#if sidebarOpen}
  <div
    class="tessera-sidebar-overlay"
    role="presentation"
    onclick={closeSidebar}
  ></div>
{/if}

<div class="tessera-app" data-chrome="default">
  <aside
    bind:this={sidebar}
    class="tessera-sidebar"
    class:open={sidebarOpen}
    aria-label="Course sidebar"
    inert={overlay && !sidebarOpen}
  >
    <Sidebar onclose={closeSidebar} />
    {#if course.canExit}
      <div class="tessera-sidebar-footer">
        <button
          type="button"
          class="tessera-page-nav-btn tessera-exit-btn"
          onclick={() => exitDialog.showModal()}
        >
          Exit course
        </button>
      </div>
      <dialog
        class="tessera-exit-dialog"
        aria-labelledby="tessera-exit-title"
        bind:this={exitDialog}
      >
        <h2 id="tessera-exit-title">Exit the course?</h2>
        <p>Your progress will be saved.</p>
        <div class="tessera-exit-dialog-actions">
          <button
            type="button"
            class="tessera-btn-secondary"
            onclick={() => exitDialog.close()}
          >
            Cancel
          </button>
          <button
            type="button"
            class="tessera-btn-primary"
            onclick={() => {
              exitDialog.close();
              course.exit();
            }}
          >
            Exit course
          </button>
        </div>
      </dialog>
    {/if}
  </aside>

  <main
    bind:this={main}
    id="tessera-main"
    class="tessera-main"
    inert={sidebarOpen}
  >
    <div class="tessera-content">
      {@render page()}
    </div>

    <div class="tessera-page-nav">
      <button
        type="button"
        class="tessera-page-nav-btn"
        disabled={!nav.canGoPrev}
        onclick={() => nav.prev()}
      >
        <Icon name="arrowLeft" />
        Previous
      </button>
      <button
        type="button"
        class="tessera-page-nav-btn"
        disabled={!nav.canGoNext}
        onclick={() => nav.next()}
        onpointerenter={() => nav.prefetch(nav.currentPageIndex + 1)}
        onfocusin={() => nav.prefetch(nav.currentPageIndex + 1)}
      >
        Next
        <Icon name="arrowRight" />
      </button>
    </div>
  </main>

  <footer
    class="tessera-progress"
    aria-label="Course progress"
    inert={sidebarOpen}
  >
    <div
      class="tessera-progress-track"
      role="progressbar"
      aria-valuenow={progressPercent}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label="Course progress"
    >
      <div
        class="tessera-progress-fill"
        style="width: {progressPercent}%"
      ></div>
    </div>
    <div class="tessera-progress-label">
      {progress.completedPages} of {nav.pages.length} pages
    </div>
  </footer>
</div>
