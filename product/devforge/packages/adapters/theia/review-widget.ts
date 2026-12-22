import { inject, injectable } from '@theia/core/shared/inversify';
import { AbstractDialog, ConfirmDialog } from '@theia/core/lib/browser/dialogs';
import { FrontendApplicationContribution } from '@theia/core/lib/browser/frontend-application-contribution';
import { CommandContribution, CommandRegistry } from '@theia/core/lib/common/command';
import { EditorManager } from '@theia/editor/lib/browser/editor-manager';
import { WorkspaceService } from '@theia/workspace/lib/browser/workspace-service';
import URI from '@theia/core/lib/common/uri';
import { ReviewSession } from '../../review/review-session.js';
import { displayPath, editExcerpt } from '../../review/presentation.js';
import { getInteraction } from '../../interaction/catalog.js';
import { createTooltipControl, type TooltipControl } from '../../interaction/renderer.js';
import { InteractionContribution } from './interaction-contribution.js';

const css = `
.devforge-review-modal {width:min(1080px,90vw);max-width:90vw}
.devforge-review-modal .dialogContent {max-height:calc(90vh - 130px);overflow:auto}
.df-review {font:14px/1.5 var(--theia-ui-font-family);color:var(--theia-foreground)}
.df-review * {box-sizing:border-box}.df-review .intro {margin:0 0 18px;color:var(--theia-descriptionForeground)}
.df-review .status {padding:12px 14px;border-left:3px solid var(--theia-focusBorder);background:var(--theia-sideBar-background);margin:10px 0 18px;border-radius:4px}
.df-review .status.error,.df-review .status.conflict {border-color:var(--theia-errorForeground)}
.df-review .layout {display:grid;grid-template-columns:minmax(160px,230px) minmax(0,1fr);gap:22px}
.df-review .files {border-right:1px solid var(--theia-panel-border);padding-right:14px}.df-review h3 {font-size:13px;margin:0 0 10px}
.df-review .file {display:block;width:100%;text-align:left;margin:6px 0;overflow-wrap:anywhere}.df-review .file[aria-pressed=true]{border-color:var(--theia-focusBorder);background:var(--theia-list-hoverBackground);color:var(--theia-foreground)}
.df-review .path {color:var(--theia-descriptionForeground);overflow-wrap:anywhere;margin:0 0 10px}
.df-review .row {display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:10px 0}.df-review .row .spacer {flex:1}
.df-review button,.df-review select {font:inherit;padding:7px 12px;min-height:34px;border-radius:4px;border:1px solid var(--theia-panel-border);background:var(--theia-button-secondaryBackground);color:var(--theia-button-secondaryForeground);cursor:pointer}
.df-review button.primary {background:var(--theia-button-background);color:var(--theia-button-foreground)}.df-review button:disabled {opacity:.45;cursor:default}
.df-review button:focus-visible,.df-review select:focus-visible,.df-review pre:focus-visible {outline:2px solid var(--theia-focusBorder);outline-offset:2px}
.df-review .comparison {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.df-review .code {border:1px solid var(--theia-panel-border);border-radius:5px;overflow:hidden}
.df-review .code-label {padding:8px 12px;background:var(--theia-sideBar-background);font-weight:600}
.df-review pre {font:13px/1.65 var(--theia-code-font-family,monospace);white-space:pre-wrap;overflow-wrap:anywhere;max-height:34vh;min-height:100px;overflow:auto;padding:12px;margin:0;tab-size:4}
.df-review mark {color:inherit}.df-review mark.removed {background:var(--theia-diffEditor-removedTextBackground,rgba(240,100,100,.3))}.df-review mark.added {background:var(--theia-diffEditor-insertedTextBackground,rgba(90,190,130,.3))}
.df-review .actions {display:flex;justify-content:flex-end;gap:10px;margin-top:20px;padding-top:14px;border-top:1px solid var(--theia-panel-border)}
.df-review .df-tooltip-control {position:relative;display:inline-flex;margin-left:8px;vertical-align:middle}
.df-review .df-tooltip-button {padding:0;min-height:22px;width:22px;border-radius:50%;font-size:12px;font-weight:bold}
.df-review .df-tooltip {position:absolute;z-index:20;left:0;top:calc(100% + 6px);width:min(300px,65vw);padding:10px 12px;background:var(--theia-editorHoverWidget-background);color:var(--theia-editorHoverWidget-foreground);border:1px solid var(--theia-editorHoverWidget-border,var(--theia-focusBorder));border-radius:4px;box-shadow:0 3px 12px #0004;font-size:13px;line-height:1.45}
.df-review .df-tooltip[hidden] {display:none}
@media(max-width:700px){.df-review .layout,.df-review .comparison{grid-template-columns:1fr}.df-review .files{border-right:0;border-bottom:1px solid var(--theia-panel-border);padding:0 0 10px}}
`;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, value?: string, className?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag); if (value !== undefined) node.textContent = value; if (className) node.className = className; return node;
}

class ReviewDialog extends AbstractDialog<boolean> {
  private fileIndex = 0;
  private editIndex = 0;
  private selected?: string;
  private readonly body = el('div', undefined, 'df-review');
  private readonly unsubscribe: () => void;
  private readonly anchors: Array<[string, TooltipControl]> = [];
  constructor(private readonly session: ReviewSession, private readonly editors: EditorManager, private readonly workspace: WorkspaceService, private readonly interactions: InteractionContribution) {
    super({ title: 'Review proposed changes', maxWidth: 1200 });
    this.node.classList.add('devforge-review-modal');
    this.contentNode.append(el('style', css), this.body);
    this.appendCloseButton('Review later');
    this.unsubscribe = session.subscribe(() => this.render());
    this.render();
  }
  get value(): boolean { return false; }
  override dispose(): void { this.unsubscribe(); this.clearAnchors(); super.dispose(); }
  private clearAnchors(): void { for (const [id, control] of this.anchors) this.interactions.clearAnchor(id, control); this.anchors.length = 0; }
  private tooltip(id: 'tooltip.preview' | 'tooltip.change-status', anchor: string): HTMLElement {
    const control = createTooltipControl(getInteraction(id));
    this.interactions.setAnchor(anchor, control); this.anchors.push([anchor, control]); return control.element;
  }
  private button(label: string, id: string, title: string, action: () => void, disabled = false, primary = false): HTMLButtonElement {
    const button = el('button', label, primary ? 'primary' : undefined); button.type = 'button'; button.dataset.reviewAction = id;
    button.title = title; button.disabled = disabled; button.addEventListener('click', action); return button;
  }
  private render(): void {
    const active = document.activeElement as HTMLElement | null;
    const focusId = this.body.contains(active) ? active?.dataset.reviewAction : undefined;
    this.clearAnchors();
    this.body.replaceChildren();
    const intro = el('p', 'Review each change, then approve the proposal or return to it later.', 'intro');
    intro.append(this.tooltip('tooltip.preview', 'change.preview')); this.body.append(intro);
    const entry = this.session.selected ? this.session.entries.get(this.session.selected) : undefined;
    if (!entry) { this.body.append(el('p', 'There are no changes to review.')); return; }
    const { preview } = entry;
    if (this.selected !== preview.changeId) { this.selected = preview.changeId; this.fileIndex = 0; this.editIndex = 0; }
    const toolbar = el('div', undefined, 'row');
    const queue = el('select'); queue.setAttribute('aria-label', 'Choose a proposal'); queue.dataset.reviewAction = 'queue';
    for (const [id, item] of this.session.entries) { const option = el('option', `${item.status} · ${displayPath(item.preview.files[0]?.uri ?? '').split('/').pop()}`); option.value = id; queue.append(option); }
    queue.value = preview.changeId; queue.addEventListener('change', () => this.session.select(queue.value));
    toolbar.append(queue, el('span', '', 'spacer'), this.button('How review works', 'help', 'Learn about reviewing and applying changes', () => {
      void new ConfirmDialog({ title: 'You control the changes', msg: 'Review the affected file and its before and after code. Approve applies the proposal; Reject discards it. Review later leaves it pending until it expires. If the file changes, request a new preview. Applied edits use the editor’s Undo history; saving follows your IDE settings.', ok: 'Got it', cancel: 'Close' }).open();
    })); this.body.append(toolbar);
    const status = el('div', entry.message, `status ${entry.status}`); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
    status.append(this.tooltip('tooltip.change-status', 'change.status')); this.body.append(status);
    const layout = el('div', undefined, 'layout'), files = el('section', undefined, 'files'), content = el('section');
    files.setAttribute('aria-label', 'Affected files'); files.append(el('h3', `Files (${preview.files.length})`));
    preview.files.forEach((file, index) => {
      const control = this.button(`${displayPath(file.uri).split('/').pop()} · ${file.edits.length} edits`, `file-${index}`, displayPath(file.uri), () => { this.fileIndex = index; this.editIndex = 0; this.render(); });
      control.classList.add('file'); control.setAttribute('aria-pressed', String(index === this.fileIndex)); files.append(control);
    });
    const file = preview.files[this.fileIndex];
    if (file) {
      const root = this.workspace.tryGetRoots()[0]?.resource, path = displayPath(file.uri), base = root ? displayPath(root.toString()).replace(/\/$/, '') : '';
      const location = el('p', base && path.startsWith(base + '/') ? `${root!.path.base} / ${path.slice(base.length + 1)}` : path, 'path'); location.title = path; content.append(location);
      const navigation = el('div', undefined, 'row'); navigation.append(el('strong', `File ${this.fileIndex + 1} of ${preview.files.length}`));
      if (preview.files.length > 1) navigation.append(this.button('Previous file', 'prev-file', 'Review previous file', () => { this.fileIndex--; this.editIndex = 0; this.render(); }, this.fileIndex === 0), this.button('Next file', 'next-file', 'Review next file', () => { this.fileIndex++; this.editIndex = 0; this.render(); }, this.fileIndex === preview.files.length - 1));
      navigation.append(el('span', '', 'spacer'), this.button('Open file in editor', 'open-file', 'View the complete file in the editor', () => { void this.editors.open(new URI(file.uri)); })); content.append(navigation);
      const edits = el('div', undefined, 'row'); edits.append(el('strong', `Change ${file.edits.length ? this.editIndex + 1 : 0} of ${file.edits.length}`));
      if (file.edits.length > 1) edits.append(this.button('Previous change', 'prev-edit', 'Review previous change', () => { this.editIndex--; this.render(); }, this.editIndex === 0), this.button('Next change', 'next-edit', 'Review next change', () => { this.editIndex++; this.render(); }, this.editIndex === file.edits.length - 1)); content.append(edits);
      if (file.edits.length) {
        const excerpt = editExcerpt(file, this.editIndex), comparison = el('div', undefined, 'comparison');
        for (const [label, changed, marker] of [['Before', excerpt.removed, 'removed'], ['After', excerpt.added, 'added']]) {
          const box = el('section', undefined, 'code'); box.setAttribute('aria-label', `${label} code`); box.append(el('div', `${label} · line ${excerpt.line}`, 'code-label'));
          const code = el('pre'); code.tabIndex = 0; code.append(document.createTextNode(excerpt.prefix), el('mark', changed || (label === 'Before' ? '[insertion]' : '[deletion]'), marker), document.createTextNode(excerpt.suffix)); box.append(code); comparison.append(box);
        }
        content.append(comparison);
      } else content.append(el('p', 'No text changes were proposed.'));
      content.append(el('p', 'Unchanged context may be shortened. Open the file to see more.', 'path'));
    }
    layout.append(files, content); this.body.append(layout);
    const actions = el('div', undefined, 'actions'), enabled = entry.status === 'ready' || entry.status === 'waiting';
    actions.append(this.button('Reject change', 'reject', 'Discard this proposal without editing', () => { void this.session.decide(preview.changeId, false); }, !enabled), this.button(preview.files.length > 1 ? 'Approve all files and apply' : 'Approve and apply', 'approve', 'Apply this proposal after checking the file version', () => { void this.session.decide(preview.changeId, true); }, !enabled, true)); this.body.append(actions);
    if (focusId) this.body.querySelector<HTMLElement>(`[data-review-action="${focusId}"]`)?.focus();
  }
}

@injectable()
export class ReviewView implements FrontendApplicationContribution, CommandContribution {
  @inject(ReviewSession) private readonly session!: ReviewSession;
  @inject(EditorManager) private readonly editors!: EditorManager;
  @inject(WorkspaceService) private readonly workspace!: WorkspaceService;
  @inject(InteractionContribution) private readonly interactions!: InteractionContribution;
  private dialog?: ReviewDialog;
  private lastId?: string;
  private readonly statuses = new Map<string, string>();
  private unsubscribe?: () => void;
  onStart(): void {
    this.unsubscribe = this.session.subscribe(() => {
      const id = this.session.selected, status = id && this.session.entries.get(id)?.status;
      if (id && status && (id !== this.lastId || (status === 'waiting' && this.statuses.get(id) !== 'waiting'))) this.show();
      if (id && status) { this.lastId = id; this.statuses.set(id, status); }
    });
  }
  onStop(): void { this.unsubscribe?.(); this.dialog?.close(); }
  registerCommands(commands: CommandRegistry): void {
    commands.registerCommand({ id: 'devforge.review.open', label: 'DevForge: Review proposed changes' }, { execute: () => this.show() });
  }
  private show(): void {
    if (this.dialog) return;
    const dialog = this.dialog = new ReviewDialog(this.session, this.editors, this.workspace, this.interactions);
    void dialog.open().finally(() => { if (this.dialog === dialog) this.dialog = undefined; });
  }
}
