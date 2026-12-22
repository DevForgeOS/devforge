import * as vscode from 'vscode';
import * as path from 'node:path';
import { realpath, stat, readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { isPrivateWorkspacePath as isPrivate } from './private-workspace.js';

type Entry = { uri: vscode.Uri; path: string; version: number; before: string; after: string; count: number };
type Preview = { id: string; query: string; replacement: string; scope: string; entries: Entry[]; incomplete: boolean; skipped: number; excluded: number };
const MAX_SIZE = 10000000;
const MAX_PREVIEW_CHARACTERS = 50000000;

/** Literal, case-sensitive replacement. This is deliberately not semantic rename. */
export class WorkspaceReplace {
  private preview?: Preview;

  async create(query: string, replacement: string, scope = '', options?: { signal?: AbortSignal; onProgress?: (scanned: number, total: number) => void }) {
    this.preview = undefined;
    if (!vscode.workspace.isTrusted) throw new Error('Trust the workspace first.');
    if (!query || query.length > 1000 || replacement.length > 1000) throw new Error('Enter a search term up to 1,000 characters.');
    const folders = vscode.workspace.workspaceFolders ?? [];
    if (folders.length !== 1 || folders[0].uri.scheme !== 'file') throw new Error('Open one local project folder to preview changes.');
    const folder = folders[0];
    const parts = scope.replace(/\\/g, '/').split('/').filter(Boolean);
    if (scope.startsWith('/') || /^[a-z]:/i.test(scope) || parts.some(p => p === '..' || p === '.' || /[*?{}\[\]]/.test(p))) throw new Error('Use a project-relative file or folder path.');
    const prefix = parts.join('/');
    if (isPrivate(prefix)) throw new Error('Private DevForge data is outside search scope.');
    const base = await realpath(folder.uri.fsPath);
    let pattern = '**/*';
    if (prefix) {
      const target = vscode.Uri.joinPath(folder.uri, ...parts);
      const resolved = await realpath(target.fsPath);
      if (isPrivate(path.relative(base, resolved))) throw new Error('Private DevForge data is outside search scope.');
      const info = await stat(target.fsPath);
      pattern = info.isDirectory() ? `${prefix}/**/*` : prefix;
    }
    const cancelSource = new vscode.CancellationTokenSource();
    const abort = () => cancelSource.cancel();
    options?.signal?.addEventListener('abort', abort, { once: true });
    let uris: vscode.Uri[];
    try {
      if (options?.signal?.aborted) throw new Error('Search cancelled.');
      uris = await vscode.workspace.findFiles(new vscode.RelativePattern(folder, pattern), '**/{.git,node_modules}/**', undefined, cancelSource.token);
      if (options?.signal?.aborted) throw new Error('Search cancelled.');
    } finally { options?.signal?.removeEventListener('abort', abort); cancelSource.dispose(); }
    let incomplete = false;
    const entries: Entry[] = [];
    let skipped = 0;
    let excluded = 0;
    // Filter private paths before reporting progress totals, including aliases
    // resolving to a private directory. Re-resolve before reading and applying.
    const candidates: vscode.Uri[] = [];
    for (const uri of uris) {
      if (options?.signal?.aborted) throw new Error('Search cancelled.');
      const relative = path.relative(folder.uri.fsPath, uri.fsPath).split(path.sep).join('/');
      if (isPrivate(relative)) continue;
      try {
        const resolved = await realpath(uri.fsPath);
        const rel = path.relative(base, resolved);
        if (!rel || rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) { skipped++; continue; }
        if (!isPrivate(rel)) candidates.push(uri);
      } catch { skipped++; }
    }
    let previewCharacters = 0;
    let totalMatches = 0;
    let scanned = 0;
    for (const uri of candidates) {
      if (options?.signal?.aborted) throw new Error('Search cancelled.');
      scanned++;
      if (scanned === 1 || scanned % 100 === 0 || scanned === candidates.length) options?.onProgress?.(scanned, candidates.length);
      const relative = path.relative(folder.uri.fsPath, uri.fsPath).split(path.sep).join('/');
      if (prefix && relative !== prefix && !relative.startsWith(prefix + '/')) continue;
      if (isPrivate(relative)) continue;
      try {
        const resolved = await realpath(uri.fsPath);
        const rel = path.relative(base, resolved);
        if (!rel || rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) { skipped++; continue; }
        if (isPrivate(rel)) continue;
        if ((await stat(uri.fsPath)).size > MAX_SIZE) { skipped++; continue; }
        const bytes = await readFile(uri.fsPath);
        if (bytes.includes(0)) { excluded++; continue; }
        let diskText: string;
        try { diskText = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { excluded++; continue; }
        // Open dirty documents may contain matches absent from disk. For other
        // files avoid activating editors and language services unless needed.
        const open = vscode.workspace.textDocuments.find(item => item.uri.toString() === uri.toString());
        if (!(open ? open.getText() : diskText).includes(query)) continue;
        const doc = await vscode.workspace.openTextDocument(uri);
        const before = doc.getText();
        if (before.length > MAX_SIZE) { skipped++; continue; }
        let count = 0; let offset = 0;
        while ((offset = before.indexOf(query, offset)) !== -1) {
          count++; offset += query.length;
          if (totalMatches + count > 10000) break;
        }
        const afterLength = before.length + count * (replacement.length - query.length);
        if (totalMatches + count > 10000 || afterLength > MAX_SIZE || (count && previewCharacters + before.length + afterLength > MAX_PREVIEW_CHARACTERS)) { incomplete = true; break; }
        totalMatches += count;
        if (count) { previewCharacters += before.length + afterLength; entries.push({ uri, path: relative, version: doc.version, before, after: before.split(query).join(replacement), count }); }
      } catch { skipped++; }
    }
    if (options?.signal?.aborted) throw new Error('Search cancelled.');
    entries.sort((a, b) => a.path.localeCompare(b.path));
    const preview = this.preview = { id: randomUUID(), query, replacement, scope: prefix, entries, incomplete, skipped, excluded };
    return this.summary(preview);
  }

  private summary(p: Preview) {
    return { id: p.id, query: p.query, replacement: p.replacement, scope: p.scope, incomplete: p.incomplete, skipped: p.skipped, excluded: p.excluded,
      files: p.entries.map(({ path, count }) => ({ path, count })), matches: p.entries.reduce((n, e) => n + e.count, 0) };
  }
  file(id: string, index: number) {
    const p = this.preview;
    if (!p || p.id !== id || !Number.isInteger(index) || !p.entries[index]) throw new Error('This preview is no longer available.');
    const e = p.entries[index];
    return { id, index, path: e.path, count: e.count, before: e.before, after: e.after };
  }
  cancel(id: string): boolean {
    if (!this.preview || this.preview.id !== id) return false;
    this.preview = undefined;
    return true;
  }
  async apply(id: string, fileIndex?: number) {
    const p = this.preview;
    if (!p || p.id !== id) throw new Error('This preview is no longer available.');
    if (fileIndex !== undefined && (!Number.isInteger(fileIndex) || !p.entries[fileIndex])) throw new Error('Choose a file from the current preview.');
    const selected = fileIndex === undefined ? p.entries : [p.entries[fileIndex]];
    // One-shot, including on failure; callers must preview again.
    this.preview = undefined;
    if (!vscode.workspace.isTrusted || p.incomplete || p.skipped || !p.entries.length) throw new Error('The preview is incomplete or empty. Review a complete preview first.');
    // Check for newly created matching files as well as changes to known files.
    const verifier = new WorkspaceReplace();
    await verifier.create(p.query, p.replacement, fileIndex === undefined ? p.scope : selected[0].path);
    const fresh = verifier.preview!;
    if (fresh.incomplete || fresh.skipped || fresh.entries.length !== selected.length || fresh.entries.some((entry, i) => entry.uri.toString() !== selected[i].uri.toString() || entry.before !== selected[i].before || entry.version !== selected[i].version)) throw new Error('The project changed since the preview. Preview again.');
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder || (vscode.workspace.workspaceFolders?.length !== 1)) throw new Error('The project changed; preview again.');
    const base = await realpath(folder.uri.fsPath);
    const docs: vscode.TextDocument[] = [];
    for (const e of selected) {
      const target = await realpath(e.uri.fsPath); const rel = path.relative(base, target);
      if (!rel || rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) throw new Error('A file is no longer inside the project. Preview again.');
      if (isPrivate(rel)) throw new Error('Private DevForge data is outside search scope.');
      const doc = await vscode.workspace.openTextDocument(e.uri);
      if (doc.version !== e.version || doc.getText() !== e.before) throw new Error(`${e.path} changed since the preview. Preview again.`);
      docs.push(doc);
    }
    // Recheck all versions after asynchronous reads, immediately before the native edit.
    if (!vscode.workspace.isTrusted || docs.some((doc, i) => doc.version !== selected[i].version || doc.getText() !== selected[i].before)) throw new Error('A file changed since the preview. Preview again.');
    const edit = new vscode.WorkspaceEdit();
    for (let i = 0; i < docs.length; i++) edit.replace(docs[i].uri, new vscode.Range(docs[i].positionAt(0), docs[i].positionAt(selected[i].before.length)), selected[i].after);
    if (!await vscode.workspace.applyEdit(edit)) throw new Error('VS Code did not apply the changes.');
    const verified = docs.every((doc, i) => doc.getText() === selected[i].after);
    return { status: verified ? 'applied' : 'verification_failed', verification: verified ? 'editor_content_matches_preview' : 'mismatch', files: docs.length, matches: selected.reduce((n, e) => n + e.count, 0), affected: selected.map(({ path, count }) => ({ path, count })), remainingFiles: p.entries.length - selected.length, persisted: false };
  }
}
