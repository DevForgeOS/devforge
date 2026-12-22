# Resumable development workflows: implementation plan

Status: implementation plan, not a claim that the planned features exist.
Implementation note: an internal VSIX now includes a VS Code-hosted diagnostic
view for the editor search/replace preview and apply lifecycle. It records a
bounded, workspace-scoped SQLite diagnostic history when the host supports it. This is not a
durable workflow engine, does not restore reviews after restart, and does not
implement general nudge orchestration, provider execution, token accounting or
handoff. A first native nudge is requested for an incomplete editor preview.
The milestone and acceptance criteria below remain incomplete.
Boundary: [ADR 0001](../decisions/0001-development-pipeline.md). Read alongside
[native interaction validation plan](native-interactions-validation.md),
[development workflow](../workflows/development.md), [workflow gates](../../docs/integration-and-workflow-gates.md),
[conversation requirements](../../docs/conversation-planning-fabric.md), and
[conversation organization](conversation-organization.md). The first supported
experience is guarded VS Code search and replace. Do not replace the existing
custom review or native search while building this system.

## Outcomes and boundaries

An installed DevForge extension can receive an authorized request from a real
connected assistant or the local user; resolve the correct trusted workspace;
present a clear, focused VS Code review; run and report a real preview; require
the appropriate human decision; perform the approved action; and verify and
report actual results. A developer-only build exposes a correlated timeline of
what fired, why, timings, measurements, outcomes and missing data. Later, the
same workflow model supports implementation plans, delegating bounded work and
resuming after session compaction, interruption, restart or a fresh chat.

The durable workflow record, not a model's recollection, is the source of
workflow status. Raw conversations remain evidence, not executable instructions
or an automatic source of authority. Compaction is not assumed to preserve every
message, and a DevForge checkpoint is not a client transcript or a guarantee
that an external client can be resumed. Skill instructions guide agents; only
implemented host checks enforce gates. Never claim universal chat interception,
native-search parity, model savings, complete approval, or successful execution
from a plan, tool request or displayed screen.

## Current assets to extend

| Existing asset | Established responsibility | Gap to close |
| --- | --- | --- |
| `packages/interaction/replace-review.ts` | Project-bound replacement review lifecycle | Durable run identity and restart-safe evidence; retain existing UX |
| `apps/vscode-extension/src/workspace-replace.ts` | VS Code scan, preview and edits | Confirm actual scope/limits and integrate verified results |
| `packages/interaction/document-signal.ts` | Typed plan/ADR presentation signal | Link an actual reviewed plan version to the workflow |
| `packages/capabilities/router.ts`, `model-router.ts` | Structured intent and caller-supplied model recommendations | No provider execution, trusted price feed or measured optimization |
| `apps/vscode-extension/src/mcp-bridge.ts` | IDE tools and local client bridge | Confirm real client delivery and correlate calls with run and workspace |
| `apps/vscode-extension/src/review-trace.ts` | Bounded in-memory, content-free review trace | Durable, opt-in developer evidence and internal-only presentation |
| `.ai/capture/` and `.codex/hooks.json` | Project-scoped hooks for received prompt and stop events | Requires host trust; no complete transcript, organizer or all-client capture |
| `packages/permissions/` | Reusable scope and grant primitives | Prove host-enforced grants for actual operations and lifecycle |

## Lifecycle and gate semantics

A workflow definition is versioned and declares allowed stages and evidence;
an instance is a run. Transitions are host-validated, recorded and observable.
A run can be `active`, `waiting_for_user`, `interrupted`, `failed`, `cancelled`,
or `completed`; a gate result is `pass`, `fail`, `warning`, `unavailable`,
or `not_applicable`. A stage may not advance while a required predecessor is
missing, stale, failed or unavailable. A warning only permits progress where
the configured policy explicitly permits it. These are proposed values, subject
to tested schema evolution, not current execution states.

| Stage | Required output before advancing | Failure / resume behavior |
| --- | --- | --- |
| Intake and pre-action | Original request reference when available, workspace identity, intent, scope, capability and trust result | Ambiguous workspace or unsupported host stops the dependent action |
| Context and conventions | Sources and versions, applicable instructions, constraints, relevant examples, uncertainty | Missing or conflicting material is visible; prompt only when a decision is needed |
| Boundary and plan | Decision reference when consequential, versioned plan, acceptance criteria, scoped operations and checks | Revision creates a new plan identity and invalidates dependent approvals |
| Preview and review | Actual preview identity, completeness, file versions, local review decision and its exact scope | Incomplete or stale preview blocks apply; denial/cancel is final for that preview |
| Route and execute | Eligible target and rationale, authorization, exact input artifact references, attempt ID | Retry only under policy; an unknown outcome is reconciled before retrying mutations |
| Verify and report | Actual result and evidence for relevant checks, audit of changed scope and unresolved issues | A failed or unavailable check cannot be called passed; rerun affected stages |

Search/replace does not require a model-generated ADR for every operation. The
implementation-plan path uses a boundary decision when architecture or risk
warrants it, and links its POA&M and applicable existing decisions. For the
first slice, preview and verification are concrete search/replace operations;
an implementation plan is never mislabeled as a test run or a dry run.

## Durability, compaction and handoff

Each run needs a stable opaque run ID, project identity, schema and workflow
versions, revision, stage, current status, policy, source coverage, links to
original request and decision/plan artifacts, content identities, evidence,
outstanding decisions, affected resources, timestamps and an activity cursor.
Store each artifact's identity and provenance, not just a model summary. A
checkpoint must distinguish `unknown` from empty. Do not store credentials or
raw source text in diagnostic events by default.

The selected initial local store is SQLite, behind a replaceable storage
interface; RRFlow is a future replacement and has not been integrated or
validated here. The internal diagnostic-history slice uses SQLite in VS Code's
workspace storage when the host supplies `node:sqlite`; it is not the durable
workflow engine and does not restore approvals or operations. Older VS Code
hosts may lack that runtime module; report local history as unavailable rather
than silently downloading a dependency. Full workflow persistence still needs
cross-platform packaging, recovery, migration and concurrency tests.
The intended project-local runtime home is `.ai/runs/`, separate from raw
`.ai/chats/` and tracked guidance. Ignore runtime records before creating them;
retention, deletion, access, backups and sharing must be explicit. The data
store must provide atomic writes, bounded records, conflict detection and
schema-versioned migrations; no correctness guarantee from ordinary JSON file
replacement should be assumed without filesystem-specific tests.

Use one serialized transition per run with revision checks. Give commands and
external operations stable attempt/idempotency IDs; record intent before
dispatch and outcome after. On restart, an in-flight operation with an unknown
outcome is `interrupted/unknown`, never automatically replayed as a successful
or safe write. Reconcile against host evidence or ask for an appropriate new
decision. Checkpoints must survive partial writes and concurrent windows; test
crashes at each boundary, retry duplicates, stale revisions and migration.

For a resumed or new session, reconstruct a **bounded handoff** from the
authoritative checkpoint: original goal and source links; current phase and
status; approved plan identity and applicable constraints; evidence and changed
files; outstanding decisions and blockers; next permissible action; and missing
coverage. The assistant can read artifacts on demand. Do not claim delivery to
another chat until that client acknowledges it; explicit user consent and a
supported client are prerequisites for creating or switching sessions. Never
include sensitive raw transcript by default. Revalidate project, grants, file
versions, plan identity and external resources on resume. A human approval is
for its exact operation, scope and version and cannot be silently reused after
changes or restart unless a tested policy expressly supports it.

## Context, nudges and plans

Signals are versioned, bounded facts from supported sources: request received,
workspace resolved, gate evaluated, preview ready, decision received, operation
result and verification result. A deterministic rule evaluates current facts,
user preferences and suppression history against an allowlisted component ID;
it does not inject arbitrary scripts into the IDE. Examples: `workspace.ambiguous`
offers a project choice; `preview.incomplete` explains why apply is unavailable;
`plan.needs_review` opens the existing plan review. Machine-authored copy and
buttons are accessible, dismissible and theme-aware, with concise explanations
and optional contextual learning. Record triggered, presented, accepted,
dismissed and unavailable separately; do not infer a view was seen.

The planning agent creates a reviewable execution specification, not a request
for hidden reasoning: goal, assumptions, project boundary, source references,
relevant exemplars, ordered work, explicit constraints, acceptance checks,
risks, and required decisions. Save the approved exact version and link it to
attempts and results. A plan can be assembled deterministically from known facts;
ambiguous interpretation or code design may require a model. When a host cannot
deliver a plan signal, show unavailable rather than pretending review occurred.

## Execution and model routing

First route deterministic editor operations to capabilities actually advertised
by the VS Code host. Provider/model routing is a distinct later decision. A
provider-neutral execution contract declares availability, authorization,
model identity/version, privacy/location, context capacity, tool and modality
support, cancellation, usage fields and error semantics. Protocol/host-specific
implementations live behind it only where needed; configuration is not proof of
capability. Never send user data or select a paid provider without the configured
authority and consent.

Filter on required capabilities, policy, actual availability and minimum measured
quality before ranking eligible choices. Optimize measured total cost per
successful task, including input/output/cache, tool calls, retries, verification
and human review time, where data exists. Unknown price, tokens or quality stays
unknown; let the user override or choose no eligible model. An execution attempt
receives the exact approved plan, scoped tools and relevant context, not an
unbounded transcript. Automatic escalation and retries require explicit policy;
no approval or scope widening is delegated to the model.

## Internal build and experience

Produce separately identifiable internal and customer VSIX artifacts from the
same source and shared interaction contracts. The internal artifact adds a
VS Code editor-hosted developer view, toggle and inspection commands. A customer
artifact must not ship or expose internal-only commands, views, test inputs or
telemetry endpoints merely hidden by a setting; verify the packaged manifest and
contents. Choose extension IDs, version and upgrade/migration behavior before
shipping both so installs cannot silently replace or confuse one another. The
existing `devforge.internalDiagnostics` setting is not internal-build isolation.

The developer view should show a run timeline, stage and gate evidence, why a
nudge matched or did not, user-facing presentation and decision, preview and
actual result, plan identity, attempts and verification. Display timestamps,
latency, retries, review time and source/availability of provider-reported input,
output and cached tokens and costs. Use correlation IDs, not prompt/source text,
by default; private content views need deliberate local access and redaction.
Include a safe fixture replay and exportable redacted evidence only after the
underlying events and permissions exist. Use VS Code theme variables, keyboard
navigation and screen-reader labels; no browser window is required for this
view. Developer controls must not bypass the same grant/approval boundaries.

## Proposed ownership after proof

Add only the folders containing implemented, tested behavior; names below are
proposed ownership boundaries, not a demand to create empty scaffolding.

```text
packages/
  contracts/                 versioned workflow, event and handoff contracts
  workflows/                 transitions, gate evaluation and resume rules
  interaction/               existing signals, nudge rules and review lifecycles
  capabilities/              existing host and model selection decisions
  permissions/               grant validation and authorization policy
  adapters/                  existing host-specific implementations as needed
apps/vscode-extension/src/
  workflows/                 VS Code event, workspace and editor boundary
  devtools/                  internal-build-only VS Code developer experience
tests/
  workflows/                 contract, recovery and transition tests
  vscode/                    real extension-host and UI integration tests
benchmarks/                  representative tasks, harness and measured results
.ai/
  decisions/                 tracked architecture decisions
  plans/                     tracked plans and milestones
  workflows/                 contributor instructions
  runs/                      proposed ignored private runtime evidence
  chats/                     existing ignored partial raw events
```

The VS Code host, persistence and UI communicate through typed boundaries; no
file or folder layout mandates a parallel Rust and Svelte tree. If Rust is
later justified, its crates follow Cargo conventions, while Svelte components
follow the UI's established conventions and share versioned contracts rather
than mirrored names. Tests live with the behavior or in the existing suite,
depending on repository conventions. Establish a golden pattern only after a
real integration proves it; refactor then, with imports and tests kept intact.

## Milestones and acceptance evidence

| Step | Work and dependency | Acceptance evidence |
| --- | --- | --- |
| 0. Baseline and install | Inspect current branch, installed extension, existing tests, UI, bridge and limits. Preserve prior work. | Repeatable install/reload and visible version; recorded known limitations |
| 1. Search/replace proof | Real project, VS Code native search/diff plus existing DevForge preview and review. Connect a real Codex client. | Actual triggered view, accurate per-file/group preview, local approval or rejection, stale/incomplete scan blocked, apply and verification, reconnect and multi-window cases |
| 2. Run contracts and persistence | Add only contracts needed by step 1; choose storage, persist lifecycle/evidence and checkpoints. | Transition, crash/recovery, concurrent writers, version mismatch, duplicate attempt and stale approval tests; no mutation replay on unknown result |
| 3. Internal developer build | Instrument the real slice and package separate internal/customer artifacts. | Real VS Code developer view shows trigger-to-outcome; customer artifact lacks internal controls; install/update tested |
| 4. Handoff and continuation | Versioned plan, checkpoint reconstruction, project and authorization revalidation. | Interrupt, compact or start a fresh supported session and continue without losing scope or claiming undelivered messages |
| 5. Model execution and routing | Provider-neutral contract, one verified execution integration and configured eligibility. | Real bounded handoff, usage/source reporting, cancellation, provider failure and truthful no-eligible outcome |
| 6. Measured optimization | Representative reproducible tasks and comparison method. | Matched baseline and variants, retained failures, quality/security gates and reported missing usage; no savings claims before evidence |
| 7. Generalize | Apply proven contracts to plan/ADR review, organization and additional hosts or clients. | Shared conformance tests plus real integration proof for each supported boundary |

Each milestone records dependencies, owner, evidence paths, remaining risks and
status in the project plan. Do not mark a later phase complete merely because a
fixture, mock, browser window or static document exists. No automatic merge,
push, public release, cross-client capture or paid provider use follows from a
workflow approval.

## Measurement and acceptance cases

Define a representative task set before tuning, including multi-file replacement,
unsaved buffers, incomplete scan, cancellation, changed files, workspace switch,
restart during an operation and a failed check. Compare equivalent revisions,
inputs, scope and success criteria for a plain agent, DevForge deterministic
operation and planned-agent handoff. Retain failed, cancelled and interrupted
runs. Record model/provider/version, actual usage and pricing source/time where
available, wall and human time, edit correctness, verification, retries and
rework. Treat automated checks, human review and model-based grading as distinct
evidence, never interchangeable. Measure overhead from extra planning and tool
schemas as well as any savings. No extrapolation from a synthetic example to
general token savings.

## Sources and recheck points

- [VS Code extension and webview API](https://code.visualstudio.com/api/extension-guides/webview)
  and [VS Code API reference](https://code.visualstudio.com/api/references/vscode-api):
  host surface and editor capabilities; test the installed target version.
- [Codex hooks](https://developers.openai.com/codex/hooks/): supported event
  fields, trust and scope; this does not guarantee every chat is captured.
- [Codex app-server](https://developers.openai.com/blog/codex-as-a-platform):
  supported application-controlled sessions and events; client availability varies.
- [MCP specification](https://modelcontextprotocol.io/specification/): discover
  and version actual transport/tool capabilities; do not assume a generic UI host.
- [OpenAI evaluation guidance](https://developers.openai.com/api/docs/guides/agent-evals)
  and [prompt caching](https://developers.openai.com/api/docs/guides/prompt-caching):
  repeatable evidence and cache-aware accounting; provider implementations vary.
