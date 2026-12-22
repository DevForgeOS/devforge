<script lang="ts">
  import { onMount, tick } from 'svelte';
  import Tooltip from './Tooltip.svelte';
  import LearningContent from './LearningContent.svelte';
  import PatternLibrary from './PatternLibrary.svelte';
  import MarkdownPreview, { parsePreview } from './MarkdownPreview.svelte';

  type VscodeApi = { postMessage(message: object): void };
  declare function acquireVsCodeApi(): VscodeApi;
  let vscode: VscodeApi;
  let workspace = 'Your workspace';
  let editor = 'VS Code';
  let query = '';
  let replacement = '';
  let status = '';
  let error = '';
  let documentUri = '';
  let documentText = '';
  let savedText = '';
  let documentVersion = 0;
  let documentPurpose = '';
  let documentTitle = '';
  let documentRequestId: string | undefined;
  let saving = false;
  let confirmDiscard = false;
  let reviewDialog: HTMLDialogElement;
  let editorInput: HTMLTextAreaElement;
  let previewContainer: HTMLDivElement;
  let reviewMode: 'read' | 'edit' = 'read';
  let learningDialog: HTMLDialogElement;
  let libraryDialog: HTMLDialogElement;
  let guideDialog: HTMLDialogElement;
  let learningId: 'did-you-know.undo' | 'did-you-know.semantic-rename' | 'knowledge-drop.find-replace' | 'knowledge-drop.review-document' = 'did-you-know.undo';
  let learningSession = 0;
  let pendingLearning: (typeof learningId)[] = [];
  let guideQueue: { query: string; replacement?: string }[] = [];
  let guideQuery = '';
  let guideReplacement: string | undefined;
  let replaceDialog: HTMLDialogElement;
  let scope = '';
  let replaceBusy = false;
  let scanProgress = '';
  let replaceError = '';
  let replacePreview: { id: string; query: string; replacement: string; incomplete: boolean; skipped: number; excluded: number; matches: number; files: {path: string; count: number}[] } | undefined;
  let replaceFile: { id: string; index: number; path: string; count: number; before: string; after: string } | undefined;
  let replaceConfirm = false;
  let replaceConfirmFile = false;
  let changeIndex = 0;

  $: changed = documentText !== savedText;
  $: changeParts = replaceFile && replacePreview ? replaceFile.before.split(replacePreview.query) : [];
  $: changeBefore = changeParts[changeIndex] ?? '';
  $: changeAfter = changeParts[changeIndex + 1] ?? '';
  $: previewBlocks = parsePreview(documentText);
  $: sections = previewBlocks.filter(block => block.kind === 'heading').slice(0, 100).map(block => ({ title: block.text, offset: block.offset, level: block.level ?? 1 }));

  function send(message: object) { vscode?.postMessage(message); }
  function fileName(uri: string) {
    try { return decodeURIComponent(new URL(uri).pathname.split('/').pop() ?? uri); } catch { return uri; }
  }
  function reviewClose() {
    if (saving) return;
    if (changed && !confirmDiscard) { confirmDiscard = true; return; }
    confirmDiscard = false;
    reviewDialog?.close();
    send({ type: 'closeReview', uri: documentUri, changed: false });
  }
  function showNextDialog() {
    if (reviewDialog.open || learningDialog.open || guideDialog.open || libraryDialog.open) return;
    if (pendingLearning.length) {
      learningId = pendingLearning[0]; pendingLearning = pendingLearning.slice(1);
      learningSession++; learningDialog.showModal();
    }
    else if (guideQueue.length) {
      const next = guideQueue[0]; guideQueue = guideQueue.slice(1);
      guideQuery = next.query; guideReplacement = next.replacement; guideDialog.showModal();
    }
  }
  function save() {
    if (!documentUri || saving) return;
    saving = true; error = '';
    send({ type: 'saveDocument', uri: documentUri, content: documentText, version: documentVersion, requestId: documentRequestId });
  }
  function search() {
    if (!query.trim()) { error = 'Enter text to find first.'; return; }
    error = ''; send({ type: 'nativeSearch', query, replace: replacement });
  }
  function previewReplace() {
    if (!query) { replaceError = 'Enter the text to find.'; return; }
    replaceError = ''; replacePreview = undefined; replaceFile = undefined; replaceConfirm = false; replaceConfirmFile = false; replaceBusy = true; scanProgress = 'Preparing scan…';
    send({ type: 'replacePreviewRequest', query, replacement, scope });
  }
  function chooseReplaceFile(index: number) {
    if (!replacePreview || index < 0 || index >= replacePreview.files.length) return;
    replaceConfirmFile = false; replaceFile = undefined; send({ type: 'replaceFile', id: replacePreview.id, index });
  }
  async function jumpToChange(index: number) {
    if (!replaceFile || index < 0 || index >= replaceFile.count) return;
    changeIndex = index;
    await tick();
    document.getElementById(`removed-change-${index}`)?.scrollIntoView({ block: 'center', inline: 'nearest' });
    document.getElementById(`added-change-${index}`)?.scrollIntoView({ block: 'center', inline: 'nearest' });
  }
  function invalidateReplace() {
    if (replacePreview) send({type: 'replaceCancel', id: replacePreview.id});
    replacePreview = undefined; replaceFile = undefined; replaceConfirm = false;
  }
  function showLearning(id: typeof learningId) {
    learningId = id; learningSession++; learningDialog.showModal();
  }
  function openLibraryLesson(id: typeof learningId) {
    libraryDialog.close();
    showLearning(id);
  }
  function openGuidedSearch() {
    query = guideQuery; replacement = guideReplacement ?? '';
    send({ type: 'nativeSearch', query: guideQuery, replace: guideReplacement });
    guideDialog.close();
  }
  async function jumpTo(offset: number) {
    if (reviewMode === 'read') {
      await tick();
      previewContainer?.querySelector(`[data-heading-offset="${offset}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    } else {
      editorInput.focus(); editorInput.setSelectionRange(offset, offset);
      const line = documentText.slice(0, offset).split('\n').length - 1;
      const lines = Math.max(1, documentText.split('\n').length);
      editorInput.scrollTop = Math.max(0, (editorInput.scrollHeight * line / lines) - 32);
    }
  }
  function jump(event: Event) {
    const value = (event.currentTarget as HTMLSelectElement).value;
    if (!value) return;
    void jumpTo(Number(value));
  }
  function handleKey(event: KeyboardEvent) {
    if (reviewDialog?.open && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); save(); }
  }
  onMount(() => {
    vscode = acquireVsCodeApi();
    const onMessage = async (event: MessageEvent) => {
      const message = event.data;
      if (!message || typeof message !== 'object' || typeof message.type !== 'string') return;
      if (message.type === 'capabilities') {
        workspace = typeof message.workspaceName === 'string' ? message.workspaceName : workspace;
        editor = typeof message.editorName === 'string' ? message.editorName : editor;
      } else if (message.type === 'document' && typeof message.uri === 'string' && typeof message.content === 'string' && Number.isInteger(message.version)) {
        documentUri = message.uri; documentText = message.content; savedText = message.content; documentVersion = message.version;
        documentRequestId = typeof message.requestId === 'string' ? message.requestId : undefined;
        documentTitle = typeof message.title === 'string' ? message.title : fileName(message.uri);
        documentPurpose = typeof message.purpose === 'string' ? message.purpose : 'Read, edit, and save when you’re ready.';
        confirmDiscard = false; saving = false; error = ''; reviewMode = 'read';
        await tick(); if (!reviewDialog.open) reviewDialog.showModal();
      } else if (message.type === 'saved' && message.uri === documentUri && Number.isInteger(message.version)) {
        documentVersion = message.version; savedText = documentText; saving = false; confirmDiscard = false;
        status = 'Saved to your workspace.';
      } else if (message.type === 'error' && typeof message.message === 'string') {
        saving = false; replaceBusy = false; replaceError = message.message; error = message.message;
      } else if (message.type === 'replaceStart') {
        query = message.query; replacement = message.replacement; scope = message.scope;
        replaceBusy = true; replaceError = ''; scanProgress = 'Preparing scan…'; replacePreview = undefined; replaceFile = undefined;
        await tick(); if (!replaceDialog.open) replaceDialog.showModal();
      } else if (message.type === 'replaceProgress') {
        scanProgress = `Scanned ${message.scanned} of ${message.total} files`;
      } else if (message.type === 'replacePreview' && message.preview) {
        replaceBusy = false; replaceError = ''; replaceConfirm = false; replacePreview = message.preview;
        query = message.preview.query; replacement = message.preview.replacement; scope = message.preview.scope;
        await tick(); if (!replaceDialog.open) replaceDialog.showModal();
        if (replacePreview?.files.length) chooseReplaceFile(0); else replaceFile = undefined;
      } else if (message.type === 'replaceFile' && message.file?.id === replacePreview?.id) {
        replaceFile = message.file;
        changeIndex = 0; await jumpToChange(0);
      } else if (message.type === 'replaceApplied') {
        replaceBusy = false; replacePreview = undefined; replaceFile = undefined; replaceConfirm = false;
        if (message.outcome.status === 'applied') { replaceError = ''; status = `Applied ${message.outcome.matches} replacements in ${message.outcome.files} files.${message.outcome.remainingFiles ? ` ${message.outcome.remainingFiles} files were not applied; preview again to continue.` : ''} Check VS Code for unsaved changes.`; replaceDialog.close(); }
        else replaceError = 'The editor could not verify every change. Inspect the files in VS Code.';
      } else if (message.type === 'operation' && typeof message.message === 'string') {
        status = message.message; error = '';
      } else if (message.type === 'learning' && message.interaction && ['did-you-know.undo', 'did-you-know.semantic-rename', 'knowledge-drop.find-replace', 'knowledge-drop.review-document'].includes(message.interaction.id)) {
        const requestedId: typeof learningId = message.interaction.id;
        await tick();
        if (!learningDialog.open && !reviewDialog.open && !guideDialog.open && !libraryDialog.open) showLearning(requestedId);
        else if (pendingLearning.length < 16) {
          pendingLearning = [...pendingLearning, requestedId];
          status = 'A learning request is ready when you finish the current dialog.';
        } else status = 'The learning queue is full. Finish the open lessons before requesting more.';
      } else if (message.type === 'searchGuide' && typeof message.query === 'string' && message.query.length > 0 && message.query.length <= 4096 && (message.replacement === undefined || (typeof message.replacement === 'string' && message.replacement.length <= 4096))) {
        if (guideQueue.length >= 16) { status = 'The guided-search queue is full. Finish the open guides before requesting more.'; return; }
        guideQueue = [...guideQueue, { query: message.query, replacement: message.replacement }];
        await tick();
        if (!guideDialog.open && !reviewDialog.open && !learningDialog.open && !libraryDialog.open) showNextDialog();
        else status = 'A guided search is ready when you finish the current dialog.';
      }
    };
    window.addEventListener('message', onMessage);
    send({ type: 'ready' });
    return () => window.removeEventListener('message', onMessage);
  });
</script>

<svelte:window on:keydown={handleKey} />
<div class="app-shell">
  <header class="topbar">
    <div class="brand"><span class="brand-mark">D<span>✦</span></span><div><strong>DevForge</strong><small>YOUR DEVELOPMENT SPACE</small></div></div>
    <div class="top-right"><span class="workspace-name"><span class="online-dot"></span>{workspace}</span><span class="editor-tag">{editor}</span></div>
  </header>

  <main>
    <div class="intro">
      <div class="eyebrow"><span></span> YOUR WORK, MADE CLEARER</div>
      <h1>Build with understanding.</h1>
      <p>Bring your work forward, see what’s happening, and learn the tools as you go.</p>
    </div>

    {#if error}<div class="notice error" role="alert"><strong>Couldn’t complete that.</strong> {error}<button aria-label="Dismiss error" on:click={() => error = ''}>×</button></div>{/if}
    {#if status}<div class="notice success" role="status">✓ &nbsp;{status}<button aria-label="Dismiss message" on:click={() => status = ''}>×</button></div>{/if}

    <div class="workspace-grid">
      <section class="primary">
        <div class="section-label"><span>WORK WITH YOUR PROJECT</span><span>01 — 02</span></div>
        <div class="action-card review-card">
          <div class="card-icon lilac">▤</div>
          <div class="card-copy"><div class="card-kicker">REVIEW &amp; REFINE</div><h2>Bring a document forward</h2><p>Open a plan, decision record, or other workspace file in a focused view. Navigate by heading, make edits, and save them directly to your project.</p>
            <button class="primary-button" on:click={() => send({ type: 'openDocument' })}>Choose a document <span>→</span></button>
            <button class="inline-lesson" on:click={() => showLearning('knowledge-drop.review-document')}>Learn about document review →</button>
          </div>
          <Tooltip id="review-tip" label="Help with document review" text="Open a workspace file, navigate its headings, edit and save. You decide when to save." />
        </div>

        <div class="action-card search-card">
          <div class="card-icon cyan">⌕</div>
          <div class="card-copy"><div class="card-kicker">FIND &amp; REPLACE</div><h2>Explore your codebase</h2><p>Open the editor’s workspace search with your terms ready. Review matches in the IDE before you make changes.</p>
            <div class="fields"><label><span>Find</span><input placeholder="Text to find" bind:value={query} on:keydown={event => event.key === 'Enter' && search()} /></label><label><span>Replace with <em>optional</em></span><input placeholder="Replacement text" bind:value={replacement} on:keydown={event => event.key === 'Enter' && search()} /></label></div>
            <button class="primary-button" on:click={search}>Review in VS Code search <span>↗</span></button>
            <button class="secondary-button" on:click={() => { replaceDialog.showModal(); previewReplace(); }}>DevForge detailed preview <span>→</span></button>
            <button class="inline-lesson" on:click={() => showLearning('knowledge-drop.find-replace')}>Learn about Find and Replace →</button>
          </div>
          <Tooltip id="search-tip" label="Help with Find and Replace" text="Search finds matching text. Review the matches in your editor before choosing whether to replace anything." />
        </div>
      </section>

      <aside>
        <div class="section-label"><span>LEARN AS YOU GO</span><span>✦</span></div>
        <div class="knowledge-card"><div class="knowledge-top"><span class="spark">✦</span><span class="pill">DID YOU KNOW?</span></div><h3>Your editor remembers.</h3><p>Undo lets you step back through editor changes. It’s a useful way to explore while staying in control.</p><button class="text-link" on:click={() => showLearning('did-you-know.undo')}>A little more about Undo <span>→</span></button></div>
        <div class="lesson-card"><div class="lesson-icon">✳</div><div><span class="card-kicker">KNOWLEDGE DROP</span><h3>Find it. Understand it.</h3><p>Learn how to review matching text before applying a replacement.</p><button class="text-link" on:click={() => showLearning('knowledge-drop.find-replace')}>Explore this lesson <span>→</span></button></div></div>
        <button class="library-link" type="button" on:click={() => libraryDialog.showModal()}>Browse the learning library <span>→</span></button>
        <div class="small-note"><span>◉</span><p><strong>Your IDE does the work.</strong><br />DevForge connects you to the tools already in your editor.</p></div>
      </aside>
    </div>
    <footer><span>DEVFORGE</span><span>A little more clarity, one step at a time.</span></footer>
  </main>
</div>

<dialog class="replace-dialog" bind:this={replaceDialog} on:close={() => { if (replaceBusy) send({type: 'replaceScanCancel'}); else if (replacePreview) send({type: 'replaceCancel', id: replacePreview.id}); replacePreview = undefined; replaceFile = undefined; replaceBusy = false; }} aria-labelledby="replace-title">
  <div class="modal-heading"><div><div class="eyebrow"><span></span> WORKSPACE REVIEW</div><h2 id="replace-title">Find and replace with confidence</h2><p>Preview exact text changes across your project before anything is edited.</p></div><button class="icon-button" aria-label="Close replacement review" on:click={() => replaceDialog.close()}>×</button></div>
  <div class="replace-body">
    <div class="replace-fields"><label>Find <input bind:value={query} disabled={replaceBusy} on:input={invalidateReplace} /></label><label>Replace with <input bind:value={replacement} disabled={replaceBusy} on:input={invalidateReplace} /></label><label>Limit to file or folder <input placeholder="Entire project" bind:value={scope} disabled={replaceBusy} on:input={invalidateReplace} /></label><button class="secondary-button" disabled={replaceBusy} on:click={previewReplace}>{replaceBusy ? 'Scanning…' : 'Refresh preview'}</button></div>
    <p class="replace-hint">Exact, case-sensitive text. Leave the scope empty for the whole project. Applied changes appear in the editor; VS Code Auto Save may save them.</p>
    {#if replaceBusy}<p role="status">{scanProgress} <button class="ghost-button" on:click={() => send({type: 'replaceScanCancel'})}>Cancel scan</button></p>{/if}
    {#if replaceError}<div class="notice error" role="alert">{replaceError}</div>{/if}
    {#if replacePreview}
      <div class="replace-summary" role="status"><strong>{replacePreview.matches} matches</strong> across <strong>{replacePreview.files.length} files</strong>. No files changed. {#if replacePreview.excluded}<span>{replacePreview.excluded} binary, non-UTF-8, or private session files excluded.</span>{/if}{#if replacePreview.incomplete || replacePreview.skipped}<span>Scan incomplete: {replacePreview.skipped} files could not be scanned{replacePreview.incomplete ? '; a scan limit was reached' : ''}. Narrow the scope before applying.</span>{/if}</div>
      {#if replacePreview.files.length}
        <div class="replace-layout"><nav aria-label="Files with matches"><strong>FILES</strong>{#each replacePreview.files as file, index}<button class:selected={replaceFile?.index === index} title={file.path} on:click={() => chooseReplaceFile(index)}><span class="file-name">{file.path.split('/').pop()}</span><small>{file.count} {file.count === 1 ? 'change' : 'changes'}</small></button>{/each}</nav>
          <section class="replace-detail">{#if replaceFile}<div class="replace-file-title"><strong>{replaceFile.path}</strong><span>File {replaceFile.index + 1} of {replacePreview.files.length}</span></div><button class="ghost-button" on:click={() => send({ type: 'replaceNativeDiff', id: replaceFile!.id, index: replaceFile!.index })}>Open VS Code diff ↗</button><div class="replace-nav" aria-label="Changes in this file"><button class="ghost-button" disabled={changeIndex === 0} on:click={() => jumpToChange(changeIndex - 1)}>← Previous change</button><span>Change {changeIndex + 1} of {replaceFile.count}</span><button class="ghost-button" disabled={changeIndex + 1 >= replaceFile.count} on:click={() => jumpToChange(changeIndex + 1)}>Next change →</button></div><p class="change-explanation">Showing one change with nearby text. Use the arrows to review each change, or open the full VS Code diff.</p><div class="compare"><div><h3>Before · remove</h3><pre>{changeBefore.length > 200 ? '…' : ''}{changeBefore.slice(-200)}<mark id={`removed-change-${changeIndex}`} class="removed">{replacePreview.query}</mark>{changeAfter.slice(0, 200)}{changeAfter.length > 200 ? '…' : ''}</pre></div><div><h3>After · add</h3><pre>{changeBefore.length > 200 ? '…' : ''}{changeBefore.slice(-200)}<mark id={`added-change-${changeIndex}`} class="added">{replacePreview.replacement || '(removed)'}</mark>{changeAfter.slice(0, 200)}{changeAfter.length > 200 ? '…' : ''}</pre></div></div><div class="replace-nav"><button class="ghost-button" disabled={replaceFile.index === 0} on:click={() => chooseReplaceFile(replaceFile!.index - 1)}>← Previous file</button><button class="ghost-button" disabled={replaceFile.index + 1 >= replacePreview.files.length} on:click={() => chooseReplaceFile(replaceFile!.index + 1)}>Next file →</button></div>{#if replaceConfirmFile}<div class="discard" role="alert">Apply {replaceFile.count} replacements in {replaceFile.path}? <button on:click={() => { replaceBusy = true; send({type: 'replaceApply', id: replacePreview!.id, index: replaceFile!.index}); }}>Yes, apply this file</button> <button on:click={() => replaceConfirmFile = false}>Keep reviewing</button></div>{:else}<button class="secondary-button" disabled={replaceBusy || replacePreview.incomplete || replacePreview.skipped > 0} on:click={() => replaceConfirmFile = true}>Apply this file…</button>{/if}{:else}<p>Loading file…</p>{/if}</section>
        </div>
      {:else}<p>No matches found in the scanned files.</p>{/if}
      {#if replaceConfirm}<div class="discard" role="alert">Apply all {replacePreview.matches} replacements in {replacePreview.files.length} files? <button on:click={() => { replaceBusy = true; send({type: 'replaceApply', id: replacePreview!.id}); }}>Yes, apply these changes</button> <button on:click={() => replaceConfirm = false}>Keep reviewing</button></div>{/if}
      <div class="modal-footer"><button class="ghost-button" on:click={search}>Open VS Code search ↗</button><button class="primary-button" disabled={replaceBusy || replacePreview.incomplete || replacePreview.skipped > 0 || !replacePreview.files.length} on:click={() => replaceConfirm = true}>Apply all reviewed changes</button></div>
    {/if}
  </div>
</dialog>

<dialog class="review-dialog" bind:this={reviewDialog} on:cancel|preventDefault={reviewClose} on:close={showNextDialog} aria-labelledby="review-title">
  <div class="modal-heading"><div><div class="eyebrow"><span></span> YOUR REVIEW SPACE</div><h2 id="review-title">{documentTitle || 'Review document'}</h2><p>{documentPurpose}</p></div><button class="icon-button" aria-label="Close review" on:click={reviewClose}>×</button></div>
  <div class="modal-meta"><span>▤ &nbsp;{fileName(documentUri)}</span><span class:unsaved={changed}>{changed ? '● Unsaved edits' : '✓ In sync with editor'}</span></div>
  {#if error}<div class="notice error" role="alert">{error}</div>{/if}
  {#if status}<div class="notice success" role="status">{status}</div>{/if}
  <div class="review-layout">
    <aside class="outline"><div class="section-label"><span>IN THIS DOCUMENT</span><span>{sections.length} sections</span></div>{#if sections.length}<label class="sr-only" for="section-select">Jump to section</label><select id="section-select" on:change={jump}><option value="">Jump to a heading…</option>{#each sections as section}<option value={String(section.offset)}>{section.title}</option>{/each}</select><div class="outline-list">{#each sections as section}<button class:nested={section.level > 1} on:click={() => jumpTo(section.offset)}>{section.title}</button>{/each}</div>{:else}<p>No headings yet. Add Markdown headings to make this document easier to navigate.</p>{/if}<div class="outline-tip">✦ <strong>Take your time.</strong> Switch to Edit to make changes, then save when you’re ready.</div></aside>
    <div class="document-area"><div class="document-bar"><span>DOCUMENT</span><div class="view-switch" role="group" aria-label="Document view"><button aria-pressed={reviewMode === 'read'} on:click={() => reviewMode = 'read'}>Read</button><button aria-pressed={reviewMode === 'edit'} on:click={() => reviewMode = 'edit'}>Edit</button></div></div>{#if reviewMode === 'read'}<div class="preview-container" bind:this={previewContainer}><MarkdownPreview blocks={previewBlocks} /></div>{:else}<label class="sr-only" for="document-content">Document contents</label><textarea id="document-content" bind:this={editorInput} bind:value={documentText} disabled={saving} spellcheck="false"></textarea>{/if}</div>
  </div>
  {#if confirmDiscard}<div class="discard" role="alert">You have unsaved edits. Close again to discard them, or keep editing. <button on:click={() => confirmDiscard = false}>Keep editing</button></div>{/if}
  <div class="modal-footer"><button class="ghost-button" on:click={reviewClose}>{confirmDiscard ? 'Discard & close' : 'Close'}</button><div class="footer-actions"><span>Changes are checked against the editor before saving.</span><button class="primary-button" disabled={saving} on:click={save}>{saving ? 'Saving…' : 'Save changes'} <span>↗</span></button></div></div>
</dialog>

<dialog class="learning-dialog" bind:this={learningDialog} on:close={showNextDialog} aria-labelledby="learning-title">
  {#key learningSession}<LearningContent interactionId={learningId} on:close={() => learningDialog.close()} />{/key}
</dialog>

<dialog class="library-dialog" bind:this={libraryDialog} on:close={showNextDialog} aria-labelledby="library-title">
  <PatternLibrary on:close={() => libraryDialog.close()} on:select={event => openLibraryLesson(event.detail)} />
</dialog>

<dialog class="guide-dialog" bind:this={guideDialog} on:close={showNextDialog} aria-labelledby="guide-title">
  <div class="guide-heading"><div><div class="eyebrow"><span></span> GUIDED IDE ACTION</div><h2 id="guide-title">Find and Replace, together</h2></div><button class="icon-button" aria-label="Close guided search" on:click={() => guideDialog.close()}>×</button></div>
  <p>An assistant suggested a workspace search. Open it in your editor, look through the matches, and decide what to do next.</p>
  <div class="guide-terms"><div><strong>Find</strong><code>{guideQuery}</code></div>{#if guideReplacement !== undefined}<div><strong>Replace with</strong><code>{guideReplacement || '(empty text)'}</code></div>{/if}</div>
  <div class="guide-callout">Opening search does not change your files. Replacement happens only if you choose it in the editor.</div>
  <div class="guide-footer"><button class="ghost-button" on:click={() => guideDialog.close()}>Not now</button><button class="primary-button" on:click={openGuidedSearch}>Open native search <span>↗</span></button></div>
</dialog>

<style>
  .replace-dialog{width:min(1200px,95vw);max-width:none;max-height:92vh;overflow:auto}.replace-body{padding:0 28px 20px}.replace-fields{display:grid;grid-template-columns:1fr 1fr 1fr auto;gap:10px;align-items:end}.replace-fields label{color:#ccd2df;font-size:12px}.replace-fields input{display:block;width:100%;margin-top:6px;background:#10151f;color:#fff;border:1px solid #ffffff33;border-radius:6px;padding:10px}.replace-hint{color:#a9adbf;font-size:12px}.replace-summary{padding:12px;background:#293046;border-radius:7px}.replace-summary span{display:block;color:#ffd595;margin-top:6px}.replace-layout{display:grid;grid-template-columns:240px minmax(0,1fr);border:1px solid #ffffff22;margin:14px 0;border-radius:8px;min-height:300px;max-height:48vh;overflow:hidden}.replace-layout nav{overflow:auto;background:#131722;padding:12px}.replace-layout nav strong{font-size:10px;color:#aaa1d1}.replace-layout nav button{display:block;width:100%;text-align:left;overflow-wrap:anywhere;background:transparent;color:#d5d9e6;border:0;padding:10px;border-radius:5px}.replace-layout nav button.selected{background:#40385d}.replace-layout nav small{display:block;color:#9ca6ba}.replace-detail{min-width:0;overflow:auto;padding:12px}.replace-file-title,.replace-nav{display:flex;justify-content:space-between;gap:10px;margin-bottom:10px}.compare{display:grid;grid-template-columns:1fr 1fr;gap:10px}.compare>div{min-width:0}.compare h3{font-size:12px;margin:5px 0}.compare pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:32vh;overflow:auto;background:#33212a;border-left:3px solid #f09396;padding:12px;font:12px/1.5 monospace}.compare>div+div pre{background:#19352f;border-color:#7bd9aa}.replace-nav{margin-top:12px}@media(max-width:700px){.replace-fields{grid-template-columns:1fr 1fr}.replace-layout{grid-template-columns:1fr;max-height:none}.replace-layout nav{max-height:150px}.compare{grid-template-columns:1fr}}
  :global(*){box-sizing:border-box} :global(body){margin:0;background:#10131c;color:#edf1fa;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:14px} :global(button),:global(input),:global(textarea),:global(select){font:inherit} :global(button){cursor:pointer} :global(button:focus-visible),:global(input:focus-visible),:global(select:focus-visible),:global(textarea:focus-visible){outline:2px solid #ab9bff;outline-offset:3px}
  .app-shell{min-height:100vh;background:radial-gradient(ellipse at 17% 0%,#29223f 0%,transparent 32%),radial-gradient(ellipse at 100% 80%,#142637 0%,transparent 36%),#10131c}.topbar{height:76px;border-bottom:1px solid #ffffff14;display:flex;align-items:center;justify-content:space-between;padding:0 6.3%}.brand,.top-right{display:flex;align-items:center;gap:13px}.brand-mark{width:38px;height:38px;border-radius:11px;background:#ae9bff;color:#151122;display:grid;place-items:center;font-size:22px;font-weight:800;position:relative}.brand-mark span{font-size:9px;position:absolute;right:4px;top:3px}.brand strong{display:block;font-size:17px;letter-spacing:-.4px}.brand small{font-size:9px;color:#9c9fb0;letter-spacing:.12em}.top-right{gap:12px}.workspace-name,.editor-tag{font-size:12px;color:#b4bacb;padding:8px 12px;border:1px solid #ffffff1a;border-radius:8px}.online-dot{display:inline-block;width:7px;height:7px;background:#73d7b7;border-radius:50%;margin-right:7px}
  main{max-width:1380px;margin:auto;padding:66px 6.3% 30px}.intro{margin-bottom:42px}.eyebrow,.section-label,.card-kicker{font-size:10px;font-weight:700;letter-spacing:.14em;color:#aaa1d1}.eyebrow span{display:inline-block;width:16px;height:2px;background:#b19fff;vertical-align:middle;margin-right:8px}.intro h1{font-size:clamp(32px,4.2vw,52px);letter-spacing:-.045em;line-height:1.05;margin:17px 0 12px}.intro p{font-size:16px;color:#a9adbf;margin:0}.workspace-grid{display:grid;grid-template-columns:minmax(0,1.55fr) minmax(270px,.8fr);gap:30px}.section-label{display:flex;justify-content:space-between;color:#83899d;margin:0 0 13px}.primary{min-width:0}.action-card,.knowledge-card,.lesson-card{border:1px solid #ffffff16;background:#1a1e2bd9;border-radius:14px}.action-card{display:flex;gap:18px;padding:26px;margin-bottom:16px;position:relative}.card-icon{width:46px;height:46px;flex:0 0 46px;border-radius:12px;display:grid;place-items:center;font-size:24px}.lilac{background:#9e8fee24;color:#c5b9ff}.cyan{background:#52bdc920;color:#83dce1}.card-copy{flex:1;min-width:0}.card-kicker{font-size:10px;color:#aca3d9}.card-copy h2{font-size:20px;margin:8px 0;letter-spacing:-.03em}.card-copy p,.knowledge-card p,.lesson-card p{color:#a9adbf;line-height:1.65;margin:0 0 18px;max-width:650px}.icon-button{border:1px solid #ffffff25;border-radius:50%;width:27px;height:27px;color:#b9bdd0;background:transparent;flex:0 0 auto}.icon-button:hover{border-color:#b7a8ff;color:#fff}.primary-button,.secondary-button,.ghost-button{border-radius:7px;padding:11px 15px;font-weight:650;border:1px solid transparent}.primary-button{background:#b3a4ff;color:#151222}.primary-button:hover{background:#ccbeff}.primary-button:disabled{opacity:.5;cursor:not-allowed}.primary-button span,.secondary-button span,.text-link span{margin-left:18px}.secondary-button{background:#242c3b;color:#eef4ff;border-color:#ffffff20}.secondary-button:hover{background:#303b4f}.ghost-button{background:transparent;color:#cdd0dc;border-color:#ffffff22}.fields{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:16px}.fields label span{display:block;color:#d0d3df;font-size:11px;font-weight:600;margin:0 0 7px}.fields em{font-style:normal;color:#7f8798;font-weight:400}.fields input{width:100%;background:#10151f;border:1px solid #ffffff21;border-radius:7px;padding:11px;color:#f4f7ff}.fields input::placeholder{color:#6d7688}
  .knowledge-card{padding:24px;background:linear-gradient(145deg,#2b2745,#1c2030 70%);margin-bottom:16px}.knowledge-top{display:flex;justify-content:space-between;align-items:center}.spark{color:#d6cbff;font-size:24px}.pill{font-size:9px;letter-spacing:.12em;color:#d1c5ff;background:#a18cf125;border-radius:30px;padding:7px 9px}.knowledge-card h3,.lesson-card h3{font-size:18px;letter-spacing:-.03em;margin:18px 0 8px}.text-link{color:#c8bbff;background:transparent;border:0;padding:0;font-weight:650;text-align:left}.text-link:hover{text-decoration:underline}.lesson-card{display:flex;gap:14px;padding:22px}.lesson-icon{width:37px;height:37px;border-radius:10px;display:grid;place-items:center;background:#3a716b45;color:#8ee2c7;font-size:21px;flex:0 0 auto}.lesson-card h3{margin:7px 0}.lesson-card p{font-size:13px}.small-note{display:flex;gap:12px;color:#929aab;font-size:12px;line-height:1.5;padding:22px 3px}.small-note span{color:#88d2c4;font-size:18px}.small-note p{margin:0}.small-note strong{color:#d4dae6}footer{border-top:1px solid #ffffff14;margin-top:54px;padding-top:22px;display:flex;justify-content:space-between;color:#7f8798;font-size:11px}footer span:first-child{letter-spacing:.18em;font-weight:700}
  .notice{border:1px solid #ffffff1c;padding:12px 14px;border-radius:8px;margin-bottom:15px}.notice button{float:right;background:transparent;border:0;color:inherit}.notice.error{background:#6b2e3433;color:#ffb7b5}.notice.success{background:#1b554b55;color:#a7ebd4}.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
  dialog{color:#edf1fa;border:1px solid #ffffff25;border-radius:16px;background:#181c29;box-shadow:0 25px 100px #000a;padding:0}dialog::backdrop{background:#050711c9;backdrop-filter:blur(4px)}.review-dialog{width:min(1150px,94vw);max-width:none;max-height:90vh;overflow:auto}.modal-heading{padding:24px 28px 16px;display:flex;justify-content:space-between;gap:20px}.modal-heading h2{font-size:25px;letter-spacing:-.035em;margin:12px 0 6px}.modal-heading p{margin:0;color:#a9adbf}.icon-button{font-size:21px;line-height:1}.modal-meta{margin:0 28px;padding:10px 14px;background:#10151f;border:1px solid #ffffff14;border-radius:7px;display:flex;justify-content:space-between;gap:12px;color:#a9b1c2;font-size:12px;overflow-wrap:anywhere}.modal-meta span:last-child{color:#90dec2}.modal-meta span.unsaved{color:#efc985}.review-layout{display:grid;grid-template-columns:220px minmax(0,1fr);min-height:380px;max-height:52vh;margin:20px 28px;border:1px solid #ffffff18;border-radius:9px;overflow:hidden}.outline{background:#131722;padding:19px;overflow:auto;border-right:1px solid #ffffff14}.outline select{width:100%;background:#1d2330;color:#e8ebf4;border:1px solid #ffffff24;border-radius:5px;padding:8px}.outline-list{margin-top:12px;display:grid;gap:4px}.outline-list button{background:transparent;border:0;color:#aeb5c8;text-align:left;padding:7px;border-radius:5px}.outline-list button:hover{background:#ffffff0d;color:#fff}.outline p{color:#929bb0;line-height:1.6;font-size:12px}.outline-tip{margin-top:30px;border-top:1px solid #ffffff18;padding-top:15px;color:#a8b1c2;font-size:12px;line-height:1.6}.outline-tip strong{color:#e0d8ff}.document-area{display:flex;flex-direction:column;min-width:0}.document-bar{display:flex;justify-content:space-between;padding:12px 16px;background:#1b2030;color:#929bad;font-size:10px;letter-spacing:.08em}.document-area textarea{width:100%;flex:1;min-height:300px;resize:none;border:0;background:#10151f;color:#e9eff8;font:13px/1.8 var(--vscode-editor-font-family,monospace);padding:20px;tab-size:4}.modal-footer{padding:18px 28px 24px;border-top:1px solid #ffffff15;display:flex;justify-content:space-between;gap:12px}.footer-actions{display:flex;align-items:center;gap:14px}.footer-actions>span{font-size:11px;color:#929bad}.discard{margin:0 28px 14px;padding:10px;color:#ffd99c;background:#8e5e2533;border-radius:6px}.discard button{background:transparent;color:#fff;border:0;text-decoration:underline}
  .learning-dialog{width:min(560px,92vw);padding:28px;max-height:90vh;overflow:auto}
  .outline-list button.nested{padding-left:20px;font-size:12px}.document-bar{align-items:center}.view-switch{display:flex;gap:3px;letter-spacing:normal}.view-switch button{padding:5px 12px;border:1px solid transparent;border-radius:5px;background:transparent;color:#b8bfce;font-size:12px}.view-switch button[aria-pressed="true"]{background:#423a65;color:#fff;border-color:#b1a0ed55}.preview-container{flex:1;min-height:300px;overflow:hidden}
  .inline-lesson{display:block;margin-top:15px;border:0;background:transparent;padding:0;color:#c8bbff;font-size:12px;font-weight:650;text-align:left}.inline-lesson:hover{text-decoration:underline}
  .guide-dialog{width:min(560px,92vw);padding:28px;max-height:90vh;overflow:auto}.guide-heading{display:flex;justify-content:space-between;gap:16px}.guide-heading h2{font-size:25px;letter-spacing:-.035em;margin:12px 0 6px}.guide-dialog>p{color:#adb4c5;line-height:1.7}.guide-terms{display:grid;gap:1px;border:1px solid #ffffff20;border-radius:8px;overflow:hidden}.guide-terms div{display:grid;gap:7px;background:#10151f;padding:13px}.guide-terms strong{font-size:11px;color:#a9b1c2}.guide-terms code{overflow-wrap:anywhere;white-space:pre-wrap;color:#f0eaff}.guide-callout{margin-top:18px;padding:13px;border-radius:8px;background:#26715e33;color:#b2e6d8;line-height:1.5}.guide-footer{display:flex;justify-content:flex-end;gap:10px;margin-top:22px}
  .library-dialog{width:min(820px,92vw);padding:28px;max-height:90vh;overflow:auto}.library-link{width:100%;border:1px solid #ffffff25;background:#242639;color:#d1c5ff;border-radius:9px;padding:13px 16px;text-align:left;margin-top:14px;font-weight:650}.library-link:hover{background:#34324c}.library-link span{float:right}
  @media(max-width:850px){.workspace-grid{grid-template-columns:1fr}.topbar{padding:0 5%}main{padding:45px 5% 25px}.review-layout{grid-template-columns:1fr;max-height:none}.outline{border-right:0;border-bottom:1px solid #ffffff14;max-height:150px}.outline-list{display:none}.document-area textarea{min-height:280px}.footer-actions>span{display:none}}@media(max-width:480px){.fields{grid-template-columns:1fr}.editor-tag{display:none}.action-card{padding:18px;gap:12px}.card-icon{width:38px;height:38px;flex-basis:38px}.modal-heading,.modal-footer{padding-left:16px;padding-right:16px}.modal-meta,.review-layout,.discard{margin-left:16px;margin-right:16px}.review-dialog{width:96vw}.intro p{line-height:1.6}}
  .replace-dialog{background:var(--vscode-editorWidget-background);color:var(--vscode-editorWidget-foreground,var(--vscode-foreground));border-color:var(--vscode-editorWidget-border,var(--vscode-contrastBorder,transparent))}
  .replace-dialog .modal-heading p,.replace-dialog .replace-hint,.replace-dialog .replace-fields label,.replace-dialog .replace-layout nav strong,.replace-dialog .replace-layout nav small{color:var(--vscode-descriptionForeground)}
  .replace-dialog .replace-fields input{background:var(--vscode-input-background);color:var(--vscode-input-foreground);border-color:var(--vscode-input-border,var(--vscode-contrastBorder,transparent))}
  .replace-dialog .replace-summary{background:var(--vscode-editor-background);color:var(--vscode-editor-foreground);border:1px solid var(--vscode-contrastBorder,var(--vscode-panel-border,transparent))}
  .replace-dialog .replace-summary span{color:var(--vscode-editorWarning-foreground)}
  .replace-dialog .replace-layout{border-color:var(--vscode-panel-border,var(--vscode-contrastBorder,transparent))}
  .replace-dialog .replace-layout nav{background:var(--vscode-sideBar-background);color:var(--vscode-sideBar-foreground)}
  .replace-dialog .replace-layout nav button{color:var(--vscode-sideBar-foreground)}
  .replace-dialog .replace-layout nav button.selected{background:var(--vscode-list-activeSelectionBackground);color:var(--vscode-list-activeSelectionForeground)}
  .replace-dialog .compare pre{background:var(--vscode-diffEditor-removedTextBackground);color:var(--vscode-editor-foreground);border-color:var(--vscode-diffEditor-removedLineBackground)}
  .replace-dialog .compare>div+div pre{background:var(--vscode-diffEditor-insertedTextBackground);border-color:var(--vscode-diffEditor-insertedLineBackground)}
  .replace-dialog mark.removed{background:#b52d38;color:#fff;text-decoration:line-through}
  .replace-dialog mark.added{background:#18783c;color:#fff;text-decoration:underline}
  .replace-dialog .primary-button{background:var(--vscode-button-background);color:var(--vscode-button-foreground)}
  .replace-dialog .primary-button:hover{background:var(--vscode-button-hoverBackground)}
  .replace-dialog .secondary-button,.replace-dialog .ghost-button{background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground);border-color:var(--vscode-contrastBorder,transparent)}
  .replace-dialog .icon-button{color:var(--vscode-foreground);border-color:var(--vscode-contrastBorder,transparent)}
  .replace-dialog .file-name{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}
  .replace-dialog .change-explanation{color:var(--vscode-descriptionForeground);font-size:12px;line-height:1.5}
  .replace-dialog .compare > div{min-width:0}
  .replace-dialog .compare pre{white-space:pre;overflow-wrap:normal;overflow:auto;min-height:100px}
</style>
