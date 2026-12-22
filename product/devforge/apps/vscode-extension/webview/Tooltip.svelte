<script lang="ts">
  /** An informational tooltip: no action is performed by opening it. */
  export let id: string;
  export let label: string;
  export let text: string;

  let hovered = false;
  let focused = false;
  let pinned = false;
  let suppressed = false;
  $: visible = !suppressed && (hovered || focused || pinned);

  export function show() { suppressed = false; pinned = true; }
  export function hide() { pinned = false; suppressed = true; }
  function resetWhenOutside() {
    if (!focused && !hovered && !pinned) suppressed = false;
  }
  function toggle() {
    if (pinned) hide();
    else show();
  }
  function keydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && visible) { event.preventDefault(); event.stopPropagation(); hide(); }
  }
</script>

<span class="tooltip-anchor" role="presentation" on:pointerenter={() => { hovered = true; }} on:pointerleave={() => { hovered = false; resetWhenOutside(); }}>
  <button type="button" class="tooltip-trigger" aria-label={label} aria-describedby={visible ? id : undefined}
    on:focus={() => { focused = true; }} on:blur={() => { focused = false; resetWhenOutside(); }}
    on:keydown={keydown} on:click={toggle}>?</button>
  {#if visible}<span class="tooltip-content" role="tooltip" {id}>{text}</span>{/if}
</span>

<style>
  .tooltip-anchor{position:relative;display:inline-flex;flex:0 0 auto;align-self:flex-start}
  .tooltip-trigger{border:1px solid #ffffff35;border-radius:50%;width:27px;height:27px;color:#d2d6e5;background:transparent;cursor:pointer;font:inherit}
  .tooltip-trigger:hover,.tooltip-trigger:focus-visible{border-color:#b7a8ff;color:#fff;outline:2px solid #ab9bff;outline-offset:3px}
  .tooltip-content{position:absolute;z-index:5;top:calc(100% + 9px);right:0;width:min(260px,75vw);padding:11px 13px;border:1px solid #ffffff35;border-radius:8px;background:#30394d;color:#f4f6fc;box-shadow:0 8px 24px #0008;font-size:12px;line-height:1.5;text-align:left}
</style>
