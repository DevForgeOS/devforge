import { randomUUID } from 'node:crypto';

export type ReplaceTerms = { query: string; replacement: string; scope: string };
export type ReplacePreview = { id: string; query: string; replacement: string; scope: string; incomplete: boolean; skipped: number; excluded: number; matches: number; files: { path: string; count: number }[] };
export interface ReplaceHost {
  workspace(): string | undefined;
  workspaceLabel?(): string;
  preview(terms: ReplaceTerms): Promise<ReplacePreview>;
  file(id: string, index: number): unknown;
  apply(id: string): Promise<{ status: string; [key: string]: unknown }>;
  cancel(id: string): boolean;
}
type Active = { requestId: string; workspace: string; project: string; terms: ReplaceTerms; termsChanged: boolean; phase: 'requested' | 'scanning' | 'reviewing' | 'applying' | 'conflict'; preview?: ReplacePreview };

/** Host-neutral review state. Only a trusted local surface calls the decision methods. */
export class ReplaceReview {
  private active?: Active;
  private timeout?: ReturnType<typeof setTimeout>;
  private outcomes = new Map<string, Record<string, unknown>>();
  constructor(private readonly host: ReplaceHost) {}
  request(terms: ReplaceTerms) {
    if (this.active) return { status: 'busy' };
    const workspace = this.host.workspace();
    if (!workspace) return { status: 'unsupported', reason: 'Open one trusted local project folder.' };
    const requestId = randomUUID();
    this.active = { requestId, workspace, project: this.host.workspaceLabel?.() ?? 'Open project', terms, termsChanged: false, phase: 'requested' };
    this.timeout = setTimeout(() => { if (this.active?.requestId === requestId && this.active.phase !== 'applying') this.finish({ status: 'expired' }); }, 600000);
    return { status: 'requested', requestId };
  }
  snapshot() { this.checkWorkspace(); return this.active ? { ...this.active, workspace: undefined } : undefined; }
  status(requestId: string): Record<string, unknown> {
    this.checkWorkspace();
    const active = this.active;
    if (active?.requestId === requestId) return { requestId, status: active.phase, termsChanged: active.termsChanged, ...(active.preview ? { files: active.preview.files.length, matches: active.preview.matches, affected: active.preview.files.slice(0, 100), truncated: active.preview.files.length > 100, incomplete: active.preview.incomplete, skipped: active.preview.skipped, excluded: active.preview.excluded } : {}) };
    return this.outcomes.get(requestId) ?? { requestId, status: 'not_found' };
  }
  private checkWorkspace() { if (this.active && this.active.phase !== 'applying' && this.host.workspace() !== this.active.workspace) this.finish({ status: 'conflict', message: 'The active project changed.' }); }
  private current(id: string): Active {
    if (!this.active || this.active.requestId !== id) throw new Error('This review is no longer active.');
    if (this.host.workspace() !== this.active.workspace) { this.finish({ status: 'conflict', message: 'The active project changed.' }); throw new Error('The active project changed.'); }
    return this.active;
  }
  private finish(result: Record<string, unknown>) {
    const active = this.active; if (!active) return;
    if (this.timeout) clearTimeout(this.timeout); this.timeout = undefined;
    if (active.preview) this.host.cancel(active.preview.id);
    this.outcomes.set(active.requestId, { requestId: active.requestId, termsChanged: active.termsChanged, ...result });
    if (this.outcomes.size > 100) this.outcomes.delete(this.outcomes.keys().next().value!);
    this.active = undefined;
  }
  async preview(id: string, terms: ReplaceTerms) {
    const active = this.current(id);
    if (active.phase === 'scanning' || active.phase === 'applying') throw new Error('An operation is already running.');
    if (active.preview) this.host.cancel(active.preview.id);
    active.preview = undefined; active.termsChanged ||= active.terms.query !== terms.query || active.terms.replacement !== terms.replacement || active.terms.scope !== terms.scope; active.terms = terms; active.phase = 'scanning';
    try {
      const preview = await this.host.preview(terms);
      if (this.active !== active || this.host.workspace() !== active.workspace) { this.host.cancel(preview.id); if (this.active === active) this.finish({ status: 'conflict' }); throw new Error('The project or review changed.'); }
      active.preview = preview; active.phase = 'reviewing'; return this.snapshot();
    } catch (error) { if (this.active === active) active.phase = 'requested'; throw error; }
  }
  file(id: string, index: number) {
    const active = this.current(id);
    if (active.phase !== 'reviewing' || !active.preview) throw new Error('Preview the changes first.');
    return this.host.file(active.preview.id, index);
  }
  async apply(id: string) {
    const active = this.current(id);
    if (active.phase !== 'reviewing' || !active.preview || active.preview.incomplete || active.preview.skipped || !active.preview.files.length) throw new Error('A complete preview is required.');
    active.phase = 'applying';
    try {
      const result = await this.host.apply(active.preview.id);
      const outcome = { ...result, affected: active.preview.files.slice(0, 100), truncated: active.preview.files.length > 100 };
      this.finish(outcome); return outcome;
    }
    catch (error) { if (this.active === active) { active.preview = undefined; active.phase = 'conflict'; } throw error; }
  }
  cancel(id: string) {
    const active = this.current(id);
    if (active.phase === 'applying') throw new Error('Changes are being applied.');
    this.finish({ status: 'cancelled' }); return { status: 'cancelled' };
  }
  close() { if (this.active && this.active.phase !== 'applying') this.finish({ status: 'cancelled' }); }
  fail() { if (this.active && this.active.phase !== 'applying') this.finish({ status: 'error', message: 'The review window could not be opened.' }); }
}
