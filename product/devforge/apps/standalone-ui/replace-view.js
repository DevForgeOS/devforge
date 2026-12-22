/* Local presentation only: all edits and decisions are enforced by the host. */
globalThis.DevForgeReplaceView = {
  create(request) {
    const el = id => document.getElementById(`replace-${id}`);
    const dialog = el('dialog');
    let active, fileIndex = 0, shownPreview, busy = false, dirty = false, completed = false;
    const finishedIds = new Set();
    const post = (path, body) => request(`/replace/${path}`, { method: 'POST', body: JSON.stringify(body) });
    function message(value) { el('status').textContent = value; }
    function updateButtons() {
      const preview = active?.preview;
      el('preview').disabled = busy;
      el('apply').disabled = busy || dirty || !preview || preview.incomplete || preview.skipped > 0 || !preview.files.length;
      el('confirm-apply').disabled = busy || dirty;
      for (const name of ['query', 'value', 'scope']) el(name).disabled = busy;
    }
    async function showFile(index) {
      if (!active?.preview || index < 0 || index >= active.preview.files.length) return;
      fileIndex = index; const requestId = active.requestId, previewId = active.preview.id;
      try {
        const { file } = await post('file', { requestId, index });
        if (!active || active.requestId !== requestId || active.preview?.id !== previewId || index !== fileIndex) return;
        el('path').textContent = file.path; el('position').textContent = `File ${index + 1} of ${active.preview.files.length}`;
        el('before').textContent = file.before; el('after').textContent = file.after;
        el('prev').disabled = index === 0; el('next').disabled = index + 1 >= active.preview.files.length;
        [...el('files').children].forEach((node, i) => node.setAttribute('aria-current', i === index ? 'true' : 'false'));
      } catch (error) { message(error.message); }
    }
    function present(next) {
      if (completed || (next && finishedIds.has(next.requestId))) return;
      if (!next) { active = undefined; shownPreview = undefined; if (dialog.open && !busy) dialog.close(); return; }
      if (!active || active.requestId !== next.requestId) {
        dirty = false; shownPreview = undefined; completed = false; el('complete').hidden = true; el('work').hidden = false;
        el('query').value = next.terms.query; el('value').value = next.terms.replacement; el('scope').value = next.terms.scope;
        el('results').hidden = true; el('confirm').hidden = true; message('Previewing scans this project. Nothing changes until you approve.');
      }
      active = next;
      el('project').textContent = next.project || 'Open project';
      if (!dialog.open) dialog.showModal();
      const preview = next.preview;
      if (next.phase === 'conflict' && !preview) { el('results').hidden = true; shownPreview = undefined; dirty = true; }
      if (preview && preview.id !== shownPreview) {
        shownPreview = preview.id; dirty = false; el('results').hidden = false; el('confirm').hidden = true;
        const warning = preview.incomplete || preview.skipped ? ' The scan is incomplete; narrow the scope before applying.' : '';
        el('summary').textContent = `${preview.matches} ${preview.matches === 1 ? 'match' : 'matches'} in ${preview.files.length} ${preview.files.length === 1 ? 'file' : 'files'}. ${preview.excluded} binary, unsupported or private files excluded.${warning}`;
        el('files').replaceChildren();
        preview.files.forEach((file, index) => { const button = document.createElement('button'); button.type = 'button'; button.textContent = `${file.path} · ${file.count}`; button.addEventListener('click', () => void showFile(index)); el('files').append(button); });
        if (preview.files.length) void showFile(0); else { el('path').textContent = 'No matches'; el('before').textContent = ''; el('after').textContent = ''; }
        message('Preview ready. Review each file, or change the terms and preview again.');
      }
      updateButtons();
    }
    async function preview() {
      if (!active || busy) return;
      busy = true; updateButtons(); message('Scanning the project…');
      try { const result = await post('preview', { requestId: active.requestId, terms: { query: el('query').value, replacement: el('value').value, scope: el('scope').value } }); present(result.active); }
      catch (error) { message(error.message); }
      finally { busy = false; updateButtons(); }
    }
    async function cancel() {
      if (completed) { completed = false; dialog.close(); return; }
      if (!active || busy) return;
      busy = true; updateButtons();
      try { const requestId = active.requestId; await post('cancel', { requestId }); finishedIds.add(requestId); if (finishedIds.size > 32) finishedIds.delete(finishedIds.values().next().value); active = undefined; dialog.close(); }
      catch (error) { message(error.message); }
      finally { busy = false; updateButtons(); }
    }
    for (const name of ['query', 'value', 'scope']) el(name).addEventListener('input', () => { dirty = true; el('confirm').hidden = true; message('Terms changed. Refresh the preview before applying.'); updateButtons(); });
    el('preview').addEventListener('click', () => void preview());
    el('prev').addEventListener('click', () => void showFile(fileIndex - 1));
    el('next').addEventListener('click', () => void showFile(fileIndex + 1));
    el('apply').addEventListener('click', () => { if (!active?.preview || dirty) return; const count = active.preview.matches, files = active.preview.files.length; el('confirm-text').textContent = `Apply ${count} ${count === 1 ? 'replacement' : 'replacements'} in ${files} ${files === 1 ? 'file' : 'files'}?`; el('confirm').hidden = false; });
    el('keep').addEventListener('click', () => { el('confirm').hidden = true; });
    el('confirm-apply').addEventListener('click', async () => {
      if (!active || busy || dirty) return; busy = true; updateButtons(); message('Checking and applying…');
      const files = active.preview?.files ?? [], requestId = active.requestId;
      try {
        const result = await post('apply', { requestId }); active = undefined; completed = true;
        finishedIds.add(requestId); if (finishedIds.size > 32) finishedIds.delete(finishedIds.values().next().value);
        el('work').hidden = true; el('complete').hidden = false;
        const verified = result.status === 'applied'; el('complete').dataset.state = verified ? 'verified' : 'warning';
        el('complete-title').textContent = verified ? 'Changes checked' : 'Check these changes';
        el('complete-match-count').textContent = String(result.matches); el('complete-match-label').textContent = result.matches === 1 ? 'replacement' : 'replacements';
        el('complete-file-count').textContent = String(result.files); el('complete-file-label').textContent = result.files === 1 ? 'file' : 'files';
        el('complete-verification').textContent = verified ? 'VS Code reported that editor content matches the preview. Saving is not confirmed; Auto Save may already have saved changes.' : 'VS Code could not verify every change. Inspect the files before continuing.';
        el('complete-files').replaceChildren(); for (const file of files) { const item = document.createElement('li'); item.textContent = `${file.path} · ${file.count} ${file.count === 1 ? 'match' : 'matches'}`; el('complete-files').append(item); }
      }
      catch (error) { message(error.message); el('confirm').hidden = true; dirty = true; }
      finally { busy = false; updateButtons(); }
    });
    el('complete-close').addEventListener('click', () => { completed = false; dialog.close(); });
    el('close').addEventListener('click', () => void cancel()); el('cancel').addEventListener('click', () => void cancel());
    dialog.addEventListener('cancel', event => { event.preventDefault(); void cancel(); });
    return { present };
  }
};
