<script>
  let { error } = $props();
</script>

<div class="tessera-error">
  <div role="alert">
    <h1>This course couldn't start</h1>
    <p>
      Close this window and open the course again from where you launched it. If
      it keeps happening, contact your course provider.
    </p>
  </div>
  <details>
    <summary>Technical details</summary>
    <p><small>{String(error)}</small></p>
  </details>
</div>
