<script>
  /**
   * @component AccordionItem
   * Expandable panel within an Accordion. Uses context for single-open control.
   *
   * @prop {string} title - Header text
   * @prop {import('svelte').Snippet} [children] - Panel content
   */
  import { getAccordionContext } from './Accordion.svelte';
  import Icon from './Icon.svelte';

  let { title, children } = $props();
  const id = $props.id();
  const headerId = `tessera-accordion-header-${id}`;
  const panelId = `tessera-accordion-panel-${id}`;

  const accordion = getAccordionContext();
  const isOpen = $derived(accordion.openId === id);
</script>

<div class="tessera-accordion-item">
  <button
    type="button"
    class="tessera-accordion-trigger"
    id={headerId}
    aria-expanded={isOpen}
    aria-controls={panelId}
    onclick={() => accordion.toggle(id)}
  >
    <span class="tessera-accordion-trigger-text">{title}</span>
    <Icon name="chevron" />
  </button>

  <div
    class="tessera-accordion-panel"
    class:open={isOpen}
    id={panelId}
    role="region"
    aria-labelledby={headerId}
    inert={!isOpen}
  >
    <div class="tessera-accordion-panel-content">
      {@render children?.()}
    </div>
  </div>
</div>

<style>
  @layer tessera {
    .tessera-accordion-item {
      border-bottom: 1px solid var(--tessera-border);
    }

    .tessera-accordion-item:last-child {
      border-bottom: none;
    }

    .tessera-accordion-trigger {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--tessera-spacing-md);
      width: 100%;
      padding: var(--tessera-spacing-md) var(--tessera-spacing-lg);
      font-size: 1rem;
      font-weight: 600;
      color: var(--tessera-text);
      background: var(--tessera-bg);
      border: none;
      cursor: pointer;
      text-align: left;
      transition: background-color var(--tessera-transition-fast);
    }

    .tessera-accordion-trigger:hover {
      background-color: var(--tessera-bg-secondary);
    }

    /* The accordion doesn't clip its corners, so the end headers round their own. */
    .tessera-accordion-item:first-child .tessera-accordion-trigger {
      border-top-left-radius: 7px;
      border-top-right-radius: 7px;
    }

    .tessera-accordion-item:last-child
      .tessera-accordion-trigger[aria-expanded='false'] {
      border-bottom-left-radius: 7px;
      border-bottom-right-radius: 7px;
    }

    .tessera-accordion-trigger:focus-visible {
      z-index: 1;
      position: relative;
    }

    .tessera-accordion-trigger-text {
      flex: 1;
      min-width: 0;
    }

    .tessera-accordion-trigger[aria-expanded='true'] :global(svg) {
      transform: rotate(180deg);
    }

    .tessera-accordion-panel {
      display: grid;
      grid-template-rows: 0fr;
      transition: grid-template-rows var(--tessera-transition-normal);
      visibility: hidden;
    }

    .tessera-accordion-panel.open {
      grid-template-rows: 1fr;
      visibility: visible;
    }

    .tessera-accordion-panel-content {
      overflow: hidden;
      padding: 0 var(--tessera-spacing-lg);
    }

    .tessera-accordion-panel.open .tessera-accordion-panel-content {
      padding: var(--tessera-spacing-md) var(--tessera-spacing-lg);
    }
  }
</style>
