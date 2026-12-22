import { getInteraction, parseInteractionEvent, type CatalogEntry, type InteractionId } from '../../packages/interaction/catalog.js';
import { createLearningContent, createTooltipControl } from '../../packages/interaction/renderer.js';

const byId = <T extends HTMLElement>(id: string): T => {
  const result = document.getElementById(id); if (!result) throw new Error(`Missing ${id}`); return result as T;
};
const cards = byId('cards'), dialog = byId<HTMLDialogElement>('learning-dialog'), body = byId('dialog-body');
const previous = byId<HTMLButtonElement>('previous'), next = byId<HTMLButtonElement>('next'), progress = byId('progress');
let active: CatalogEntry | undefined, current = 0, returnFocus: HTMLElement | undefined, eventCounter = 0;
const nextRequestId = (): string => `00000000-0000-4000-8000-${String(++eventCounter).padStart(12, '0')}`;
function node<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, className?: string): HTMLElementTagNameMap[K] {
  const item = document.createElement(tag); if (text !== undefined) item.textContent = text; if (className) item.className = className; return item;
}
function show(id: InteractionId): void {
  const event = parseInteractionEvent({ type: 'interaction.show', requestId: nextRequestId(), interactionId: id });
  if (event.type !== 'interaction.show') return;
  active = getInteraction(event.interactionId); current = 0;
  returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
  renderDialog(); dialog.showModal();
}
function renderDialog(): void {
  if (!active) return;
  const heading = node('h2', active.title); heading.id = 'dialog-title';
  const shared = createLearningContent(active, document);
  const steps = [...shared.querySelectorAll('li')];
  steps.forEach((step, index) => { step.value = index + 1; step.hidden = index !== current; });
  body.replaceChildren(heading, shared);
  const total = Math.max(1, steps.length);
  progress.textContent = `${current + 1} / ${total}`;
  previous.disabled = current === 0; next.textContent = current === total - 1 ? 'Done' : 'Next →';
}
previous.addEventListener('click', () => { if (current > 0) { current--; renderDialog(); } });
next.addEventListener('click', () => {
  if (!active) return;
  const total = Math.max(1, active.steps?.length ?? 0);
  if (current + 1 < total) { current++; renderDialog(); } else dialog.close();
});
byId<HTMLButtonElement>('dialog-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => { active = undefined; returnFocus?.focus(); });

const examples: { id: InteractionId; label: string; icon: string; description: string; button: string }[] = [
  { id: 'tooltip.preview', label: 'Tooltip', icon: '?', description: 'Give helpful, contextual answers right where someone needs them.', button: 'Try the tooltip' },
  { id: 'did-you-know.undo', label: 'DidYouKnow', icon: '✦', description: 'Share a useful fact at the moment it can help someone move forward.', button: 'Show a fact' },
  { id: 'knowledge-drop.find-replace', label: 'KnowledgeDrop', icon: '◇', description: 'Turn a larger concept into a short, navigable learning moment.', button: 'Open the lesson' },
  { id: 'guided.review-change', label: 'Guided event', icon: '↗', description: 'Explain an agent-triggered review step while keeping the human in control.', button: 'Explore the event' },
  { id: 'knowledge-drop.review-document', label: 'Document review', icon: '≡', description: 'Help users navigate, edit and save a plan or decision record.', button: 'View the lesson' },
  { id: 'did-you-know.semantic-rename', label: 'Semantic rename', icon: '⌘', description: 'Introduce an IDE capability and explain that language support varies.', button: 'Show a fact' }
];
for (const example of examples) {
  const entry = getInteraction(example.id), card = node('article', undefined, 'card'), head = node('div', undefined, 'card-head');
  head.append(node('span', example.icon, 'card-icon'), node('span', entry.type.replaceAll('_', ' '), 'pill'));
  card.append(head, node('h3', example.label), node('p', example.description));
  const actions = node('div', undefined, 'card-actions');
  if (entry.surface === 'tooltip') {
    const label = node('span', example.button, 'text-button'), tooltip = createTooltipControl(entry, document);
    actions.append(label, tooltip.element);
  } else {
    const trigger = node('button', `${example.button}  →`, 'text-button'); trigger.type = 'button'; trigger.addEventListener('click', () => show(example.id)); actions.append(trigger);
  }
  card.append(actions); cards.append(card);
}
