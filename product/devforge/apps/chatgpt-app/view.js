import { App } from '@modelcontextprotocol/ext-apps';

const root = document.getElementById('app');
const style = document.createElement('style');
style.textContent = `body{margin:0;font:14px/1.5 system-ui;background:var(--color-background-primary,#171a25);color:var(--color-text-primary,#eef0f8)}main{padding:22px}h1{font-size:21px;margin:0 0 4px}p{color:#aab3c5}textarea{box-sizing:border-box;width:100%;min-height:300px;padding:15px;background:#111723;color:#edf2fb;border:1px solid #59627a;border-radius:8px;font:14px/1.6 monospace}label{display:block;margin:12px 0 6px}button,select{font:inherit;padding:9px;border-radius:6px;margin:8px 6px 0 0}button{cursor:pointer}button:focus-visible,textarea:focus-visible,select:focus-visible{outline:3px solid #a396ff}#status{min-height:1.5em}`;
document.head.append(style);
root.innerHTML = '<h1 id="title">Review a draft</h1><p>Read, navigate and edit. Sending your review shares the draft with the assistant; this example does not save a file.</p><label for="outline">Jump to heading</label><select id="outline"><option value="">Choose a section</option></select><label for="draft">Draft text</label><textarea id="draft" maxlength="20000"></textarea><div><button id="submit" type="button">Share reviewed draft</button></div><p id="status" role="status" aria-live="polite"></p>';
const title = root.querySelector('#title');
const input = root.querySelector('#draft');
const outline = root.querySelector('#outline');
const status = root.querySelector('#status');
const submit = root.querySelector('#submit');
let original = '';
let loaded = false;
let connected = false;
const app = new App({ name: 'DevForge draft review', version: '0.1.0' }, {});
function rebuildOutline() {
  outline.replaceChildren(new Option('Choose a section', ''));
  for (const match of input.value.matchAll(/^#{1,6}\s+(.+)$/gm)) {
    if (outline.options.length > 100) break;
    outline.add(new Option(match[1].slice(0, 160), String(match.index)));
  }
}
outline.addEventListener('change', () => { if (outline.value !== '') { const offset = Number(outline.value); input.focus(); input.setSelectionRange(offset, offset); } });
input.addEventListener('input', rebuildOutline);
app.ontoolresult = result => {
  const data = result.structuredContent;
  if (!data || typeof data.title !== 'string' || typeof data.draft !== 'string' || data.title.length > 200 || data.draft.length > 20000) return;
  title.textContent = data.title; input.value = data.draft; original = data.draft; loaded = true; rebuildOutline(); status.textContent = 'Draft ready to review.';
};
submit.addEventListener('click', async () => {
  if (!loaded || !connected) { status.textContent = 'The draft or host connection is not ready.'; return; }
  submit.disabled = true;
  try {
    const reviewed = { kind: 'devforge.reviewed-draft', title: title.textContent, changed: input.value !== original, draft: input.value };
    await app.updateModelContext({ structuredContent: reviewed });
    status.textContent = 'Review shared with the host for the next conversation turn. No file was saved.';
  } catch { status.textContent = 'The host did not accept the review. Your text remains here.'; }
  finally { submit.disabled = false; }
});
app.connect().then(() => { connected = true; }).catch(() => { status.textContent = 'Could not connect to the host. Your text remains here.'; });
