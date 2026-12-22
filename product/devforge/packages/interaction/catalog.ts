import { z } from 'zod';

/**
 * DevForge's first host-controlled interaction catalog. This is an internal
 * protocol and is not an implementation of the A2UI wire format.
 * Content is plain text; rendering hosts must not interpret it as HTML.
 */
export const interactionIds = [
  'tooltip.preview',
  'tooltip.change-status',
  'did-you-know.undo',
  'did-you-know.semantic-rename',
  'knowledge-drop.find-replace',
  'knowledge-drop.review-document',
  'guided.review-change',
  'guided.review-document'
] as const;
export type InteractionId = typeof interactionIds[number];

export const patternTypes = ['tooltip', 'did_you_know', 'knowledge_drop', 'guided_event'] as const;
export type PatternType = typeof patternTypes[number];
export const anchorIds = ['change.preview', 'change.status', 'editor', 'document.review'] as const;
export type AnchorId = typeof anchorIds[number];

export interface InteractionStep { title: string; body: string }
export interface CatalogEntry {
  readonly id: InteractionId;
  readonly type: PatternType;
  /** Desired presentation. A host reports unsupported when it has no such surface. */
  readonly surface: 'tooltip' | 'modal';
  /** Semantic host-owned anchor; never an agent-supplied CSS selector. */
  readonly anchor?: AnchorId;
  readonly title: string;
  readonly summary: string;
  readonly steps?: readonly InteractionStep[];
  /** Capability IDs are descriptive prerequisites, not executable commands. */
  readonly requires: readonly string[];
  /** Source attribution describes a learning claim, not a bundled library. */
  readonly source?: string;
}

export const interactionCatalog: readonly CatalogEntry[] = [
  {
    id: 'tooltip.preview', type: 'tooltip', surface: 'tooltip', anchor: 'change.preview',
    title: 'Preview', summary: 'A preview shows a proposed change before it is applied. Your file has not changed yet.', requires: ['review.change']
  },
  {
    id: 'tooltip.change-status', type: 'tooltip', surface: 'tooltip', anchor: 'change.status',
    title: 'Change status', summary: 'This tells you whether a proposal is waiting, applied, rejected, expired, or needs a fresh preview.', requires: ['review.change']
  },
  {
    id: 'did-you-know.undo', type: 'did_you_know', surface: 'modal', anchor: 'editor',
    title: 'Did you know? You can undo an edit',
    summary: 'Changes applied through the editor use its Undo history. Saving and Undo are separate actions; your editor settings still control saving.',
    requires: ['editor.undo']
  },
  {
    id: 'did-you-know.semantic-rename', type: 'did_you_know', surface: 'modal', anchor: 'editor',
    title: 'Did you know? Rename can understand code',
    summary: 'A language provider can find references to a symbol and propose a semantic rename. Availability and coverage depend on the installed provider.',
    requires: ['symbol.rename'], source: 'https://code.visualstudio.com/api/references/commands'
  },
  {
    id: 'knowledge-drop.find-replace', type: 'knowledge_drop', surface: 'modal', anchor: 'editor',
    title: 'KnowledgeDrop: Find and replace',
    summary: 'Find and replace changes matching text. Review the scope and proposed matches before applying a replacement.',
    steps: [
      { title: 'Find', body: 'Enter the exact text you want to find. Check whether the operation searches one file or the workspace.' },
      { title: 'Review', body: 'Look at the affected matches and make sure the replacement is appropriate for each one.' },
      { title: 'Apply', body: 'Approve the proposed change. If a file changes first, request a fresh preview.' }
    ],
    requires: ['text.replace.preview'], source: 'https://code.visualstudio.com/docs/editing/codebasics#_search-and-replace'
  },
  {
    id: 'knowledge-drop.review-document', type: 'knowledge_drop', surface: 'modal', anchor: 'document.review',
    title: 'KnowledgeDrop: Review a plan',
    summary: 'A plan or decision record is easier to use when you can navigate it, change it, and see what was saved.',
    steps: [
      { title: 'Navigate', body: 'Use section headings to jump through the document.' },
      { title: 'Edit', body: 'Make your changes in the review surface; closing or cancelling does not apply those changes.' },
      { title: 'Save', body: 'Save when ready. The agent receives a compact outcome and can read the document separately if its contents are needed.' }
    ],
    requires: ['document.review']
  },
  {
    id: 'guided.review-change', type: 'guided_event', surface: 'modal', anchor: 'change.preview',
    title: 'Review a proposed change',
    summary: 'See the affected file and before-and-after code, then choose whether to apply it.',
    steps: [
      { title: 'Read the proposal', body: 'Compare the before and after code in the foreground review.' },
      { title: 'Decide', body: 'Approve the change, reject it, or return to it later.' }
    ], requires: ['review.change']
  },
  {
    id: 'guided.review-document', type: 'guided_event', surface: 'modal', anchor: 'document.review',
    title: 'Review a document',
    summary: 'Bring an open document forward so you can read, edit, and save it.',
    steps: [
      { title: 'Review', body: 'Read the document and use its section list to navigate.' },
      { title: 'Respond', body: 'Edit and save your changes, or cancel to leave this review unapplied.' }
    ], requires: ['document.review']
  }
] as const;

const idSchema = z.enum(interactionIds);
const requestIdSchema = z.string().uuid();
/** Only a catalog reference crosses the trigger boundary. */
export const interactionEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('interaction.show'), requestId: requestIdSchema, interactionId: idSchema }).strict(),
  z.object({ type: z.literal('interaction.dismiss'), requestId: requestIdSchema }).strict(),
  z.object({ type: z.literal('interaction.response'), requestId: requestIdSchema,
    response: z.enum(['completed', 'dismissed', 'cancelled']) }).strict()
]);
export type InteractionEvent = z.infer<typeof interactionEventSchema>;

export function getInteraction(id: InteractionId): CatalogEntry {
  const entry = interactionCatalog.find(candidate => candidate.id === id);
  if (!entry) throw new Error(`Unknown interaction: ${id}`);
  return entry;
}

/** Resolve data only. Host controls authorization, lifecycle and rendering. */
export function parseInteractionEvent(value: unknown): InteractionEvent {
  return interactionEventSchema.parse(value);
}
