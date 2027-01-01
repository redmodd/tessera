<script>
  import { SvelteSet } from 'svelte/reactivity';
  import { useCourse, useNavigation } from '../runtime/hooks.svelte.js';
  import Icon from './Icon.svelte';

  /** @type {{ onclose?: () => void }} */
  let { onclose } = $props();
  const course = useCourse();
  const nav = useNavigation();

  const collapsedSections = new SvelteSet();

  function toggleSection(slug) {
    if (!collapsedSections.delete(slug)) collapsedSections.add(slug);
  }

  function openPage(index) {
    if (!nav.canAccessIndex(index)) return;
    nav.goToIndex(index);
    onclose?.();
  }
</script>

<div class="tessera-sidebar-header">
  {#if course.logo}
    <img src={course.logo} alt={course.title} class="tessera-sidebar-logo" />
  {/if}
  <h1 class="tessera-sidebar-title">{course.title}</h1>
</div>

<nav class="tessera-sidebar-nav" aria-label="Course navigation">
  {#each nav.sections as section (section.slug)}
    <div class="tessera-nav-section">
      <button
        type="button"
        class="tessera-nav-section-title"
        onclick={() => toggleSection(section.slug)}
        aria-expanded={!collapsedSections.has(section.slug)}
      >
        <span>{section.title}</span>
        <Icon name="chevron" />
      </button>

      {#if !collapsedSections.has(section.slug)}
        {#each section.lessons as lesson (lesson.slug)}
          {#if lesson.title}
            <div class="tessera-nav-lesson-title">{lesson.title}</div>
          {/if}
          {#each lesson.pages as page (page.index)}
            {const locked = $derived(!nav.canAccessIndex(page.index))}
            <button
              type="button"
              class="tessera-nav-page"
              aria-current={page.index === nav.currentPageIndex
                ? 'page'
                : undefined}
              aria-disabled={locked ? 'true' : undefined}
              onclick={() => openPage(page.index)}
              onpointerenter={() => nav.prefetch(page.index)}
              onfocusin={() => nav.prefetch(page.index)}
            >
              {#if locked}
                <span class="tessera-nav-lock-icon"><Icon name="lock" /></span>
              {/if}
              {page.title}
            </button>
          {/each}
        {/each}
      {/if}
    </div>
  {/each}
</nav>
