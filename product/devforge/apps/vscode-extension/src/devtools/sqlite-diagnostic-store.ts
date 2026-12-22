import { DatabaseSync } from 'node:sqlite';
import * as path from 'node:path';
import type { DiagnosticEvent, DiagnosticStore } from '../../../../packages/workflows/diagnostic-store.js';
import { previewSignalSchema } from '../../../../packages/interaction/preview-nudge.js';

/** Local, bounded diagnostic history; no prompts, source files or edit authority. */
export class SqliteDiagnosticStore implements DiagnosticStore {
  private readonly database: DatabaseSync;
  constructor(file: string) {
    this.database = new DatabaseSync(path.toNamespacedPath(file));
    this.database.exec('PRAGMA busy_timeout=1000; PRAGMA journal_mode=WAL;');
    const version = this.database.prepare('PRAGMA user_version').get() as { user_version: number };
    if (version.user_version > 1) { this.database.close(); throw new Error('Unsupported diagnostic database version.'); }
    this.database.exec('CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, run_id TEXT NOT NULL, phase TEXT NOT NULL, outcome TEXT NOT NULL, at INTEGER NOT NULL, elapsed_ms INTEGER NOT NULL, signal TEXT); PRAGMA user_version=1;');
  }
  append(event: DiagnosticEvent): void {
    if (event.runId.length > 128 || event.phase.length > 100 || event.outcome.length > 100 || !Number.isSafeInteger(event.at) || !Number.isSafeInteger(event.elapsedMs) || event.elapsedMs < 0 || (event.signal && !previewSignalSchema.safeParse(event.signal).success)) throw new Error('Invalid diagnostic event.');
    this.database.exec('BEGIN IMMEDIATE');
    try {
      this.database.prepare('INSERT INTO events (run_id,phase,outcome,at,elapsed_ms,signal) VALUES (?,?,?,?,?,?)').run(event.runId, event.phase, event.outcome, event.at, event.elapsedMs, event.signal ? JSON.stringify(event.signal) : null);
      this.database.exec('DELETE FROM events WHERE id NOT IN (SELECT id FROM events ORDER BY id DESC LIMIT 200); COMMIT');
    } catch (error) { this.database.exec('ROLLBACK'); throw error; }
  }
  recent(limit: number): DiagnosticEvent[] {
    const rows = this.database.prepare('SELECT run_id, phase, outcome, at, elapsed_ms, signal FROM events ORDER BY id DESC LIMIT ?').all(Math.max(0, Math.min(200, Math.trunc(limit)))) as Array<{ run_id: string; phase: string; outcome: string; at: number; elapsed_ms: number; signal: string | null }>;
    return rows.reverse().map(row => {
      const parsed = row.signal ? previewSignalSchema.safeParse(JSON.parse(row.signal)) : undefined;
      if (parsed && !parsed.success) throw new Error('Invalid saved diagnostic signal.');
      return { runId: row.run_id, phase: row.phase, outcome: row.outcome, at: row.at, elapsedMs: row.elapsed_ms, ...(parsed?.success ? { signal: parsed.data } : {}) };
    });
  }
  close(): void { this.database.close(); }
}
