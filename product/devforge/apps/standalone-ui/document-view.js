/* Host-independent document review view. All document content is rendered as text. */
(() => {
  'use strict';
  function create({ save, cancel }) {
    const get = id => document.getElementById(`document-${id}`);
    const dialog = get('dialog'), title = get('title'), purpose = get('purpose'), filePath = get('path');
    const dirty = get('dirty'), outline = get('outline'), empty = get('outline-empty'), preview = get('preview');
    const editor = get('editor'), status = get('status'), warning = get('warning'), close = get('close');
    const read = get('read'), edit = get('edit'), saveButton = get('save'), cancelButton = get('cancel');
    const proposalNotice = get('proposal-notice'), help = get('help'), footerHelp = get('footer-help');
    const preferenceRow = get('preference-row'), suppressFuture = get('suppress-future');
    let active, original = '', mode = 'read', busy = false, confirming = false, timer;

    function setMode(next) {
      mode = next; preview.hidden = mode !== 'read'; editor.hidden = mode !== 'edit';
      read.setAttribute('aria-pressed', String(mode === 'read')); edit.setAttribute('aria-pressed', String(mode === 'edit'));
      if (mode === 'read') renderDocument(); else editor.focus();
    }
    function isDirty() { return editor.value !== original; }
    function isProposal() { return ['instruction.proposal', 'plan.proposal', 'adr.proposal'].includes(active?.kind); }
    function setDirty() { dirty.textContent = isProposal() ? (isDirty() ? 'Edited proposal' : 'Original proposal') : (isDirty() ? 'Unsaved edits' : 'In sync with the editor'); dirty.classList.toggle('unsaved', isDirty()); }
    function renderDocument() {
      const blocks = globalThis.DevForgeDocumentModel.parse(editor.value);
      preview.replaceChildren(); outline.replaceChildren(); let headings = 0;
      for (const block of blocks) {
        let node;
        if (block.kind === 'heading') {
          node = document.createElement(`h${block.level}`); node.dataset.offset = String(block.offset);
          const nav = document.createElement('button'); nav.type = 'button'; nav.textContent = block.text;
          nav.className = `outline-level-${Math.min(block.level, 3)}`;
          nav.addEventListener('click', () => {
            if (mode === 'read') node.scrollIntoView({ block: 'start', behavior: 'smooth' });
            else { editor.focus(); editor.setSelectionRange(block.offset, block.offset); const line = editor.value.slice(0, block.offset).split('\n').length - 1; editor.scrollTop = Math.max(0, editor.scrollHeight * line / Math.max(1, editor.value.split('\n').length) - 32); }
          });
          if (headings++ < 100) outline.append(nav);
        } else if (block.kind === 'code') { node = document.createElement('pre'); const code = document.createElement('code'); code.textContent = block.text; node.append(code); }
        else if (block.kind === 'quote') node = document.createElement('blockquote');
        else if (block.kind === 'list') { node = document.createElement('p'); node.className = 'doc-list-item'; node.textContent = `• ${block.text}`; }
        else node = document.createElement('p');
        if (block.kind !== 'code' && block.kind !== 'list') node.textContent = block.text;
        preview.append(node);
      }
      empty.hidden = headings > 0;
      if (!blocks.length) { const p = document.createElement('p'); p.textContent = 'This document is empty. Choose Edit to start writing.'; preview.append(p); }
      setDirty();
    }
    function setBusy(value) { busy = value; saveButton.disabled = value; cancelButton.disabled = value; close.disabled = value; editor.disabled = value; saveButton.textContent = isProposal() ? (value ? 'Submitting…' : 'Approve text') : (value ? 'Saving…' : 'Save changes ↗'); }
    async function saveDocument() {
      if (!active || busy) return;
      setBusy(true); status.textContent = '';
      try { const request = { requestId: active.requestId, content: editor.value, version: active.version }; if (isProposal()) request.suppressFuture = suppressFuture.checked; await save(request); original = editor.value; active = undefined; dialog.close(); }
      catch (error) { status.textContent = error instanceof Error ? error.message : 'Could not save the document. Your edits are still here.'; }
      finally { setBusy(false); }
    }
    async function cancelDocument() {
      if (!active || busy) return;
      if (isDirty() && !confirming) { confirming = true; warning.hidden = false; warning.textContent = isProposal() ? 'You edited this proposal. Choose Reject and discard edits to reject it, or keep editing.' : 'You have unsaved edits. Choose Discard edits to close, or keep editing.'; cancelButton.textContent = isProposal() ? 'Reject and discard edits' : 'Discard edits'; status.textContent = ''; return; }
      setBusy(true); status.textContent = '';
      try { await cancel({ requestId: active.requestId }); active = undefined; dialog.close(); }
      catch (error) { status.textContent = error instanceof Error ? error.message : 'Could not close review. Your edits are still here.'; }
      finally { setBusy(false); }
    }
    read.addEventListener('click', () => setMode('read')); edit.addEventListener('click', () => setMode('edit'));
    editor.addEventListener('input', () => { setDirty(); confirming = false; warning.hidden = true; cancelButton.textContent = isProposal() ? 'Reject' : 'Close'; clearTimeout(timer); timer = setTimeout(renderDocument, 150); });
    saveButton.addEventListener('click', () => void saveDocument());
    cancelButton.addEventListener('click', () => void cancelDocument()); close.addEventListener('click', () => void cancelDocument());
    dialog.addEventListener('cancel', event => { event.preventDefault(); void cancelDocument(); });
    dialog.addEventListener('keydown', event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); if (!isProposal()) void saveDocument(); } });
    return {
      present(value) {
        if (!value || typeof value.requestId !== 'string' || typeof value.content !== 'string' || !Number.isInteger(value.version)) return;
        if (['instruction.proposal', 'plan.proposal', 'adr.proposal'].includes(value.kind) && (value.schemaVersion !== 1 || !(value.kind === 'plan.proposal' ? value.proposalType === 'plan' : value.kind === 'adr.proposal' ? value.proposalType === 'adr' : ['rule', 'memory'].includes(value.proposalType)) || value.scope?.kind !== 'workspace' || typeof value.scope.name !== 'string' || !value.scope.name.trim())) return false;
        if (active && active.requestId === value.requestId) return true;
        if (active && isDirty()) { status.textContent = 'Finish this review before opening another document.'; return; }
        active = value; original = value.content; editor.value = value.content;
        title.textContent = typeof value.title === 'string' && value.title ? value.title : 'Review document';
        purpose.textContent = typeof value.purpose === 'string' && value.purpose ? value.purpose : 'Read, edit, and save when you are ready.';
        filePath.textContent = isProposal() ? `${value.proposalType === 'rule' ? 'Rule' : value.proposalType === 'plan' ? 'Plan' : value.proposalType === 'adr' ? 'Decision record' : 'Memory'} · Workspace: ${value.scope.name}` : (typeof value.uri === 'string' ? value.uri : '');
        proposalNotice.hidden = !isProposal();
        proposalNotice.textContent = ['plan.proposal', 'adr.proposal'].includes(value.kind) ? 'Approval returns this proposal to the assistant; it does not create a file or authorize execution.' : 'Approval returns this text to the assistant; it does not create a file or grant future access.';
        preferenceRow.hidden = !isProposal(); suppressFuture.checked = false;
        footerHelp.textContent = isProposal() ? 'Review the text before deciding.' : 'Changes are checked before saving.';
        help.textContent = isProposal() ? 'Take your time. Edit the text before you approve or reject it.' : 'Take your time. Your edits stay here until you save.';
        close.setAttribute('aria-label', isProposal() ? 'Reject proposal' : 'Close document review');
        confirming = false; warning.hidden = true; cancelButton.textContent = isProposal() ? 'Reject' : 'Close'; status.textContent = ''; setBusy(false);
        setMode('read'); if (!dialog.open) dialog.showModal(); return true;
      },
      isOpen() { return !!active; },
      missing() { if (active) status.textContent = 'The review is no longer available. Your unsaved text remains here; copy it before closing.'; }
    };
  }
  globalThis.DevForgeDocumentView = Object.freeze({ create });
})();
