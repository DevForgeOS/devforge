import { test } from 'node:test';
import assert from 'node:assert/strict';
import { headings, reviewDocument, type DocumentReviewHost } from '../packages/review/document-review.js';

function fixture(): DocumentReviewHost & { text: string; version: number; saved: boolean; allowedValue: boolean; answer: string | undefined } {
  return { text: '# Plan\nHello', version: 1, saved: false, allowedValue: true, answer: '# Plan\nEdited',
    snapshot() { return { text: this.text, version: this.version }; },
    async review() { return this.answer; }, async allowed() { return this.allowedValue; },
    apply(version, text) { assert.equal(version, this.version); this.text = text; this.version++; },
    async save() { this.saved = true; } };
}
test('document review applies and saves user revisions with compact feedback', async () => {
  const host = fixture(); const result = await reviewDocument(host);
  assert.equal(result.status, 'saved'); assert.equal(result.changed, true); assert.equal(host.text, '# Plan\nEdited'); assert.equal(host.saved, true);
  assert.equal(JSON.stringify(result).includes('Edited'), false);
});
test('document review cancel, conflicting edit, and revoked permission never write', async () => {
  const cancelled = fixture(); cancelled.answer = undefined;
  assert.equal((await reviewDocument(cancelled)).status, 'cancelled'); assert.equal(cancelled.saved, false);
  const conflict = fixture(); conflict.review = async () => { conflict.version++; conflict.text = 'Other work'; return 'overwrite'; };
  assert.equal((await reviewDocument(conflict)).code, 'conflict'); assert.equal(conflict.text, 'Other work'); assert.equal(conflict.saved, false);
  const revoked = fixture(); revoked.review = async () => { revoked.allowedValue = false; return 'overwrite'; };
  assert.equal((await reviewDocument(revoked)).code, 'permission_denied'); assert.equal(revoked.saved, false);
});
test('save failure reports that editor content may have changed', async () => {
  const host = fixture(); host.save = async () => { throw new Error('disk'); };
  const result = await reviewDocument(host); assert.equal(result.code, 'save_failed'); assert.equal(result.changed, true);
});
test('markdown heading navigation uses text offsets', () => {
  assert.deepEqual(headings('# Plan\nText\n## Decision\nBody'), [{ title: 'Plan', offset: 0 }, { title: 'Decision', offset: 12 }]);
});
