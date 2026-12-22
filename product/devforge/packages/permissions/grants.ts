import { randomUUID } from 'node:crypto';
import { z } from 'zod';

/**
 * Exact, host-canonical identities only. This module does not resolve paths or
 * establish identity: the host must resolve symlinks, scope the workspace, and
 * bind calls to an authenticated local user before using it.
 */
const exactIdentity = z.string().min(1).max(4096).refine(value => !value.includes('*') && !value.includes('\0'));
export const grantScopeSchema = z.object({
  workspaceId: exactIdentity,
  resourceId: exactIdentity,
  operation: z.string().min(1).max(100).regex(/^[a-z][a-z0-9._-]*$/)
}).strict();
export type GrantScope = z.infer<typeof grantScopeSchema>;
export type GrantDuration = 'once' | 'session';
export type Grant = Readonly<{ id: string; sessionId: string; scope: Readonly<GrantScope>; duration: GrantDuration; expiresAt: number }>;
type Request = Readonly<{ id: string; scope: Readonly<GrantScope>; expiresAt: number }>;
type Result = { status: 'approved'; grant: Grant } | { status: 'denied' | 'expired' | 'unknown' | 'invalid' };
const REQUEST_TTL_MS = 10 * 60 * 1000;
const MAX_GRANT_TTL_MS = 8 * 60 * 60 * 1000;
const MAX_PENDING = 128;
const MAX_GRANTS = 256;

/**
 * Local policy primitive. This is not a security boundary until a host uses it
 * for every relevant operation. Never expose decide() to an agent-controlled
 * transport: call it only after an authenticated local user decision.
 */
export class ScopedGrants {
  private readonly pending = new Map<string, Request>();
  private readonly grants = new Map<string, Grant>();
  private readonly sessionId: string;
  constructor(sessionId: string, private readonly now: () => number = Date.now) {
    if (!z.string().min(1).max(255).safeParse(sessionId).success) throw new Error('A bounded session identity is required.');
    this.sessionId = sessionId;
  }
  private prune(): void {
    const now = this.now();
    for (const [id, grant] of this.grants) if (grant.expiresAt <= now) this.grants.delete(id);
    for (const [id, request] of this.pending) if (request.expiresAt <= now) this.pending.delete(id);
  }
  /** Create a bounded request for the exact operation and resource shown to the user. */
  request(value: unknown): { status: 'requested'; request: Request } | { status: 'invalid' | 'busy' } {
    const parsed = grantScopeSchema.safeParse(value);
    if (!parsed.success) return { status: 'invalid' };
    this.prune();
    if (this.pending.size >= MAX_PENDING) return { status: 'busy' };
    const request: Request = Object.freeze({ id: randomUUID(), scope: Object.freeze({ ...parsed.data }), expiresAt: this.now() + REQUEST_TTL_MS });
    this.pending.set(request.id, request);
    return { status: 'requested', request };
  }
  /** Only the host's local-user decision may invoke this method. */
  decide(requestId: string, decision: 'approve' | 'deny', duration?: GrantDuration, ttlMs?: number): Result {
    const request = this.pending.get(requestId);
    if (!request) return { status: 'unknown' };
    if (request.expiresAt <= this.now()) { this.pending.delete(requestId); return { status: 'expired' }; }
    if (decision !== 'approve' && decision !== 'deny') return { status: 'invalid' };
    if (decision === 'deny') {
      this.pending.delete(requestId);
      // A fresh explicit refusal revokes older grants for the same exact scope.
      for (const [id, grant] of this.grants) if (sameScope(grant.scope, request.scope)) this.grants.delete(id);
      return { status: 'denied' };
    }
    if ((duration !== 'once' && duration !== 'session') || !Number.isSafeInteger(ttlMs) || ttlMs! <= 0 || ttlMs! > MAX_GRANT_TTL_MS) return { status: 'invalid' };
    this.prune();
    if (this.grants.size >= MAX_GRANTS) return { status: 'invalid' };
    this.pending.delete(requestId);
    const grant: Grant = Object.freeze({ id: randomUUID(), sessionId: this.sessionId, scope: request.scope, duration, expiresAt: this.now() + ttlMs! });
    this.grants.set(grant.id, grant);
    return { status: 'approved', grant };
  }
  /** Authorization is exact, session-bound and consumes a one-time grant synchronously. */
  authorize(value: unknown): { allowed: boolean; grantId?: string } {
    const scope = grantScopeSchema.safeParse(value);
    if (!scope.success) return { allowed: false };
    this.prune();
    const matching = [...this.grants].filter(([, grant]) => sameScope(grant.scope, scope.data));
    const selected = matching.find(([, grant]) => grant.duration === 'once') ?? matching[0];
    if (selected) { const [id, grant] = selected; if (grant.duration === 'once') this.grants.delete(id); return { allowed: true, grantId: id }; }
    return { allowed: false };
  }
  revoke(grantId: string): boolean { return this.grants.delete(grantId); }
  endSession(): void { this.pending.clear(); this.grants.clear(); }
}

function sameScope(a: Readonly<GrantScope>, b: Readonly<GrantScope>): boolean {
  return a.workspaceId === b.workspaceId && a.resourceId === b.resourceId && a.operation === b.operation;
}
