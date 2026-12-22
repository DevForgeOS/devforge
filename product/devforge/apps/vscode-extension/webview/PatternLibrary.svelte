<script lang="ts">
  import { createEventDispatcher } from 'svelte';
  import { getInteraction } from '../../../packages/interaction/catalog.js';

  /** Only list learning experiences the VS Code host can actually show. */
  const supportedIds = [
    'did-you-know.undo',
    'did-you-know.semantic-rename',
    'knowledge-drop.find-replace',
    'knowledge-drop.review-document'
  ] as const;
  type LearningId = typeof supportedIds[number];
  const entries = supportedIds.map(id => getInteraction(id));
  const dispatch = createEventDispatcher<{ select: LearningId; close: void }>();
  let filter: 'all' | 'did_you_know' | 'knowledge_drop' = 'all';
  $: visible = entries.filter(entry => filter === 'all' || entry.type === filter);
  function select(id: string) {
    if (supportedIds.includes(id as LearningId)) dispatch('select', id as LearningId);
  }
</script>

<div class="library-heading">
  <div><p class="kicker">LEARN AT YOUR OWN PACE</p><h2 id="library-title">Your learning library</h2><p class="intro">Short, practical explanations for the tools you're already using.</p></div>
  <button class="close" type="button" aria-label="Close learning library" on:click={() => dispatch('close')}>×</button>
</div>
<div class="filters" role="group" aria-label="Filter learning experiences">
  <button type="button" aria-pressed={filter === 'all'} on:click={() => filter = 'all'}>All</button>
  <button type="button" aria-pressed={filter === 'did_you_know'} on:click={() => filter = 'did_you_know'}>Did you know?</button>
  <button type="button" aria-pressed={filter === 'knowledge_drop'} on:click={() => filter = 'knowledge_drop'}>Knowledge drops</button>
</div>
<div class="items" aria-live="polite">
  {#each visible as entry (entry.id)}
    <article class="item">
      <div class="item-icon" aria-hidden="true">{entry.type === 'did_you_know' ? '✦' : '✳'}</div>
      <div class="item-content">
        <span class="type">{entry.type === 'did_you_know' ? 'DID YOU KNOW?' : 'KNOWLEDGE DROP'}</span>
        <h3>{entry.title.replace(/^Did you know\?\s*/i, '').replace(/^KnowledgeDrop:\s*/i, '')}</h3>
        <p>{entry.summary}</p>
        <button type="button" class="open" on:click={() => select(entry.id)}>Explore <span aria-hidden="true">→</span><span class="sr-only"> {entry.title}</span></button>
      </div>
    </article>
  {/each}
</div>
<p class="note">These lessons explain an idea. Opening one won't change your files.</p>

<style>
  .library-heading{display:flex;justify-content:space-between;gap:20px;align-items:flex-start}.kicker,.type{font-size:10px;font-weight:700;letter-spacing:.13em;color:#beb1ff}.kicker{margin:0 0 9px}.library-heading h2{font-size:26px;letter-spacing:-.035em;margin:0}.intro,.note{color:#aeb6c9;line-height:1.6}.intro{margin:7px 0 0}.close{border:1px solid #ffffff35;background:transparent;color:#d1d5e3;width:30px;height:30px;border-radius:50%;font-size:20px;cursor:pointer;flex:0 0 auto}.filters{display:flex;gap:8px;flex-wrap:wrap;margin:23px 0 18px}.filters button{background:#171c2b;border:1px solid #ffffff24;color:#c7cddd;padding:8px 11px;border-radius:7px;cursor:pointer}.filters button[aria-pressed="true"]{border-color:#b7a7ff;background:#54487d66;color:#f1edff}.items{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.item{display:flex;gap:13px;border:1px solid #ffffff18;border-radius:10px;background:#1d2231;padding:17px;min-width:0}.item-icon{height:34px;width:34px;display:grid;place-items:center;flex:0 0 auto;border-radius:10px;background:#a28df22b;color:#d5c9ff;font-size:20px}.item-content{min-width:0}.type{font-size:9px}.item h3{font-size:15px;margin:6px 0;line-height:1.35}.item p{font-size:12px;line-height:1.55;color:#adb6c8;margin:0 0 12px}.open{border:0;background:transparent;padding:0;color:#c8bbff;font-weight:650;cursor:pointer;text-align:left}.open:hover{text-decoration:underline}.open span:first-child{margin-left:5px}.note{font-size:12px;margin:18px 0 0}.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}@media(max-width:620px){.items{grid-template-columns:1fr}.library-heading h2{font-size:22px}}
</style>
