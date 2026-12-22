import type { ReviewPreview, ReviewSignal } from '../contracts/review.js';

export type ReviewStatus = 'ready' | 'waiting' | 'submitting' | 'applied' | 'rejected' | 'conflict' | 'expired' | 'error';
export interface ReviewEntry { preview: ReviewPreview; status: ReviewStatus; message: string }
export type ReviewAction = (changeId: string, action: 'apply' | 'reject') => Promise<unknown>;

/** Owns local human decisions; MCP callers cannot send an approval flag. */
export class ReviewSession {
  readonly entries = new Map<string, ReviewEntry>();
  private readonly listeners = new Set<() => void>();
  private readonly approvals = new Set<string>();
  private readonly waiters = new Map<string, (approved: boolean) => void>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  action?: ReviewAction;
  selected?: string;
  subscribe(listener: () => void): () => void { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  private notify(): void {
    for (const listener of this.listeners) {
      try { listener(); } catch (error) { console.error('DevForge review listener failed', error); }
    }
  }
  select(id: string): void { if (this.entries.has(id)) { this.selected = id; this.notify(); } }
  publish(signal: ReviewSignal): void {
    if (signal.type === 'preview.ready') {
      const preview = structuredClone(signal.preview);
      this.entries.set(preview.changeId, { preview, status: 'ready', message: 'Ready for your review. Your files have not changed.' });
      this.selected = preview.changeId;
      this.timers.set(preview.changeId, setTimeout(() => this.publish({ type: 'preview.expired', changeId: preview.changeId }), Math.max(0, preview.expires - Date.now())));
      // Keep bounded local history, matching the core's bounded live plans.
      if (this.entries.size > 32) {
        const oldest = this.entries.keys().next().value!;
        this.finish(oldest); this.entries.delete(oldest);
      }
    } else {
      const entry = this.entries.get(signal.changeId);
      if (!entry) return;
      if (['applied', 'rejected', 'expired'].includes(entry.status) && (signal.type === 'apply.failed' || signal.type === 'apply.requested')) return;
      if (signal.type === 'apply.requested') { entry.status = 'waiting'; entry.message = 'The agent requested this change. Review it, then approve or reject.'; }
      else {
        if (signal.type === 'apply.completed') { entry.status = 'applied'; entry.message = 'Applied in the editor. Use Undo to reverse it. Saving follows your IDE settings.'; }
        else if (signal.type === 'preview.rejected') { entry.status = 'rejected'; entry.message = 'Rejected. This preview cannot change your files.'; }
        else if (signal.type === 'preview.expired') {
          if (entry.status === 'applied' || entry.status === 'rejected') return;
          entry.status = 'expired'; entry.message = 'This preview expired. Ask for a fresh preview.';
        } else {
          entry.status = signal.code === 'conflict' ? 'conflict' : signal.code === 'permission_denied' ? 'rejected' : signal.code === 'unknown_change' ? 'expired' : 'error';
          entry.message = signal.message;
        }
        this.finish(signal.changeId);
      }
    }
    this.notify();
  }
  private finish(id: string): void {
    clearTimeout(this.timers.get(id)); this.timers.delete(id); this.approvals.delete(id);
    const waiting = this.waiters.get(id); this.waiters.delete(id); waiting?.(false);
  }
  async waitForApproval(id: string): Promise<boolean> {
    const entry = this.entries.get(id);
    if (!entry || !['ready', 'waiting', 'submitting'].includes(entry.status) || entry.preview.expires <= Date.now()) return false;
    if (this.approvals.delete(id)) return true;
    if (this.waiters.has(id)) return false;
    return new Promise(resolve => this.waiters.set(id, resolve));
  }
  async decide(id: string, approved: boolean): Promise<void> {
    const entry = this.entries.get(id);
    if (!entry || !['ready', 'waiting'].includes(entry.status)) return;
    if (entry.preview.expires <= Date.now()) { this.publish({ type: 'preview.expired', changeId: id }); return; }
    entry.status = 'submitting'; entry.message = approved ? 'Checking the current file version…' : 'Rejecting this preview…';
    this.notify();
    const waiter = this.waiters.get(id);
    if (waiter) { this.waiters.delete(id); waiter(approved); return; }
    if (!this.action) { this.publish({ type: 'apply.failed', changeId: id, code: 'unavailable', message: 'The IDE is not connected. No changes were applied.' }); return; }
    if (approved) this.approvals.add(id);
    try {
      const result = await this.action(id, approved ? 'apply' : 'reject');
      // The capability service returns errors as data. If this UI attempt never
      // acquired the plan, surface its failure; do not disturb another apply
      // that already acquired it and is waiting for a local decision.
      if (result && typeof result === 'object' && 'status' in result && result.status === 'error' && entry.status === 'submitting') {
        const failure = result as { code?: unknown; message?: unknown };
        this.publish({ type: 'apply.failed', changeId: id,
          code: typeof failure.code === 'string' ? failure.code : 'unavailable',
          message: typeof failure.message === 'string' ? failure.message : 'The IDE action failed. Request a fresh preview.' });
      }
    }
    catch { this.publish({ type: 'apply.failed', changeId: id, code: 'unavailable', message: 'The IDE action failed. Request a fresh preview.' }); }
  }
  dispose(): void { for (const id of this.entries.keys()) this.finish(id); this.listeners.clear(); this.entries.clear(); }
}
