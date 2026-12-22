# Product intent

Turnkey, AI-operable developer environment. AI selects intent; native tooling
executes deterministic operations. Keep a small stable provider-independent MCP
contract, explicit discovery, scoped permissions, previews, verification and
compact responses. Keep optional IDE integration separate from proprietary
services. Prefer upstream extension points to forks and warm language providers
to duplicated servers. Workflows, batch operations and token telemetry follow
evidence from the first integration rather than speculative package trees.

The user experience is a first-class product, not a thin approval gate around
agent tools. Components must lower the barrier to entry: people should visually
absorb files, folders and code changes, interact directly and learn in context.
Multi-file work should be presented as a review queue with a choice to inspect
files one at a time or approve a clearly described group. Separate execution
safety from review granularity; a single-file executor is an implementation
milestone, not a permanent product constraint.

Establish typed signals → visible state → user action → verified outcome first.
Use predictable, accessible components, clear tooltips, contextual explanations
and focused help modals. Build toward production-quality interaction patterns
incrementally. An optional future A2UI bridge must map declarative data into an
approved component catalog; it must not introduce arbitrary agent scripts or
claim protocol support before compatibility tests exist.

The intended development workflow also preserves the requests an integrated
client actually supplies, without silently replacing the raw record with a
summary. Machine-coded, context-sensitive nudges help shape the natural
conversation; developer tools compare planning passes and record evidence about
quality, time and model usage. Approved plans must be linked to implementation
work and evaluated against configurable, evidence-based gates. See
`docs/conversation-planning-fabric.md` for the requested behavior and boundaries.
This is a product requirement, not a claim that automatic capture or gates exist.

The first assistant integration should work reliably with Codex desktop and
CLI, while keeping the broader ChatGPT and other client adapters in view. Only
establish a reusable golden pattern after its visible, end-to-end behavior is
demonstrated. A later user-facing organization experience should help people
create and sort project files and folders using configurable patterns; do not
claim that automatic organization already exists.

DevForge surfaces should be spacious, dismissible and easy to reopen; they can
be full VS Code editor views or separate windows. Ctrl+Shift+Q inside VS Code
should open the DevForge view. A cross-application shortcut needs a distinct
desktop integration. Future project relationship visuals should express scoped,
directional permissions, and workflow steps should require observable evidence
before dependent steps proceed. Develop baselines from measured supervised
usage and let people customize defaults; do not claim token savings before
measurement. Prove the search-and-replace workflow first.

An internal developer interface should help inspect actual latency, failures,
review effort, provenance and provider-reported token usage, and compare
equivalent workflows. Context-sensitive clarification should use reusable UI
with choices and examples; focused follow-up sessions require user consent and
a supported client. Return a reviewed, compact structured reduction to the
originating chat without losing unresolved conflicts or original evidence.
