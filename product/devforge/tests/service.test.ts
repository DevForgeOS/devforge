import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CapabilityService, validateEdits } from '../packages/capabilities/service.js';
import { IdeError, type IdeAdapter, type TextEdit } from '../packages/contracts/ide.js';

import { MemoryAdapter } from './memory-adapter.js';
const uri = 'file:///workspace/a.ts';
test('literal preview is non-mutating, apply is compact and one-shot', async () => {
  const adapter = new MemoryAdapter(), service = new CapabilityService(adapter);
  const preview = await service.execute({ operation: 'text.replace.preview', uri, literal: 'café', replacement: 'value' });
  assert.equal(preview.editCount, 2); assert.equal(adapter.version, 1);
  const result = await service.execute({ operation: 'edit.apply', changeId: preview.changeId });
  assert.equal(result.status, 'applied'); assert.equal(adapter.text, 'const value = 1; value;'); assert.equal(result.persisted, false);
  assert.equal((await service.execute({ operation: 'edit.apply', changeId: preview.changeId })).code, 'unknown_change');
});
test('concurrent edit and approval denial never overwrite', async () => {
  const adapter = new MemoryAdapter(), service = new CapabilityService(adapter);
  const preview = await service.execute({ operation: 'text.replace.preview', uri, literal: 'café', replacement: 'x' });
  adapter.version++; adapter.text = 'human edit';
  assert.equal((await service.execute({ operation: 'edit.apply', changeId: preview.changeId })).code, 'conflict');
  assert.equal(adapter.text, 'human edit');
  const second = await service.execute({ operation: 'text.replace.preview', uri, literal: 'human', replacement: 'agent' });
  adapter.approved = false;
  assert.equal((await service.execute({ operation: 'edit.apply', changeId: second.changeId })).code, 'permission_denied');
  assert.equal(adapter.text, 'human edit');
});
test('expiry, access denial and explicit unsupported capabilities', async () => {
  const adapter = new MemoryAdapter(); let now = 0; const service = new CapabilityService(adapter, () => now);
  const preview = await service.execute({ operation: 'text.replace.preview', uri, literal: 'café', replacement: 'x' });
  now = 300001;
  assert.equal((await service.execute({ operation: 'edit.apply', changeId: preview.changeId })).code, 'unknown_change');
  assert.equal((await service.execute({ operation: 'workspace.move', uri, target: 'file:///workspace/b.ts' })).code, 'unsupported');
  assert.equal((await service.execute({ operation: 'symbol.rename.preview', uri, position: { line: 0, character: 6 }, newName: 'x' })).code, 'unsupported');
  adapter.allowed = false;
  assert.equal((await service.execute({ operation: 'code.diagnostics', uri })).code, 'permission_denied');
});
test('schema rejects extra fields, empty literal, arbitrary execution and malformed positions', async () => {
  const service = new CapabilityService(new MemoryAdapter());
  for (const request of [{ operation: 'shell', command: 'x' }, { operation: 'text.search', uri, literal: '' }, { operation: 'capabilities', approved: true }, { operation: 'symbol.references', uri, position: { line: -1, character: 0 } }]) {
    assert.equal((await service.execute(request)).code, 'invalid_request');
  }
});
test('overlapping provider edits rejected; adjacent edits accepted', () => {
  assert.throws(() => validateEdits('abcd', [{ start: 0, end: 3, text: '' }, { start: 2, end: 4, text: '' }]));
  assert.equal(validateEdits('abcd', [{ start: 0, end: 2, text: '' }, { start: 2, end: 4, text: '' }]).length, 2);
});
test('bounded results and match limit', async () => {
  const adapter = new MemoryAdapter(), service = new CapabilityService(adapter); adapter.text = 'x'.repeat(150);
  const result = await service.execute({ operation: 'text.search', uri, literal: 'x' });
  assert.equal(result.total, 150); assert.equal((result.matches as unknown[]).length, 100); assert.equal(result.truncated, true);
  adapter.text = 'x'.repeat(1001);
  assert.equal((await service.execute({ operation: 'text.search', uri, literal: 'x' })).code, 'limit_exceeded');
});
test('semantic rename delegates to the adapter and never uses literal fallback', async () => {
  const adapter = new MemoryAdapter(); adapter.semantic = true;
  const service = new CapabilityService(adapter);
  const preview = await service.execute({ operation: 'symbol.rename.preview', uri, position: { line: 0, character: 6 }, newName: 'value' });
  assert.equal(preview.status, 'preview'); assert.equal(adapter.text, 'const café = 1; café;');
  assert.equal((await service.execute({ operation: 'edit.apply', changeId: preview.changeId })).status, 'applied');
  assert.equal(adapter.text, 'const value = 1; value;');
});
test('provider-time concurrent modification rejects preview', async () => {
  const adapter = new MemoryAdapter(); adapter.semantic = true;
  adapter.rename = async () => { adapter.version++; return [{ start: 6, end: 10, text: 'x' }]; };
  const result = await new CapabilityService(adapter).execute({ operation: 'symbol.rename.preview', uri, position: { line: 0, character: 6 }, newName: 'x' });
  assert.equal(result.code, 'conflict'); assert.equal(adapter.text, 'const café = 1; café;');
});
