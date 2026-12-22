/** IDE-neutral contract. Offsets are UTF-16; positions are zero-based. */
export interface Position { line: number; character: number }
export interface TextEdit { start: number; end: number; text: string }
export interface DocumentSnapshot { uri: string; version: number; text: string; language: string }
export interface Location { uri: string; line: number; character: number }
export interface Diagnostic extends Location { severity: number; message: string }
export interface IdeAdapter {
  readonly id: string;
  authorize(context?: { operation: string; uri?: string; changeId?: string }): Promise<boolean>;
  snapshot(uri: string): DocumentSnapshot;
  supports(uri: string, operation: 'rename' | 'references'): boolean;
  references(uri: string, position: Position): Promise<Location[]>;
  rename(uri: string, position: Position, newName: string): Promise<TextEdit[]>;
  diagnostics(uri: string): Diagnostic[];
  confirm(preview: { changeId: string; uri: string; edits: TextEdit[] }): Promise<boolean>;
  /** Synchronous compare-and-edit on ONE loaded document; must reject stale versions. */
  apply(uri: string, version: number, edits: TextEdit[]): void;
}
export class IdeError extends Error {
  constructor(readonly code: string, message: string) { super(message); }
}
