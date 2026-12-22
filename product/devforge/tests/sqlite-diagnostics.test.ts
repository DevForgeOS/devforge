import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { SqliteDiagnosticStore } from '../apps/vscode-extension/src/devtools/sqlite-diagnostic-store.js';

test('SQLite history survives reopening, supports two writers and keeps a bounded sanitized record', async t => {
  const temporary = await realpath(os.tmpdir());
  const dir = await mkdtemp(path.join(temporary, 'devforge-sqlite-'));
  t.after(async () => { const actual = await realpath(dir); assert.ok(path.relative(temporary, actual).startsWith('devforge-sqlite-')); await rm(actual, { recursive: true, force: true }); });
  const database = path.join(dir, 'history.sqlite');
  const first = new SqliteDiagnosticStore(database);
  const second = new SqliteDiagnosticStore(database);
  const event = { runId: 'run-1', phase: 'Preview', outcome: 'ready', at: 123, elapsedMs: 5,
    signal: { type: 'workspace.replace.preview' as const, version: 1 as const, incomplete: false, skipped: 0 } };
  first.append(event); second.append({ ...event, runId: 'run-2', at: 124 });
  first.close(); second.close();
  const reopened = new SqliteDiagnosticStore(database);
  assert.deepEqual(reopened.recent(10).map(row => row.runId), ['run-1', 'run-2']);
  assert.deepEqual(reopened.recent(10)[0], event);
  for (let i = 0; i < 205; i++) reopened.append({ ...event, runId: `run-${i}` });
  assert.equal(reopened.recent(1000).length, 200);
  assert.throws(() => reopened.append({ ...event, signal: { ...event.signal, skipped: -1 } }), /Invalid diagnostic event/);
  reopened.close();
});
