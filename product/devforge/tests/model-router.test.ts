import { test } from 'node:test';
import assert from 'node:assert/strict';
import { routeModel } from '../packages/capabilities/model-router.js';

const local = { id: 'local', provider: 'example', available: true, runsLocally: true, supportsTools: true, inputModalities: ['text'], contextWindowTokens: 8000, inputPriceUsdPerMillion: 0, priority: 5 };
const cloud = { id: 'vision', provider: 'example', available: true, runsLocally: false, supportsTools: true, inputModalities: ['text', 'image'], contextWindowTokens: 100_000, inputPriceUsdPerMillion: 3, priority: 1 };
const requirements = { inputModalities: ['text'], minContextTokens: 1000, localOnly: false, requireTools: true };

test('selects deterministically from explicit profile facts and constrained rankings', () => {
  const request = { profiles: [cloud, local], requirements, preference: 'lowest_input_price' };
  const selected = routeModel(request);
  assert.equal(selected.status, 'selected');
  if (selected.status === 'selected') { assert.equal(selected.model, 'local'); assert.equal(selected.eligible, 2); }
  const vision = routeModel({ ...request, requirements: { ...requirements, inputModalities: ['image'] } });
  assert.equal(vision.status === 'selected' && vision.model, 'vision');
  assert.equal(routeModel({ ...request, preference: 'priority' }).status, 'selected');
  assert.deepEqual(routeModel(request), routeModel({ ...request, profiles: [local, cloud] }));
});

test('fails closed for privacy, capability, context and unknown-price constraints', () => {
  const base = { profiles: [cloud, { ...local, inputPriceUsdPerMillion: undefined }], requirements, preference: 'lowest_input_price' };
  assert.equal(routeModel({ ...base, requirements: { ...requirements, localOnly: true } }).status, 'no_eligible');
  assert.equal(routeModel({ ...base, requirements: { ...requirements, localOnly: true, inputModalities: ['image'] } }).status, 'no_eligible');
  assert.equal(routeModel({ ...base, requirements: { ...requirements, minContextTokens: 200_000 } }).status, 'no_eligible');
  assert.equal(routeModel({ ...base, requirements: { ...requirements, allowedProviders: [] } }).status, 'no_eligible');
  assert.equal(routeModel({ ...base, profiles: [{ ...cloud, supportsTools: false }] }).status, 'no_eligible');
  assert.equal(routeModel({ ...base, requirements: { ...requirements, maxInputPriceUsdPerMillion: 1 } }).status, 'no_eligible');
  assert.equal(routeModel({ ...base, profiles: [cloud, cloud] }).status, 'invalid_request');
  assert.equal(routeModel({ ...base, runShell: 'unsafe' }).status, 'invalid_request');
});
