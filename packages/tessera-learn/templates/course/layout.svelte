<script>
  import '$shared/tokens.css';
  import { useNavigation, useProgress } from 'tessera-learn';

  let { page } = $props();
  const nav = useNavigation();
  const progress = useProgress();
</script>

<div class="course">
  <header>
    <h1>__PROJECT_TITLE__</h1>
    <span class="progress">
      {progress.completedPages} / {nav.pages.length} completed
    </span>
  </header>

  <main>
    {@render page()}
  </main>

  <footer>
    <button
      class="tessera-btn-secondary"
      disabled={!nav.canGoPrev}
      onclick={() => nav.prev()}
    >
      <svg
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        width="16"
        height="16"
        aria-hidden="true"
      >
        <path d="M13 8H3M7 4L3 8l4 4" />
      </svg>
      Previous
    </button>
    <button
      class="tessera-btn-primary"
      disabled={!nav.canGoNext}
      onclick={() => nav.next()}
    >
      Next
      <svg
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        width="16"
        height="16"
        aria-hidden="true"
      >
        <path d="M3 8h10M9 4l4 4-4 4" />
      </svg>
    </button>
  </footer>
</div>

<style>
  .course {
    display: flex;
    flex-direction: column;
    min-height: 100dvh;
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--tessera-spacing-md);
    padding: var(--tessera-spacing-md) var(--tessera-spacing-xl);
    border-bottom: 1px solid var(--tessera-border);
  }

  header h1 {
    margin: 0;
    font-size: 1.125rem;
  }

  .progress {
    flex: none;
    padding: 0.15rem 0.6rem;
    border-radius: 999px;
    background: var(--tessera-bg-secondary);
    color: var(--tessera-text-light);
    font-size: 0.875rem;
  }

  main {
    flex: 1;
    width: 100%;
    max-width: var(--tessera-content-max-width);
    margin: 0 auto;
    padding: var(--tessera-spacing-xl);
  }

  footer {
    display: flex;
    justify-content: space-between;
    gap: var(--tessera-spacing-md);
    padding: var(--tessera-spacing-md) var(--tessera-spacing-xl);
    border-top: 1px solid var(--tessera-border);
  }

  footer button {
    display: inline-flex;
    align-items: center;
    gap: var(--tessera-spacing-xs);
  }

  footer svg {
    flex: none;
  }
</style>
