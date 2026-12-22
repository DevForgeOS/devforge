<script context="module" lang="ts">
  export type PreviewBlock = { kind: 'heading' | 'paragraph' | 'list' | 'quote' | 'code'; text: string; offset: number; level?: number };

  /** A deliberately small, text-only Markdown view. No document HTML is executed. */
  export function parsePreview(source: string): PreviewBlock[] {
    const blocks: PreviewBlock[] = [];
    let offset = 0;
    let fence: { marker: string; text: string[]; offset: number } | undefined;
    for (const part of source.match(/[^\n]*(?:\n|$)/g) ?? []) {
      if (!part) continue;
      const line = part.endsWith('\n') ? part.slice(0, -1).replace(/\r$/, '') : part;
      const codeFence = /^\s*(`{3,}|~{3,})/.exec(line);
      if (fence) {
        if (codeFence && codeFence[1][0] === fence.marker[0] && codeFence[1].length >= fence.marker.length && /^\s*(?:`+|~+)\s*$/.test(line)) {
          blocks.push({ kind: 'code', text: fence.text.join('\n'), offset: fence.offset }); fence = undefined;
        } else fence.text.push(line);
      } else if (codeFence) {
        fence = { marker: codeFence[1], text: [], offset };
      } else {
        const heading = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
        const list = /^\s*(?:[-*+]\s+|\d+[.)]\s+)(.*)$/.exec(line);
        const quote = /^\s*>\s?(.*)$/.exec(line);
        if (heading) blocks.push({ kind: 'heading', text: heading[2], level: heading[1].length, offset });
        else if (list) blocks.push({ kind: 'list', text: list[1], offset });
        else if (quote) blocks.push({ kind: 'quote', text: quote[1], offset });
        else if (line.trim()) blocks.push({ kind: 'paragraph', text: line, offset });
      }
      offset += part.length;
    }
    if (fence) blocks.push({ kind: 'code', text: fence.text.join('\n'), offset: fence.offset });
    return blocks;
  }
</script>

<script lang="ts">
  export let blocks: PreviewBlock[] = [];
</script>

<div class="preview" aria-label="Document reading view">
  {#if !blocks.length}<p class="empty">This document is empty. Switch to Edit to start writing.</p>{/if}
  {#each blocks as block}
    {#if block.kind === 'heading'}
      <svelte:element this={'h' + block.level} data-heading-offset={block.offset}>{block.text}</svelte:element>
    {:else if block.kind === 'list'}<div class="list-item"><span aria-hidden="true">•</span><span>{block.text}</span></div>
    {:else if block.kind === 'quote'}<blockquote>{block.text}</blockquote>
    {:else if block.kind === 'code'}<pre><code>{block.text}</code></pre>
    {:else}<p>{block.text}</p>{/if}
  {/each}
</div>

<style>
  .preview{height:100%;overflow:auto;background:#10151f;padding:24px clamp(20px,5vw,56px) 48px;color:#d8deeb;line-height:1.7;overflow-wrap:anywhere}
  .preview :is(h1,h2,h3,h4,h5,h6){color:#f4f2ff;line-height:1.25;letter-spacing:-.025em;margin:1.45em 0 .55em;scroll-margin-top:20px}
  .preview h1{font-size:25px;margin-top:0}.preview h2{font-size:20px}.preview h3{font-size:17px}.preview h4,.preview h5,.preview h6{font-size:15px}
  .preview p{margin:0 0 .8em;white-space:pre-wrap}.list-item{display:flex;gap:11px;margin:.35em 0}.list-item>span:first-child{color:#bcaaff}
  blockquote{margin:1em 0;padding:.2em 0 .2em 16px;border-left:3px solid #9b8be0;color:#bfc7da}pre{white-space:pre-wrap;background:#1a2030;border:1px solid #ffffff20;padding:15px;border-radius:8px;overflow:auto;font:12px/1.6 var(--vscode-editor-font-family,monospace)}.empty{color:#a9b1c2}
</style>
