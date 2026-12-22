import { ConfirmDialog } from '@theia/core/lib/browser/dialogs';
import { headings } from '../../review/document-review.js';

/** Host-created, foreground review. All document and agent data is rendered as text. */
export async function showDocumentReview(uri: string, purpose: string, content: string): Promise<string | undefined> {
  const root = document.createElement('div'); root.className = 'df-document-review';
  const style = document.createElement('style');
  style.textContent = `.df-document-review{width:min(1000px,80vw);height:min(72vh,760px);display:flex;flex-direction:column;gap:12px;color:var(--theia-foreground)}.df-document-review *{box-sizing:border-box}.df-document-review p{margin:0;line-height:1.5}.df-document-review .meta{color:var(--theia-descriptionForeground);overflow-wrap:anywhere}.df-document-review .toolbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.df-document-review select{max-width:min(550px,90%);padding:6px;background:var(--theia-input-background);color:var(--theia-input-foreground);border:1px solid var(--theia-input-border)}.df-document-review textarea{flex:1;width:100%;min-height:240px;resize:none;padding:16px;border:1px solid var(--theia-input-border,var(--theia-focusBorder));background:var(--theia-editor-background);color:var(--theia-editor-foreground);font:14px/1.6 var(--theia-code-font-family,monospace);tab-size:4}.df-document-review textarea:focus-visible,.df-document-review select:focus-visible{outline:2px solid var(--theia-focusBorder)}.df-document-review details{font-size:12px}.df-document-review summary{cursor:pointer}`;
  const description = document.createElement('p'); description.textContent = purpose || 'Review this document, make any changes, and save when you are ready.';
  const path = document.createElement('p'); path.className = 'meta'; path.textContent = uri;
  const toolbar = document.createElement('div'); toolbar.className = 'toolbar';
  const label = document.createElement('label'); label.textContent = 'Jump to section'; label.htmlFor = 'df-review-sections';
  const select = document.createElement('select'); select.id = 'df-review-sections'; select.setAttribute('aria-label', 'Jump to document section');
  const input = document.createElement('textarea'); input.value = content; input.setAttribute('aria-label', 'Document contents'); input.spellcheck = false;
  const refresh = () => {
    const sections = headings(input.value); select.replaceChildren();
    const first = document.createElement('option'); first.value = ''; first.textContent = sections.length ? 'Choose a heading…' : 'No headings found'; select.append(first);
    for (const section of sections) { const option = document.createElement('option'); option.value = String(section.offset); option.textContent = section.title; select.append(option); }
  };
  select.addEventListener('change', () => { if (select.value === '') return; const offset = Number(select.value); input.focus(); input.setSelectionRange(offset, offset); });
  // Enter chooses a section; it must not trigger the surrounding dialog's Save button.
  select.addEventListener('keydown', event => { if (event.key === 'Enter') event.stopPropagation(); });
  input.addEventListener('input', refresh); refresh();
  toolbar.append(label, select);
  const help = document.createElement('details'); const summary = document.createElement('summary'); summary.textContent = 'How review works';
  const explanation = document.createElement('p'); explanation.textContent = 'Edit the document directly. Jump to a heading to navigate. Save changes returns a compact outcome to the agent; Cancel leaves your edits in this window unapplied. If the document changes elsewhere during review, save is stopped so you can reopen it safely.';
  help.append(summary, explanation); root.append(style, description, path, toolbar, input, help);
  const dialog = new ConfirmDialog({ title: 'Review and edit document', msg: root, ok: 'Save changes', cancel: 'Cancel', maxWidth: 1100 });
  const accepted = await dialog.open();
  return accepted === true ? input.value : undefined;
}
