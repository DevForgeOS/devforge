import * as vscode from 'vscode';
import { randomBytes } from 'node:crypto';
import { Lesson, parseLesson, transition } from './lesson';

const storageKey = 'devforge.guide.findReplace.position.v1';
const escape = (value: string): string => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function markup(lesson: Lesson, index: number, nonce: string): string {
  const step = lesson.steps[index];
  const action = step.actionLabel ? `<button data-event="action" class="primary">${escape(step.actionLabel)}</button>` : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'"><title>DevForge Guide</title><style>
  body{font-family:var(--vscode-font-family);font-size:var(--vscode-font-size);background:var(--vscode-editor-background);color:var(--vscode-foreground);margin:0}main{max-width:700px;margin:auto;padding:32px;line-height:1.55} .label{color:var(--vscode-textLink-foreground);font-weight:700}section{border:1px solid var(--vscode-panel-border);border-radius:8px;padding:20px}button{border:1px solid transparent;border-radius:3px;padding:8px 12px;margin:8px 8px 0 0;cursor:pointer;background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground)}button.primary{background:var(--vscode-button-background);color:var(--vscode-button-foreground)}button:focus-visible{outline:2px solid var(--vscode-focusBorder)}button:disabled{opacity:.55;cursor:default}p{color:var(--vscode-descriptionForeground)}
  </style></head><body><main><div class="label">DEVFORGE GUIDE</div><h1>${escape(lesson.title)}</h1><p>Step ${index + 1} of ${lesson.steps.length}</p><section><h2>${escape(step.title)}</h2><p>${escape(step.description)}</p>${action}<nav aria-label="Guide navigation"><button data-event="previous" ${index === 0 ? 'disabled' : ''}>Previous</button><button data-event="next" ${index === lesson.steps.length - 1 ? 'disabled' : ''}>Next</button><button data-event="restart">Start over</button></nav></section><p>Moving between steps saves your place; it does not mark a task as verified.</p></main><script nonce="${nonce}">const vscode=acquireVsCodeApi();document.addEventListener('click',e=>{const b=e.target.closest('button[data-event]');if(b&&!b.disabled)vscode.postMessage({event:b.dataset.event})});</script></body></html>`;
}

export function activate(context: vscode.ExtensionContext): void {
  let panel: vscode.WebviewPanel | undefined;
  context.subscriptions.push(vscode.commands.registerCommand('devforge.guide.open', async () => {
    if (panel) { panel.reveal(vscode.ViewColumn.Active); return; }
    let lesson: Lesson;
    try {
      const uri = vscode.Uri.joinPath(context.extensionUri, 'templates', 'lessons', 'find-replace.v1.json');
      lesson = parseLesson(JSON.parse(Buffer.from(await vscode.workspace.fs.readFile(uri)).toString('utf8')));
    } catch {
      void vscode.window.showErrorMessage('DevForge could not load the find and replace guide.');
      return;
    }
    const saved = context.workspaceState.get<number>(storageKey, 0);
    let index = Number.isInteger(saved) && saved >= 0 && saved < lesson.steps.length ? saved : 0;
    const current = panel = vscode.window.createWebviewPanel('devforge.guide', 'DevForge Guide', vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
    const render = () => { current.webview.html = markup(lesson, index, randomBytes(16).toString('hex')); };
    current.onDidDispose(() => { if (panel === current) panel = undefined; });
    current.webview.onDidReceiveMessage(async (message: unknown) => {
      if (!message || typeof message !== 'object' || Array.isArray(message) || Object.keys(message).length !== 1 || !('event' in message)) return;
      const next = transition(lesson, index, (message as { event: unknown }).event);
      if (next.command) {
        try { await vscode.commands.executeCommand(next.command); }
        catch { void vscode.window.showWarningMessage('VS Code could not open Search.'); }
        return;
      }
      if (next.index !== index) { index = next.index; await context.workspaceState.update(storageKey, index); render(); }
    });
    render();
  }));
}
