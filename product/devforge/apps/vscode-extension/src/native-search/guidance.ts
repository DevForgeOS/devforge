import * as vscode from 'vscode';
import { randomBytes } from 'node:crypto';

type Fields = { query: string; replacement: string; scope: string };

/** A local guide for the native Search view. It never edits files itself. */
export class NativeSearchGuidance implements vscode.Disposable {
  private panel?: vscode.WebviewPanel;
  private running = false;
  private handedOff = false;
  private mirrorQueue: Promise<void> = Promise.resolve();
  private initial: Fields = { query: '', replacement: '', scope: '' };
  constructor(private readonly preview: (fields: Fields) => Promise<Record<string, unknown>>, private readonly onCancelled: () => void = () => {}) {}

  async open(initial: Partial<Fields> = {}): Promise<boolean> {
    if (this.panel) { this.panel.reveal(undefined, false); return true; }
    this.handedOff = false;
    this.initial = { query: initial.query ?? '', replacement: initial.replacement ?? '', scope: initial.scope ?? '' };
    const panel = this.panel = vscode.window.createWebviewPanel('devforge.nativeSearchGuidance', 'DevForge: Guided Find and Replace', vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [] });
    const nonce = randomBytes(16).toString('hex');
    const messages = panel.webview.onDidReceiveMessage(message => { void this.onMessage(message); });
    panel.onDidDispose(() => { messages.dispose(); if (this.panel === panel) { this.panel = undefined; if (!this.handedOff) this.onCancelled(); } });
    panel.webview.html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'"><title>Guided Find and Replace</title><style>
*{box-sizing:border-box}body{margin:0;background:var(--vscode-editor-background);color:var(--vscode-foreground);font:var(--vscode-font-size) var(--vscode-font-family)}main{max-width:760px;margin:auto;padding:32px}h1{font-size:1.9em;margin:12px 0}p{line-height:1.5;color:var(--vscode-descriptionForeground)}.eyebrow{color:var(--vscode-textLink-foreground);font-weight:700;letter-spacing:.08em}.panel{padding:20px;border:1px solid var(--vscode-panel-border);background:var(--vscode-sideBar-background);border-radius:8px}label{display:block;font-weight:600;margin:14px 0 6px}input{width:100%;padding:10px;background:var(--vscode-input-background);color:var(--vscode-input-foreground);border:1px solid var(--vscode-input-border,var(--vscode-panel-border));font:inherit}input:focus{outline:2px solid var(--vscode-focusBorder)}small{display:block;margin-top:5px;color:var(--vscode-descriptionForeground)}.actions{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:20px}button{font:inherit;padding:10px 16px;border:1px solid var(--vscode-contrastBorder,transparent);background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground);cursor:pointer}button.primary{background:var(--vscode-button-background);color:var(--vscode-button-foreground)}button:focus-visible{outline:2px solid var(--vscode-focusBorder)}button:disabled{opacity:.6;cursor:wait}#status{min-height:1.4em;color:var(--vscode-errorForeground)}.steps{display:flex;gap:14px;flex-wrap:wrap;color:var(--vscode-descriptionForeground)}.steps strong{color:var(--vscode-foreground)}
</style></head><body><main><div class="eyebrow">DEVFORGE ASSIST · VS CODE</div><h1>Find and replace, guided</h1><p>Choose what to find and what should replace it. DevForge mirrors the text in VS Code, then opens a preview before you decide.</p><div class="steps"><span><strong>1</strong> Choose text</span><span>→</span><span><strong>2</strong> Review changes</span><span>→</span><span><strong>3</strong> Confirm in VS Code</span></div><form class="panel" id="form"><label for="query">Find</label><input id="query" maxlength="1000" required autocomplete="off" placeholder="Text to find"><small>Uses exact, case-sensitive text in the native VS Code search.</small><label for="replacement">Replace with</label><input id="replacement" maxlength="1000" autocomplete="off" placeholder="New text"><small>Leave blank to remove the found text.</small><label for="scope">Where to search <span>(optional)</span></label><input id="scope" maxlength="1000" autocomplete="off" placeholder="Whole project"><small>Leave blank for the whole project, or enter a project-relative file or folder. Scope is applied when preview opens.</small><p id="mirror" role="status" aria-live="polite">Connecting to native search…</p><div class="actions"><button class="primary" id="preview" type="submit">Show me the preview</button><button id="cancel" type="button">Cancel</button></div><p id="status" role="status" aria-live="polite"></p></form></main><script nonce="${nonce}">
const vscode=acquireVsCodeApi(),form=document.getElementById('form'),button=document.getElementById('preview'),status=document.getElementById('status'),mirror=document.getElementById('mirror');let timer,sequence=0;const sendMirror=()=>{clearTimeout(timer);mirror.textContent='Updating VS Code search…';vscode.postMessage({type:'mirror',sequence,query:document.getElementById('query').value,replacement:document.getElementById('replacement').value})};for(const id of ['query','replacement'])document.getElementById(id).addEventListener('input',()=>{sequence++;clearTimeout(timer);mirror.textContent='Waiting to update VS Code…';timer=setTimeout(sendMirror,180)});form.addEventListener('submit',event=>{event.preventDefault();clearTimeout(timer);button.disabled=true;status.textContent='Opening native search and preparing the preview…';vscode.postMessage({type:'preview',query:document.getElementById('query').value,replacement:document.getElementById('replacement').value,scope:document.getElementById('scope').value})});document.getElementById('cancel').addEventListener('click',()=>{clearTimeout(timer);vscode.postMessage({type:'cancel'})});window.addEventListener('message',event=>{if(event.data?.type==='initial'){for(const name of ['query','replacement','scope'])document.getElementById(name).value=event.data[name]||'';if(event.data.query||event.data.replacement){sequence++;sendMirror()}else mirror.textContent='Type to update VS Code search.'}if(event.data?.type==='mirror-status'&&event.data.sequence===sequence)mirror.textContent=event.data.message;if(event.data?.type==='error'){button.disabled=false;status.textContent=event.data.message}});vscode.postMessage({type:'ready'});
</script></body></html>`;
    panel.reveal(undefined, false);
    try {
      for (let attempt = 0; attempt < 20 && this.panel === panel && !panel.active; attempt++) await new Promise(resolve => setTimeout(resolve, 100));
      if (this.panel !== panel || !panel.active) throw new Error('The guidance window could not be focused.');
      await vscode.commands.executeCommand('workbench.action.moveEditorToNewWindow');
      return true;
    } catch {
      panel.dispose();
      void vscode.window.showErrorMessage('DevForge could not open its separate guidance window.');
      return false;
    }
  }

  private async onMessage(message: unknown): Promise<void> {
    if (!message || typeof message !== 'object' || Array.isArray(message)) return;
    const value = message as Record<string, unknown>;
    if (value.type === 'ready') { void this.panel?.webview.postMessage({ type: 'initial', ...this.initial }); return; }
    if (value.type === 'cancel') { this.panel?.dispose(); return; }
    if (value.type === 'mirror') {
      if (!Number.isSafeInteger(value.sequence) || typeof value.query !== 'string' || value.query.length > 1000 || typeof value.replacement !== 'string' || value.replacement.length > 1000) return;
      const query = value.query, replacement = value.replacement, sequence = value.sequence, panel = this.panel;
      this.mirrorQueue = this.mirrorQueue.then(async () => {
        if (this.panel !== panel || this.running) return;
        const mirrored = await vscode.commands.executeCommand<boolean>('devforge.nativeSearch.mirrorInputs', query, replacement);
        if (this.panel === panel) await panel?.webview.postMessage({ type: 'mirror-status', sequence, message: mirrored ? 'Find and replace text shown in VS Code.' : 'Live mirroring unavailable: the native Search view is not ready.' });
      }).catch(() => { if (this.panel === panel) void panel?.webview.postMessage({ type: 'mirror-status', sequence, message: 'Live mirroring unavailable in this editor build.' }); });
      return;
    }
    if (value.type !== 'preview' || this.running) return;
    if (typeof value.query !== 'string' || !value.query || value.query.length > 1000 || typeof value.replacement !== 'string' || value.replacement.length > 1000 || typeof value.scope !== 'string' || value.scope.length > 1000) {
      void this.panel?.webview.postMessage({ type: 'error', message: 'Enter text to find and keep each field within 1,000 characters.' }); return;
    }
    this.running = true;
    try {
      await this.mirrorQueue;
      const result = await this.preview({ query: value.query, replacement: value.replacement, scope: value.scope });
      if (result.status === 'awaiting_review') { this.handedOff = true; this.panel?.dispose(); }
      else void this.panel?.webview.postMessage({ type: 'error', message: `The native preview could not open (${String(result.reason ?? result.status)}). Check the search and try again.` });
    } catch (error) {
      void this.panel?.webview.postMessage({ type: 'error', message: error instanceof Error ? error.message : 'The native preview could not open.' });
    } finally { this.running = false; }
  }
  dispose(): void { this.panel?.dispose(); }
}
