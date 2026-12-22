import type { CatalogEntry } from './catalog.js';

/** Framework-neutral host components; agent data is never interpreted as markup. */
export function createLearningContent(entry: CatalogEntry, doc: Document = document): HTMLElement {
  const root = doc.createElement('section');
  root.className = 'df-learning';
  const summary = doc.createElement('p'); summary.textContent = entry.summary; root.append(summary);
  if (entry.steps?.length) {
    const steps = doc.createElement('ol');
    for (const item of entry.steps) {
      const step = doc.createElement('li'), title = doc.createElement('strong'), body = doc.createElement('p');
      title.textContent = item.title; body.textContent = item.body; step.append(title, body); steps.append(step);
    }
    root.append(steps);
  }
  if (entry.source) {
    // Plain text avoids opening an external URL or loading a remote resource.
    const attribution = doc.createElement('p'); attribution.className = 'df-learning-source';
    attribution.textContent = `Source: ${entry.source}`; root.append(attribution);
  }
  return root;
}

export interface TooltipControl { element: HTMLElement; button: HTMLButtonElement; show(): void; hide(): void }
let nextTooltip = 0;
/** Tooltip is anchored to a host-created focusable help control, never a selector. */
export function createTooltipControl(entry: CatalogEntry, doc: Document = document): TooltipControl {
  const root = doc.createElement('span'); root.className = 'df-tooltip-control';
  const button = doc.createElement('button'); button.type = 'button'; button.className = 'df-tooltip-button';
  button.textContent = '?'; button.setAttribute('aria-label', `Help: ${entry.title}`);
  const tip = doc.createElement('span'); tip.className = 'df-tooltip'; tip.id = `df-tooltip-${++nextTooltip}`;
  tip.setAttribute('role', 'tooltip'); tip.textContent = entry.summary; tip.hidden = true; button.setAttribute('aria-describedby', tip.id);
  let pinned = false;
  const show = () => { tip.hidden = false; };
  const hide = () => { tip.hidden = true; };
  // Focus opens the tip before a pointer click is dispatched. Track explicit
  // activation separately so that first click pins it instead of hiding it.
  button.addEventListener('click', () => { pinned = !pinned; if (pinned) show(); else hide(); });
  button.addEventListener('focus', show); button.addEventListener('blur', () => { pinned = false; hide(); });
  root.addEventListener('mouseenter', show); root.addEventListener('mouseleave', () => { if (doc.activeElement !== button && !pinned) hide(); });
  button.addEventListener('keydown', event => { if (event.key === 'Escape') { event.stopPropagation(); pinned = false; hide(); } });
  root.append(button, tip); return { element: root, button, show, hide };
}
