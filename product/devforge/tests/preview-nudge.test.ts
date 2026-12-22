import { test } from 'node:test';
import assert from 'node:assert/strict';
import { previewNudge, replayPreviewNudge } from '../packages/interaction/preview-nudge.js';

test('preview facts select only a known nudge and cannot authorize a change', () => {
  const signal = { type: 'workspace.replace.preview', version: 1, incomplete: false, skipped: 0 };
  assert.equal(previewNudge(signal).status, 'not_needed');
  for (const patch of [{ incomplete: true }, { skipped: 1 }]) {
    const result = previewNudge({ ...signal, ...patch });
    assert.equal(result.status, 'requested');
    if (result.status === 'requested') assert.deepEqual(result.interaction.actions, ['Review preview', 'Do not show again']);
  }
  for (const patch of [{ command: 'shell.run' }, { version: 2 }, { skipped: -1 }, { skipped: 1.5 }, { incomplete: 'yes' }]) {
    assert.equal(previewNudge({ ...signal, ...patch }).status, 'invalid');
  }
  const incomplete = { ...signal, skipped: 1 };
  assert.equal(replayPreviewNudge(incomplete, false), 'would_request');
  assert.equal(replayPreviewNudge(incomplete, true), 'suppressed');
  assert.equal(replayPreviewNudge(signal, false), 'not_needed');
  assert.equal(replayPreviewNudge({ ...signal, version: 2 }, false), 'invalid');
});
