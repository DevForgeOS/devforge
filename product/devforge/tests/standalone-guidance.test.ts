import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { StandaloneGuidance } from '../apps/vscode-extension/src/standalone.js';

test('internal trace is unavailable when developer diagnostics are disabled', async () => {
  let url = '';
  const surface = new StandaloneGuidance(resolve('apps/standalone-ui'), async value => { url = value; }, async () => ({ status: 'shown' }), () => true, undefined, undefined, () => false);
  try {
    await surface.open(); const target = new URL(url);
    const headers = { Authorization: `Bearer ${new URLSearchParams(target.hash.slice(1)).get('token')}`, Origin: target.origin };
    assert.equal((await (await fetch(`${target.origin}/state`, { headers })).json() as { developerAllowed: boolean }).developerAllowed, false);
    assert.equal((await fetch(`${target.origin}/review-trace`, { headers })).status, 403);
  } finally { surface.dispose(); }
});

test('standalone window starts without a query and its own input requests a guide', async () => {
  let url = ''; let searches = 0;
  const surface = new StandaloneGuidance(resolve('apps/standalone-ui'), async value => { url = value; }, async () => { searches++; return { status: 'shown' }; });
  try {
    assert.equal((await surface.open()).status, 'requested');
    assert.equal((await surface.open()).status, 'already_open');
    const target = new URL(url); const token = new URLSearchParams(target.hash.slice(1)).get('token');
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Origin: target.origin };
    assert.equal((await fetch(`${target.origin}/review-trace`)).status, 403);
    assert.equal((await fetch(`${target.origin}/start`, { method: 'POST', body: '{}' })).status, 403);
    assert.equal((await fetch(`${target.origin}/start`, { method: 'POST', headers, body: JSON.stringify({ query: ' ', command: 'arbitrary' }) })).status, 400);
    const response = await fetch(`${target.origin}/start`, { method: 'POST', headers, body: JSON.stringify({ query: 'alpha', replacement: 'beta' }) });
    assert.equal(response.status, 200);
    const result = await response.json() as { status: string; active: { request: { query: string } } };
    assert.equal(result.status, 'accepted');
    assert.equal(result.active.request.query, 'alpha');
    assert.equal(searches, 0, 'Entering a query does not silently open search');
  } finally { surface.dispose(); }
});

test('standalone document picker honors authentication and propagates cancellation', async () => {
  let url = ''; let picks = 0;
  const surface = new StandaloneGuidance(resolve('apps/standalone-ui'), async value => { url = value; }, async () => ({ status: 'shown' }), () => true, async () => { picks++; return { status: 'cancelled' }; });
  try {
    await surface.open();
    const target = new URL(url); const token = new URLSearchParams(target.hash.slice(1)).get('token');
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Origin: target.origin };
    assert.equal((await fetch(`${target.origin}/document/pick`, { method: 'POST', body: '{}' })).status, 403);
    assert.equal(picks, 0);
    const response = await fetch(`${target.origin}/document/pick`, { method: 'POST', headers, body: '{}' });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'cancelled' });
    assert.equal(picks, 1);
  } finally { surface.dispose(); }
});

test('an active document review cannot be replaced by another experience and can be cancelled', async () => {
  let url = '';
  const surface = new StandaloneGuidance(resolve('apps/standalone-ui'), async value => { url = value; }, async () => ({ status: 'shown' }));
  const requestId = '33cf7655-4172-4523-88b8-dca8f6a8dfe1';
  try {
    const review = surface.reviewDocument({ kind: 'document.review', schemaVersion: 1, requestId, uri: 'file:///plan.md', title: 'Plan', purpose: 'Review', content: '# Plan', version: 1 }, async () => ({ status: 'saved' }));
    for (let i = 0; !url && i < 100; i++) await new Promise(resolve => setTimeout(resolve, 5));
    assert.ok(url);
    assert.equal((await surface.request('search')).status, 'busy');
    const target = new URL(url); const token = new URLSearchParams(target.hash.slice(1)).get('token');
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Origin: target.origin };
    const acknowledged = await fetch(`${target.origin}/document/presented`, { method: 'POST', headers, body: JSON.stringify({ requestId }) });
    assert.equal(acknowledged.status, 200);
    assert.equal((await fetch(`${target.origin}/document/presented`, { method: 'POST', headers, body: JSON.stringify({ requestId }) })).status, 200);
    const denied = await fetch(`${target.origin}/start`, { method: 'POST', headers, body: JSON.stringify({ query: 'other' }) });
    assert.equal(denied.status, 409);
    const cancel = await fetch(`${target.origin}/document/cancel`, { method: 'POST', headers, body: JSON.stringify({ requestId }) });
    assert.equal(cancel.status, 200);
    assert.equal((await review).status, 'cancelled');
    const trace = await (await fetch(`${target.origin}/review-trace`, { headers })).json() as { events: { phase: string; requestId: string }[] };
    assert.deepEqual(trace.events.map(event => event.phase), ['requested', 'presented', 'cancelled']);
    assert.ok(trace.events.every(event => event.requestId === requestId));
    assert.ok(!JSON.stringify(trace).includes('file:///plan.md') && !JSON.stringify(trace).includes('# Plan'));
  } finally { surface.dispose(); }
});

test('standalone signal lifecycle invokes only the user-approved native search', async () => {
  let url = ''; const searches: string[] = [];
  const surface = new StandaloneGuidance(resolve('apps/standalone-ui'), async value => { url = value; }, async query => { searches.push(query); return { status: 'shown' }; });
  try {
    const request = await surface.request('alpha', 'beta') as { requestId: string; status: string };
    assert.equal(request.status, 'accepted');
    const target = new URL(url); const token = new URLSearchParams(target.hash.slice(1)).get('token');
    const origin = target.origin;
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Origin: origin };
    assert.equal((await fetch(`${origin}/state`)).status, 403);
    assert.equal((await fetch(`${origin}/state`, { headers: { ...headers, Origin: 'http://evil.example' } })).status, 403);
    assert.equal((await fetch(`${origin}/`)).status, 200, 'The separate surface is served locally');
    const state = await (await fetch(`${origin}/state`, { headers })).json() as { active: { request: { requestId: string } } };
    assert.equal(state.active.request.requestId, request.requestId);
    const send = async (body: object) => (await fetch(`${origin}/action`, { method: 'POST', headers, body: JSON.stringify(body) })).json();
    await send({ type: 'presented', requestId: request.requestId });
    await send({ type: 'act', requestId: request.requestId, action: 'next' });
    assert.deepEqual(searches, [], 'Showing and advancing guidance does not run search');
    await send({ type: 'act', requestId: request.requestId, action: 'open_search' });
    assert.deepEqual(searches, ['alpha']);
    await send({ type: 'act', requestId: request.requestId, action: 'finish' });
    assert.deepEqual(surface.status(request.requestId), { requestId: request.requestId, status: 'completed', search: 'shown' });
  } finally { surface.dispose(); }
});

test('closing the window cancels pending guidance and a later request launches a new window', async () => {
  let url = ''; let launches = 0;
  const surface = new StandaloneGuidance(resolve('apps/standalone-ui'), async value => { url = value; launches++; }, async () => ({ status: 'shown' }));
  try {
    const first = await surface.request('first') as { requestId: string; status: string };
    const second = await surface.request('second') as { requestId: string; status: string };
    assert.equal(second.status, 'queued'); assert.equal(launches, 1);
    const target = new URL(url); const token = new URLSearchParams(target.hash.slice(1)).get('token');
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Origin: target.origin };
    assert.equal((await fetch(`${target.origin}/close`, { method: 'POST', headers, body: '{}' })).status, 200);
    assert.equal((surface.status(first.requestId) as { status: string }).status, 'cancelled');
    assert.equal((surface.status(second.requestId) as { status: string }).status, 'cancelled');
    assert.equal((await surface.request('third') as { status: string }).status, 'accepted');
    assert.equal(launches, 2);
  } finally { surface.dispose(); }
});

test('window launch failure does not report a successful presentation', async () => {
  const surface = new StandaloneGuidance(resolve('apps/standalone-ui'), async () => { throw new Error('no browser'); }, async () => ({ status: 'shown' }));
  try {
    const result = await surface.request('search') as { requestId: string; status: string };
    assert.equal(result.status, 'error');
    assert.equal((surface.status(result.requestId) as { status: string }).status, 'error');
  } finally { surface.dispose(); }
});
