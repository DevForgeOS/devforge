import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ScopedGrants } from '../packages/permissions/grants.js';

const scope = { workspaceId: 'workspace-1', resourceId: 'file:///workspace/rules.md', operation: 'document.write' };
function request(policy: ScopedGrants) { const value = policy.request(scope); assert.equal(value.status, 'requested'); if (value.status !== 'requested') throw new Error('request failed'); return value.request.id; }

test('one-time approval is exact, session-local and consumed on use', () => {
  let now = 1000;
  const policy = new ScopedGrants('session-a', () => now);
  assert.equal(policy.authorize(scope).allowed, false);
  const approved = policy.decide(request(policy), 'approve', 'once', 1000);
  assert.equal(approved.status, 'approved');
  assert.equal(policy.authorize({ ...scope, operation: 'document.read' }).allowed, false);
  assert.equal(policy.authorize({ ...scope, resourceId: 'file:///workspace/other.md' }).allowed, false);
  assert.equal(policy.authorize({ ...scope, workspaceId: 'workspace-2' }).allowed, false);
  assert.equal(new ScopedGrants('session-b', () => now).authorize(scope).allowed, false);
  assert.equal(policy.authorize(scope).allowed, true);
  assert.equal(policy.authorize(scope).allowed, false);
  now += 1000;
});

test('session approval expires, can be revoked and is cleared with the session', () => {
  let now = 1000;
  const policy = new ScopedGrants('session-a', () => now);
  const approved = policy.decide(request(policy), 'approve', 'session', 1000);
  assert.equal(approved.status, 'approved');
  if (approved.status !== 'approved') throw new Error('approval failed');
  assert.equal(policy.authorize(scope).allowed, true);
  assert.equal(policy.authorize(scope).allowed, true);
  assert.equal(policy.revoke(approved.grant.id), true);
  assert.equal(policy.authorize(scope).allowed, false);
  assert.equal(policy.decide(request(policy), 'approve', 'session', 1000).status, 'approved');
  now = 2000;
  assert.equal(policy.authorize(scope).allowed, false);
  assert.equal(policy.decide(request(policy), 'approve', 'session', 1000).status, 'approved');
  policy.endSession();
  assert.equal(policy.authorize(scope).allowed, false);
});

test('an explicit denial revokes existing same-scope grants and cannot be reused', () => {
  const policy = new ScopedGrants('session-a', () => 1000);
  assert.equal(policy.decide(request(policy), 'approve', 'session', 1000).status, 'approved');
  const deniedId = request(policy);
  assert.equal(policy.decide(deniedId, 'deny').status, 'denied');
  assert.equal(policy.authorize(scope).allowed, false);
  assert.equal(policy.decide(deniedId, 'approve', 'session', 1000).status, 'unknown');
});

test('rejects broad, malformed, expired, and invalid approval requests', () => {
  let now = 1000;
  const policy = new ScopedGrants('session-a', () => now);
  assert.equal(policy.request({ ...scope, resourceId: '*' }).status, 'invalid');
  assert.equal(policy.request({ ...scope, operation: 'document.*' }).status, 'invalid');
  assert.equal(policy.request({ ...scope, unexpected: true }).status, 'invalid');
  const id = request(policy);
  assert.equal(policy.decide(id, 'approve', 'session', Infinity).status, 'invalid');
  assert.equal(policy.decide(id, 'approve', 'session', 8 * 60 * 60 * 1000 + 1).status, 'invalid');
  now += 10 * 60 * 1000;
  assert.equal(policy.decide(id, 'approve', 'once', 1000).status, 'expired');
  assert.equal(policy.authorize(scope).allowed, false);
});
