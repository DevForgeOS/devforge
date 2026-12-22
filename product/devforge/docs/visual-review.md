# Visual understanding comes first

DevForge components lower the barrier to entry by making agent operations
visible, understandable and directly controllable. A developer should see the
affected folder/file, absorb the code changes, ask for context and approve or
reject without translating a tool transcript into a mental picture.

This is a product requirement. The current single-document executor is a first
milestone, not a design restriction on multi-file work. Review granularity and
execution granularity are separate concerns.

## Established signal and interaction pattern

`packages/contracts/review.ts` is an IDE-neutral, typed data contract. It carries
proposal identity, operation, files, exact code edits, source versions and expiry.
It carries no HTML, scripts, arbitrary component names or executable callbacks.
Full code stays in the local UI signal; MCP results remain compact.

| Signal | Visible behavior |
| --- | --- |
| `preview.ready` | Open a foreground review dialog; select the proposal; show unchanged-file status, file context and before/after code |
| `apply.requested` | Explain that an agent is waiting for the developer's decision |
| Local Approve | Check scope, trust, exact text and version, then apply through the same native edit path |
| Local Reject / `preview.rejected` | Invalidate the preview and show that files were not changed |
| `apply.completed` | Show Applied, disable repeat actions and explain Undo/save behavior |
| `apply.failed` | Show the actual failure; a conflict asks for a fresh preview |
| `preview.expired` | Disable approval and show that a new preview is needed |

The review is a foreground Theia dialog, reopenable via the
`DevForge: Review proposed changes` command. Closing it does not imply approval. A waiting
request expires safely; reopening retains the in-memory queue. Review history is
bounded and disappears when the IDE frontend reloads. It is not a durable audit log.

The first renderer establishes these reusable interaction patterns:

- A proposal queue with explicit state, not raw tool output.
- A changed-file list, workspace-relative path and open-in-editor action.
- Before/after code excerpts with the entire changed span preserved and optional
  shortened surrounding context. Text is rendered as text, including markup.
- File and edit navigation when more than one item is present.
- Approve/reject controls shared by agent-requested and UI-initiated application.
- Native button tooltips, keyboard-accessible controls, visible focus, status
  announcements, expandable learning help and a focused explanatory modal.
- Theia theme colors and a responsive foreground layout. No separate design
  framework or editor fork is required by this first implementation.

## Multi-file direction

The review signal carries a `files` array. A future operation can present a group
with a file list, previous/next navigation and a clearly labeled group approval.
People may inspect files one at a time or approve the described group. Do not
force them to open every file merely to unlock approval.

That does not require pretending every executor offers an atomic workspace
transaction. Implement native per-file version checks and explicit progress.
If applying file N fails, stop and show which files were applied, which failed,
and which remain untouched. Never claim rollback or whole-group success unless
verified. Linked semantic refactors must explain which files belong together;
partial application can temporarily break code and requires an honest outcome.

The current core emits one file per proposal. The array-shaped contract and
navigation are foundation work; actual multi-file execution and its partial
outcome UI are not yet implemented or claimed tested.

## A2UI boundary

The [official A2UI documentation](https://a2ui.org/) describes declarative UI
composition and native renderers. The initial DevForge work establishes the
signal/renderer/action boundary first. This is **not an A2UI protocol
implementation**. No A2UI dependency, arbitrary generative layout or remote UI
execution is introduced here.

A future A2UI bridge should map supported messages onto a small approved catalog
such as file list, code change, review status, approval controls and learning
help. User actions must still flow through authorization and version checks;
agent messages must never count as human approval. Pin the actual protocol and
renderer version and add compatibility tests before advertising support.

Production quality is the target, not a claim about this first renderer. Next
checks include keyboard/focus continuity across updates, screen-reader trials,
contrast in supported themes, narrow layouts, large diffs, queue concurrency,
real multi-file providers, cancellation and partial outcomes.

An initial separate document-review tool opens one loaded workspace document in
a foreground editor, allows Markdown-heading navigation and direct changes, and
returns a compact saved/changed outcome after a version check and native save.
It does not yet present multi-document plans, render Markdown visually, or
support interactive questions.
