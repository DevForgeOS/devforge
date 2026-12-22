import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getInteraction } from '../packages/interaction/catalog.js';
import { createTooltipControl } from '../packages/interaction/renderer.js';

class FakeElement {
  className = ''; id = ''; type = ''; textContent: string | null = null; hidden = false;
  readonly children: FakeElement[] = [];
  readonly attributes = new Map<string, string>();
  private readonly listeners = new Map<string, Array<(event: { key?: string; stopPropagation(): void }) => void>>();
  setAttribute(key: string, value: string): void { this.attributes.set(key, value); }
  append(...items: FakeElement[]): void { this.children.push(...items); }
  addEventListener(type: string, handler: (event: { key?: string; stopPropagation(): void }) => void): void {
    this.listeners.set(type, [...this.listeners.get(type) ?? [], handler]);
  }
  dispatch(type: string, key?: string): boolean {
    let stopped = false;
    for (const handler of this.listeners.get(type) ?? []) handler({ key, stopPropagation: () => { stopped = true; } });
    return stopped;
  }
}

test('focus followed by first click keeps tooltip visible; second click and Escape close it', () => {
  const doc = { activeElement: null as FakeElement | null, createElement: () => new FakeElement() };
  const control = createTooltipControl(getInteraction('tooltip.preview'), doc as unknown as Document);
  const root = control.element as unknown as FakeElement, button = control.button as unknown as FakeElement, tip = root.children[1];
  assert.equal(tip.hidden, true); assert.equal(tip.attributes.get('role'), 'tooltip');
  doc.activeElement = button; button.dispatch('focus'); assert.equal(tip.hidden, false);
  button.dispatch('click'); assert.equal(tip.hidden, false, 'first click after focus must not close the tooltip');
  button.dispatch('click'); assert.equal(tip.hidden, true);
  button.dispatch('click'); assert.equal(tip.hidden, false);
  assert.equal(button.dispatch('keydown', 'Escape'), true); assert.equal(tip.hidden, true);
  button.dispatch('blur'); assert.equal(tip.hidden, true);
});
