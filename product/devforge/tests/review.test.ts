import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CapabilityService } from '../packages/capabilities/service.js';
import type { ReviewSignal } from '../packages/contracts/review.js';
import { ReviewSession } from '../packages/review/review-session.js';
import { editExcerpt, displayPath } from '../packages/review/presentation.js';
import { MemoryAdapter } from './memory-adapter.js';

const uri = 'file:///workspace/a.ts';
const request = { operation: 'text.replace.preview', uri, literal: 'café', replacement: 'value' };
test('preview signal is emitted before mutation; reject invalidates plan', async () => {
  const adapter = new MemoryAdapter(), signals: ReviewSignal[] = [];
  const service = new CapabilityService(adapter, () => 100, signal => signals.push(signal));
  const preview = await service.execute(request);
  assert.equal(signals[0].type, 'preview.ready'); assert.equal(adapter.version, 1);
  if (signals[0].type !== 'preview.ready') throw new Error('missing preview');
  assert.equal(signals[0].preview.files[0].before, adapter.text);
  // UI edits cannot mutate the core's retained plan.
  signals[0].preview.files[0].edits[0].text = 'tampered';
  assert.equal((await service.execute({ operation: 'edit.reject', changeId: preview.changeId })).status, 'rejected');
  assert.equal(signals[1].type, 'preview.rejected');
  assert.equal((await service.execute({ operation: 'edit.apply', changeId: preview.changeId })).code, 'unknown_change');
  assert.equal(adapter.version, 1);
});
test('signal lifecycle preserves requested, applied and conflict outcomes', async () => {
  const adapter = new MemoryAdapter(), signals: ReviewSignal[] = [];
  const service = new CapabilityService(adapter, undefined, signal => signals.push(signal));
  const first = await service.execute(request);
  await service.execute({ operation: 'edit.apply', changeId: first.changeId });
  assert.deepEqual(signals.map(s => s.type), ['preview.ready', 'apply.requested', 'apply.completed']);
  const second = await service.execute({ ...request, literal: 'value' }); adapter.version++;
  await service.execute({ operation: 'edit.apply', changeId: second.changeId });
  const failed = signals.at(-1); assert.equal(failed?.type, 'apply.failed');
  if (failed?.type === 'apply.failed') assert.equal(failed.code, 'conflict');
});
function ready(session: ReviewSession, changeId = crypto.randomUUID()) {
  session.publish({ type: 'preview.ready', preview: { changeId, operation: 'text.replace.preview', expires: Date.now() + 300000,
    files: [{ uri, version: 1, before: 'hello', edits: [{ start: 0, end: 5, text: '<script>not executable</script>' }] }] } });
  return changeId;
}
test('agent apply remains pending until a local human decision', async () => {
  const session = new ReviewSession();
  try {
    const id = ready(session); session.publish({ type: 'apply.requested', changeId: id });
    let settled = false; const approval = session.waitForApproval(id).then(value => { settled = true; return value; });
    await Promise.resolve(); assert.equal(settled, false);
    await session.decide(id, true); assert.equal(await approval, true);
  } finally { session.dispose(); }
});
test('UI approval runs through the same safe capability service exactly once', async () => {
  const session = new ReviewSession(), adapter = new MemoryAdapter();
  adapter.confirm = async (preview?: { changeId: string }) => session.waitForApproval(preview!.changeId);
  const service = new CapabilityService(adapter, undefined, signal => session.publish(signal));
  session.action = (changeId, action) => service.execute({ operation: action === 'apply' ? 'edit.apply' : 'edit.reject', changeId });
  try {
    const preview = await service.execute(request), id = String(preview.changeId);
    await session.decide(id, true); await session.decide(id, true);
    assert.equal(adapter.text, 'const value = 1; value;'); assert.equal(adapter.version, 2);
    assert.equal(session.entries.get(id)?.status, 'applied');
    await service.execute({ operation: 'edit.apply', changeId: id });
    assert.equal(session.entries.get(id)?.status, 'applied', 'replayed agent request cannot rewrite the displayed successful outcome');
  } finally { session.dispose(); }
});
test('UI rejection consumes the preview without any edit', async () => {
  const session = new ReviewSession(), adapter = new MemoryAdapter();
  const service = new CapabilityService(adapter, undefined, signal => session.publish(signal));
  session.action = (changeId, action) => service.execute({ operation: action === 'apply' ? 'edit.apply' : 'edit.reject', changeId });
  try { const preview = await service.execute(request); await session.decide(String(preview.changeId), false);
    assert.equal(adapter.version, 1); assert.equal(session.entries.get(String(preview.changeId))?.status, 'rejected');
  } finally { session.dispose(); }
});
test('expired preview settles an outstanding approval safely', async () => {
  const session = new ReviewSession();
  try { const id = ready(session); session.publish({ type: 'apply.requested', changeId: id }); const waiting = session.waitForApproval(id);
    session.publish({ type: 'preview.expired', changeId: id });
    assert.equal(await waiting, false); assert.equal(session.entries.get(id)?.status, 'expired');
    session.publish({ type: 'apply.failed', changeId: id, code: 'permission_denied', message: 'declined' });
    assert.equal(session.entries.get(id)?.status, 'expired');
  } finally { session.dispose(); }
});
test('diff presentation preserves full changed code and treats markup as data', () => {
  const excerpt = editExcerpt({ uri, version: 1, before: 'one\nhello\nthree', edits: [{ start: 4, end: 9, text: '<script>x</script>' }] }, 0);
  assert.equal(excerpt.line, 2); assert.equal(excerpt.removed, 'hello'); assert.equal(excerpt.added, '<script>x</script>');
  assert.equal(displayPath('file:///c%3A/project/my%20file.ts'), 'c:/project/my file.ts');
});
test('duplicate agent apply and reject do not cancel an in-flight human decision', async () => {
  const session = new ReviewSession(), adapter = new MemoryAdapter();
  adapter.confirm = async preview => session.waitForApproval(preview!.changeId);
  const service = new CapabilityService(adapter, undefined, signal => session.publish(signal));
  try {
    const preview = await service.execute(request), id = String(preview.changeId);
    const first = service.execute({ operation: 'edit.apply', changeId: id });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(session.entries.get(id)?.status, 'waiting');
    assert.equal((await service.execute({ operation: 'edit.apply', changeId: id })).code, 'unknown_change');
    assert.equal((await service.execute({ operation: 'edit.reject', changeId: id })).code, 'unknown_change');
    assert.equal(session.entries.get(id)?.status, 'waiting');
    await session.decide(id, true);
    assert.equal((await first).status, 'applied');
    assert.equal(adapter.version, 2);
    assert.equal(session.entries.get(id)?.status, 'applied');
  } finally { session.dispose(); }
});
test('a failed local action updates the visible state without leaving a pending approval', async () => {
  const session = new ReviewSession();
  try {
    const id = ready(session);
    session.action = async () => ({ status: 'error', code: 'permission_denied', message: 'Workspace trust was removed' });
    await session.decide(id, true);
    assert.equal(session.entries.get(id)?.status, 'rejected');
    assert.equal(await session.waitForApproval(id), false);
  } finally { session.dispose(); }
});
test('a failing UI observer cannot falsify the outcome of a completed edit', async () => {
  const adapter = new MemoryAdapter();
  const service = new CapabilityService(adapter, undefined, signal => {
    if (signal.type === 'apply.completed') throw new Error('render failed');
  });
  const preview = await service.execute(request);
  const result = await service.execute({ operation: 'edit.apply', changeId: preview.changeId });
  assert.equal(result.status, 'applied');
  assert.equal(adapter.version, 2);
  assert.equal(adapter.text, 'const value = 1; value;');
});
test('compact status follows the actual decision and does not expose source text', async () => {
  const session = new ReviewSession(), adapter = new MemoryAdapter();
  adapter.confirm = async preview => session.waitForApproval(preview!.changeId);
  const service = new CapabilityService(adapter, undefined, signal => session.publish(signal));
  try {
    const first = await service.execute(request), id = String(first.changeId);
    const status = () => service.execute({ operation: 'edit.status', changeId: id });
    assert.deepEqual(await status(), { status: 'ok', changeId: id, state: 'ready' });
    const applying = service.execute({ operation: 'edit.apply', changeId: id });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal((await status()).state, 'waiting');
    await session.decide(id, true);
    assert.equal((await applying).status, 'applied');
    assert.deepEqual(await status(), { status: 'ok', changeId: id, state: 'applied' });
    assert.equal((await service.execute({ operation: 'edit.status', changeId: crypto.randomUUID() })).state, 'unknown');
  } finally { session.dispose(); }
});
test('status distinguishes rejected, conflicted and expired proposals', async () => {
  const adapter = new MemoryAdapter(); let clock = 1;
  const service = new CapabilityService(adapter, () => clock);
  const status = (changeId: unknown) => service.execute({ operation: 'edit.status', changeId });
  const rejected = await service.execute(request);
  await service.execute({ operation: 'edit.reject', changeId: rejected.changeId });
  assert.equal((await status(rejected.changeId)).state, 'rejected');
  const conflict = await service.execute(request); adapter.version++;
  await service.execute({ operation: 'edit.apply', changeId: conflict.changeId });
  assert.equal((await status(conflict.changeId)).state, 'conflict');
  const expired = await service.execute(request); clock += 300001;
  assert.equal((await status(expired.changeId)).state, 'expired');
  assert.equal((await status(rejected.changeId)).state, 'rejected', 'terminal states are retained across expiry');
});
