import { test } from 'node:test';
import assert from 'node:assert/strict';
import { routeIntent } from '../packages/capabilities/router.js';

test('routes structured intents only to capabilities explicitly advertised by the host', () => {
  const available = new Set(['ide_review_workspace_file', 'ide_show_learning', 'ide_find_replace']);
  assert.deepEqual(routeIntent({ intent: 'review_document', path: 'docs/plan.md', purpose: 'Review the plan' }, available), {
    status: 'ready', intent: 'review_document', tool: 'ide_review_workspace_file', arguments: { path: 'docs/plan.md', purpose: 'Review the plan' }
  });
  assert.deepEqual(routeIntent({ intent: 'learn', interactionId: 'did-you-know.undo' }, available), {
    status: 'ready', intent: 'learn', tool: 'ide_show_learning', arguments: { interactionId: 'did-you-know.undo' }
  });
  assert.deepEqual(routeIntent({ intent: 'find_replace', query: 'before', replacement: 'after' }, available), {
    status: 'ready', intent: 'find_replace', tool: 'ide_find_replace', arguments: { query: 'before', replacement: 'after' }
  });
  assert.equal(routeIntent({ intent: 'review_document', path: 'plan.md' }, new Set()).status, 'unsupported');
});

test('rejects arbitrary actions and does not substitute literal text operations for semantic edits', () => {
  const available = new Set(['ide_guide_find_replace', 'semantic_rename_apply', 'workspace_move_with_imports']);
  assert.equal(routeIntent({ intent: 'semantic_rename', path: 'src/a.ts', line: 1, character: 3, newName: 'newName' }, available).status, 'unsupported');
  assert.equal(routeIntent({ intent: 'move_file', path: 'src/a.ts', destination: 'src/b.ts' }, available).status, 'unsupported');
  assert.equal(routeIntent({ intent: 'learn', interactionId: 'arbitrary-script' }, available).status, 'invalid_request');
  assert.equal(routeIntent({ intent: 'find_replace', query: 'a', command: 'run-shell' }, available).status, 'invalid_request');
  assert.equal(routeIntent('please rename everything', available).status, 'invalid_request');
});
