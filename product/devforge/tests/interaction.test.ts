import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getInteraction, interactionCatalog, interactionEventSchema, interactionIds, parseInteractionEvent } from '../packages/interaction/catalog.js';

const requestId = '0f82d953-7894-42a1-9e08-37aaeb794e8b';
test('catalog contains unique, typed first examples with clear capability prerequisites', () => {
  assert.deepEqual(new Set(interactionCatalog.map(entry => entry.type)), new Set(['tooltip', 'did_you_know', 'knowledge_drop', 'guided_event']));
  assert.equal(new Set(interactionCatalog.map(entry => entry.id)).size, interactionCatalog.length);
  assert.equal(interactionCatalog.length, interactionIds.length);
  for (const id of interactionIds) {
    const entry = getInteraction(id);
    assert.ok(entry.title && entry.summary && entry.requires.length);
    assert.equal(entry.surface, entry.type === 'tooltip' ? 'tooltip' : 'modal');
  }
});
test('bounded trigger contains catalog ID and correlation ID only', () => {
  assert.deepEqual(parseInteractionEvent({ type: 'interaction.show', requestId, interactionId: 'knowledge-drop.find-replace' }),
    { type: 'interaction.show', requestId, interactionId: 'knowledge-drop.find-replace' });
  for (const event of [
    { type: 'interaction.show', requestId: 'invalid', interactionId: 'tooltip.preview' },
    { type: 'interaction.show', requestId, interactionId: 'unknown' },
    { type: 'interaction.show', requestId, interactionId: 'tooltip.preview', html: '<script>bad()</script>' },
    { type: 'interaction.show', requestId, interactionId: 'tooltip.preview', selector: 'body' },
    { type: 'interaction.show', requestId, interactionId: 'tooltip.preview', command: 'shell.run' },
    { type: 'interaction.show', requestId, interactionId: 'tooltip.preview', url: 'https://example.org' },
    { type: 'interaction.response', requestId, response: 'approved' },
    { type: 'interaction.execute', requestId }
  ]) assert.equal(interactionEventSchema.safeParse(event).success, false);
});
test('response and dismiss events carry no authority to apply edits', () => {
  assert.equal(parseInteractionEvent({ type: 'interaction.dismiss', requestId }).type, 'interaction.dismiss');
  assert.deepEqual(parseInteractionEvent({ type: 'interaction.response', requestId, response: 'completed' }),
    { type: 'interaction.response', requestId, response: 'completed' });
});
