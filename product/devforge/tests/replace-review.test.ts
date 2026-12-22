import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ReplaceReview, type ReplaceHost } from '../packages/interaction/replace-review.js';

test('replacement review binds user decisions to a workspace and a one-shot preview', async () => {
  let workspace = 'project-a', applied = 0, cancelled = 0;
  const host: ReplaceHost = {
    workspace: () => workspace,
    async preview(terms) { return { id: 'preview', ...terms, incomplete: false, skipped: 0, excluded: 0, matches: 1, files: [{ path: 'file.ts', count: 1 }] }; },
    file: () => ({ before: 'a', after: 'b' }),
    async apply() { applied++; return { status: 'applied', files: 1 }; },
    cancel() { cancelled++; return true; }
  };
  const review = new ReplaceReview(host), terms = { query: 'a', replacement: 'b', scope: '' };
  const first = review.request(terms); assert.ok(first.requestId);
  assert.equal(review.request(terms).status, 'busy');
  await assert.rejects(() => review.apply(first.requestId!), /complete preview/);
  assert.equal(applied, 0);
  await review.preview(first.requestId!, terms);
  assert.equal(review.status(first.requestId!).status, 'reviewing');
  workspace = 'project-b';
  await assert.rejects(() => review.apply(first.requestId!), /project changed/);
  assert.equal(applied, 0); assert.equal(cancelled, 1);
  const second = review.request(terms); assert.ok(second.requestId);
  await review.preview(second.requestId!, terms);
  assert.equal((await review.apply(second.requestId!)).status, 'applied');
  assert.equal(review.status(second.requestId!).status, 'applied');
  await assert.rejects(() => review.apply(second.requestId!), /no longer active/);
  assert.equal(applied, 1);
});

test('a changed proposal is disclosed in compact status without returning the terms', async () => {
  const review = new ReplaceReview({ workspace: () => 'a', preview: async terms => ({ id: 'preview', ...terms, matches: 1, files: [{ path: 'a.ts', count: 1 }], incomplete: false, skipped: 0, excluded: 0 }), file: () => ({}), apply: async () => ({ status: 'applied' }), cancel: () => true });
  const request = review.request({ query: 'old', replacement: 'new', scope: '' });
  await review.preview(request.requestId!, { query: 'old', replacement: 'private value', scope: '' });
  assert.equal(review.status(request.requestId!).termsChanged, true);
  assert.ok(!JSON.stringify(review.status(request.requestId!)).includes('private value'));
  await review.apply(request.requestId!);
  assert.equal(review.status(request.requestId!).termsChanged, true);
});

test('closing a pending scan cannot present its late result', async () => {
  let finish!: (value: Awaited<ReturnType<ReplaceHost['preview']>>) => void, cancelled = 0;
  const review = new ReplaceReview({ workspace: () => 'a', preview: () => new Promise(resolve => { finish = resolve; }), file: () => ({}), apply: async () => ({ status: 'unavailable' }), cancel: () => { cancelled++; return true; } });
  const terms = { query: 'x', replacement: 'y', scope: '' };
  const started = review.request(terms); const pending = review.preview(started.requestId!, terms);
  review.close();
  finish({ id: 'late', ...terms, matches: 1, files: [], incomplete: false, skipped: 0, excluded: 0 });
  await assert.rejects(() => pending, /changed/);
  assert.equal(review.status(started.requestId!).status, 'cancelled'); assert.equal(cancelled, 1);
});

test('a failed apply keeps the review open for a fresh preview', async () => {
  let attempts = 0;
  const review = new ReplaceReview({ workspace: () => 'a', preview: async terms => ({ id: String(attempts), ...terms, matches: 1, files: [{ path: 'a.ts', count: 1 }], incomplete: false, skipped: 0, excluded: 0 }), file: () => ({}), apply: async () => { if (++attempts === 1) throw new Error('File changed'); return { status: 'applied' }; }, cancel: () => true });
  const terms = { query: 'x', replacement: 'y', scope: '' }, request = review.request(terms);
  await review.preview(request.requestId!, terms);
  await assert.rejects(() => review.apply(request.requestId!), /File changed/);
  assert.equal(review.status(request.requestId!).status, 'conflict');
  await review.preview(request.requestId!, terms);
  assert.equal((await review.apply(request.requestId!)).status, 'applied');
});
