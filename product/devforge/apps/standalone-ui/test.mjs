import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

test('standalone guide reports presentation and follows host state through a user-controlled search', async () => {
  const ids = ['waiting','guide','query','replacement','replacement-row','step-title','step-description','section-label','callout','status','queue','cancel','back','next','progress-1','progress-2','progress-3','start-form','find-input','replace-input','replace-input-row','use-replacement','home-status','start','choose-document','dev-toggle','dev-panel','dev-started','dev-opened','dev-finished','dev-duration','dev-trace','document-dev-toggle','document-debug','document-trace','replace-dev-toggle','replace-debug','replace-trace'];
  const elements = Object.fromEntries(ids.map(id => [id, { textContent: '', value: '', hidden: false, disabled: false, classList: { toggle() {} }, setAttribute() {}, addEventListener(type, listener) { this[type] = listener; }, querySelector() { return { textContent: '' }; } }]));
  const callbacks = {};
  const requestId = 'e3b0c442-98fc-4c14-9afb-f4c8996fb924';
  let state = { active: { request: { requestId, pattern: 'guided.find_replace', query: '<script>alert(1)</script>', replacement: 'after' }, step: 'explain', phase: 'awaiting_presentation' }, queued: 0 };
  const messages = [];
  const fetch = async (path, options = {}) => {
    assert.equal(options.headers.Authorization, 'Bearer fixture-secret');
    if (path === '/document' || path === '/replace') return { ok: true, async json() { return { active: null }; } };
    let result;
    if (path === '/action') {
      const message = JSON.parse(options.body); messages.push(message);
      assert.equal(message.requestId, requestId);
      if (message.type === 'presented') state.active.phase = 'presented';
      else if (message.action === 'next') state.active.step = 'open_search';
      else if (message.action === 'open_search') state.active.step = 'review';
      else if (message.action === 'finish') { state = { queued: 0 }; result = { outcome: { requestId, status: 'completed' } }; }
    } else if (path === '/close') messages.push({ type: 'close', ...JSON.parse(options.body), keepalive: options.keepalive });
    return { ok: true, async json() { return { ...structuredClone(state), result }; } };
  };
  const context = vm.createContext({ document: { getElementById: id => elements[id] }, DevForgeReplaceView: { create() { return { present() {} }; } }, DevForgeDocumentView: { create() { return { present() {}, isOpen() { return false; }, missing() {} }; } }, location: { hash: '#token=fixture-secret' }, window: { addEventListener(type, listener) { callbacks[type] = listener; } }, URLSearchParams, fetch, setInterval() {} });
  vm.runInContext(await readFile(new URL('./app.js', import.meta.url), 'utf8'), context);
  const waitFor = async predicate => { for (let i = 0; i < 50; i++) { if (predicate()) return; await new Promise(resolve => setTimeout(resolve, 5)); } throw new Error('UI action did not settle'); };
  await waitFor(() => state.active.phase === 'presented' && !elements.next.disabled);
  assert.equal(elements.query.textContent, '<script>alert(1)</script>', 'Untrusted terms remain literal text');
  elements.next.click(); await waitFor(() => state.active.step === 'open_search' && !elements.next.disabled);
  elements.next.click(); await waitFor(() => state.active.step === 'review' && !elements.next.disabled);
  assert.deepEqual(messages.map(message => message.action || message.type), ['presented', 'next', 'open_search']);
  callbacks.pagehide(); await waitFor(() => messages.some(message => message.type === 'close'));
  assert.equal(messages.at(-1).keepalive, true);
  elements.next.click(); await waitFor(() => !state.active && elements['dev-finished'].textContent === '1');
  assert.ok(messages.some(message => message.action === 'finish'));
  assert.equal(elements['dev-started'].textContent, '1');
  assert.equal(elements['dev-opened'].textContent, '1');
  assert.equal(elements['dev-finished'].textContent, '1');
});

test('replacement view previews and requires a separate group confirmation', async () => {
  const ids = ['dialog','query','value','scope','status','preview','apply','confirm-apply','results','confirm','summary','files','path','position','before','after','prev','next','project','confirm-text','keep','close','cancel','work','complete','complete-title','complete-summary','complete-match-count','complete-match-label','complete-file-count','complete-file-label','complete-verification','complete-files','complete-close'];
  function element() { return { textContent: '', value: '', hidden: false, disabled: false, open: false, dataset: {}, children: [], addEventListener(type, listener) { this[type] = listener; }, setAttribute() {}, append(child) { this.children.push(child); }, replaceChildren() { this.children = []; }, showModal() { this.open = true; }, close() { this.open = false; } }; }
  const elements = Object.fromEntries(ids.map(id => [`replace-${id}`, element()])); elements['home-status'] = element();
  const context = vm.createContext({ document: { getElementById: id => elements[id], createElement: () => element() }, Error });
  vm.runInContext(await readFile(new URL('./replace-view.js', import.meta.url), 'utf8'), context);
  const terms = { query: 'old', replacement: 'new', scope: '' };
  const preview = { id: 'p', ...terms, matches: 1, files: [{ path: 'src/a.ts', count: 1 }], incomplete: false, skipped: 0, excluded: 0 };
  const calls = [];
  const request = async (url, options) => { calls.push(url); if (url.endsWith('/preview')) return { active: { requestId: 'r', terms, preview, project: 'Demo' } }; if (url.endsWith('/file')) return { file: { path: 'src/a.ts', before: 'old', after: 'new' } }; if (url.endsWith('/apply')) return { status: 'applied', files: 1, matches: 1 }; throw new Error('Unexpected action'); };
  const view = context.DevForgeReplaceView.create(request);
  view.present({ requestId: 'r', terms, project: 'Demo' });
  assert.equal(elements['replace-dialog'].open, true);
  assert.equal(elements['replace-apply'].disabled, true);
  elements['replace-preview'].click(); await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(elements['replace-before'].textContent, 'old'); assert.equal(elements['replace-after'].textContent, 'new');
  elements['replace-apply'].click(); assert.equal(elements['replace-confirm'].hidden, false);
  assert.ok(!calls.includes('/replace/apply'), 'A first click does not apply changes');
  await elements['replace-confirm-apply'].click();
  assert.ok(calls.includes('/replace/apply')); assert.equal(elements['replace-complete'].hidden, false);
  assert.equal(elements['replace-complete-match-count'].textContent, '1'); assert.equal(elements['replace-complete-file-count'].textContent, '1');
  assert.equal(elements['replace-complete-files'].children[0].textContent, 'src/a.ts · 1 match');
  assert.match(elements['replace-complete-verification'].textContent, /Saving is not confirmed/);
  view.present({ requestId: 'r', terms, preview, project: 'Demo' });
  assert.equal(elements['replace-complete'].hidden, false, 'A stale poll cannot replace the final outcome');
  elements['replace-complete-close'].click(); assert.equal(elements['replace-dialog'].open, false);
  view.present({ requestId: 'r', terms, preview, project: 'Demo' });
  assert.equal(elements['replace-dialog'].open, false, 'A stale poll cannot reopen a finished review');
});

test('document structure parser preserves safe text and real heading offsets', async () => {
  const context = vm.createContext({});
  vm.runInContext(await readFile(new URL('./document-model.js', import.meta.url), 'utf8'), context);
  const input = '# Plan\n\nFirst line\n\n```md\n# Not a heading\n```\n\n## Decision\n<script>alert(1)</script>\n';
  const blocks = context.DevForgeDocumentModel.parse(input);
  assert.deepEqual(Array.from(blocks.filter(block => block.kind === 'heading'), block => block.text), ['Plan', 'Decision']);
  assert.equal(blocks.find(block => block.text === 'Decision').offset, input.indexOf('## Decision'));
  assert.ok(blocks.some(block => block.text === '<script>alert(1)</script>'));
  assert.ok(blocks.some(block => block.kind === 'code' && block.text === '# Not a heading'));
});

test('document view preserves edits, requires discard confirmation and reports save failures', async () => {
  const ids = ['dialog','title','purpose','path','dirty','outline','outline-empty','preview','editor','status','warning','close','read','edit','save','cancel','proposal-notice','help','footer-help','preference-row','suppress-future'];
  function element() { return { textContent: '', value: '', hidden: false, disabled: false, open: false, dataset: {}, children: [], classList: { toggle() {} }, addEventListener(type, listener) { this[type] = listener; }, setAttribute() {}, append(child) { this.children.push(child); }, replaceChildren() { this.children = []; }, focus() {}, setSelectionRange() {}, scrollIntoView() {}, showModal() { this.open = true; }, close() { this.open = false; } }; }
  const elements = Object.fromEntries(ids.map(id => [`document-${id}`, element()]));
  const doc = { getElementById: id => elements[id], createElement: () => element() };
  let saves = 0, cancels = 0, shouldFail = true;
  const context = vm.createContext({ document: doc, setTimeout, clearTimeout, Error });
  vm.runInContext(await readFile(new URL('./document-model.js', import.meta.url), 'utf8'), context);
  vm.runInContext(await readFile(new URL('./document-view.js', import.meta.url), 'utf8'), context);
  const view = context.DevForgeDocumentView.create({ async save() { saves++; if (shouldFail) throw new Error('Conflict: file changed.'); }, async cancel() { cancels++; } });
  view.present({ requestId: 'r1', title: 'Plan', uri: 'file:///plan.md', content: '# Goal\nOriginal', version: 3 });
  assert.equal(elements['document-dialog'].open, true);
  assert.equal(elements['document-outline'].children[0].textContent, 'Goal');
  elements['document-edit'].click();
  elements['document-editor'].value = '# Goal\nRevised'; elements['document-editor'].input();
  view.present({ requestId: 'r1', title: 'Plan', content: '# Goal\nOriginal', version: 3 });
  assert.match(elements['document-editor'].value, /Revised/, 'Polling must not overwrite local edits');
  elements['document-save'].click(); await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(saves, 1); assert.equal(elements['document-dialog'].open, true); assert.match(elements['document-status'].textContent, /Conflict/);
  elements['document-cancel'].click(); await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(cancels, 0); assert.equal(elements['document-warning'].hidden, false);
  elements['document-cancel'].click(); await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(cancels, 1); assert.equal(elements['document-dialog'].open, false);
});


test('proposal review shows scope and returns edited text only on approval', async () => {
  const ids = ['dialog','title','purpose','path','dirty','outline','outline-empty','preview','editor','status','warning','close','read','edit','save','cancel','proposal-notice','help','footer-help','preference-row','suppress-future'];
  function element() { return { textContent: '', value: '', hidden: false, disabled: false, open: false, dataset: {}, children: [], classList: { toggle() {} }, addEventListener(type, listener) { this[type] = listener; }, setAttribute() {}, append(child) { this.children.push(child); }, replaceChildren() { this.children = []; }, focus() {}, showModal() { this.open = true; }, close() { this.open = false; } }; }
  const elements = Object.fromEntries(ids.map(id => [`document-${id}`, element()]));
  const context = vm.createContext({ document: { getElementById: id => elements[id], createElement: () => element() }, setTimeout, clearTimeout, Error });
  vm.runInContext(await readFile(new URL('./document-model.js', import.meta.url), 'utf8'), context);
  vm.runInContext(await readFile(new URL('./document-view.js', import.meta.url), 'utf8'), context);
  let approved, rejected;
  const view = context.DevForgeDocumentView.create({ async save(value) { approved = value; }, async cancel(value) { rejected = value; } });
  const proposal = { kind: 'instruction.proposal', schemaVersion: 1, requestId: 'p1', proposalType: 'rule', scope: { kind: 'workspace', name: 'Demo workspace' }, title: 'Proposed rule', purpose: 'Review this rule', content: '# Rule\nInitial text', version: 0 };
  view.present({ ...proposal, scope: undefined });
  assert.equal(view.isOpen(), false, 'A proposal without a clear scope cannot be reviewed');
  view.present(proposal);
  assert.equal(elements['document-dialog'].open, true);
  assert.equal(elements['document-path'].textContent, 'Rule · Workspace: Demo workspace');
  assert.equal(elements['document-proposal-notice'].hidden, false);
  assert.equal(elements['document-save'].textContent, 'Approve text');
  assert.equal(elements['document-cancel'].textContent, 'Reject');
  elements['document-edit'].click();
  elements['document-editor'].value = '# Rule\nEdited text'; elements['document-editor'].input();
  elements['document-suppress-future'].checked = true;
  elements['document-save'].click(); await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(approved.requestId, 'p1'); assert.equal(approved.content, '# Rule\nEdited text'); assert.equal(approved.version, 0); assert.equal(approved.suppressFuture, true);
  assert.equal(rejected, undefined); assert.equal(view.isOpen(), false);
  view.present({ ...proposal, requestId: 'p2', proposalType: 'memory' });
  assert.equal(elements['document-suppress-future'].checked, false);
  elements['document-editor'].value = 'Changed'; elements['document-editor'].input();
  elements['document-cancel'].click(); await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(rejected, undefined); assert.equal(elements['document-cancel'].textContent, 'Reject and discard edits');
  elements['document-cancel'].click(); await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(rejected.requestId, 'p2'); assert.equal(view.isOpen(), false);
  view.present({ ...proposal, kind: 'plan.proposal', proposalType: 'plan', requestId: 'p3' });
  assert.equal(elements['document-path'].textContent, 'Plan · Workspace: Demo workspace');
  assert.match(elements['document-proposal-notice'].textContent, /does not create a file or authorize execution/);
  elements['document-cancel'].click(); await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(rejected.requestId, 'p3');
  view.present({ ...proposal, kind: 'adr.proposal', proposalType: 'adr', requestId: 'p4' });
  assert.equal(elements['document-path'].textContent, 'Decision record · Workspace: Demo workspace');
  elements['document-cancel'].click(); await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(rejected.requestId, 'p4');
  view.present({ requestId: 'doc', title: 'Plan', uri: 'file:///plan.md', content: '# Plan', version: 2 });
  assert.equal(elements['document-proposal-notice'].hidden, true);
  assert.equal(elements['document-save'].textContent, 'Save changes ↗');
  assert.equal(elements['document-cancel'].textContent, 'Close');
});
