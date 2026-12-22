import * as vscode from 'vscode';
import { randomBytes, randomUUID } from 'node:crypto';
import { realpath, stat } from 'node:fs/promises';
import * as path from 'node:path';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { getInteraction, interactionIds, type InteractionId } from '../../../packages/interaction/catalog.js';
import { McpBridge, nativeFailure } from './mcp-bridge.js';
import { StandaloneGuidance, type StandaloneDocument } from './standalone.js';
import { BridgePairing } from './bridge-pairing.js';
import { WorkspaceReplace } from './workspace-replace.js';
import { WorkflowDiagnostics } from './devtools/workflow-diagnostics.js';
import { previewNudge } from '../../../packages/interaction/preview-nudge.js';
import { isPrivateWorkspacePath } from './private-workspace.js';
import { NativeSearchReview } from './native-search/review.js';
import { NativeSearchGuidance } from './native-search/guidance.js';
import { provisionAssistantConnection } from './assistant-connection.js';

declare const DEVFORGE_INTERNAL: boolean;

type DocumentState = { uri: string; content: string; version: number; dirty: boolean; purpose?: string; requestId?: string };
type ReviewResult = { status: string; changed?: boolean; uri?: string; version?: number; message?: string; content?: string };
type Pending = { id: string; uri: string; resolve: (outcome: ReviewResult) => void; timeout: ReturnType<typeof setTimeout> };
const MAX_TEXT = 1_000_000;

/** VS Code host boundary: only host-provided, workspace-scoped operations. */
export class DevForgeHost implements vscode.Disposable {
  readonly bridge = new McpBridge(this);
  readonly standalone: StandaloneGuidance;
  private panel?: vscode.WebviewPanel;
  private current?: DocumentState;
  private pending?: Pending;
  private saving = false;
  private openingReview = false;
  private ready = false;
  private pendingLearning?: InteractionId;
  private pendingGuides: { query: string; replacement?: string }[] = [];
  private readonly workspaceReplace = new WorkspaceReplace();
  private readonly standaloneWorkspaceReplace = new WorkspaceReplace();
  private readonly nativeSearchReview: NativeSearchReview;
  private readonly nativeSearchGuidance: NativeSearchGuidance;
  private readonly searchLifecycle = new vscode.EventEmitter<'ready' | 'cancelled'>();
  private readonly diffContent = new Map<string, string>();
  private pendingReplace?: Awaited<ReturnType<WorkspaceReplace['create']>>;
  private replaceScan?: AbortController;
  private pendingReplaceStart?: { query: string; replacement: string; scope: string };
  private replaceOutcome: Record<string, unknown> = { status: 'idle' };
  private readonly pairing: BridgePairing;
  private readonly diagnostics?: WorkflowDiagnostics;
  readonly openDeveloperDiagnostics?: () => Promise<Record<string, unknown>>;
  private diagnosticRun?: { id: string; started: number; previewId?: string };
  private previewNudgeActive = false;
  constructor(private readonly context: vscode.ExtensionContext) {
    this.nativeSearchReview = new NativeSearchReview(context, (query, replacement, scope) => this.searchInWorkspace(query, replacement, scope), (id, phase, outcome, started) => this.diagnostics?.record(id, phase, outcome, started), () => this.searchLifecycle.fire('ready'));
    this.nativeSearchGuidance = new NativeSearchGuidance(fields => this.startLocalNativeSearchReview(fields.query, fields.replacement, fields.scope), () => {
      this.searchLifecycle.fire('cancelled');
      // A successful handoff leaves the review responsible for its highlights.
      // A cancelled guide must remove its own frame without disturbing a review
      // that may have been started independently in the meantime.
      if (!this.nativeSearchReview.hasActiveReview()) void vscode.commands.executeCommand('devforge.nativeSearch.guidance', 'clear').then(undefined, () => {});
    });
    if (DEVFORGE_INTERNAL) {
      this.diagnostics = new WorkflowDiagnostics(context);
      this.openDeveloperDiagnostics = async () => (await this.diagnostics!.open()) ? { status: 'shown' } : { status: 'unavailable', reason: 'diagnostics_window_unavailable' };
    }
    context.subscriptions.push(vscode.workspace.registerTextDocumentContentProvider('devforge-preview', {
      provideTextDocumentContent: uri => this.diffContent.get(uri.toString()) ?? ''
    }));
    this.pairing = new BridgePairing(context, this.bridge);
    this.standalone = new StandaloneGuidance(vscode.Uri.joinPath(context.extensionUri, 'dist', 'standalone').fsPath, async url => {
      if (process.platform !== 'win32') throw new Error('Standalone window launching is currently supported on Windows only.');
      const candidates = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].filter((item): item is string => !!item)
        .flatMap(base => [path.join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe'), path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe')]);
      const browser = candidates.find(candidate => existsSync(candidate));
      if (!browser) throw new Error('Microsoft Edge or Google Chrome is required for the standalone window.');
      const child = spawn(browser, [`--app=${url}`, '--new-window', '--no-first-run'], { detached: true, stdio: 'ignore', windowsHide: false });
      await new Promise<void>((resolve, reject) => { child.once('spawn', resolve); child.once('error', reject); });
      child.unref();
    }, (query, replacement) => this.searchInWorkspace(query, replacement), () => vscode.workspace.isTrusted, () => this.pickStandaloneDocument(), {
      workspace: () => { const folders = vscode.workspace.workspaceFolders ?? []; return vscode.workspace.isTrusted && folders.length === 1 && folders[0].uri.scheme === 'file' ? folders[0].uri.toString() : undefined; },
      workspaceLabel: () => vscode.workspace.workspaceFolders?.[0]?.name ?? 'Open project',
      preview: terms => this.standaloneWorkspaceReplace.create(terms.query, terms.replacement, terms.scope),
      file: (id, index) => this.standaloneWorkspaceReplace.file(id, index),
      apply: id => this.standaloneWorkspaceReplace.apply(id),
      cancel: id => this.standaloneWorkspaceReplace.cancel(id)
    }, () => DEVFORGE_INTERNAL || context.extensionMode !== vscode.ExtensionMode.Production);
  }

  async startStandaloneGuide(query: string, replacement?: string): Promise<Record<string, unknown>> {
    if (!vscode.workspace.isTrusted) throw new Error('Trust the workspace before using DevForge.');
    return this.standalone.request(query, replacement);
  }
  standaloneGuideStatus(requestId: string): Record<string, unknown> { return this.standalone.status(requestId); }

  private workspaceFolder(name?: string): vscode.WorkspaceFolder {
    if (!vscode.workspace.isTrusted) throw new Error('Trust the workspace before using DevForge.');
    const folders = vscode.workspace.workspaceFolders ?? [];
    const matches = name === undefined ? folders : folders.filter(folder => folder.name === name);
    if (matches.length !== 1 || matches[0].uri.scheme !== 'file') throw new Error('Choose an unambiguous local workspace folder.');
    return matches[0];
  }

  private async workspaceUri(filePath: string, workspace?: string): Promise<vscode.Uri> {
    const folder = this.workspaceFolder(workspace);
    const parts = filePath.replace(/\\/g, '/').split('/');
    if (!filePath || filePath.length > 4096 || filePath.includes('\0') || path.isAbsolute(filePath) || /^[a-z]:/i.test(filePath) || parts.some(part => !part || part === '.' || part === '..')) {
      throw new Error('Choose a workspace-relative file path.');
    }
    const resource = vscode.Uri.joinPath(folder.uri, ...parts);
    // This also resolves junctions and symbolic links, rejecting escapes.
    await this.document(resource.toString());
    return resource;
  }

  async reviewWorkspaceFile(filePath: string, workspace?: string, purpose?: string): Promise<ReviewResult> {
    const resource = await this.workspaceUri(filePath, workspace);
    return this.reviewDocument(resource.toString(), purpose);
  }

  /** Present an existing, scoped document in the separate surface; await the local decision. */
  async reviewStandaloneWorkspaceFile(filePath: string, workspace?: string, purpose = ''): Promise<ReviewResult> {
    if (this.current || this.pending || this.openingReview) return { status: 'busy', message: 'Another document review is open.' };
    if (purpose.length > 500) throw new Error('Review purpose is too long.');
    this.openingReview = true;
    try { return await this.presentStandaloneDocument(await this.workspaceUri(filePath, workspace), purpose); }
    finally { this.openingReview = false; }
  }

  /** An explicit review of proposed instruction text; it never writes a file. */
  async reviewInstruction(kind: 'rule' | 'memory' | 'plan' | 'adr', title: string, content: string, workspace?: string, correlationId?: string): Promise<ReviewResult> {
    if (correlationId && this.standalone.hasReviewRequest(correlationId)) return { status: 'conflict', message: 'This request ID was already used. Send a new ID for a new review.' };
    if (this.current || this.pending || this.openingReview) return { status: 'busy', message: 'Another document review is open.' };
    const folder = this.workspaceFolder(workspace);
    const preferenceKey = `devforge.review.suppress.${kind}.${folder.uri.toString()}`;
    if (this.context.workspaceState.get(preferenceKey) === true) return { status: 'not_presented', message: `Review of ${kind} proposals is hidden in this workspace. This is not approval.` };
    this.openingReview = true;
    try {
      const proposal: StandaloneDocument = { kind: kind === 'plan' ? 'plan.proposal' : kind === 'adr' ? 'adr.proposal' : 'instruction.proposal', schemaVersion: 1, requestId: correlationId ?? randomUUID(), uri: folder.uri.toString(), title, purpose: `Review this proposed workspace ${kind === 'adr' ? 'decision record' : kind}.`, content, version: 0, proposalType: kind, scope: { kind: 'workspace', name: folder.name } };
      return await this.standalone.reviewDocument(proposal, async (edited, version, suppressFuture) => {
        if (!vscode.workspace.isTrusted || version !== 0 || edited.length > 20000) throw new Error('This proposal is no longer available or is too large.');
        if (suppressFuture) await this.context.workspaceState.update(preferenceKey, true);
        const changed = edited !== content;
        return changed ? { status: 'approved', changed, content: edited } : { status: 'approved', changed };
      });
    } finally { this.openingReview = false; }
  }

  async resetReviewPreferences(): Promise<void> {
    const keys = this.context.workspaceState.keys().filter(key => key.startsWith('devforge.review.suppress.'));
    await Promise.all(keys.map(key => this.context.workspaceState.update(key, undefined)));
    await this.context.workspaceState.update('devforge.nudge.incompletePreview.hidden', undefined);
  }

  private async presentStandaloneDocument(uri: vscode.Uri, purpose: string): Promise<ReviewResult> {
    const doc = await this.document(uri.toString());
    const snapshot: StandaloneDocument = { kind: 'document.review', schemaVersion: 1, requestId: randomUUID(), uri: doc.uri.toString(), title: path.basename(doc.uri.fsPath), purpose, content: doc.getText(), version: doc.version };
    return this.standalone.reviewDocument(snapshot, async (content, version) => {
      const current = await this.document(snapshot.uri);
      if (version !== snapshot.version || current.version !== snapshot.version || current.getText() !== snapshot.content) throw new Error('The document changed during review. Close it and open it again before saving.');
      const changed = content !== snapshot.content;
      if (changed) {
        const edit = new vscode.WorkspaceEdit(); const last = current.lineCount - 1;
        edit.replace(current.uri, new vscode.Range(0, 0, last, current.lineAt(last).text.length), content);
        if (!await vscode.workspace.applyEdit(edit)) throw new Error('The editor did not apply the change.');
      }
      if (!await current.save()) throw new Error('The editor could not save the document; inspect the open file.');
      return { status: 'saved', uri: current.uri.toString(), version: current.version, changed };
    });
  }

  private async pickStandaloneDocument(): Promise<{status: string}> {
    if (this.current || this.pending || this.openingReview) throw new Error('Another review is open.');
    this.openingReview = true;
    try {
      const selected = await vscode.window.showOpenDialog({ canSelectMany: false, canSelectFolders: false, openLabel: 'Review file', defaultUri: vscode.workspace.workspaceFolders?.[0]?.uri });
      if (!selected?.[0]) { this.openingReview = false; return { status: 'cancelled' }; }
      // Validate workspace containment before reporting that review was requested.
      await this.document(selected[0].toString());
      void this.presentStandaloneDocument(selected[0], 'Read, edit, and save when you are ready.').catch(error => {
        void vscode.window.showWarningMessage(error instanceof Error ? error.message : 'Could not open the document.');
      }).finally(() => { this.openingReview = false; });
      return { status: 'requested' };
    } catch (error) { this.openingReview = false; throw error; }
  }

  async listReviewDocuments(workspace?: string): Promise<{ workspace: string; files: string[]; truncated: boolean }> {
    const folder = this.workspaceFolder(workspace);
    const candidates = await vscode.workspace.findFiles(new vscode.RelativePattern(folder, '**/*.{md,mdx,txt}'), undefined, 51);
    const base = await realpath(folder.uri.fsPath);
    const files: string[] = [];
    for (const candidate of candidates) {
      try {
        const relative = path.relative(base, await realpath(candidate.fsPath));
        if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) continue;
        // Report the workspace path rather than exposing the resolved target.
        files.push(path.relative(folder.uri.fsPath, candidate.fsPath).split(path.sep).join('/'));
      } catch { /* Removed or inaccessible files are omitted. */ }
    }
    return { workspace: folder.name, files: files.slice(0, 50), truncated: candidates.length > 50 };
  }

  private async document(uri: string): Promise<vscode.TextDocument> {
    if (!vscode.workspace.isTrusted) throw new Error('Trust the workspace before using DevForge.');
    const resource = vscode.Uri.parse(uri, true);
    if (resource.scheme !== 'file' || resource.authority || resource.query || resource.fragment) throw new Error('Only local workspace files are supported.');
    const folder = vscode.workspace.getWorkspaceFolder(resource);
    if (!folder || folder.uri.scheme !== 'file') throw new Error('Choose a file within the current workspace.');
    const [base, target] = await Promise.all([realpath(folder.uri.fsPath), realpath(resource.fsPath)]);
    const relative = path.relative(base, target);
    if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) throw new Error('The file resolves outside the workspace.');
    const doc = await vscode.workspace.openTextDocument(resource);
    if (doc.getText().length > MAX_TEXT) throw new Error('This document is too large for review.');
    return doc;
  }

  async snapshot(uri: string): Promise<{uri: string; version: number; text: string}> {
    const doc = await this.document(uri); return { uri: doc.uri.toString(), version: doc.version, text: doc.getText() };
  }

  /** Reject private session records before exposing language-provider results. */
  private async languageDocument(uri: string): Promise<vscode.TextDocument> {
    const resource = vscode.Uri.parse(uri, true);
    const folder = vscode.workspace.getWorkspaceFolder(resource);
    if (!folder || folder.uri.scheme !== 'file' || resource.scheme !== 'file') throw new Error('Choose a local workspace file.');
    const [base, target] = await Promise.all([realpath(folder.uri.fsPath), realpath(resource.fsPath)]);
    if (isPrivateWorkspacePath(path.relative(folder.uri.fsPath, resource.fsPath)) || isPrivateWorkspacePath(path.relative(base, target))) throw new Error('Private DevForge data is outside tool scope.');
    return this.document(uri);
  }

  async definitions(uri: string, line: number, character: number): Promise<{uri: string; line: number; character: number}[]> {
    const doc = await this.languageDocument(uri);
    if (!Number.isSafeInteger(line) || !Number.isSafeInteger(character) || line < 0 || character < 0 || line >= doc.lineCount || character > doc.lineAt(line).text.length) throw new Error('Position is outside the document.');
    const locations = await vscode.commands.executeCommand<(vscode.Location | vscode.LocationLink)[]>('vscode.executeDefinitionProvider', doc.uri, new vscode.Position(line, character));
    if (!locations) throw new Error('No definition provider returned results.');
    const safe: {uri: string; line: number; character: number}[] = [];
    for (const item of locations) {
      const target = 'targetUri' in item ? item.targetUri : item.uri;
      const range = 'targetUri' in item ? item.targetSelectionRange ?? item.targetRange : item.range;
      try { const opened = await this.languageDocument(target.toString()); safe.push({ uri: opened.uri.toString(), line: range.start.line, character: range.start.character }); } catch { /* Filter locations outside the permitted workspace. */ }
      if (safe.length > 100) break;
    }
    return safe;
  }

  async getFileDiagnostics(uri: string): Promise<{line: number; character: number; severity: number; message: string}[]> {
    const doc = await this.languageDocument(uri);
    return vscode.languages.getDiagnostics(doc.uri).slice(0, 101).map(item => ({ line: item.range.start.line, character: item.range.start.character, severity: item.severity, message: item.message.slice(0, 1000) }));
  }

  async references(uri: string, line: number, character: number): Promise<{uri: string; line: number; character: number}[]> {
    const doc = await this.languageDocument(uri);
    if (!Number.isSafeInteger(line) || !Number.isSafeInteger(character) || line < 0 || character < 0 || line >= doc.lineCount || character > doc.lineAt(line).text.length) throw new Error('Position is outside the document.');
    const locations = await vscode.commands.executeCommand<vscode.Location[]>('vscode.executeReferenceProvider', doc.uri, new vscode.Position(line, character));
    if (!locations) throw new Error('No reference provider returned results.');
    const safe: {uri: string; line: number; character: number}[] = [];
    for (const item of locations) {
      try { const target = await this.languageDocument(item.uri.toString()); safe.push({ uri: target.uri.toString(), line: item.range.start.line, character: item.range.start.character }); } catch { /* Exclude resources outside this workspace. */ }
      if (safe.length > 100) break;
    }
    return safe;
  }

  async searchInWorkspace(query: string, replacement?: string, scope?: string): Promise<{status: 'shown'}> {
    if (!vscode.workspace.isTrusted) throw new Error('Trust the workspace before using DevForge.');
    if (!query || query.length > 4096 || (replacement?.length ?? 0) > 4096) throw new Error('Enter a search term of at most 4096 characters.');
    if (!vscode.workspace.workspaceFolders?.length) throw new Error('Open a project before searching.');
    if (replacement !== undefined && vscode.workspace.getConfiguration('search').get<string>('mode', 'view') !== 'view') throw new Error('Native replace with supplied text requires VS Code search mode set to view.');
    // VS Code resolves ${...} in command arguments. Reject these sequences so
    // an assistant cannot substitute environment variables or configuration.
    if (query.includes('${') || replacement?.includes('${') || scope?.includes('${')) throw new Error('Variable expressions are not supported in search terms.');
    let filesToInclude: string | undefined;
    if (scope) {
      const folder = this.workspaceFolder();
      const parts = scope.replace(/\\/g, '/').split('/');
      if (scope.length > 1000 || path.isAbsolute(scope) || /^[a-z]:/i.test(scope) || parts.some(part => !part || part === '.' || part === '..' || /[*?{}\[\],]/.test(part))) throw new Error('Choose a project-relative file or folder.');
      if (isPrivateWorkspacePath(parts.join('/'))) throw new Error('Private DevForge data is outside search scope.');
      const [base, target] = await Promise.all([realpath(folder.uri.fsPath), realpath(vscode.Uri.joinPath(folder.uri, ...parts).fsPath)]);
      const relative = path.relative(base, target);
      if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) throw new Error('Choose a file or folder within the project.');
      if (isPrivateWorkspacePath(relative)) throw new Error('Private DevForge data is outside search scope.');
      filesToInclude = parts.join('/') + ((await stat(target)).isDirectory() ? '/**' : '');
    }
    await vscode.commands.executeCommand('workbench.action.findInFiles', { query, replace: replacement, filesToInclude: filesToInclude ?? '', filesToExclude: '', showIncludesExcludes: !!filesToInclude, triggerSearch: true, isRegex: false, isCaseSensitive: true, matchWholeWord: false, preserveCase: false, onlyOpenEditors: false, useExcludeSettingsAndIgnoreFiles: true });
    return { status: 'shown' }; // opening native search is not replacement execution
  }

  async previewWorkspaceReplace(query: string, replacement: string, scope = ''): Promise<Record<string, unknown>> {
    if (this.replaceScan) throw new Error('A preview is already scanning. Cancel it before starting another.');
    this.diagnosticRun = { id: randomUUID(), started: Date.now() };
    this.traceWorkflow('Preview requested', 'started');
    const controller = this.replaceScan = new AbortController();
    this.diffContent.clear();
    this.pendingReplaceStart = { query, replacement, scope };
    let preview: Awaited<ReturnType<WorkspaceReplace['create']>>;
    try {
      await this.openExperience();
      if (this.ready) { this.post({ type: 'replaceStart', ...this.pendingReplaceStart }); this.pendingReplaceStart = undefined; }
      preview = await this.workspaceReplace.create(query, replacement, scope, { signal: controller.signal, onProgress: (scanned, total) => this.post({ type: 'replaceProgress', scanned, total }) });
    } catch (error) {
      this.traceWorkflow('Preview', controller.signal.aborted ? 'cancelled' : 'failed');
      throw error;
    } finally {
      if (this.replaceScan === controller) this.replaceScan = undefined;
      this.pendingReplaceStart = undefined;
    }
    if (controller.signal.aborted) throw new Error('Search cancelled.');
    if (this.diagnosticRun) this.diagnosticRun.previewId = preview.id;
    if (this.diagnosticRun) this.diagnostics?.record(this.diagnosticRun.id, 'Preview completeness gate', preview.incomplete || preview.skipped ? 'blocked: incomplete' : 'passed', this.diagnosticRun.started, { type: 'workspace.replace.preview', version: 1, incomplete: preview.incomplete, skipped: preview.skipped });
    this.traceWorkflow('Preview', 'ready for review');
    this.pendingReplace = preview;
    this.replaceOutcome = { status: 'awaiting_review', previewId: preview.id, files: preview.files.length, matches: preview.matches, affected: preview.files.slice(0, 100), truncated: preview.files.length > 100, incomplete: preview.incomplete, skipped: preview.skipped, excluded: preview.excluded };
    if (this.ready) { this.post({ type: 'replacePreview', preview }); this.pendingReplace = undefined; }
    void this.offerPreviewNudge(preview.id, preview.incomplete, preview.skipped);
    return this.replaceOutcome;
  }
  private async offerPreviewNudge(previewId: string, incomplete: boolean, skipped: number): Promise<void> {
    const result = previewNudge({ type: 'workspace.replace.preview', version: 1, incomplete, skipped });
    if (result.status !== 'requested') return;
    const run = this.diagnosticRun;
    const workspace = vscode.workspace.workspaceFolders?.map(folder => folder.uri.toString()).join('\n');
    const trace = (outcome: string) => { if (run) this.diagnostics?.record(run.id, 'Incomplete preview nudge', outcome, run.started); };
    if (this.context.workspaceState.get('devforge.nudge.incompletePreview.hidden') === true) { trace('suppressed'); return; }
    if (this.previewNudgeActive) { trace('already pending'); return; }
    this.previewNudgeActive = true;
    trace('requested from VS Code');
    try {
      const choice = await vscode.window.showWarningMessage(result.interaction.message, ...result.interaction.actions);
      if (workspace !== vscode.workspace.workspaceFolders?.map(folder => folder.uri.toString()).join('\n')) { trace('workspace changed'); return; }
      if (choice === 'Do not show again') {
        await this.context.workspaceState.update('devforge.nudge.incompletePreview.hidden', true);
        trace('hidden for workspace');
      } else if (choice === 'Review preview') {
        if (!vscode.workspace.isTrusted || this.replaceOutcome.previewId !== previewId || this.replaceOutcome.status !== 'awaiting_review') { trace('preview no longer active'); return; }
        await this.openExperience();
        trace('review opened');
      } else trace('dismissed');
    } catch { trace('unavailable'); }
    finally { this.previewNudgeActive = false; }
  }
  private traceWorkflow(phase: string, outcome: string): void {
    if (this.diagnosticRun) this.diagnostics?.record(this.diagnosticRun.id, phase, outcome, this.diagnosticRun.started);
  }
  openWorkflowDiagnostics(): void { void this.diagnostics?.open(); }
  internalDiagnosticsEnabled(): boolean { return !!this.diagnostics; }
  diagnosticRecordingEnabled(): boolean { return this.diagnostics?.isRecording() ?? false; }
  developerMeasurements(): Record<string, unknown> { this.updateWorkflowConnection(); return this.diagnostics?.snapshot() ?? { status: 'unavailable' }; }
  async developerDiagnosticEvents(limit: number, offset: number): Promise<Record<string, unknown>> { return this.diagnostics?.diagnosticEvents(limit, offset) ?? { status: 'unavailable' }; }
  toggleWorkflowDiagnostics(): void { this.diagnostics?.toggle(); }
  updateWorkflowConnection(): void { this.diagnostics?.updateConnection(this.bridge.stats()); }
  recordBridgeEvent(runId: string, phase: string, outcome: string, started: number, elapsedMs?: number): void { this.diagnostics?.record(runId, phase, outcome, started, undefined, elapsedMs); }
  async replayPreviewGuidance(): Promise<void> { await this.diagnostics?.replay(); }
  workspaceReplaceStatus(id: string): Record<string, unknown> {
    return this.replaceOutcome.previewId === id ? { ...this.replaceOutcome, requestId: id } : { status: 'unknown', requestId: id };
  }
  async requestWorkspaceReplace(query: string, replacement: string, scope = ''): Promise<Record<string, unknown>> {
    const result = await this.previewWorkspaceReplace(query, replacement, scope);
    return { ...result, requestId: result.previewId };
  }

  projectIdentity(): { name: string } | undefined {
    const folders = vscode.workspace.workspaceFolders;
    return folders?.length === 1 && folders[0].uri.scheme === 'file' ? { name: folders[0].name } : undefined;
  }

  async requestNativeSearchReview(query: string, replacement: string, scope = ''): Promise<Record<string, unknown>> {
    if (this.diagnostics) { this.diagnosticRun = { id: randomUUID(), started: Date.now() }; this.traceWorkflow('Native search requested', 'started'); }
    if (!await this.nativeSearchReviewAvailable()) await vscode.commands.executeCommand('workbench.action.replaceInFiles');
    if ((await vscode.commands.getCommands(true)).includes('devforge.nativeSearch.focusEditor')) await vscode.commands.executeCommand('devforge.nativeSearch.focusEditor');
    try { const outcome = await this.nativeSearchReview.start(query, replacement, scope); this.traceWorkflow('Native search review', outcome.status === 'awaiting_review' ? 'ready for review' : 'not ready'); return outcome; }
    catch (error) { this.traceWorkflow('Native search review', 'failed'); throw error; }
  }
  async startLocalNativeSearchReview(query: string, replacement: string, scope = ''): Promise<Record<string, unknown>> { return this.nativeSearchReview.start(query, replacement, scope, false); }
  async nativeSearchEvidence(id: string, revision: string, offset: number, limit: number): Promise<Record<string, unknown>> { return this.nativeSearchReview.evidence(id, revision, offset, limit); }
  async submitNativeSearchReview(id: string, revision: string, verdict: 'reviewed' | 'concerns', findings: string[]): Promise<Record<string, unknown>> { return this.nativeSearchReview.submitAssistantReview(id, revision, verdict, findings); }
  async nativeSearchReviewAvailable(): Promise<boolean> { return this.nativeSearchReview.available(); }
  async reviewCurrentNativeSearch(selection?: { uri: string; matchIndex?: number; rangeKey?: string }): Promise<Record<string, unknown>> {
    const id = randomUUID(), started = Date.now();
    try {
      const outcome = await this.nativeSearchReview.startCurrent(selection);
      if (outcome.status !== 'awaiting_review') this.diagnostics?.record(id, 'Native preview', typeof outcome.status === 'string' ? outcome.status : 'unavailable', started);
      return outcome;
    } catch (error) { this.diagnostics?.record(id, 'Native preview', nativeFailure(error), started); throw error; }
  }
  activeNativeSearchForAssistant(): Record<string, unknown> { return this.nativeSearchReview.activeForAssistant(); }
  async waitForNativeSearchForAssistant(timeoutMs: number): Promise<Record<string, unknown>> {
    if (!vscode.workspace.isTrusted || vscode.workspace.workspaceFolders?.length !== 1) return { status: 'workspace_unavailable' };
    return await new Promise(resolve => {
      const disposables: vscode.Disposable[] = [];
      let finished = false;
      const finish = (result: Record<string, unknown>) => { if (finished) return; finished = true; clearTimeout(timer); disposables.forEach(item => item.dispose()); resolve(result); };
      const check = () => { const review = this.activeNativeSearchForAssistant(); if (review.status !== 'no_active_review') { this.traceWorkflow('User search review', 'ready for audit'); finish(review); } };
      const timer = setTimeout(() => finish({ status: 'timed_out', message: 'No review was opened before the wait ended.' }), timeoutMs);
      disposables.push(this.searchLifecycle.event(state => { if (state === 'cancelled') finish({ status: 'cancelled', message: 'The guidance window was closed before preview.' }); else check(); }));
      disposables.push(vscode.workspace.onDidChangeWorkspaceFolders(() => finish({ status: 'workspace_unavailable' })));
      check();
    });
  }
  async openAssistedNativeSearch(query?: string, replacement?: string, scope?: string): Promise<Record<string, unknown>> {
    if (!vscode.workspace.isTrusted || vscode.workspace.workspaceFolders?.length !== 1 || vscode.workspace.workspaceFolders[0].uri.scheme !== 'file') return { status: 'workspace_unavailable' };
    if (this.nativeSearchReview.hasActiveReview()) return { status: 'busy', message: 'Finish or close the current review before starting another search.' };
    if (this.diagnostics) { this.diagnosticRun = { id: randomUUID(), started: Date.now() }; this.traceWorkflow('Assisted search', 'opened for input'); }
    await vscode.commands.executeCommand('workbench.action.replaceInFiles');
    if (!await this.nativeSearchReviewAvailable()) return { status: 'unsupported', reason: 'native_review_host_unavailable', nativeSearchOpened: true };
    if ((await vscode.commands.getCommands(true)).includes('devforge.nativeSearch.focusEditor')) await vscode.commands.executeCommand('devforge.nativeSearch.focusEditor');
    if ((await vscode.commands.getCommands(true)).includes('devforge.nativeSearch.guidance')) await vscode.commands.executeCommand('devforge.nativeSearch.guidance', 'inputs');
    if (!await this.nativeSearchGuidance.open({ query, replacement, scope })) return { status: 'unavailable', reason: 'guidance_window_unavailable', nativeSearchOpened: true };
    return { status: 'awaiting_user_input', message: 'Enter the values in the separate DevForge guidance window. Preview will populate native VS Code search and open the review.' };
  }
  nativeSearchReviewStatus(id: string): Record<string, unknown> { return this.nativeSearchReview.status(id); }

  async openExperience(): Promise<void> {
    if (this.panel) { this.panel.reveal(vscode.ViewColumn.Active); return; }
    const panel = this.panel = vscode.window.createWebviewPanel('devforge.workspace', 'DevForge', vscode.ViewColumn.Active, {
      enableScripts: true, localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'dist')], retainContextWhenHidden: true
    });
    const script = panel.webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webview.js'));
    const css = panel.webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webview.css'));
    const nonce = randomBytes(16).toString('hex');
    panel.webview.html = `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${panel.webview.cspSource} data:; style-src ${panel.webview.cspSource}; script-src 'nonce-${nonce}'; connect-src 'none';"><link rel="stylesheet" href="${css}"><title>DevForge</title></head><body><div id="app"></div><script nonce="${nonce}" src="${script}"></script></body></html>`;
    panel.webview.onDidReceiveMessage(message => { void this.onMessage(message); }, undefined, this.context.subscriptions);
    panel.onDidDispose(() => { this.replaceScan?.abort(); this.panel = undefined; this.ready = false; this.current = undefined; this.pendingLearning = undefined; this.pendingGuides = []; const id = this.replaceOutcome.previewId; if (typeof id === 'string' && this.workspaceReplace.cancel(id)) this.replaceOutcome = { status: 'cancelled', previewId: id }; this.pendingReplace = undefined; this.finish({ status: 'cancelled', message: 'Review closed.' }); }, undefined, this.context.subscriptions);
    // VS Code owns the floating window, including minimize, focus and theme.
    // Only move the active panel: never move an unrelated editor after a focus change.
    if (panel.active) {
      try { await vscode.commands.executeCommand('workbench.action.moveEditorToNewWindow'); }
      catch { void vscode.window.showWarningMessage('DevForge could not open a separate window. You can move the DevForge tab into a new window from its tab menu.'); }
    } else {
      void vscode.window.showInformationMessage('Move the DevForge tab into a new window from its tab menu to review it separately.');
    }
  }

  async showLearning(interactionId: string): Promise<void> {
    if (!vscode.workspace.isTrusted || !interactionIds.includes(interactionId as InteractionId)) throw new Error('Learning request unavailable.');
    const entry = getInteraction(interactionId as InteractionId);
    if (entry.type !== 'did_you_know' && entry.type !== 'knowledge_drop') throw new Error('Unsupported learning experience.');
    await this.openExperience();
    if (this.ready) this.post({ type: 'learning', interaction: entry });
    else this.pendingLearning = entry.id;
  }

  /** Ask the developer to open a native search; this never executes a replacement. */
  async showSearchGuide(query: string, replacement?: string): Promise<void> {
    if (!vscode.workspace.isTrusted) throw new Error('Trust the workspace before using DevForge.');
    if (!query || query.length > 1000 || (replacement?.length ?? 0) > 1000) throw new Error('Invalid search guide.');
    await this.openExperience();
    const guide = { query, replacement };
    if (this.ready) this.post({ type: 'searchGuide', ...guide });
    else {
      if (this.pendingGuides.length >= 16) throw new Error('Too many guides are waiting for the interface.');
      this.pendingGuides.push(guide);
    }
  }

  /** Claude Desktop's local stdio server configuration; includes a secret. */
  async claudeDesktopConfig(): Promise<object> {
    if (!vscode.workspace.isTrusted) throw new Error('Trust the workspace before starting the DevForge bridge.');
    await this.startPairedBridge();
    const config = this.bridge.config;
    return { mcpServers: { devforge: {
      command: process.execPath,
      args: [vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'stdio-proxy.cjs').fsPath],
      env: { ELECTRON_RUN_AS_NODE: '1', DEVFORGE_MCP_URL: config.url, DEVFORGE_MCP_TOKEN: config.headers.Authorization.slice('Bearer '.length) }
    } } };
  }

  async pairedRelayConfig(): Promise<{ command: string; args: string[]; env: Record<string, string> }> {
    return this.pairing.relayConfig();
  }

  async pairedCodexConfig(): Promise<string> {
    const relay = await this.pairedRelayConfig();
    return `[mcp_servers.devforge]\ncommand = ${JSON.stringify(relay.command)}\nargs = [${relay.args.map(value => JSON.stringify(value)).join(', ')}]\nenv = { ELECTRON_RUN_AS_NODE = "1", DEVFORGE_DISCOVERY_FILE = ${JSON.stringify(relay.env.DEVFORGE_DISCOVERY_FILE)}, DEVFORGE_DISCOVERY_DIR = ${JSON.stringify(relay.env.DEVFORGE_DISCOVERY_DIR)}, DEVFORGE_PAIRING_KEY = ${JSON.stringify(relay.env.DEVFORGE_PAIRING_KEY)} }\ntool_timeout_sec = 600\n`;
  }

  async startPairedBridge(): Promise<void> {
    await this.pairing.start();
  }
  async restorePairedBridge(): Promise<boolean> { return this.pairing.restore(); }
  async stopPairedBridge(): Promise<void> { await this.pairing.stop(true); }

  /** A Codex config.toml snippet. The caller must treat it as a secret. */
  async codexConfig(): Promise<string> {
    if (!vscode.workspace.isTrusted) throw new Error('Trust the workspace before starting the DevForge bridge.');
    await this.startPairedBridge();
    const config = this.bridge.config;
    return `[mcp_servers.devforge]\nurl = ${JSON.stringify(config.url)}\nhttp_headers = { Authorization = ${JSON.stringify(config.headers.Authorization)} }\ntool_timeout_sec = 600\n`;
  }

  private post(message: unknown): void { void this.panel?.webview.postMessage(message); }
  private finish(result: ReviewResult): void {
    const pending = this.pending; if (!pending) return;
    this.pending = undefined; clearTimeout(pending.timeout); pending.resolve(result);
  }
  async reviewDocument(uri: string, purpose = ''): Promise<ReviewResult> {
    if (this.current || this.pending || this.openingReview) return { status: 'busy', message: 'Another document review is open; finish or close it first.' };
    if (purpose.length > 500) throw new Error('Review purpose is too long.');
    this.openingReview = true;
    let doc: vscode.TextDocument;
    try { doc = await this.document(uri); await this.openExperience(); }
    catch (error) { this.openingReview = false; throw error; }
    const id = randomUUID();
    this.current = { uri: doc.uri.toString(), content: doc.getText(), version: doc.version, dirty: doc.isDirty, purpose, requestId: id };
    const result = new Promise<ReviewResult>(resolve => {
      const timeout = setTimeout(() => this.finish({ status: 'cancelled', message: 'Review timed out.' }), 600000);
      this.pending = { id, uri: doc.uri.toString(), resolve, timeout };
    });
    this.openingReview = false;
    this.post({ type: 'document', ...this.current });
    return result;
  }

  private async onMessage(raw: unknown): Promise<void> {
    try {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid request.');
      const msg = raw as Record<string, unknown>;
      if (typeof msg.type !== 'string') throw new Error('Invalid request.');
      if (msg.type === 'ready') {
        this.ready = true;
        this.post({ type: 'capabilities', workspaceName: vscode.workspace.name ?? 'No workspace', editorName: vscode.env.appName });
        if (this.current) this.post({ type: 'document', ...this.current });
        if (this.pendingLearning) { this.post({ type: 'learning', interaction: getInteraction(this.pendingLearning) }); this.pendingLearning = undefined; }
        for (const guide of this.pendingGuides.splice(0)) this.post({ type: 'searchGuide', ...guide });
        if (this.pendingReplaceStart) this.post({ type: 'replaceStart', ...this.pendingReplaceStart });
        if (this.pendingReplace) { this.post({ type: 'replacePreview', preview: this.pendingReplace }); this.pendingReplace = undefined; }
      } else if (msg.type === 'openDocument') {
        if (this.current || this.pending || this.openingReview) throw new Error('Finish or close the current review first.');
        this.openingReview = true;
        try {
          let uri = typeof msg.uri === 'string' ? msg.uri : undefined;
          if (!uri) { const selected = await vscode.window.showOpenDialog({ canSelectMany: false, canSelectFolders: false, openLabel: 'Review file' }); uri = selected?.[0]?.toString(); }
          if (!uri) return;
          const doc = await this.document(uri);
          this.current = { uri: doc.uri.toString(), content: doc.getText(), version: doc.version, dirty: doc.isDirty };
          this.post({ type: 'document', ...this.current });
        } finally { this.openingReview = false; }
      } else if (msg.type === 'saveDocument') {
        if (this.saving) throw new Error('A save is already in progress.');
        if (typeof msg.uri !== 'string' || typeof msg.content !== 'string' || typeof msg.version !== 'number' || msg.content.length > MAX_TEXT || !this.current || msg.uri !== this.current.uri || msg.version !== this.current.version) throw new Error('The review is no longer current. Reopen the document.');
        if (this.pending && (msg.requestId !== this.pending.id || msg.uri !== this.pending.uri)) throw new Error('The review request does not match the open document.');
        this.saving = true;
        try {
          const doc = await this.document(msg.uri);
          if (doc.version !== this.current.version || doc.getText() !== this.current.content) throw new Error('The document changed during review. Reopen it before saving.');
          const changed = msg.content !== this.current.content;
          if (changed) {
            const edit = new vscode.WorkspaceEdit(); const last = doc.lineCount - 1;
            edit.replace(doc.uri, new vscode.Range(0, 0, last, doc.lineAt(last).text.length), msg.content);
            if (!await vscode.workspace.applyEdit(edit)) throw new Error('The editor did not apply the change.');
          }
          if (!await doc.save()) throw new Error('The editor could not save the document; inspect the open file.');
          this.current = { ...this.current, content: doc.getText(), version: doc.version, dirty: doc.isDirty, requestId: undefined };
          this.post({ type: 'saved', uri: doc.uri.toString(), version: doc.version, changed });
          this.finish({ status: 'saved', uri: doc.uri.toString(), version: doc.version, changed });
        } finally { this.saving = false; }
      } else if (msg.type === 'replacePreviewRequest') {
        if (typeof msg.query !== 'string' || typeof msg.replacement !== 'string' || typeof msg.scope !== 'string') throw new Error('Invalid preview request.');
        await this.previewWorkspaceReplace(msg.query, msg.replacement, msg.scope);
      } else if (msg.type === 'replaceFile') {
        if (typeof msg.id !== 'string' || typeof msg.index !== 'number') throw new Error('Invalid file request.');
        this.post({ type: 'replaceFile', file: this.workspaceReplace.file(msg.id, msg.index) });
      } else if (msg.type === 'replaceNativeDiff') {
        if (typeof msg.id !== 'string' || typeof msg.index !== 'number') throw new Error('Invalid file request.');
        const file = this.workspaceReplace.file(msg.id, msg.index);
        const left = vscode.Uri.from({ scheme: 'devforge-preview', path: `/${msg.id}/${msg.index}/before/${file.path}` });
        const right = vscode.Uri.from({ scheme: 'devforge-preview', path: `/${msg.id}/${msg.index}/after/${file.path}` });
        this.diffContent.set(left.toString(), file.before);
        this.diffContent.set(right.toString(), file.after);
        await vscode.commands.executeCommand('vscode.diff', left, right, `${file.path} — DevForge preview`, { preview: true });
      } else if (msg.type === 'replaceApply') {
        if (typeof msg.id !== 'string') throw new Error('Invalid preview.');
        if (msg.index !== undefined && (typeof msg.index !== 'number' || !Number.isInteger(msg.index))) throw new Error('Invalid file selection.');
        if (this.diagnosticRun?.previewId === msg.id) this.traceWorkflow('Local apply requested', 'started');
        try { this.replaceOutcome = { ...this.replaceOutcome, ...await this.workspaceReplace.apply(msg.id, msg.index as number | undefined), previewId: msg.id }; if (this.diagnosticRun?.previewId === msg.id) this.traceWorkflow('Apply result', String(this.replaceOutcome.status)); this.post({ type: 'replaceApplied', outcome: this.replaceOutcome }); }
        catch (error) { this.replaceOutcome = { status: 'conflict', previewId: msg.id }; if (this.diagnosticRun?.previewId === msg.id) this.traceWorkflow('Apply result', 'failed or conflict'); throw error; }
      } else if (msg.type === 'replaceScanCancel') {
        this.replaceScan?.abort();
      } else if (msg.type === 'replaceCancel') {
        if (typeof msg.id !== 'string') throw new Error('Invalid preview.');
        if (this.workspaceReplace.cancel(msg.id)) { this.replaceOutcome = { status: 'cancelled', previewId: msg.id }; if (this.diagnosticRun?.previewId === msg.id) this.traceWorkflow('Review', 'cancelled'); }
      } else if (msg.type === 'nativeSearch') {
        if (typeof msg.query !== 'string' || (msg.replace !== undefined && typeof msg.replace !== 'string')) throw new Error('Invalid search request.');
        await this.searchInWorkspace(msg.query, msg.replace as string | undefined);
        this.post({ type: 'operation', message: 'Find and Replace opened in the editor. Review results before replacing.' });
      } else if (msg.type === 'showLearning') {
        if (typeof msg.interactionId !== 'string' || !interactionIds.includes(msg.interactionId as InteractionId)) throw new Error('Unknown learning item.');
        this.post({ type: 'learning', interaction: getInteraction(msg.interactionId as InteractionId) });
      } else if (msg.type === 'reviewOutcome' && msg.decision === 'cancelled') {
        if (this.pending && msg.requestId === this.pending.id) this.finish({ status: 'cancelled' });
      } else if (msg.type === 'closeReview') {
        if (this.pending) this.finish({ status: 'cancelled' });
        this.current = undefined;
      } else throw new Error('Unsupported request.');
    } catch (error) { this.post({ type: 'error', message: error instanceof Error ? error.message : 'The operation failed.' }); }
  }
  dispose(): void { this.nativeSearchGuidance.dispose(); this.nativeSearchReview.dispose(); this.searchLifecycle.dispose(); this.diagnostics?.dispose(); this.diffContent.clear(); this.standalone.dispose(); void this.pairing.stop(); this.finish({ status: 'cancelled' }); this.panel?.dispose(); this.panel = undefined; }
}

export function activate(context: vscode.ExtensionContext): DevForgeHost {
  const host = new DevForgeHost(context);
  if (DEVFORGE_INTERNAL) context.subscriptions.push(vscode.commands.registerCommand('devforge.internal.openWorkflows', () => host.openWorkflowDiagnostics()));
  if (DEVFORGE_INTERNAL) context.subscriptions.push(vscode.commands.registerCommand('devforge.internal.toggleDiagnostics', () => host.toggleWorkflowDiagnostics()));
  if (DEVFORGE_INTERNAL) context.subscriptions.push(vscode.commands.registerCommand('devforge.internal.replayPreview', () => host.replayPreviewGuidance()));
  const bridge = host.bridge;
  const serverDefinitionsChanged = new vscode.EventEmitter<void>();
  context.subscriptions.push(serverDefinitionsChanged);
  // Discovery is noninteractive and only exposes a bridge the user has started.
  if (typeof vscode.lm?.registerMcpServerDefinitionProvider === 'function' && typeof vscode.McpHttpServerDefinition === 'function') {
    context.subscriptions.push(vscode.lm.registerMcpServerDefinitionProvider('devforge.local', {
      onDidChangeMcpServerDefinitions: serverDefinitionsChanged.event,
      provideMcpServerDefinitions: () => {
        if (!bridge.stats().running || !vscode.workspace.isTrusted || vscode.workspace.workspaceFolders?.length !== 1) return [];
        const config = bridge.config;
        return [new vscode.McpHttpServerDefinition('DevForge IDE', vscode.Uri.parse(config.url), config.headers)];
      }
    }));
  }
  const indicator = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 50);
  indicator.command = DEVFORGE_INTERNAL ? 'devforge.internal.toggleDiagnostics' : 'devforge.startBridge';
  const activatedAt = Date.now();
  let lastBridgeUrl: string | undefined;
  const updateIndicator = () => {
    const stats = bridge.stats();
    host.updateWorkflowConnection();
    const bridgeUrl = stats.running ? bridge.config.url : undefined;
    if (bridgeUrl !== lastBridgeUrl) { lastBridgeUrl = bridgeUrl; serverDefinitionsChanged.fire(); }
    indicator.text = stats.running ? '$(radio-tower) DevForge MCP' : '$(circle-slash) DevForge MCP';
    if (DEVFORGE_INTERNAL) {
      type Observed = { tool: string; outcome: string; elapsedMs: number; recordedAt: number };
      const measurements = host.developerMeasurements() as { recording?: boolean; latestResult?: Observed | null; latestRelay?: Observed | null; history?: { state: string; pendingWrites: number; retainedEvents: number; retentionLimit: number } };
      const editor = measurements.latestResult, relay = measurements.latestRelay;
      if (editor && editor.recordedAt >= activatedAt) indicator.text += ` · ${editor.elapsedMs} ms`;
      const lines = [
        '**DevForge internal measurements**',
        `Local recording: ${measurements.recording ? 'on' : 'paused'}`,
        `Editor bridge: ${stats.running ? 'listening' : 'stopped'}`,
        `Requests: ${stats.activeRequests} active · ${stats.completedRequests} processed since editor startup`,
        editor ? `Editor tool: ${editor.elapsedMs} ms · ${editor.tool} · ${editor.outcome} · ${new Date(editor.recordedAt).toLocaleTimeString()}` : 'Editor tool time: unavailable — no result recorded',
        relay ? `Assistant relay: ${relay.elapsedMs} ms · ${relay.tool} · ${relay.outcome} · ${new Date(relay.recordedAt).toLocaleTimeString()}` : 'Assistant relay time: unavailable — no relay measurement received',
        measurements.history ? `Local history: ${measurements.history.state} · ${measurements.history.retainedEvents}/${measurements.history.retentionLimit} events · ${measurements.history.pendingWrites} pending writes` : 'Local history: unavailable',
        'Relay and editor times can refer to different requests; open the dashboard to inspect correlation.',
        'Model tokens, provider costs and savings: unavailable — not supplied by the connected client.',
        'Click to open or close the detailed dashboard.'
      ];
      const tooltip = new vscode.MarkdownString(lines.map(line => `${line}  `).join('\n'));
      tooltip.isTrusted = false;
      indicator.tooltip = tooltip;
    } else {
      indicator.tooltip = stats.running
        ? `DevForge MCP: listening in this window\nRequests active: ${stats.activeRequests}\nRequests completed: ${stats.completedRequests}\nClient identity, tokens and cost: not measured`
        : 'DevForge MCP: stopped. Select to start and copy a connection configuration.';
    }
    indicator.show();
  };
  updateIndicator(); const statusTimer = setInterval(updateIndicator, 2000);
  context.subscriptions.push(indicator, { dispose: () => clearInterval(statusTimer) });
  if (DEVFORGE_INTERNAL && vscode.workspace.workspaceFolders?.length && vscode.workspace.getConfiguration('devforge.internal').get<boolean>('openDiagnosticsOnStartup', false)) {
    const startupTimer = setTimeout(() => host.openWorkflowDiagnostics(), 1500);
    context.subscriptions.push({ dispose: () => clearTimeout(startupTimer) });
  }
  const restore = () => { void host.restorePairedBridge().then(async restored => {
    updateIndicator();
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (restored && folder?.uri.scheme === 'file') {
      try { await provisionAssistantConnection(await host.pairedRelayConfig(), folder.uri.fsPath, undefined, { onlyExisting: true }); }
      catch { void vscode.window.showWarningMessage('DevForge could not update the existing assistant startup settings. Pair the assistant again in this project.'); }
    }
  }).catch(() => { updateIndicator(); void vscode.window.showWarningMessage('DevForge could not restore its MCP connection in this window.'); }); };
  restore(); context.subscriptions.push(vscode.workspace.onDidGrantWorkspaceTrust(restore));
  context.subscriptions.push(host,
    vscode.commands.registerCommand('devforge.open', () => host.openExperience()),
    vscode.commands.registerCommand('devforge.toggleVisualAssist', async () => {
      const config = vscode.workspace.getConfiguration('devforge.assist');
      const enabled = !config.get<boolean>('visualGuidance', true);
      await config.update('visualGuidance', enabled, vscode.ConfigurationTarget.Global);
      void vscode.window.showInformationMessage(`DevForge visual assist is ${enabled ? 'on' : 'off'}. Search review and approvals remain available.`);
    }),
    vscode.commands.registerCommand('devforge.reviewFile', async (uri?: vscode.Uri) => {
      const target = uri ?? vscode.window.activeTextEditor?.document.uri;
      if (!target) { await host.openExperience(); return; }
      await host.reviewDocument(target.toString());
    }),
    vscode.commands.registerCommand('devforge.search', async () => {
      if (!vscode.workspace.isTrusted) { void vscode.window.showWarningMessage('Trust the workspace before using DevForge.'); return; }
      if (!vscode.workspace.workspaceFolders?.length) { void vscode.window.showWarningMessage('Open a project before searching.'); return; }
      await vscode.commands.executeCommand('workbench.action.replaceInFiles');
    }),
    vscode.commands.registerCommand('devforge.openGuidedNativeSearch', async () => {
      const result = await host.openAssistedNativeSearch();
      if (result.status !== 'awaiting_user_input') void vscode.window.showWarningMessage(`DevForge guidance is unavailable (${String(result.reason ?? result.status)}).`);
    }),
    vscode.commands.registerCommand('devforge.reviewNativeSearch', async (selection?: { uri: string; matchIndex?: number; rangeKey?: string }) => {
      try {
        const result = await host.reviewCurrentNativeSearch(selection);
        if (result.status !== 'awaiting_review') void vscode.window.showWarningMessage('Native search review is unavailable. Open a completed Find and Replace search in a DevForge-enabled VS Code window first.');
      } catch (error) { void vscode.window.showWarningMessage(`The native search could not be reviewed safely (${nativeFailure(error)}). Check the search scope or internal diagnostics.`); }
    }),
    vscode.commands.registerCommand('devforge.guidedNativeSearch', async () => {
      if (!vscode.workspace.isTrusted || vscode.workspace.workspaceFolders?.length !== 1) { void vscode.window.showWarningMessage('Open one trusted project before searching.'); return; }
      const query = await vscode.window.showInputBox({ title: 'Find and replace: what are you looking for?', prompt: 'Enter the exact text to find in your project.', ignoreFocusOut: true, validateInput: value => value ? undefined : 'Enter text to find.' });
      if (query === undefined) return;
      const replacement = await vscode.window.showInputBox({ title: 'What should replace it?', prompt: 'Leave this empty to remove the text.', ignoreFocusOut: true });
      if (replacement === undefined) return;
      const scope = await vscode.window.showInputBox({ title: 'Where should VS Code search?', prompt: 'Leave empty for the project, or enter a project-relative file or folder.', ignoreFocusOut: true });
      if (scope === undefined) return;
      try {
        const outcome = await host.startLocalNativeSearchReview(query, replacement, scope);
        if (outcome.status !== 'awaiting_review') void vscode.window.showWarningMessage(`DevForge could not open this review (${String(outcome.status)}). Check the native search and try again.`);
      } catch (error) { void vscode.window.showWarningMessage(error instanceof Error ? error.message : 'DevForge could not open this review.'); }
    }),
    vscode.commands.registerCommand('devforge.resetReviewPreferences', async () => { await host.resetReviewPreferences(); void vscode.window.showInformationMessage('DevForge review and incomplete-preview guidance preferences have been reset for this workspace.'); }),
    vscode.commands.registerCommand('devforge.standaloneGuide', async () => {
      if (!vscode.workspace.isTrusted) { void vscode.window.showWarningMessage('Trust the workspace before using DevForge.'); return; }
      const outcome = await host.standalone.open();
      if (outcome.status === 'error') void vscode.window.showWarningMessage('Could not open the DevForge window. Microsoft Edge or Google Chrome is required.');
      if (outcome.status === 'already_open') void vscode.window.showInformationMessage('The DevForge window is already open.');
    }),
    vscode.commands.registerCommand('devforge.startBridge', async () => {
      if (!vscode.workspace.isTrusted) { void vscode.window.showWarningMessage('Trust this workspace before starting the DevForge bridge.'); return; }
      await host.startPairedBridge();
      await vscode.env.clipboard.writeText(JSON.stringify({ mcpServers: { devforge: { type: 'http', ...bridge.config } } }, null, 2));
      void vscode.window.showInformationMessage('DevForge MCP bridge is running. Connection configuration copied to the clipboard.');
    }),
    vscode.commands.registerCommand('devforge.copyPairedRelay', async () => {
      try { const config = await host.pairedRelayConfig(); await vscode.env.clipboard.writeText(JSON.stringify({ mcpServers: { devforge: config } }, null, 2)); void vscode.window.showInformationMessage('Paired relay configuration copied. Treat it as a secret.'); }
      catch (error) { void vscode.window.showWarningMessage(error instanceof Error ? error.message : 'Could not pair the DevForge bridge.'); }
    }),
    vscode.commands.registerCommand('devforge.copyPairedCodex', async () => {
      try { await vscode.env.clipboard.writeText(await host.pairedCodexConfig()); void vscode.window.showInformationMessage('Paired Codex configuration copied. Treat it as a secret.'); }
      catch (error) { void vscode.window.showWarningMessage(error instanceof Error ? error.message : 'Could not pair the DevForge bridge.'); }
    }),
    vscode.commands.registerCommand('devforge.pairAssistantPlugin', async () => {
      if (!vscode.workspace.isTrusted || vscode.workspace.workspaceFolders?.length !== 1) { void vscode.window.showWarningMessage('Open one trusted local project before pairing.'); return; }
      const project = vscode.workspace.workspaceFolders[0];
      const decision = await vscode.window.showWarningMessage(`Pair local assistant clients with the project “${project.name}”? The plugin will target this project and can reopen this editor when needed. If this project is already paired with the same key, its startup editor will be updated to this one. A connection key will be stored in your Codex profile. File changes still require your local confirmation.`, { modal: true }, 'Pair assistant');
      if (decision !== 'Pair assistant') return;
      try { await provisionAssistantConnection(await host.pairedRelayConfig(), project.uri.fsPath, undefined, { allowEditorChange: true }); updateIndicator(); void vscode.window.showInformationMessage(`DevForge paired the assistant plugin with ${project.name}. Start a new Codex chat to connect.`); }
      catch (error) { void vscode.window.showWarningMessage(error instanceof Error ? error.message : 'DevForge assistant pairing failed.'); }
    }),
    vscode.commands.registerCommand('devforge.copyClaudeConfig', async () => {
      try {
        await vscode.env.clipboard.writeText(JSON.stringify(await host.claudeDesktopConfig(), null, 2));
        void vscode.window.showInformationMessage('Claude Desktop configuration copied. Treat it as a secret and restart Claude after adding it.');
      } catch (error) {
        void vscode.window.showWarningMessage(error instanceof Error ? error.message : 'Could not start the DevForge bridge.');
      }
    }),
    vscode.commands.registerCommand('devforge.copyCodexConfig', async () => {
      try {
        await vscode.env.clipboard.writeText(await host.codexConfig());
        void vscode.window.showInformationMessage('Codex MCP configuration copied. Treat it as a secret and restart Codex after adding it.');
      } catch (error) {
        void vscode.window.showWarningMessage(error instanceof Error ? error.message : 'Could not start the DevForge bridge.');
      }
    }),
    vscode.commands.registerCommand('devforge.stopBridge', async () => { await host.stopPairedBridge(); updateIndicator(); void vscode.window.showInformationMessage('DevForge MCP bridge stopped.'); })
  );
  return host;
}
