import { test } from 'node:test';
import assert from 'node:assert/strict';
import { documentSignalSchema } from '../packages/interaction/document-signal.js';

test('document signals reject unknown versions, executable fields and oversized content', () => {
  const signal = { schemaVersion: 1, requestId: '0d1d3780-489e-4a09-89ae-a75c26a63d73', kind: 'adr', title: 'Decision', content: '# Context' };
  assert.equal(documentSignalSchema.safeParse(signal).success, true);
  for (const invalid of [
    { ...signal, schemaVersion: 2 }, { ...signal, kind: 'script' },
    { ...signal, requestId: 'not-a-uuid' }, { ...signal, command: 'run' },
    { ...signal, content: 'x'.repeat(20001) }
  ]) assert.equal(documentSignalSchema.safeParse(invalid).success, false);
});
