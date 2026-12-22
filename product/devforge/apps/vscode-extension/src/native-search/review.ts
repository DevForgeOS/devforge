import * as vscode from 'vscode';
import { randomBytes, randomUUID } from 'node:crypto';
import { realpath, stat } from 'node:fs/promises';
import * as path from 'node:path';
import { z } from 'zod';
import { isPrivateWorkspacePath } from '../private-workspace.js';
import { isRemoteWorkspaceResult, workspaceRelativeResult } from './workspace-boundary.js';

const nativeSearch = z.object({
  status: z.literal('ready'), query: z.string(), replacement: z.string(), include: z.string(), exclude: z.string(),
  regex: z.boolean(), caseSensitive: z.boolean(), wholeWord: z.boolean(), preserveCase: z.boolean(), onlyOpenEditors: z.boolean(), onlyChangedFiles: z.boolean(), useExcludesAndIgnoreFiles: z.boolean(),
  files: z.array(z.object({ uri: z.string(), count: z.number().int().nonnegative(), matches: z.array(z.object({ before: z.string(), after: z.string(), contextBefore: z.string(), contextAfter: z.string(), line: z.number().int().positive(), range: z.unknown() })) }))
});
const captured = z.object({ workspace: z.string(), workspaceUri: z.string().optional(), search: nativeSearch, versions: z.array(z.unknown()) });
type Review = { id: string; snapshot: string; query: string; replacement: string; scope: string; exclude: string; regex: boolean; caseSensitive: boolean; wholeWord: boolean; preserveCase: boolean; onlyOpenEditors: boolean; onlyChangedFiles: boolean; useExcludesAndIgnoreFiles: boolean; manual: boolean; files: { uri: string; path: string; count: number; matches: { before: string; after: string; contextBefore: string; contextAfter: string; line: number }[] }[]; status: string; applied?: { files: number; matches: number; affected: { path: string; count: number }[]; verification: 'editor_content_matches_expected'; persisted: 'unknown' } };
type AssistantReview = { revision: string; status: 'not_requested' | 'pending' | 'reviewed' | 'concerns' | 'continued_without_review'; findings: string[]; shared: boolean; seen: Set<number>; limited: boolean };

/** Owns the local review window; all edits remain in the native workbench. */
export class NativeSearchReview implements vscode.Disposable {
  private panel?: vscode.WebviewPanel;
  private review?: Review;
  private starting = false;
  private busy = false;
  private activeOperation?: string;
  private assistantReview?: AssistantReview;
  private initialSelection?: { uri: string; matchIndex?: number; rangeKey?: string };
  private reviewStarted = 0;
  constructor(private readonly context: vscode.ExtensionContext, private readonly openSearch: (query: string, replacement: string, scope?: string) => Promise<unknown>, private readonly trace?: (id: string, phase: string, outcome: string, started: number) => void, private readonly onReady: () => void = () => {}) {}
  private record(review: Review, phase: string, outcome: string): void { this.trace?.(review.id, phase, outcome, this.reviewStarted || Date.now()); }
  private previewSummary(review: Review): string { const files = review.files.length, matches = review.files.reduce((sum, file) => sum + file.count, 0); return `${files} ${files === 1 ? 'file' : 'files'}, ${matches} ${matches === 1 ? 'match' : 'matches'}`; }

  async available(): Promise<boolean> {
    const commands = await vscode.commands.getCommands(true);
    return ['devforge.nativeSearch.beginReview', 'devforge.nativeSearch.capture', 'devforge.nativeSearch.openFile', 'devforge.nativeSearch.apply', 'devforge.nativeSearch.cancel', 'devforge.nativeSearch.moveReviewWindow'].every(command => commands.includes(command));
  }

  async start(query: string, replacement: string, scope = '', assistantRequested = true): Promise<Record<string, unknown>> {
    if (this.starting || this.panel) return { status: 'busy' };
    if (!vscode.workspace.isTrusted || vscode.workspace.workspaceFolders?.length !== 1 || vscode.workspace.workspaceFolders[0].uri.scheme !== 'file') throw new Error('Open one trusted local project.');
    if (!await this.available()) {
      return { status: 'unsupported', reason: 'native_review_host_unavailable' };
    }
    this.starting = true;
    this.reviewStarted = Date.now();
    this.initialSelection = undefined;
    try {
      if (!await vscode.commands.executeCommand<boolean>('devforge.nativeSearch.beginReview')) return { status: 'unavailable', reason: 'native_search_not_ready' };
      await this.openSearch(query, replacement, scope || undefined);
      await this.guidance('inputs');
      const id = randomUUID();
      const review = await this.capture(id, query, replacement, scope);
      if (!review) return { status: 'unavailable', reason: 'native_search_not_ready' };
      this.review = review;
      this.record(review, 'Native preview', this.previewSummary(review));
      this.assistantReview = this.newAssistantReview(!assistantRequested);
      await this.guidance('results');
      try { await this.show(); }
      catch (error) { review.status = 'failed'; throw error; }
      this.onReady();
      return this.status(id);
    } finally { this.starting = false; }
  }

  async startCurrent(selection?: { uri: string; matchIndex?: number; rangeKey?: string }): Promise<Record<string, unknown>> {
    if (this.starting || this.panel) return { status: 'busy' };
    if (!await this.available()) return { status: 'unsupported', reason: 'native_review_host_unavailable' };
    this.starting = true;
    this.reviewStarted = Date.now();
    try {
      const id = randomUUID();
      const review = await this.capture(id, '', '', '', true);
      if (!review) return { status: 'unavailable', reason: 'native_search_not_ready' };
      if (selection?.matchIndex !== undefined) {
        const snapshot = captured.safeParse(JSON.parse(review.snapshot));
        const selected = snapshot.success ? snapshot.data.search.files.find(file => file.uri === selection.uri)?.matches[selection.matchIndex] : undefined;
        if (!selected || typeof selection.rangeKey !== 'string' || selection.rangeKey.length > 512 || JSON.stringify(selected.range) !== selection.rangeKey) throw new Error('The selected search result changed. Search again before replacing.');
      }
      this.review = review;
      this.record(review, 'Native preview', this.previewSummary(review));
      if (selection && !review.files.some(file => file.uri === selection.uri && (selection.matchIndex === undefined || (Number.isInteger(selection.matchIndex) && selection.matchIndex >= 0 && selection.matchIndex < file.matches.length)))) throw new Error('The selected search result changed. Search again before replacing.');
      this.initialSelection = selection;
      this.assistantReview = this.newAssistantReview(true);
      await this.guidance('results');
      try { await this.show(); } catch (error) { review.status = 'failed'; throw error; }
      this.onReady();
      return this.status(id);
    } finally { this.starting = false; }
  }

  status(id: string): Record<string, unknown> {
    const review = this.review;
    if (!review || review.id !== id) return { status: 'unknown', requestId: id };
    return { status: review.status, requestId: id, revision: this.assistantReview?.revision, assistantReview: this.assistantReview?.status, files: review.files.length, matches: review.files.reduce((sum, file) => sum + file.count, 0), ...(this.assistantReview?.shared || review.applied ? { affected: review.files.slice(0, 100).map(({ path, count }) => ({ path, count })), truncated: review.files.length > 100 } : {}), ...(review.applied ? { applied: review.applied } : {}) };
  }

  /** Let a connected assistant request an advisory review of a locally started preview. */
  activeForAssistant(): Record<string, unknown> {
    const review = this.review, assistant = this.assistantReview;
    if (!review || !assistant || !this.panel || review.status !== 'awaiting_review') return { status: 'no_active_review' };
    if (assistant.status === 'not_requested') { assistant.status = 'pending'; this.record(review, 'Assistant audit', 'requested'); this.postReview(review); }
    return this.status(review.id);
  }
  hasActiveReview(): boolean { return !!this.panel && !!this.review && ['awaiting_review', 'confirming'].includes(this.review.status); }

  private newAssistantReview(manual: boolean): AssistantReview {
    return { revision: randomUUID(), status: manual ? 'not_requested' : 'pending', findings: [], shared: false, seen: new Set(), limited: false };
  }

  private async guidance(phase: 'inputs' | 'results' | 'clear'): Promise<void> {
    if ((await vscode.commands.getCommands(true)).includes('devforge.nativeSearch.guidance')) await vscode.commands.executeCommand('devforge.nativeSearch.guidance', phase);
  }

  private async currentSnapshot(review: Review): Promise<boolean> {
    const current = await vscode.commands.executeCommand<{ status: string; snapshot?: string }>('devforge.nativeSearch.capture');
    return this.review === review && review.status === 'awaiting_review' && current?.status === 'ready' && current.snapshot === review.snapshot;
  }

  /** Preview content leaves the IDE only after a local, snapshot-specific decision. */
  async evidence(id: string, revision: string, offset: number, limit: number): Promise<Record<string, unknown>> {
    const review = this.review, assistant = this.assistantReview;
    if (!review || !assistant || review.id !== id || assistant.revision !== revision || !this.panel || !vscode.workspace.isTrusted) return { status: 'unavailable' };
    if (!await this.currentSnapshot(review)) return { status: 'changed' };
    const matches = review.files.flatMap(file => file.matches.map(match => ({ path: file.path, ...match })));
    if (offset > matches.length) return { status: 'invalid_offset' };
    if (!assistant.shared) {
      const decision = await vscode.window.showWarningMessage('Allow the connected assistant to read the proposed changes for this search? This shares matching code and file paths.', { modal: true }, 'Share this preview');
      if (decision !== 'Share this preview') return { status: 'denied' };
      if (this.assistantReview !== assistant || !this.panel || !vscode.workspace.isTrusted || !await this.currentSnapshot(review)) return { status: 'changed' };
      assistant.shared = true;
      this.record(review, 'Preview sharing', 'approved locally');
    }
    const page = matches.slice(offset, offset + limit).map((item, index) => {
      const bounded = (value: string) => value.length > 500 ? (assistant.limited = true, value.slice(0, 500)) : value;
      assistant.seen.add(offset + index);
      return { path: item.path, line: item.line, before: bounded(item.before), after: bounded(item.after), contextBefore: bounded(item.contextBefore), contextAfter: bounded(item.contextAfter) };
    });
    return { status: 'ok', requestId: id, revision, search: { query: review.query, replacement: review.replacement, scope: review.scope, exclude: review.exclude, regex: review.regex, caseSensitive: review.caseSensitive, wholeWord: review.wholeWord, useExcludesAndIgnoreFiles: review.useExcludesAndIgnoreFiles }, checks: { nativeSearchCompleted: true, snapshotUnchangedAtRead: true, trustedSingleLocalProject: true, userApprovedSharing: true }, total: matches.length, offset, nextOffset: offset + page.length < matches.length ? offset + page.length : null, contentTruncated: assistant.limited, matches: page };
  }

  async submitAssistantReview(id: string, revision: string, verdict: 'reviewed' | 'concerns', findings: string[]): Promise<Record<string, unknown>> {
    const review = this.review, assistant = this.assistantReview;
    if (!review || !assistant || review.id !== id || assistant.revision !== revision || !this.panel || !assistant.shared || !vscode.workspace.isTrusted) return { status: 'unavailable' };
    if (!await this.currentSnapshot(review)) return { status: 'changed' };
    const total = review.files.reduce((sum, file) => sum + file.matches.length, 0);
    if (assistant.seen.size !== total || assistant.limited) return { status: 'incomplete_evidence', seen: assistant.seen.size, total, contentTruncated: assistant.limited };
    if (verdict === 'concerns' && !findings.length) return { status: 'findings_required' };
    assistant.status = verdict; assistant.findings = findings;
    this.record(review, 'Assistant audit', verdict === 'concerns' ? 'concerns reported' : 'review submitted');
    this.postReview(review);
    return { status: 'recorded', requestId: id, revision, assistantReview: verdict };
  }

  private async capture(id: string, query: string, replacement: string, scope: string, manual = false): Promise<Review | undefined> {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!vscode.workspace.isTrusted || vscode.workspace.workspaceFolders?.length !== 1 || !folder || folder.uri.scheme !== 'file') throw new Error('The project changed.');
    const base = await realpath(folder.uri.fsPath);
    let expectedInclude = '';
    if (scope && !manual) {
      const parts = scope.replace(/\\/g, '/').split('/');
      if (parts.some(part => !part || part === '.' || part === '..' || /[*?{}\[\],]/.test(part)) || path.isAbsolute(scope) || /^[a-z]:/i.test(scope)) throw new Error('Choose a project-relative file or folder.');
      const target = await realpath(vscode.Uri.joinPath(folder.uri, ...parts).fsPath);
      const rel = path.relative(base, target);
      if (!rel || rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel) || isPrivateWorkspacePath(rel) || isPrivateWorkspacePath(parts.join('/'))) throw new Error('The selected scope is outside the permitted project.');
      expectedInclude = parts.join('/') + ((await stat(target)).isDirectory() ? '/**' : '');
    }
    for (let attempt = 0; attempt < 150; attempt++) {
      const result = await vscode.commands.executeCommand<{status: string; snapshot?: string}>('devforge.nativeSearch.capture');
      if (result?.status === 'not_ready' || result?.status === 'changed') { await new Promise(resolve => setTimeout(resolve, 100)); continue; }
      if (result?.status !== 'ready' || !result.snapshot || result.snapshot.length > 20_000_000) throw new Error(`Native search review unavailable: ${result?.status ?? 'unknown'}.`);
      const parsed = captured.safeParse(JSON.parse(result.snapshot));
      if (!parsed.success) throw new Error('The native search returned an invalid review.');
      const native = parsed.data.search;
      if (!manual && (native.query !== query || native.replacement !== replacement || native.include !== expectedInclude || native.exclude || native.regex || !native.caseSensitive || native.wholeWord || native.preserveCase || native.onlyOpenEditors || native.onlyChangedFiles || !native.useExcludesAndIgnoreFiles)) {
        // The search command may return before the previous native search tree
        // has been replaced. Wait briefly, but never accept mismatched settings.
        if (attempt < 20) { await new Promise(resolve => setTimeout(resolve, 100)); continue; }
        throw new Error('Search settings changed or restrict the project. Adjust them in VS Code and start the review again.');
      }
      const files: Review['files'] = [];
      for (const file of native.files) {
        const original = vscode.Uri.parse(file.uri, true);
        let resource = original;
        const root = parsed.data.workspaceUri ? vscode.Uri.parse(parsed.data.workspaceUri, true) : undefined;
        if (isRemoteWorkspaceResult(original, root, folder.uri.path)) {
          // The workbench emits its native URI strings, which do not pass through
          // VS Code's normal URI transformer. Bind them to the captured trusted
          // root before mapping to this remote extension host's file system.
          resource = original.with({ scheme: 'file', authority: '' });
        }
        if (resource.scheme !== 'file' || resource.authority || resource.query || resource.fragment || !vscode.workspace.getWorkspaceFolder(resource)) throw new Error('A search result is outside the project.');
        const lexical = await workspaceRelativeResult(base, folder.uri.fsPath, resource.fsPath);
        if (scope && !manual && lexical.split(path.sep).join('/') !== scope.replace(/\\/g, '/') && !lexical.split(path.sep).join('/').startsWith(scope.replace(/\\/g, '/') + '/')) throw new Error('The search scope changed. Start the review again.');
        files.push({ uri: file.uri, path: lexical.split(path.sep).join('/'), count: file.count, matches: file.matches.map(({ before, after, contextBefore, contextAfter, line }) => ({ before, after, contextBefore, contextAfter, line })) });
      }
      return { id, snapshot: result.snapshot, query: native.query, replacement: native.replacement, scope: manual ? native.include : scope, exclude: native.exclude, regex: native.regex, caseSensitive: native.caseSensitive, wholeWord: native.wholeWord, preserveCase: native.preserveCase, onlyOpenEditors: native.onlyOpenEditors, onlyChangedFiles: native.onlyChangedFiles, useExcludesAndIgnoreFiles: native.useExcludesAndIgnoreFiles, manual, files, status: 'awaiting_review' };
    }
    return undefined;
  }

  private async show(): Promise<void> {
    const panel = this.panel = vscode.window.createWebviewPanel('devforge.nativeSearchReview', 'Review Find and Replace', vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'dist')] });
    const script = panel.webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'native-review.js'));
    const css = panel.webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'native-review.css'));
    const nonce = randomBytes(16).toString('hex');
    const messages = panel.webview.onDidReceiveMessage(message => { void this.onMessage(message); });
    panel.onDidDispose(() => {
      messages.dispose();
      if (this.review && ['awaiting_review', 'confirming'].includes(this.review.status)) { this.review.status = 'cancelled'; this.record(this.review, 'Local review', 'window closed'); }
      if (this.activeOperation) void vscode.commands.executeCommand('devforge.nativeSearch.cancel', this.activeOperation).then(undefined, () => {});
      if (this.panel === panel) this.panel = undefined;
      if (this.review?.status !== 'revision_requested') void this.guidance('clear');
    });
    panel.webview.html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${panel.webview.cspSource}; script-src 'nonce-${nonce}';"><link rel="stylesheet" href="${css}"><title>Review Find and Replace</title></head><body><main id="app" aria-live="polite"></main><script nonce="${nonce}" src="${script}"></script></body></html>`;
    panel.reveal(undefined, false);
    try {
      // Activation of a newly created editor and the workbench's active group
      // can settle at different times. The workbench command itself verifies
      // the exact review editor before it moves anything.
      let moved = false;
      for (let attempt = 0; attempt < 20 && this.panel === panel && !moved; attempt++) {
        if (panel.active) moved = !!await vscode.commands.executeCommand<boolean>('devforge.nativeSearch.moveReviewWindow');
        if (!moved) await new Promise(resolve => setTimeout(resolve, 100));
      }
      if (!moved) throw new Error('Window transfer failed');
    }
    catch { panel.dispose(); throw new Error('VS Code could not open a separate review window.'); }
  }

  private post(message: object): void { void this.panel?.webview.postMessage(message); }
  private async onMessage(message: unknown): Promise<void> {
    if (!message || typeof message !== 'object' || Array.isArray(message)) return;
    const request = message as Record<string, unknown>;
    const review = this.review;
    if (request.type === 'ready' && review) { this.postReview(review); return; }
    if (!review || request.id !== review.id || this.busy) return;
    if (request.type === 'cancel') { if (review.status === 'awaiting_review') { review.status = 'cancelled'; this.record(review, 'Local review', 'cancelled'); } this.panel?.dispose(); return; }
    if (request.type === 'revise' && review.status === 'awaiting_review') {
      review.status = 'revision_requested';
      this.panel?.dispose();
      await vscode.commands.executeCommand('workbench.view.search');
      await this.guidance('inputs');
      void vscode.window.showInformationMessage('Edit the search in VS Code, then run DevForge: Review Current VS Code Search to create a new preview.');
      return;
    }
    if (request.type === 'refresh' && (review.status === 'applied_file' || review.status === 'applied_match')) {
      this.busy = true; this.post({ type: 'busy', busy: true });
      try {
        const next = await this.capture(review.id, review.query, review.replacement, review.scope, review.manual);
        if (!next) throw new Error('Native search not ready.');
        next.applied = review.applied;
        this.review = next;
        this.initialSelection = undefined;
        this.assistantReview = this.newAssistantReview(this.assistantReview?.status === 'not_requested');
        this.postReview(next);
      } catch { review.status = 'changed'; this.post({ type: 'error', message: 'The remaining search results could not be refreshed. Start a new review in VS Code.' }); }
      finally { this.busy = false; }
      return;
    }
    if (review.status !== 'awaiting_review') return;
    if (!vscode.workspace.isTrusted || vscode.workspace.workspaceFolders?.length !== 1) { review.status = 'changed'; this.post({ type: 'error', message: 'The trusted project changed. Start the review again.' }); return; }
    const uri = typeof request.uri === 'string' && review.files.some(file => file.uri === request.uri) ? request.uri : undefined;
    if (request.type === 'open' && uri) {
      try {
        const opened = await vscode.commands.executeCommand<boolean>('devforge.nativeSearch.openFile', uri, review.snapshot);
        if (!opened) { review.status = 'changed'; this.post({ type: 'error', message: 'Search results changed. Start the review again.' }); }
      } catch { review.status = 'failed'; this.post({ type: 'error', message: 'VS Code could not open this preview.' }); }
    } else if (request.type === 'apply' && (request.scope === 'all' || (request.scope === 'file' && uri) || (request.scope === 'match' && uri && Number.isInteger(request.matchIndex) && (request.matchIndex as number) >= 0 && (request.matchIndex as number) < (review.files.find(file => file.uri === uri)?.matches.length ?? 0)))) {
      this.busy = true; this.post({ type: 'busy', busy: true });
      try {
        const assistant = this.assistantReview;
        if (assistant && (assistant.status === 'pending' || assistant.status === 'concerns')) {
          const text = assistant.status === 'pending' ? 'The assistant has not reviewed these changes. Continue without its review?' : 'The assistant reported concerns. Continue to the VS Code confirmation?';
          const decision = await vscode.window.showWarningMessage(text, { modal: true }, 'Continue to confirmation');
          if (decision !== 'Continue to confirmation' || this.review !== review || this.assistantReview !== assistant || !this.panel || review.status !== 'awaiting_review') { this.post({ type: 'busy', busy: false }); return; }
          if (assistant.status === 'pending') assistant.status = 'continued_without_review';
        }
        review.status = 'confirming'; this.activeOperation = randomUUID();
        this.record(review, 'Native replacement', request.scope === 'match' ? 'one change requested' : request.scope === 'file' ? 'one file requested' : 'all files requested');
        const outcome = await vscode.commands.executeCommand<{status: string; reason?: string}>('devforge.nativeSearch.apply', review.snapshot, request.scope === 'all' ? null : uri, this.activeOperation, request.scope === 'match' ? request.matchIndex : undefined);
        if (outcome?.status === 'applied') {
          review.status = request.scope === 'all' ? 'applied' : request.scope === 'match' ? 'applied_match' : 'applied_file';
          this.record(review, 'Native replacement', request.scope === 'match' ? 'one change applied' : request.scope === 'file' ? 'one file applied' : 'all files applied');
          const selected = request.scope === 'all' ? review.files : review.files.filter(file => file.uri === uri);
          review.applied = { files: selected.length, matches: request.scope === 'match' ? 1 : selected.reduce((sum, file) => sum + file.count, 0), affected: selected.slice(0, 100).map(({ path, count }) => ({ path, count: request.scope === 'match' ? 1 : count })), verification: 'editor_content_matches_expected', persisted: 'unknown' };
          this.post({ type: 'applied', scope: request.scope, message: 'VS Code completed the replacement. Check the editor for save state.' });
        } else if (outcome?.status === 'cancelled') { this.record(review, 'Native replacement', 'confirmation cancelled'); if (this.panel) review.status = 'awaiting_review'; this.post({ type: 'busy', busy: false }); }
        else if (outcome?.status === 'verification_failed' || outcome?.status === 'failed') { review.status = 'verification_failed'; const reason = outcome.reason && /^(prepare|apply|refresh|verify|content_mismatch)$/.test(outcome.reason) ? outcome.reason : 'unknown'; this.record(review, 'Native replacement', `verification failed: ${reason}`); this.post({ type: 'error', message: `VS Code could not verify the completed changes (${reason}). Files may have changed; inspect them before continuing.` }); }
        else { review.status = 'changed'; const detail = [outcome?.status, outcome?.reason].filter(value => typeof value === 'string' && /^[a-z_]{1,64}$/.test(value)).join(': '); this.post({ type: 'error', message: `The search or files changed${detail ? ` (${detail})` : ''}. Start the review again before replacing.` }); }
      } catch { this.record(review, 'Native replacement', 'failed'); review.status = 'failed'; this.post({ type: 'error', message: 'VS Code could not complete the replacement. Inspect the files before continuing.' }); }
      finally { this.activeOperation = undefined; this.busy = false; }
    }
  }

  private postReview(review: Review): void {
    this.post({ type: 'review', review: { id: review.id, initialSelection: this.initialSelection, project: vscode.workspace.workspaceFolders?.[0]?.name ?? 'Open project', query: review.query, replacement: review.replacement, scope: review.scope, exclude: review.exclude, regex: review.regex, caseSensitive: review.caseSensitive, wholeWord: review.wholeWord, preserveCase: review.preserveCase, onlyOpenEditors: review.onlyOpenEditors, onlyChangedFiles: review.onlyChangedFiles, useExcludesAndIgnoreFiles: review.useExcludesAndIgnoreFiles, assistantReview: this.assistantReview && { status: this.assistantReview.status, findings: this.assistantReview.findings }, files: review.files } });
  }

  dispose(): void { this.panel?.dispose(); }
}
