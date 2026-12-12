<script>
  let { kind } = $props();
</script>

<svg
  viewBox="0 0 16 16"
  fill="currentColor"
  width="16"
  height="16"
  aria-hidden="true"
>
  <path
    d={kind === 'correct'
      ? 'M13.78 4.22a.75.75 0 010 1.06l-7.25 7.25a.75.75 0 01-1.06 0L2.22 9.28a.75.75 0 011.06-1.06L6 10.94l6.72-6.72a.75.75 0 011.06 0z'
      : 'M3.72 3.72a.75.75 0 011.06 0L8 6.94l3.22-3.22a.75.75 0 111.06 1.06L9.06 8l3.22 3.22a.75.75 0 11-1.06 1.06L8 9.06l-3.22 3.22a.75.75 0 01-1.06-1.06L6.94 8 3.72 4.78a.75.75 0 010-1.06z'}
  />
</svg>

<style>
  @layer tessera {
    svg {
      flex-shrink: 0;
    }
  }
</style>
