import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GuidanceRuntime } from '../packages/interaction/guidance-runtime.js';

const first = { requestId: '48767313-e9a4-4b04-ab8d-cd6c16fc1341', pattern: 'guided.find_replace', query: 'old', replacement: 'new' };
const second = { ...first, requestId: '39da6669-052b-41f4-bdca-8e74558e64ea', query: 'other' };
const caps = ['ui.guided_find_replace', 'ide.find_in_files'];

test('a host-rendered guide emits one native-search effect only after the local user chooses', () => {
  const runtime = new GuidanceRuntime(caps);
  assert.equal(runtime.request(first).status, 'accepted');
  assert.equal(runtime.act(first.requestId, 'next').status, 'conflict', 'A host must first acknowledge presentation');
  assert.equal(runtime.presented(first.requestId).status, 'updated');
  assert.equal(runtime.act(first.requestId, 'open_search').status, 'conflict', 'The user must advance to the action');
  assert.equal(runtime.act(first.requestId, 'next').status, 'updated');
  const action = runtime.act(first.requestId, 'open_search');
  assert.equal(action.status, 'updated');
  if (action.status === 'updated') assert.deepEqual(action.effect, { type: 'open_search', requestId: first.requestId, query: 'old', replacement: 'new' });
  assert.equal(runtime.act(first.requestId, 'open_search').status, 'conflict', 'Cannot dispatch twice while awaiting host');
  assert.equal(runtime.hostResult(second.requestId, 'shown').status, 'conflict', 'Responses are correlated');
  assert.equal(runtime.hostResult(first.requestId, 'shown').status, 'updated');
  const result = runtime.act(first.requestId, 'finish');
  assert.equal(result.status, 'updated');
  if (result.status === 'updated') assert.deepEqual(result.outcome, { requestId: first.requestId, status: 'completed', search: 'shown' });
  assert.equal(runtime.snapshot().active, undefined);
});

test('bounded FIFO preserves the active request and cancellation never claims a search happened', () => {
  const runtime = new GuidanceRuntime(caps, 1);
  assert.equal(runtime.request(first).status, 'accepted');
  assert.equal(runtime.request(second).status, 'queued');
  assert.equal(runtime.request(first).status, 'conflict');
  assert.equal(runtime.request({ ...first, requestId: 'b383bb1c-a7e6-4d9a-a185-d688ea4f8119' }).status, 'busy');
  assert.equal(runtime.snapshot().active?.request.requestId, first.requestId);
  runtime.presented(first.requestId);
  const cancelled = runtime.act(first.requestId, 'cancel');
  assert.equal(cancelled.status, 'updated');
  if (cancelled.status === 'updated') {
    assert.deepEqual(cancelled.outcome, { requestId: first.requestId, status: 'cancelled', search: 'not_shown' });
    assert.equal(cancelled.session?.request.requestId, second.requestId);
    assert.equal(cancelled.session?.phase, 'awaiting_presentation');
  }
  assert.equal(runtime.request(first).status, 'conflict', 'Completed IDs cannot be replayed while retained');
});

test('unavailable hosts, malformed requests, host failures and stale signals are explicit', () => {
  assert.equal(new GuidanceRuntime([]).request(first).status, 'unsupported');
  const runtime = new GuidanceRuntime(caps);
  assert.equal(runtime.request({ ...first, selector: '#editor' }).status, 'invalid');
  assert.equal(runtime.request({ ...first, query: '' }).status, 'invalid');
  assert.equal(runtime.request(first).status, 'accepted');
  runtime.presented(first.requestId);
  runtime.act(first.requestId, 'next');
  runtime.act(first.requestId, 'open_search');
  assert.equal(runtime.hostResult(first.requestId, 'error').status, 'conflict');
  assert.equal(runtime.snapshot().active?.step, 'open_search', 'Failure permits a user-directed retry');
  assert.equal(runtime.act(first.requestId, 'finish').status, 'conflict');
  runtime.act(first.requestId, 'open_search');
  assert.equal(runtime.hostResult(first.requestId, 'unsupported').status, 'unsupported');
  assert.equal(runtime.act(first.requestId, 'cancel').status, 'updated');
  assert.equal(runtime.hostResult(first.requestId, 'shown').status, 'conflict');
});

test('host abort handles launch failure, queued cancellation, and an in-flight action honestly', () => {
  const runtime = new GuidanceRuntime(caps);
  runtime.request(first);
  runtime.request(second);
  const queued = runtime.abort(second.requestId);
  assert.equal(queued.status, 'updated');
  if (queued.status === 'updated') assert.deepEqual(queued.outcome, { requestId: second.requestId, status: 'cancelled', search: 'not_shown' });
  assert.equal(runtime.abort(second.requestId).status, 'conflict');
  const beforeDisplay = runtime.abort(first.requestId);
  assert.equal(beforeDisplay.status, 'updated');
  if (beforeDisplay.status === 'updated') assert.equal(beforeDisplay.outcome?.search, 'not_shown');

  const inFlight = new GuidanceRuntime(caps);
  inFlight.request(first);
  inFlight.presented(first.requestId);
  inFlight.act(first.requestId, 'next');
  inFlight.act(first.requestId, 'open_search');
  inFlight.request(second);
  const lostHost = inFlight.abort(first.requestId);
  assert.equal(lostHost.status, 'updated');
  if (lostHost.status === 'updated') {
    assert.equal(lostHost.outcome?.search, 'unknown', 'A dispatched but unconfirmed action cannot be called shown or not shown');
    assert.equal(lostHost.session?.request.requestId, second.requestId);
  }
  assert.equal(inFlight.hostResult(first.requestId, 'shown').status, 'conflict');
});
