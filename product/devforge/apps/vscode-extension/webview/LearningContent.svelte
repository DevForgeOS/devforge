<script lang="ts">
  import { createEventDispatcher } from 'svelte';
  import { getInteraction, type InteractionId } from '../../../packages/interaction/catalog.js';

  export let interactionId: InteractionId;
  const dispatch = createEventDispatcher<{ close: void }>();
  let step = 0;
  let previousId: InteractionId;
  $: if (interactionId !== previousId) { previousId = interactionId; step = 0; }
  $: learning = getInteraction(interactionId);
  $: total = Math.max(1, learning.steps?.length ?? 0);
  function next() { if (step + 1 < total) step++; else dispatch('close'); }
</script>

<div class="learning-top"><div class="learning-symbol">✦</div><button class="icon-button" aria-label="Close learning dialog" on:click={() => dispatch('close')}>×</button></div>
<div class="eyebrow"><span></span> {learning.type === 'did_you_know' ? 'DID YOU KNOW?' : 'KNOWLEDGE DROP'}</div>
<h2 id="learning-title">{learning.title.replace(/^Did you know\?\s*/i, '').replace(/^KnowledgeDrop:\s*/i, '')}</h2>
<p class="learning-summary">{learning.summary}</p>
{#if learning.steps?.length}<div class="step"><span>0{step + 1}</span><div><h3>{learning.steps[step].title}</h3><p>{learning.steps[step].body}</p></div></div>{/if}
<div class="learning-footer"><span aria-live="polite">{step + 1} / {total}</span><div>{#if step > 0}<button class="ghost-button" on:click={() => step--}>← Back</button>{/if}<button class="primary-button" on:click={next}>{step + 1 < total ? 'Next' : 'Got it'} <span>→</span></button></div></div>

<style>
  .learning-top{display:flex;justify-content:space-between;margin-bottom:22px}.learning-symbol{width:46px;height:46px;border-radius:12px;display:grid;place-items:center;background:#a28df22b;color:#d1c5ff;font-size:22px}
  .icon-button{border:1px solid #ffffff25;border-radius:50%;width:27px;height:27px;color:#b9bdd0;background:transparent;font-size:21px;line-height:1;cursor:pointer}
  .eyebrow{font-size:10px;font-weight:700;letter-spacing:.14em;color:#aaa1d1}.eyebrow span{display:inline-block;width:16px;height:2px;background:#b19fff;vertical-align:middle;margin-right:8px}
  h2{font-size:25px;letter-spacing:-.035em;margin:12px 0 6px}.learning-summary,.step p{color:#adb4c5;line-height:1.7}.step{display:flex;gap:16px;background:#10151f;border:1px solid #ffffff16;border-radius:10px;padding:18px;margin-top:20px}.step>span{color:#b8a8ff;font-weight:700}.step h3{font-size:15px;margin:0}.step p{font-size:13px;margin:7px 0 0}
  .learning-footer{border-top:1px solid #ffffff16;margin-top:24px;padding-top:17px;display:flex;align-items:center;justify-content:space-between;color:#9da5b6;font-size:12px}.learning-footer>div{display:flex;gap:8px}.ghost-button,.primary-button{border-radius:7px;padding:11px 15px;font-weight:650;border:1px solid transparent;cursor:pointer}.ghost-button{background:transparent;color:#cdd0dc;border-color:#ffffff22}.primary-button{background:#b3a4ff;color:#151222}.primary-button:hover{background:#ccbeff}.primary-button span{margin-left:18px}
</style>
