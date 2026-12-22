/** Bounded in-memory diagnostic events. Never store document content or paths. */
export type ReviewTraceEvent = Readonly<{ requestId: string; kind: string; phase: string; at: number; elapsedMs: number }>;
export class ReviewTrace {
  private readonly events: ReviewTraceEvent[] = [];
  add(requestId: string, kind: string, phase: string, startedAt: number): void {
    const at = Date.now();
    this.events.push({ requestId, kind, phase, at, elapsedMs: Math.max(0, at - startedAt) });
    if (this.events.length > 200) this.events.shift();
  }
  snapshot(): readonly ReviewTraceEvent[] { return this.events.slice(); }
  has(requestId: string): boolean { return this.events.some(event => event.requestId === requestId); }
}
