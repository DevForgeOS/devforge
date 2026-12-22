import { z } from 'zod';

/** A host-owned, declarative workflow ID; model-supplied code and selectors are never accepted. */
export const guidanceRequestSchema = z.object({
  requestId: z.string().uuid(),
  pattern: z.literal('guided.find_replace'),
  query: z.string().min(1).max(1000),
  replacement: z.string().max(1000).optional()
}).strict();
export type GuidanceRequest = z.infer<typeof guidanceRequestSchema>;
export type GuidanceStep = 'explain' | 'open_search' | 'review';
export type GuidancePhase = 'awaiting_presentation' | 'presented' | 'awaiting_host';
export type GuidanceSession = { request: GuidanceRequest; step: GuidanceStep; phase: GuidancePhase };
export type GuidanceAction = 'next' | 'back' | 'open_search' | 'finish' | 'cancel';
export type HostResult = 'shown' | 'unsupported' | 'error';
export type GuidanceEffect = { type: 'open_search'; requestId: string; query: string; replacement?: string };
export type GuidanceOutcome = { requestId: string; status: 'completed' | 'cancelled'; search: 'shown' | 'not_shown' | 'unknown' };
export type GuidanceResult =
  | { status: 'accepted' | 'queued' | 'updated'; session?: GuidanceSession; effect?: GuidanceEffect; outcome?: GuidanceOutcome }
  | { status: 'unsupported' | 'invalid' | 'busy' | 'conflict'; reason: string };

/**
 * Small host-independent coordinator. The host owns the presentation, invokes
 * user actions, enforces authorization and executes any returned effect. A
 * completed walkthrough means the user finished the guide, not that files were
 * changed or a search returned matches. Hosts must report actual execution.
 */
export class GuidanceRuntime {
  private active?: GuidanceSession;
  private queue: GuidanceRequest[] = [];
  private seen = new Set<string>();
  private searchShown = false;
  private readonly capabilities: ReadonlySet<string>;
  constructor(capabilities: Iterable<string>, private readonly maxQueued = 16) {
    if (!Number.isInteger(maxQueued) || maxQueued < 0 || maxQueued > 64) throw new Error('Invalid queue limit.');
    this.capabilities = new Set(capabilities);
  }

  snapshot(): { active?: GuidanceSession; queued: number } {
    return { active: this.active ? { ...this.active, request: { ...this.active.request } } : undefined, queued: this.queue.length };
  }

  request(input: unknown): GuidanceResult {
    const parsed = guidanceRequestSchema.safeParse(input);
    if (!parsed.success) return { status: 'invalid', reason: 'Invalid guidance request.' };
    const request = parsed.data;
    if (!this.capabilities.has('ui.guided_find_replace') || !this.capabilities.has('ide.find_in_files')) {
      return { status: 'unsupported', reason: 'The host does not support guided workspace search.' };
    }
    if (this.seen.has(request.requestId)) return { status: 'conflict', reason: 'The request ID was already used.' };
    if (this.active && this.queue.length >= this.maxQueued) return { status: 'busy', reason: 'The guidance queue is full.' };
    // Bound replay history as well as the work queue; old IDs may eventually be reused.
    if (this.seen.size >= 256) {
      const protectedIds = new Set([this.active?.request.requestId, ...this.queue.map(item => item.requestId)]);
      for (const id of this.seen) if (!protectedIds.has(id)) { this.seen.delete(id); break; }
    }
    this.seen.add(request.requestId);
    if (this.active) { this.queue.push(request); return { status: 'queued' }; }
    this.active = { request, step: 'explain', phase: 'awaiting_presentation' };
    this.searchShown = false;
    return { status: 'accepted', session: this.snapshot().active };
  }

  /** A host may acknowledge presentation only after rendering the active UI. */
  presented(requestId: string): GuidanceResult {
    if (!this.active || this.active.request.requestId !== requestId || this.active.phase !== 'awaiting_presentation') return { status: 'conflict', reason: 'No matching pending presentation.' };
    this.active.phase = 'presented';
    return { status: 'updated', session: this.snapshot().active };
  }

  /** Call only in response to a local user interaction, not an agent assertion. */
  act(requestId: string, action: GuidanceAction): GuidanceResult {
    const active = this.active;
    if (!active || active.request.requestId !== requestId || active.phase !== 'presented') return { status: 'conflict', reason: 'No matching interactive guidance.' };
    if (action === 'cancel') return this.finish('cancelled');
    if (action === 'next' && active.step === 'explain') active.step = 'open_search';
    else if (action === 'back' && active.step === 'open_search') active.step = 'explain';
    else if (action === 'back' && active.step === 'review') active.step = 'open_search';
    else if (action === 'finish' && active.step === 'review') return this.finish('completed');
    else if (action === 'open_search' && active.step === 'open_search') {
      active.phase = 'awaiting_host';
      return { status: 'updated', session: this.snapshot().active, effect: { type: 'open_search', requestId, query: active.request.query, replacement: active.request.replacement } };
    } else return { status: 'conflict', reason: 'Action is unavailable at this step.' };
    return { status: 'updated', session: this.snapshot().active };
  }

  hostResult(requestId: string, status: HostResult): GuidanceResult {
    const active = this.active;
    if (!active || active.request.requestId !== requestId || active.phase !== 'awaiting_host') return { status: 'conflict', reason: 'No matching host action is pending.' };
    if (!['shown', 'unsupported', 'error'].includes(status)) return { status: 'invalid', reason: 'Invalid host result.' };
    active.phase = 'presented';
    if (status === 'shown') { this.searchShown = true; active.step = 'review'; return { status: 'updated', session: this.snapshot().active }; }
    return { status: status === 'unsupported' ? 'unsupported' : 'conflict', reason: status === 'unsupported' ? 'The host could not open workspace search.' : 'The host reported that search failed.' };
  }

  /** Host teardown or launch failure can cancel active or queued requests. */
  abort(requestId: string): GuidanceResult {
    if (this.active?.request.requestId === requestId) return this.finish('cancelled');
    const index = this.queue.findIndex(item => item.requestId === requestId);
    if (index < 0) return { status: 'conflict', reason: 'No matching guidance is pending.' };
    this.queue.splice(index, 1);
    return { status: 'updated', outcome: { requestId, status: 'cancelled', search: 'not_shown' }, session: this.snapshot().active };
  }

  private finish(status: GuidanceOutcome['status']): GuidanceResult {
    const outcome: GuidanceOutcome = { requestId: this.active!.request.requestId, status, search: this.active!.phase === 'awaiting_host' ? 'unknown' : this.searchShown ? 'shown' : 'not_shown' };
    const next = this.queue.shift();
    this.active = next ? { request: next, step: 'explain', phase: 'awaiting_presentation' } : undefined;
    this.searchShown = false;
    return { status: 'updated', outcome, session: this.snapshot().active };
  }
}
