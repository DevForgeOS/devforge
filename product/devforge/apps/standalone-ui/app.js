/* The host supplies state and performs actions. This surface never runs IDE commands. */
(() => {
  'use strict';
  const token = new URLSearchParams(location.hash.slice(1)).get('token');
  const byId = id => document.getElementById(id);
  const els = Object.fromEntries(['waiting','guide','query','replacement','replacement-row','step-title','step-description','section-label','callout','status','queue','cancel','back','next','progress-1','progress-2','progress-3','start-form','find-input','replace-input','replace-input-row','use-replacement','home-status','start','choose-document','dev-toggle','dev-panel','dev-started','dev-opened','dev-finished','dev-duration','dev-trace','document-dev-toggle','document-debug','document-trace','replace-dev-toggle','replace-debug','replace-trace'].map(id => [id, byId(id)]));
  const metrics = { started: 0, opened: 0, finished: 0, requestId: undefined, startedAt: 0, openedIds: new Set() };
  let developerEnabled = false;
  function toggleDeveloper() {
    developerEnabled = !developerEnabled;
    els['dev-panel'].hidden = !developerEnabled; els['document-debug'].hidden = !developerEnabled; els['replace-debug'].hidden = !developerEnabled;
    els['dev-toggle'].setAttribute('aria-expanded', String(developerEnabled)); els['document-dev-toggle'].setAttribute('aria-expanded', String(developerEnabled)); els['replace-dev-toggle'].setAttribute('aria-expanded', String(developerEnabled));
    if (developerEnabled) void refresh().catch(() => {});
  }
  els['dev-toggle'].addEventListener('click', toggleDeveloper); els['document-dev-toggle'].addEventListener('click', toggleDeveloper); els['replace-dev-toggle'].addEventListener('click', toggleDeveloper);
  let current;
  let sending = false;
  let presentAck;
  let documentAck;

  async function request(path, options = {}) {
    if (!token) throw new Error('This guide is missing its local connection token. Open it again from DevForge.');
    const response = await fetch(path, { ...options, headers: { Authorization: `Bearer ${token}`, ...(options.body ? { 'Content-Type': 'application/json' } : {}) }, cache: 'no-store' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof data.message === 'string' ? data.message : `The local guide connection returned ${response.status}.`);
    return data;
  }
  const documentView = globalThis.DevForgeDocumentView.create({
    async save(body) { await request('/document/save', { method: 'POST', body: JSON.stringify(body) }); },
    async cancel(body) { await request('/document/cancel', { method: 'POST', body: JSON.stringify(body) }); }
  });
  const replaceView = globalThis.DevForgeReplaceView.create(request);
  async function action(type, extra = {}) {
    if (!current || sending) return;
    sending = true; renderButtons();
    try {
      const response = await request('/action', { method: 'POST', body: JSON.stringify({ type, requestId: current.request.requestId, ...extra }) });
      if (response.result?.outcome?.status === 'completed' && response.result.outcome.requestId === metrics.requestId) {
        els['dev-finished'].textContent = String(++metrics.finished);
        els['dev-duration'].textContent = `Last guide elapsed: ${((Date.now() - metrics.startedAt) / 1000).toFixed(1)} seconds`;
      }
      await refresh();
    } catch (error) { if (type === 'presented') presentAck = undefined; els.status.textContent = error instanceof Error ? error.message : 'Could not reach the guide.'; }
    finally { sending = false; renderButtons(); }
  }
  function renderButtons() {
    const disabled = sending || !current || current.phase !== 'presented';
    els.next.disabled = disabled; els.back.disabled = disabled; els.cancel.disabled = disabled;
  }
  function render(snapshot) {
    const active = snapshot && typeof snapshot === 'object' ? snapshot.active : undefined;
    if (!active || !active.request || active.request.pattern !== 'guided.find_replace' || typeof active.request.requestId !== 'string' || typeof active.request.query !== 'string') {
      current = undefined; els.guide.hidden = true; els.waiting.hidden = false; els.queue.textContent = ''; return;
    }
    current = active; els.waiting.hidden = true; els.guide.hidden = false;
    if (metrics.requestId !== active.request.requestId) { metrics.requestId = active.request.requestId; metrics.startedAt = Date.now(); els['dev-started'].textContent = String(++metrics.started); }
    if (active.step === 'review' && !metrics.openedIds.has(active.request.requestId)) { metrics.openedIds.add(active.request.requestId); els['dev-opened'].textContent = String(++metrics.opened); }
    els.status.textContent = typeof snapshot.notice === 'string' ? snapshot.notice : '';
    const step = active.step;
    const n = step === 'explain' ? 1 : step === 'open_search' ? 2 : 3;
    els['progress-1'].classList.toggle('active', n === 1); els['progress-2'].classList.toggle('active', n === 2); els['progress-3'].classList.toggle('active', n === 3);
    els['section-label'].textContent = `STEP ${n} OF 3`;
    els.query.textContent = active.request.query;
    els['replacement-row'].hidden = active.request.replacement === undefined;
    els.replacement.textContent = active.request.replacement === '' ? '(empty text)' : active.request.replacement ?? '';
    els.back.hidden = step === 'explain' || step === 'review';
    if (step === 'explain') {
      els['step-title'].textContent = 'Start with the exact text';
      els['step-description'].textContent = 'First, check the words below and make sure they express what you want to find.';
      els.callout.textContent = 'Find and Replace matches text. A code-aware rename is a different operation and depends on a language provider.';
      els.next.textContent = 'Continue →';
    } else if (step === 'open_search') {
      els['step-title'].textContent = 'Open your editor’s search';
      els['step-description'].textContent = 'DevForge can open the editor’s native workspace search with these terms. Review matches in the editor before choosing what to change.';
      els.callout.textContent = 'Opening search will not replace text or change your files.';
      els.next.textContent = active.phase === 'awaiting_host' ? 'Opening…' : 'Open native search ↗';
    } else {
      els['step-title'].textContent = 'Review the matches in your editor';
      els['step-description'].textContent = 'The editor reported that it opened the search. Inspect the matches and decide in the editor whether a replacement is appropriate.';
      els.callout.textContent = 'DevForge has not applied a replacement, and opening search does not prove that matches were found.';
      els.next.textContent = 'Done ✓';
    }
    els.queue.textContent = snapshot.queued ? `${snapshot.queued} MORE IN QUEUE` : '';
    renderButtons();
    if (!sending && active.phase === 'awaiting_presentation' && presentAck !== active.request.requestId) {
      presentAck = active.request.requestId;
      action('presented').catch(() => { presentAck = undefined; });
    }
  }
  async function refresh() {
    const [snapshot, documentState, replaceState] = await Promise.all([request('/state'), request('/document'), request('/replace')]);
    const developerAllowed = snapshot.developerAllowed !== false;
    for (const name of ['dev-toggle', 'document-dev-toggle', 'replace-dev-toggle']) els[name].hidden = !developerAllowed;
    if (!developerAllowed && developerEnabled) { developerEnabled = false; els['dev-panel'].hidden = true; els['document-debug'].hidden = true; els['replace-debug'].hidden = true; }
    render(snapshot);
    replaceView.present(replaceState.active);
    if (documentState.active) {
      const shown = documentView.present(documentState.active);
      if (shown && documentAck !== documentState.active.requestId) {
        const id = documentState.active.requestId; documentAck = id;
        void request('/document/presented', { method: 'POST', body: JSON.stringify({ requestId: id }) }).catch(() => { if (documentAck === id) documentAck = undefined; });
      }
    }
    else if (documentView.isOpen()) documentView.missing();
    if (developerEnabled) {
      const trace = await request('/review-trace');
      for (const target of [els['dev-trace'], els['document-trace'], els['replace-trace']]) {
        target.replaceChildren();
        for (const event of (Array.isArray(trace.events) ? trace.events.slice(-20) : [])) {
          const item = document.createElement('li');
          item.textContent = `${event.kind} · ${event.phase} · ${event.elapsedMs} ms · ${event.requestId}`;
          target.append(item);
        }
      }
    }
  }
  els['choose-document'].addEventListener('click', () => {
    if (sending) return;
    sending = true; els['choose-document'].disabled = true; els['home-status'].textContent = '';
    void request('/document/pick', { method: 'POST', body: '{}' }).then(() => refresh())
      .catch(error => { els['home-status'].textContent = error instanceof Error ? error.message : 'Could not open a document.'; })
      .finally(() => { sending = false; els['choose-document'].disabled = false; });
  });
  els['use-replacement'].addEventListener('change', () => { els['replace-input-row'].hidden = !els['use-replacement'].checked; });
  els['start-form'].addEventListener('submit', event => {
    event.preventDefault();
    if (sending) return;
    const query = els['find-input'].value;
    if (!query || query.length > 1000) { els['home-status'].textContent = 'Enter the text you want to find (up to 1,000 characters).'; els['find-input'].focus(); return; }
    const body = { query };
    if (els['use-replacement'].checked) {
      sending = true; els.start.disabled = true;
      void request('/replace/request', { method: 'POST', body: JSON.stringify({ query, replacement: els['replace-input'].value, scope: '' }) }).then(async result => {
        if (result.status !== 'requested') throw new Error('Finish the current review or open a trusted local project.');
        await refresh();
      }).catch(error => { els['home-status'].textContent = error.message; }).finally(() => { sending = false; els.start.disabled = false; });
      return;
    }
    sending = true; els.start.disabled = true; els['home-status'].textContent = '';
    void request('/start', { method: 'POST', body: JSON.stringify(body) }).then(async () => {
      await refresh();
    }).catch(error => { els['home-status'].textContent = error instanceof Error ? error.message : 'Could not start the guide.'; }).finally(() => {
      sending = false; els.start.disabled = false;
      // Presentation is acknowledged after the initial form request settles.
      void refresh().catch(() => {});
    });
  });
  els.next.addEventListener('click', () => { if (!current) return; const step = current.step; void action('act', { action: step === 'explain' ? 'next' : step === 'open_search' ? 'open_search' : 'finish' }); });
  els.back.addEventListener('click', () => void action('act', { action: 'back' }));
  els.cancel.addEventListener('click', () => void action('act', { action: 'cancel' }));
  // Best-effort close notification. The host must also handle disconnects/timeouts.
  window.addEventListener('pagehide', () => {
    if (!token) return;
    void fetch('/close', { method: 'POST', keepalive: true, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ requestId: current?.request.requestId }) }).catch(() => {});
  });
  refresh().catch(error => { els['home-status'].textContent = error.message; });
  setInterval(() => { if (!sending) void refresh().catch(() => {}); }, 1000);
})();
