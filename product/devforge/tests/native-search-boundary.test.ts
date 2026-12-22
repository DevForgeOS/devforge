import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { isRemoteWorkspaceResult, workspaceRelativeResult } from '../apps/vscode-extension/src/native-search/workspace-boundary.js';

test('hosted search binds results to the exact active remote workspace', () => {
  const root = { scheme: 'vscode-remote', authority: 'workspace-a', path: '/home/dev/project', query: '', fragment: '' };
  const result = { ...root, path: '/home/dev/project/src/a.ts' };
  assert.equal(isRemoteWorkspaceResult(result, root, root.path), true);
  assert.equal(isRemoteWorkspaceResult({ ...result, scheme: 'file', authority: '' }, undefined, root.path), false);
  for (const [candidate, candidateRoot, active] of [
    [{ ...result, authority: 'workspace-b' }, root, root.path],
    [{ ...result, scheme: 'file', authority: '' }, root, root.path],
    [result, { ...root, authority: '' }, root.path],
    [result, root, '/home/dev/other'],
    [{ ...result, path: '/home/dev/project/../../outside.txt' }, root, root.path],
    [{ ...result, query: 'other' }, root, root.path],
    [{ ...result, scheme: 'https' }, root, root.path],
  ] as const) assert.throws(() => isRemoteWorkspaceResult(candidate, candidateRoot, active));
});

test('search result confinement rejects symlinks and private workspace data', async () => {
  const temporary = await mkdtemp(path.join(tmpdir(), 'devforge-boundary-'));
  try {
    const project = path.join(temporary, 'project'), outside = path.join(temporary, 'outside.txt');
    await mkdir(path.join(project, '.ai', 'chats'), { recursive: true });
    await writeFile(path.join(project, 'inside.txt'), 'inside');
    await writeFile(path.join(project, '.ai', 'chats', 'private.txt'), 'private');
    await writeFile(outside, 'outside');
    const base = await realpath(project);
    assert.equal(await workspaceRelativeResult(base, project, path.join(project, 'inside.txt')), 'inside.txt');
    await assert.rejects(workspaceRelativeResult(base, project, outside));
    await assert.rejects(workspaceRelativeResult(base, project, path.join(project, '.ai', 'chats', 'private.txt')));
    const link = path.join(project, 'outside-link');
    try { await symlink(outside, link, 'file'); }
    catch (error) {
      if (process.platform === 'win32' && (error as NodeJS.ErrnoException).code === 'EPERM') return;
      throw error;
    }
    await assert.rejects(workspaceRelativeResult(base, project, link));
  } finally { await rm(temporary, { recursive: true, force: true }); }
});
