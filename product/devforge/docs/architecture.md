# Architecture and intent

DevForge lowers the barrier to a developer environment in which agents reuse
the deterministic tooling already serving the developer. The contract describes
intent, scope, preview identity and outcomes rather than keystrokes. Theia is an
adapter, not part of the provider-independent contract.

Visual understanding and direct interaction are core product behavior. Typed
review signals drive a native Changes view and beginner-friendly learning help;
local decisions return through the same capability service. See
[visual-review.md](visual-review.md) for the contract and multi-file direction.

Flow: external MCP client → secured upstream Theia MCP endpoint → frontend
contribution → capability service → adapter → existing Monaco providers/models.
Theia owns frontend/backend RPC and MCP transport. DevForge rebinds its server
implementation only to insert a fail-closed request guard; no upstream code is
copied. The guard's protected-method dependency is version-pinned and must be
revalidated on upgrades. Tool names gain upstream delegate suffixes.

The core retains at most 16 five-minute previews per frontend contribution.
Snapshots and plans stay in memory. A plan records exact text and version.
Apply consumes it, awaits human confirmation, checks the current snapshot, then
performs one synchronous native model operation without an await between the
version check and mutation. One-document scope avoids implying cross-file
transaction guarantees that the native bulk-edit API does not provide. No edit
is saved explicitly; the IDE owns undo and persistence.

Native provider invocation can be asynchronous. A change while a provider is
planning rejects the preview. Provider output is validated for range, overlap,
size, document identity and version. File/resource/snippet/EOL edits are rejected.
The first rename provider producing an answer wins; rejection is not converted
to a textual fallback. References are deduplicated and scoped. No language
server, parser, AST index, test runner, debugger or model orchestration is added.

## Next increments

1. Install and pin a redistributable language extension; run semantic rename
   and reference fixtures through a real provider and language server in Theia.
2. Extend the established review queue to real multi-file provider results. Let
   users inspect files sequentially or approve the group. Add per-file version
   checks, progress and honest partial-failure outcomes; do not require or claim
   a global transaction that the native executor cannot provide.
3. Add import-aware move only when participating providers are discovered and
   their will/did-rename flow is integrated and tested. Missing support must be
   visible; explicit raw filesystem moves would be a different capability.
4. Add paginated workspace search and code actions with bounded result handles.
5. Add provider-neutral telemetry and measured workflows, then additional adapters.

Future adapters should implement the contract and run its conformance tests.
Provider availability is per document/language; advertising an operation does
not guarantee that every provider can satisfy a particular request.

ColdLight is a visual direction from the design discussion, not an inspected
dependency or implemented design system. No invented ColdLight assets are used.
