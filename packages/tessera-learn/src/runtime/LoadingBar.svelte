<script>
  // The number of the load in progress, or 0. A new number restarts the bar.
  let { load } = $props();

  let visible = $state(false);
  let appeared = $state(false);
  let showSlowMessage = $state(false);

  $effect(() => {
    if (load) {
      visible = false;
      appeared = false;

      // Defer the bar so sub-100ms loads never flash. Add `.appear` on the
      // next frame so the CSS transition from width:0 → 90% actually fires.
      let appearFrame;
      const appearTimer = setTimeout(() => {
        visible = true;
        appearFrame = requestAnimationFrame(() => {
          appeared = true;
        });
      }, 100);
      const slowTimer = setTimeout(() => {
        showSlowMessage = true;
      }, 5000);
      return () => {
        clearTimeout(appearTimer);
        cancelAnimationFrame(appearFrame);
        clearTimeout(slowTimer);
        showSlowMessage = false;
      };
    }

    const hideTimer = setTimeout(() => {
      visible = false;
    }, 220);
    return () => clearTimeout(hideTimer);
  });
</script>

{#if visible}
  <div
    class={['tessera-loading-bar', { appear: appeared, complete: !load }]}
    aria-hidden="true"
  >
    <div class="tessera-loading-bar-fill"></div>
  </div>
{/if}
<!-- Always rendered: screen readers can miss text that arrives with its region. -->
<div role="status">
  {#if showSlowMessage}
    <p class="tessera-loading-bar-message">Still loading…</p>
  {/if}
</div>
