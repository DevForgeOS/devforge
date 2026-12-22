import * as vscode from 'vscode';
import { previewSignalSchema, replayPreviewNudge } from '../../../../packages/interaction/preview-nudge.js';
import type { z } from 'zod';
import { mkdir } from 'node:fs/promises';
import * as path from 'node:path';
import type { DiagnosticStore } from '../../../../packages/workflows/diagnostic-store.js';
import { randomBytes } from 'node:crypto';
import { diagnosticsHtml } from './diagnostics-view.js';

type Signal = z.infer<typeof previewSignalSchema>;
type Event = { runId: string; phase: string; outcome: string; at: number; elapsedMs: number; signal?: Signal };
const failureMessage = (error: unknown) => error instanceof Error ? error.message.replace(/[\r\n]+/g, ' ').slice(0, 180) : 'No error detail was provided';

/** Developer evidence only: no search terms, file content, paths, or approval authority. */
export class WorkflowDiagnostics implements vscode.Disposable {
  private events: Event[] = [];
  private panel?: vscode.WebviewPanel;
  private writeQueue: Promise<void> = Promise.resolve();
  private preferenceQueue: Promise<void> = Promise.resolve();
  private store?: DiagnosticStore;
  private readonly ready: Promise<void>;
  private readonly listeners: vscode.Disposable[];
  private storageStatus = 'Opening local history…';
  private historyState: 'opening' | 'available' | 'unavailable' | 'write_failed' = 'opening';
  private pendingWrites = 0;
  private recording: boolean;
  private connection = { running: false, activeRequests: 0, completedRequests: 0 };
  constructor(private readonly context: vscode.ExtensionContext) {
    this.recording = context.workspaceState.get<boolean>('devforge.internal.recordingEnabled', true);
    this.listeners = [vscode.workspace.onDidGrantWorkspaceTrust(() => this.render()), vscode.workspace.onDidChangeWorkspaceFolders(() => this.render())];
    this.ready = this.openStore();
  }
  private async openStore(): Promise<void> {
    try {
      const location = this.context.storageUri;
      if (!location || location.scheme !== 'file') throw new Error('Local workspace storage unavailable');
      await mkdir(location.fsPath, { recursive: true });
      const { SqliteDiagnosticStore } = await import('./sqlite-diagnostic-store.js');
      this.store = new SqliteDiagnosticStore(path.join(location.fsPath, 'workflow-diagnostics.sqlite'));
      this.events = [...this.store.recent(200), ...this.events].slice(-200);
      this.storageStatus = 'Local SQLite history';
      this.historyState = 'available';
    } catch (error) {
      this.store?.close(); this.store = undefined;
      this.storageStatus = `History unavailable: ${failureMessage(error)}. Events shown now are not saved.`;
      this.historyState = 'unavailable';
      void vscode.window.showWarningMessage('DevForge could not open its local diagnostic history.');
    }
    this.render();
  }
  record(runId: string, phase: string, outcome: string, started: number, signal?: Signal, measuredElapsedMs?: number): void {
    if (!this.recording) return;
    const at = Date.now();
    const event: Event = { runId, phase, outcome, at, elapsedMs: measuredElapsedMs === undefined ? Math.max(0, at - started) : measuredElapsedMs, ...(signal ? { signal } : {}) };
    this.events.push(event);
    this.events = this.events.slice(-200);
    this.pendingWrites++;
    this.writeQueue = this.writeQueue.then(async () => { await this.ready; this.store?.append(event); }).catch(error => { this.historyState = 'write_failed'; this.storageStatus = `History write failed: ${failureMessage(error)}. Some events were not saved.`; void vscode.window.showWarningMessage('DevForge could not save its local developer history.'); }).finally(() => { this.pendingWrites--; this.render(); });
    this.render();
  }
  async open(): Promise<boolean> {
    if (this.panel) { this.panel.reveal(undefined, false); return true; }
    const panel = this.panel = vscode.window.createWebviewPanel('devforge.internal.workflows', 'DevForge: Workflow diagnostics', vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [] });
    const messages = panel.webview.onDidReceiveMessage(message => { if (message?.type === 'ready') this.render(); else if (message?.type === 'setRecording' && typeof message.enabled === 'boolean') void this.setRecording(message.enabled); });
    panel.onDidDispose(() => { messages.dispose(); if (this.panel === panel) this.panel = undefined; });
    panel.webview.html = diagnosticsHtml(randomBytes(16).toString('hex'));
    panel.reveal(undefined, false);
    let moved = false;
    try {
      for (let attempt = 0; attempt < 20 && this.panel === panel && !moved; attempt++) {
        if (panel.active) moved = !!await vscode.commands.executeCommand<boolean>('devforge.nativeSearch.moveDiagnosticsWindow');
        if (!moved) await new Promise(resolve => setTimeout(resolve, 100));
      }
    } catch { /* A missing workbench command cannot move the panel safely. */ }
    if (!moved && this.panel === panel) { panel.dispose(); void vscode.window.showErrorMessage('DevForge could not open diagnostics in a separate window. The editor may lack the required workbench integration.'); }
    return moved;
  }
  toggle(): void { if (this.panel) this.panel.dispose(); else void this.open(); }
  isRecording(): boolean { return this.recording; }
  async setRecording(enabled: boolean): Promise<void> {
    if (this.recording === enabled) return;
    this.recording = enabled;
    this.render();
    this.preferenceQueue = this.preferenceQueue.then(() => this.context.workspaceState.update('devforge.internal.recordingEnabled', enabled)).catch(() => {
      void vscode.window.showWarningMessage('DevForge could not save the recording preference. It may reset when the editor restarts.');
    });
    await this.preferenceQueue;
  }
  updateConnection(state: { running: boolean; activeRequests: number; completedRequests: number }): void {
    if (state.running === this.connection.running && state.activeRequests === this.connection.activeRequests && state.completedRequests === this.connection.completedRequests) return;
    this.connection = { ...state }; this.render();
  }
  snapshot(): Record<string, unknown> {
    const last = [...this.events].reverse().find(event => event.phase.startsWith('MCP result: ') && !event.phase.includes('ide_developer_'));
    const relay = [...this.events].reverse().find(event => event.phase.startsWith('Relay: ') && !event.phase.includes('ide_developer_'));
    return { status: 'ok', recording: this.recording, bridgeRunning: this.connection.running, activeRequests: this.connection.activeRequests, completedRequests: this.connection.completedRequests,
      history: { state: this.historyState, pendingWrites: this.pendingWrites, retainedEvents: this.events.length, retentionLimit: 200 },
      latestResult: last ? { tool: last.phase.slice('MCP result: '.length), outcome: last.outcome, elapsedMs: last.elapsedMs, recordedAt: last.at } : null,
      latestRelay: relay ? { tool: relay.phase.slice('Relay: '.length), outcome: relay.outcome, elapsedMs: relay.elapsedMs, recordedAt: relay.at } : null };
  }
  async diagnosticEvents(limit: number, offset: number): Promise<Record<string, unknown>> {
    await this.ready;
    await this.writeQueue;
    // Only bridge-generated, bounded metadata is shared with the assistant. Signals stay local.
    const events = this.events.filter(event => /^(MCP(?: result| payload| link)?: |Relay(?: payload)?: )/.test(event.phase)).slice().reverse();
    const page = events.slice(offset, offset + limit).map(({ runId, phase, outcome, at, elapsedMs }) => ({ runId, phase, outcome, at, elapsedMs }));
    return { status: 'ok', historyState: this.historyState, pendingWrites: this.pendingWrites, retentionLimit: 200, availableEvents: events.length, nextOffset: offset + page.length < events.length ? offset + page.length : null, events: page, note: 'Newest first; the shared runId correlates editor and relay events. Relay HTTP response reports transport only. Older events may have been removed by retention. Model tokens and provider costs are not collected.' };
  }
  async replay(): Promise<void> {
    const available = this.events.filter(event => previewSignalSchema.safeParse(event.signal).success).slice().reverse();
    if (!available.length) { await vscode.window.showInformationMessage('No preview signals are recorded in this workspace yet.'); return; }
    const selected = await vscode.window.showQuickPick(available.map(event => ({ label: `${new Date(event.at).toLocaleString()} — ${event.outcome}`, description: event.runId, event })), { title: 'Replay a recorded preview signal', placeHolder: 'Choose a recorded preview; replay cannot edit files' });
    if (!selected) return;
    const current = replayPreviewNudge(selected.event.signal, false);
    const suppressed = replayPreviewNudge(selected.event.signal, true);
    await vscode.window.showInformationMessage(`Simulation only — guidance enabled: ${current}; guidance suppressed: ${suppressed}. No editor action was run.`);
  }
  private render(): void {
    if (!this.panel) return;
    const folders = vscode.workspace.workspaceFolders;
    const project = folders?.length === 1 ? folders[0].name : undefined;
    const storageStatus = this.pendingWrites ? `${this.storageStatus} · ${this.pendingWrites} write${this.pendingWrites === 1 ? '' : 's'} pending` : this.storageStatus;
    void this.panel.webview.postMessage({ type: 'state', project, trusted: vscode.workspace.isTrusted, recording: this.recording, connection: this.connection, storageStatus, events: this.events.slice().reverse().map(({ runId, phase, outcome, at, elapsedMs }) => ({ runId, phase, outcome, at, elapsedMs })) });
  }
  dispose(): void { this.panel?.dispose(); this.listeners.forEach(listener => listener.dispose()); void this.writeQueue.then(async () => { await this.ready; this.store?.close(); }); }
}
