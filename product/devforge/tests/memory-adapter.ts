import { IdeError, type IdeAdapter, type TextEdit } from '../packages/contracts/ide.js';
export class MemoryAdapter implements IdeAdapter {
  id = 'test-double'; text = 'const café = 1; café;'; version = 1; allowed = true; approved = true; semantic = false;
  async authorize() { return this.allowed; }
  snapshot(uri: string) { return { uri, text: this.text, version: this.version, language: 'typescript' }; }
  supports() { return this.semantic; }
  async references() { return [{ uri: 'file:///workspace/a.ts', line: 0, character: 6 }]; }
  async rename() { return [{ start: 6, end: 10, text: 'value' }, { start: 16, end: 20, text: 'value' }]; }
  diagnostics() { return []; }
  async confirm(_preview?: { changeId: string }) { return this.approved; }
  apply(_uri: string, version: number, edits: TextEdit[]) {
    if (version !== this.version) throw new IdeError('conflict', 'stale');
    for (const e of [...edits].reverse()) this.text = this.text.slice(0, e.start) + e.text + this.text.slice(e.end);
    this.version++;
  }
}
