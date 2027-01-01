<script>
  import Icon from './Icon.svelte';

  /**
   * @component RevealModal
   * Modal overlay triggered by user-defined trigger snippet.
   *
   * @prop {string} [title] - Modal heading; names the dialog
   * @prop {import('svelte').Snippet} trigger - Content of the trigger button;
   *   no links or buttons inside
   * @prop {import('svelte').Snippet} content - Modal body snippet
   */
  let { trigger, content, title = '' } = $props();
  const titleId = $props.id();
  let dialog = $state();

  // A click whose target is the dialog element itself (not its content) is a
  // backdrop click.
  function onClick(e) {
    if (e.target === dialog) dialog.close();
  }
</script>

<button
  type="button"
  class="tessera-reveal-trigger tessera-btn-primary"
  onclick={() => dialog.showModal()}
>
  {@render trigger()}
</button>

<dialog
  class="tessera-modal"
  bind:this={dialog}
  aria-labelledby={title ? titleId : undefined}
  aria-label={title ? undefined : 'Modal'}
  onclick={onClick}
>
  <div class="tessera-modal-content">
    {#if title}
      <h2 id={titleId} class="tessera-modal-title">{title}</h2>
    {/if}
    <div class="tessera-modal-body">
      {@render content()}
    </div>
    <button
      type="button"
      class="tessera-modal-close"
      onclick={() => dialog.close()}
      aria-label="Close modal"
    >
      <Icon name="cross" />
    </button>
  </div>
</dialog>

<style>
  @layer tessera {
    .tessera-modal {
      max-width: 600px;
      width: 100%;
      max-height: 80dvh;
      padding: 0;
      animation: tessera-modal-slide-in 200ms ease;
    }

    .tessera-modal::backdrop {
      animation: tessera-modal-fade-in 200ms ease;
    }

    .tessera-modal-content {
      padding: var(--tessera-spacing-xl);
    }

    .tessera-modal-title {
      font-size: 1.25rem;
      padding-right: var(--tessera-spacing-xl);
    }

    .tessera-modal-body :global(p:last-child) {
      margin-bottom: 0;
    }

    .tessera-modal-close {
      position: absolute;
      top: var(--tessera-spacing-md);
      right: var(--tessera-spacing-md);
      display: grid;
      place-items: center;
      width: 32px;
      height: 32px;
      background: none;
      border: none;
      color: var(--tessera-text-light);
      cursor: pointer;
      border-radius: 6px;
      transition:
        background-color var(--tessera-transition-fast),
        color var(--tessera-transition-fast);
    }

    .tessera-modal-close:hover {
      background-color: var(--tessera-bg-secondary);
      color: var(--tessera-text);
    }

    @keyframes tessera-modal-fade-in {
      from {
        opacity: 0;
      }
    }

    @keyframes tessera-modal-slide-in {
      from {
        transform: translateY(10px);
        opacity: 0;
      }
    }

    @media (max-width: 640px) {
      .tessera-modal {
        max-height: 90dvh;
        margin-bottom: 0;
        border-radius: 12px 12px 0 0;
      }
    }
  }
</style>
