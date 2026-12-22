import * as http from 'node:http';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import * as path from 'node:path';
import { GuidanceRuntime, type GuidanceAction, type GuidanceOutcome } from '../../../packages/interaction/guidance-runtime.js';
import { ReviewTrace } from './review-trace.js';
import { ReplaceReview, type ReplaceHost, type ReplaceTerms } from '../../../packages/interaction/replace-review.js';
import { z } from 'zod';

const termsSchema = z.object({ query: z.string().min(1).max(1000), replacement: z.string().max(1000), scope: z.string().max(1000) }).strict();

export type StandaloneDocument = { kind: 'document.review' | 'instruction.proposal' | 'plan.proposal' | 'adr.proposal'; schemaVersion: 1; requestId: string; uri: string; title: string; purpose: string; content: string; version: number; proposalType?: 'rule' | 'memory' | 'plan' | 'adr'; scope?: { kind: 'workspace'; name: string } };
export type StandaloneDocumentOutcome = { status: string; changed?: boolean; uri?: string; version?: number; message?: string; content?: string };
type DocumentReview = { document: StandaloneDocument; save: (content: string, version: number, suppressFuture?: boolean) => Promise<StandaloneDocumentOutcome>; resolve: (outcome: StandaloneDocumentOutcome) => void; timeout: ReturnType<typeof setTimeout>; saving: boolean; startedAt: number; presented: boolean };

/** A separately rendered local surface. The host owns this transport and its native actions. */
export class StandaloneGuidance {
  private readonly runtime = new GuidanceRuntime(['ui.guided_find_replace', 'ide.find_in_files']);
  private readonly secret = randomBytes(32).toString('hex');
  private readonly outcomes = new Map<string, Record<string, unknown>>();
  private readonly reviewTrace = new ReviewTrace();
  private server?: http.Server;
  private port?: number;
  private starting?: Promise<void>;
  private windowRequested = false;
  private notice?: string;
  private documentReview?: DocumentReview;
  private readonly replaceReview?: ReplaceReview;
  private replaceStarted?: { id: string; at: number };
  constructor(private readonly assets: string, private readonly launch: (url: string) => Promise<void>, private readonly openSearch: (query: string, replacement?: string) => Promise<{status: 'shown'}>, private readonly canStart: () => boolean = () => true, private readonly pickDocument?: () => Promise<{status: string}>, replaceHost?: ReplaceHost, private readonly canTrace: () => boolean = () => true) { if (replaceHost) this.replaceReview = new ReplaceReview(replaceHost); }

  async requestReplace(terms: ReplaceTerms): Promise<Record<string, unknown>> {
    if (!termsSchema.safeParse(terms).success) return { status: 'invalid' };
    if (!this.canStart() || !this.replaceReview) return { status: 'unsupported' };
    if (this.documentReview || this.runtime.snapshot().active) return { status: 'busy' };
    const result = this.replaceReview.request(terms);
    if (result.status !== 'requested') return result;
    this.replaceStarted = { id: result.requestId!, at: Date.now() };
    this.traceReplace(result.requestId!, 'requested');
    const opened = await this.open();
    if (opened.status === 'error') { this.replaceReview.fail(); return { status: 'error', requestId: result.requestId }; }
    return result;
  }
  replaceStatus(id: string): Record<string, unknown> { return this.replaceReview?.status(id) ?? { status: 'unsupported' }; }
  private traceReplace(id: string, phase: string): void {
    if (this.canTrace() && this.replaceStarted?.id === id) this.reviewTrace.add(id, 'workspace.replace', phase, this.replaceStarted.at);
  }

  private remember(id: string, value: Record<string, unknown>): void {
    this.outcomes.set(id, value);
    if (this.outcomes.size > 256) this.outcomes.delete(this.outcomes.keys().next().value!);
  }
  private record(outcome?: GuidanceOutcome): void { if (outcome) this.remember(outcome.requestId, outcome); }
  status(requestId: string): Record<string, unknown> {
    const session = this.runtime.snapshot().active;
    if (session?.request.requestId === requestId) return { requestId, status: 'active', step: session.step, phase: session.phase };
    return this.outcomes.get(requestId) ?? { requestId, status: 'unknown' };
  }
  hasReviewRequest(requestId: string): boolean { return this.reviewTrace.has(requestId); }
  /** Open the separate surface without requiring an IDE-hosted prompt. */
  async open(): Promise<Record<string, unknown>> {
    await this.start();
    if (this.windowRequested) return { status: 'already_open' };
    this.windowRequested = true;
    try { await this.launch(`http://127.0.0.1:${this.port}/#token=${this.secret}`); return { status: 'requested' }; }
    catch { this.windowRequested = false; return { status: 'error', reason: 'The DevForge window could not be opened.' }; }
  }
  async request(query: string, replacement?: string): Promise<Record<string, unknown>> {
    if (this.documentReview || this.replaceReview?.snapshot()) return { status: 'busy', reason: 'Finish the current review first.' };
    await this.start();
    if (this.documentReview || this.replaceReview?.snapshot()) return { status: 'busy', reason: 'Finish the current review first.' };
    const requestId = randomUUID();
    const value = this.runtime.request({ requestId, pattern: 'guided.find_replace', query, replacement });
    if (value.status !== 'accepted' && value.status !== 'queued') return value;
    this.remember(requestId, { requestId, status: value.status });
    if (!this.windowRequested) {
      this.windowRequested = true;
      try { await this.launch(`http://127.0.0.1:${this.port}/#token=${this.secret}`); }
      catch {
        this.windowRequested = false;
        while (this.runtime.snapshot().active) { const aborted = this.runtime.abort(this.runtime.snapshot().active!.request.requestId); this.record('outcome' in aborted ? aborted.outcome : undefined); }
        this.remember(requestId, { requestId, status: 'error', reason: 'The standalone window could not be opened.' });
        return { requestId, status: 'error', reason: 'The standalone window could not be opened.' };
      }
    }
    return { requestId, status: value.status };
  }
  async reviewDocument(document: StandaloneDocument, save: DocumentReview['save']): Promise<StandaloneDocumentOutcome> {
    if (this.documentReview || this.runtime.snapshot().active || this.replaceReview?.snapshot()) return { status: 'busy', message: 'Finish the current review or guide first.' };
    const outcome = new Promise<StandaloneDocumentOutcome>(resolve => {
      const timeout = setTimeout(() => {
        const pending = this.documentReview;
        if (pending?.document.requestId === document.requestId && !pending.saving) this.finishDocument({ status: 'cancelled', message: 'Review timed out.' });
      }, 600000);
      const startedAt = Date.now();
      this.documentReview = { document: { ...document }, save, resolve, timeout, saving: false, startedAt, presented: false };
      this.reviewTrace.add(document.requestId, document.kind, 'requested', startedAt);
    });
    const opened = await this.open();
    if (opened.status === 'error') this.finishDocument({ status: 'error', message: 'The DevForge window could not be opened.' });
    return outcome;
  }
  private finishDocument(outcome: StandaloneDocumentOutcome): void {
    const pending = this.documentReview; if (!pending) return;
    this.reviewTrace.add(pending.document.requestId, pending.document.kind, outcome.status, pending.startedAt);
    this.documentReview = undefined; clearTimeout(pending.timeout); pending.resolve(outcome);
  }
  private async start(): Promise<void> {
    if (this.server) return;
    if (this.starting) return this.starting;
    this.starting = (async () => {
      const server = http.createServer((req, res) => { void this.handle(req, res); });
      await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', () => { server.off('error', reject); resolve(); }); });
      this.server = server; this.port = (server.address() as {port: number}).port;
    })();
    try { await this.starting; } finally { this.starting = undefined; }
  }
  private authorized(req: http.IncomingMessage): boolean {
    const supplied = Buffer.from(req.headers.authorization ?? ''); const expected = Buffer.from(`Bearer ${this.secret}`);
    return supplied.length === expected.length && timingSafeEqual(supplied, expected);
  }
  private async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const host = `127.0.0.1:${this.port}`;
    if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== `http://${host}`)) { res.writeHead(403).end(); return; }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'");
    const staticFiles: Record<string, [string, string]> = { '/': ['index.html', 'text/html; charset=utf-8'], '/app.js': ['app.js', 'text/javascript; charset=utf-8'], '/app.css': ['app.css', 'text/css; charset=utf-8'], '/replace-view.js': ['replace-view.js', 'text/javascript; charset=utf-8'], '/document-model.js': ['document-model.js', 'text/javascript; charset=utf-8'], '/document-view.js': ['document-view.js', 'text/javascript; charset=utf-8'] };
    try {
      if (req.method === 'GET' && req.url && staticFiles[req.url]) {
        const [file, type] = staticFiles[req.url]; res.writeHead(200, { 'Content-Type': type }); res.end(await readFile(path.join(this.assets, file))); return;
      }
      if (!this.authorized(req)) { res.writeHead(403).end(); return; }
      if (req.method === 'GET' && req.url === '/replace') { this.json(res, 200, { active: this.replaceReview?.snapshot() ?? null }); return; }
      if (req.method === 'POST' && req.url?.startsWith('/replace/')) {
        if (!this.canStart() || !this.replaceReview) { this.json(res, 403, { message: 'A trusted project is required.' }); return; }
        let size = 0; const chunks: Buffer[] = [];
        for await (const chunk of req) { const part = Buffer.from(chunk); size += part.length; if (size > 16384) { res.writeHead(413).end(); return; } chunks.push(part); }
        let body: unknown; try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { res.writeHead(400).end(); return; }
        try {
          if (req.url === '/replace/request') { const parsed = termsSchema.parse(body); this.json(res, 200, await this.requestReplace(parsed)); return; }
          const base = z.object({ requestId: z.string().uuid() });
          if (req.url === '/replace/preview') { const data = base.extend({ terms: termsSchema }).strict().parse(body); this.traceReplace(data.requestId, 'preview_requested'); try { const active = await this.replaceReview.preview(data.requestId, data.terms); this.traceReplace(data.requestId, 'preview_ready'); this.json(res, 200, { active }); } catch (error) { this.traceReplace(data.requestId, 'preview_error'); throw error; } return; }
          if (req.url === '/replace/file') { const data = base.extend({ index: z.number().int().min(0) }).strict().parse(body); this.json(res, 200, { file: this.replaceReview.file(data.requestId, data.index) }); return; }
          if (req.url === '/replace/apply') { const data = base.strict().parse(body); this.traceReplace(data.requestId, 'apply_requested'); try { const result = await this.replaceReview.apply(data.requestId); this.traceReplace(data.requestId, String(result.status)); this.json(res, 200, result); } catch (error) { this.traceReplace(data.requestId, 'apply_error'); throw error; } return; }
          if (req.url === '/replace/cancel') { const data = base.strict().parse(body); const result = this.replaceReview.cancel(data.requestId); this.traceReplace(data.requestId, 'cancelled'); this.json(res, 200, result); return; }
          res.writeHead(404).end(); return;
        } catch (error) { this.json(res, 409, { message: error instanceof Error ? error.message : 'Could not complete the review.' }); return; }
      }
      if (req.method === 'GET' && req.url === '/state') { this.json(res, 200, { ...this.runtime.snapshot(), notice: this.notice, developerAllowed: this.canTrace() }); return; }
      if (req.method === 'GET' && req.url === '/review-trace') { if (!this.canTrace()) { res.writeHead(403).end(); return; } this.json(res, 200, { events: this.reviewTrace.snapshot() }); return; }
      if (req.method === 'GET' && req.url === '/document') {
        if (!this.canStart()) { this.json(res, 403, { message: 'Trust the workspace before reviewing a document.' }); return; }
        this.json(res, 200, { active: this.documentReview?.document ?? null }); return;
      }
      if (req.method === 'POST' && req.url === '/document/pick') {
        if (!this.canStart()) { this.json(res, 403, { message: 'Trust the workspace before reviewing a document.' }); return; }
        if (this.documentReview || this.runtime.snapshot().active || this.replaceReview?.snapshot()) { this.json(res, 409, { message: 'Finish the current review or guide first.' }); return; }
        if (!this.pickDocument) { this.json(res, 501, { message: 'Choosing a document is unavailable.' }); return; }
        try { this.json(res, 200, await this.pickDocument()); } catch { this.json(res, 500, { message: 'Could not open the document.' }); }
        return;
      }
      if (req.method === 'POST' && req.url === '/document/presented') {
        let size = 0; const chunks: Buffer[] = [];
        for await (const chunk of req) { const part = Buffer.from(chunk); size += part.length; if (size > 1024) { this.json(res, 413, { message: 'Request too large.' }); return; } chunks.push(part); }
        let data: unknown; try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { this.json(res, 400, { message: 'Invalid request.' }); return; }
        const pending = this.documentReview;
        if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).length !== 1 || !pending || (data as Record<string, unknown>).requestId !== pending.document.requestId) { this.json(res, 409, { message: 'Review is not active.' }); return; }
        if (!pending.presented) { pending.presented = true; this.reviewTrace.add(pending.document.requestId, pending.document.kind, 'presented', pending.startedAt); }
        this.json(res, 200, { status: 'presented' }); return;
      }
      if (req.method === 'POST' && (req.url === '/document/save' || req.url === '/document/cancel')) {
        if (!this.canStart()) { this.json(res, 403, { message: 'Trust the workspace before reviewing a document.' }); return; }
        let size = 0; const chunks: Buffer[] = [];
        for await (const chunk of req) { const data = Buffer.from(chunk); size += data.length; if (size > 4004096) { this.json(res, 413, { message: 'The document is too large.' }); return; } chunks.push(data); }
        let data: unknown; try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { this.json(res, 400, { message: 'Invalid document request.' }); return; }
        if (!data || typeof data !== 'object' || Array.isArray(data)) { this.json(res, 400, { message: 'Invalid document request.' }); return; }
        const values = data as Record<string, unknown>; const pending = this.documentReview;
        if (!pending || values.requestId !== pending.document.requestId) { this.json(res, 409, { message: 'This review is no longer active.' }); return; }
        if (pending.saving) { this.json(res, 409, { message: 'A save is already in progress.' }); return; }
        if (req.url === '/document/cancel') {
          if (Object.keys(values).some(key => key !== 'requestId')) { this.json(res, 400, { message: 'Invalid document request.' }); return; }
          const status = pending.document.kind !== 'document.review' ? 'rejected' : 'cancelled';
          this.finishDocument({ status }); this.json(res, 200, { status }); return;
        }
        if (Object.keys(values).some(key => !['requestId', 'content', 'version', 'suppressFuture'].includes(key)) || typeof values.content !== 'string' || values.content.length > 1000000 || values.version !== pending.document.version || (values.suppressFuture !== undefined && (pending.document.kind === 'document.review' || typeof values.suppressFuture !== 'boolean'))) { this.json(res, 409, { message: 'The review is no longer current or the document is too large.' }); return; }
        pending.saving = true;
        try {
          const result = await pending.save(values.content, pending.document.version, values.suppressFuture === true);
          if (result.status !== 'saved' && result.status !== 'approved') { this.json(res, 409, { status: 'error', message: result.message ?? 'The review could not be completed.' }); return; }
          this.finishDocument(result); this.json(res, 200, result);
        } catch (error) { this.reviewTrace.add(pending.document.requestId, pending.document.kind, 'error', pending.startedAt); this.json(res, 409, { status: 'error', message: error instanceof Error ? error.message : 'The document could not be saved.' }); }
        finally { pending.saving = false; }
        return;
      }
      if (req.method === 'POST' && req.url === '/start') {
        if (!this.canStart()) { this.json(res, 403, { message: 'Trust the workspace before starting a guide.' }); return; }
        if (this.documentReview || this.replaceReview?.snapshot()) { this.json(res, 409, { message: 'Finish the current review first.' }); return; }
        let size = 0; const chunks: Buffer[] = [];
        for await (const chunk of req) { const data = Buffer.from(chunk); size += data.length; if (size > 16384) { this.json(res, 413, { message: 'The request is too large.' }); return; } chunks.push(data); }
        let data: unknown; try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { this.json(res, 400, { message: 'Invalid guide request.' }); return; }
        if (!data || typeof data !== 'object' || Array.isArray(data)) { this.json(res, 400, { message: 'Invalid guide request.' }); return; }
        const values = data as Record<string, unknown>;
        if (Object.keys(values).some(key => key !== 'query' && key !== 'replacement') || typeof values.query !== 'string' || !values.query.trim() || values.query.length > 1000 || (values.replacement !== undefined && (typeof values.replacement !== 'string' || values.replacement.length > 1000))) { this.json(res, 400, { message: 'Enter text to find, up to 1,000 characters.' }); return; }
        const requestId = randomUUID();
        const result = this.runtime.request({ requestId, pattern: 'guided.find_replace', query: values.query, replacement: values.replacement });
        if (result.status !== 'accepted' && result.status !== 'queued') { this.json(res, result.status === 'busy' ? 409 : 400, { message: 'reason' in result ? result.reason : 'The guide could not be started.' }); return; }
        this.remember(requestId, { requestId, status: result.status });
        this.notice = undefined;
        this.json(res, 200, { requestId, status: result.status, ...this.runtime.snapshot() }); return;
      }
      if (req.method === 'POST' && req.url === '/close') {
        this.windowRequested = false;
        this.replaceReview?.close();
        if (this.documentReview && !this.documentReview.saving) this.finishDocument({ status: 'cancelled', message: 'Review window closed.' });
        while (this.runtime.snapshot().active) { const closed = this.runtime.abort(this.runtime.snapshot().active!.request.requestId); this.record('outcome' in closed ? closed.outcome : undefined); }
        this.json(res, 200, { status: 'closed' }); return;
      }
      if (req.method === 'POST' && req.url === '/action') {
        let size = 0; const chunks: Buffer[] = [];
        for await (const chunk of req) { const data = Buffer.from(chunk); size += data.length; if (size > 4096) { res.writeHead(413).end(); return; } chunks.push(data); }
        let data: Record<string, unknown>; try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { res.writeHead(400).end(); return; }
        if (!data || typeof data !== 'object' || typeof data.requestId !== 'string') { res.writeHead(400).end(); return; }
        let response;
        if (data.type === 'presented' && Object.keys(data).length === 2) response = this.runtime.presented(data.requestId);
        else if (data.type === 'act' && Object.keys(data).length === 3 && ['next', 'back', 'open_search', 'finish', 'cancel'].includes(String(data.action))) response = this.runtime.act(data.requestId, data.action as GuidanceAction);
        else { res.writeHead(400).end(); return; }
        if ('outcome' in response) this.record(response.outcome);
        if ('effect' in response && response.effect) {
          try { await this.openSearch(response.effect.query, response.effect.replacement); response = this.runtime.hostResult(data.requestId, 'shown'); this.notice = undefined; }
          catch { response = this.runtime.hostResult(data.requestId, 'error'); this.notice = 'The editor could not open workspace search. You can try again or cancel.'; }
        }
        this.json(res, 200, { result: response, ...this.runtime.snapshot(), notice: this.notice }); return;
      }
      res.writeHead(404).end();
    } catch { if (!res.headersSent) res.writeHead(500).end(); else res.end(); }
  }
  private json(res: http.ServerResponse, status: number, data: object): void { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(data)); }
  dispose(): void { this.replaceReview?.close(); if (this.documentReview && !this.documentReview.saving) this.finishDocument({ status: 'cancelled', message: 'Review host closed.' }); this.server?.closeAllConnections(); this.server?.close(); this.server = undefined; this.port = undefined; }
}
