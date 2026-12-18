<script module>
  const PATHS = {
    info: 'M8 1a7 7 0 1 0 0 14A7 7 0 1 0 8 1zM8 8v3M8 4.75h.01',
    warning: 'M8 1.5L15 14.5H1zM8 6.25v2.25M8 11.75h.01',
    tip: 'M5.5 11.5C5.5 9.25 3 9 3 6a5 5 0 0 1 10 0c0 3-2.5 3.25-2.5 5.5zM6.5 15h3',
    important: 'M5 1h6l4 4v6l-4 4H5l-4-4V5zM8 4.5V8M8 11.25h.01',
    chevron: 'M4 6l4 4 4-4',
    chevronLeft: 'M10 4L6 8l4 4',
    chevronRight: 'M6 4l4 4-4 4',
    check: 'M2.5 8.5L6 12l7.5-8',
    cross: 'M4 4l8 8M12 4l-8 8',
    lock: 'M3 7.5h10V14H3zM5 7.5V5a3 3 0 0 1 6 0v2.5',
    arrowLeft: 'M13 8H3M7 4L3 8l4 4',
    arrowRight: 'M3 8h10M9 4l4 4-4 4',
  };
</script>

<script>
  /** @type {{ name: keyof typeof PATHS; size?: number }} */
  let { name, size = 16 } = $props();
</script>

<svg
  viewBox="0 0 16 16"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
  width={size}
  height={size}
  aria-hidden="true"
>
  <path d={PATHS[name]} />
</svg>

<style>
  @layer tessera {
    svg {
      flex-shrink: 0;
      transition: transform var(--tessera-transition-fast);
    }
  }
</style>
