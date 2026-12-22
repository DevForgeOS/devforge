import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { allowedRequest, containsRealFile } from '../packages/permissions/node-policy.js';

test('MCP boundary fails closed for absent token, remote Host, browser Origin and invalid bearer', () => {
  const token = 'test-only-token-'.repeat(3);
  assert.equal(allowedRequest(token, `Bearer ${token}`, undefined, '127.0.0.1:3000'), true);
  for (const [t, auth, origin, host] of [[undefined, undefined, undefined, 'localhost'], [token, 'Bearer wrong', undefined, 'localhost'], [token, `Bearer ${token}`, 'https://evil.example', 'localhost'], [token, `Bearer ${token}`, undefined, 'evil.example']]) assert.equal(allowedRequest(t, auth, origin, host), false);
});
test('canonical scope rejects parent traversal, sibling-prefix, virtual URIs, missing files and junction escape', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'devforge-'));
  try {
    const root = join(temp, 'project'), sibling = join(temp, 'project-other'); await mkdir(root); await mkdir(sibling);
    await writeFile(join(root, 'a.ts'), 'x'); await writeFile(join(sibling, 'secret'), 'secret');
    const url = (path: string) => pathToFileURL(path).href;
    assert.equal(await containsRealFile(url(root), url(join(root, 'a.ts'))), true);
    assert.equal(await containsRealFile(url(root), url(join(sibling, 'secret'))), false);
    assert.equal(await containsRealFile(url(root), 'untitled:a.ts'), false);
    assert.equal(await containsRealFile(url(root), url(join(root, 'missing'))), false);
    await symlink(sibling, join(root, 'escape'), process.platform === 'win32' ? 'junction' : 'dir');
    assert.equal(await containsRealFile(url(root), url(join(root, 'escape', 'secret'))), false);
  } finally { await rm(temp, { recursive: true, force: true }); }
});
