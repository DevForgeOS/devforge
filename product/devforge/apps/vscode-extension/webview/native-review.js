const vscode = acquireVsCodeApi();
const app = document.getElementById('app');
let review;
let selected = 0;
let change = 0;
let busy = false;
let message = '';
let outcome = '';
function send(type, extra = {}) { vscode.postMessage({ type, id: review?.id, ...extra }); }
function node(tag, text, className) { const element = document.createElement(tag); if (text !== undefined) element.textContent = text; if (className) element.className = className; return element; }
function button(label, action, disabled = false, className = '') { const element = node('button', label, className); element.type = 'button'; element.disabled = disabled; element.addEventListener('click', action); return element; }
function preview(contextBefore, changed, contextAfter) { const element = node('pre'); element.append(document.createTextNode(contextBefore), node('mark', changed || '∅'), document.createTextNode(contextAfter)); return element; }
function render() {
  app.replaceChildren();
  if (!review) { app.append(node('p', 'Preparing the VS Code review…')); return; }
  const heading = node('header');
  heading.append(node('p', 'DEVFORGE · VS CODE SEARCH', 'eyebrow'), node('h1', 'Review your changes'), node('p', 'Nothing changes until you choose Replace and confirm in VS Code.'));
  const total = review.files.reduce((sum, file) => sum + file.count, 0);
  const summary = node('section', undefined, 'summary');
  summary.append(node('strong', `${total} ${total === 1 ? 'change' : 'changes'} in ${review.files.length} ${review.files.length === 1 ? 'file' : 'files'}`), node('p', `Project: ${review.project}`), node('p', `Find: ${review.query}   →   Replace with: ${review.replacement || '(empty text)'}`), node('p', `Where: ${review.scope || 'Entire project'}${review.exclude ? ` · Excluding: ${review.exclude}` : ''}`), node('p', `${review.regex ? 'Regular expression' : 'Plain text'} · ${review.caseSensitive ? 'Case sensitive' : 'Case insensitive'}${review.wholeWord ? ' · Whole words' : ''}`));
  summary.append(node('p', `${review.onlyOpenEditors ? 'Open files only' : review.onlyChangedFiles ? 'Changed files only' : 'Workspace files'} · ${review.useExcludesAndIgnoreFiles ? 'VS Code exclusions and ignore files apply' : 'VS Code exclusions and ignore files are off'}${review.preserveCase ? ' · Preserve case' : ''}`));
  const assistant = review.assistantReview;
  if (assistant && assistant.status !== 'not_requested') {
    const labels = { pending: 'Assistant review: waiting', reviewed: 'Assistant review: submitted', concerns: 'Assistant review: concerns reported', continued_without_review: 'Assistant review: continued without review' };
    const status = node('section', undefined, 'assistant-review');
    status.append(node('strong', labels[assistant.status] || 'Assistant review: unavailable'));
    status.append(node('p', assistant.status === 'pending' ? 'The assistant can ask to inspect these changes. You choose whether to share them. You can continue without its review.' : 'The assistant’s report is advisory. You decide whether to replace.'));
    if (assistant.findings?.length) { const findings = node('ul'); assistant.findings.forEach(finding => findings.append(node('li', finding))); status.append(findings); }
    summary.append(status);
  }
  app.append(heading, summary);
  if (message) app.append(node('p', message, 'notice'));
  if (outcome) {
    const actions = node('footer');
    actions.append(button('Close', () => send('cancel')));
    if (outcome === 'file' || outcome === 'match') actions.append(button('Review remaining changes', () => { busy = true; outcome = ''; render(); send('refresh'); }, busy, 'primary'));
    app.append(actions); return;
  }
  if (!review.files.length) { app.append(node('p', 'No matches were found. Return to VS Code to adjust your search.'), button('Close', () => send('cancel'))); return; }
  const layout = node('div', undefined, 'layout');
  const list = node('nav', undefined, 'files'); list.setAttribute('aria-label', 'Files with matching text');
  review.files.forEach((file, index) => { const item = button(`${file.path} · ${file.count}`, () => { selected = index; change = 0; render(); }, busy, index === selected ? 'selected' : ''); item.setAttribute('aria-current', index === selected ? 'true' : 'false'); list.append(item); });
  const file = review.files[selected];
  const detail = node('section', undefined, 'detail');
  const controls = node('div', undefined, 'navigation');
  controls.append(button('← Previous file', () => { selected--; change = 0; render(); }, busy || selected === 0), node('span', `File ${selected + 1} of ${review.files.length}`), button('Next file →', () => { selected++; change = 0; render(); }, busy || selected + 1 === review.files.length));
  detail.append(node('h2', file.path), controls, button('Open full VS Code diff', () => send('open', { uri: file.uri }), busy), button('Replace in this file…', () => { busy = true; render(); send('apply', { scope: 'file', uri: file.uri }); }, busy, 'secondary'));
  const current = file.matches[change];
  if (current) {
    const nav = node('div', undefined, 'navigation');
    nav.append(button('← Previous change', () => { change--; render(); }, busy || change === 0), node('span', `Change ${change + 1} of ${file.matches.length} · Line ${current.line}`), button('Next change →', () => { change++; render(); }, busy || change + 1 === file.matches.length));
    const compare = node('div', undefined, 'compare');
    const before = node('div', undefined, 'before'); before.append(node('h3', 'Before · removed'), preview(current.contextBefore, current.before, current.contextAfter));
    const after = node('div', undefined, 'after'); after.append(node('h3', 'After · added'), preview(current.contextBefore, current.after, current.contextAfter));
    compare.append(before, after); detail.append(nav, compare, button('Replace this change…', () => { busy = true; render(); send('apply', { scope: 'match', uri: file.uri, matchIndex: change }); }, busy, 'secondary'));
  }
  layout.append(list, detail); app.append(layout);
  const footer = node('footer');
  footer.append(button('Cancel', () => send('cancel'), busy), button('Edit search in VS Code', () => send('revise'), busy), button('Replace all reviewed files…', () => { busy = true; render(); send('apply', { scope: 'all' }); }, busy, 'primary'));
  app.append(footer);
}
window.addEventListener('message', event => {
  const data = event.data;
  if (data?.type === 'review') { const same = review?.id === data.review.id; review = data.review; const initial = review.initialSelection; const index = initial ? review.files.findIndex(file => file.uri === initial.uri) : -1; selected = index >= 0 ? index : same ? Math.min(selected, Math.max(0, review.files.length - 1)) : 0; change = index >= 0 && Number.isInteger(initial.matchIndex) ? initial.matchIndex : 0; busy = false; message = ''; outcome = ''; }
  else if (data?.type === 'busy') busy = data.busy;
  else if (data?.type === 'error') { busy = false; message = data.message; outcome = 'error'; }
  else if (data?.type === 'applied') { busy = false; message = data.message; outcome = data.scope; }
  render();
});
render();
send('ready');
