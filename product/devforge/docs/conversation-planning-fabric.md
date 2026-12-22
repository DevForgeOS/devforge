# Conversation, planning and development evidence

Status: product requirements. Automatic conversation capture, cross-client
typing signals, planning experiments and implementation gates described here
are not implemented. Existing DevForge UI and trace capabilities are described
in [interaction fabric](interaction-fabric.md) and [pattern taxonomy](pattern-taxonomy.md).

## Purpose

Make the conversation between a person, an assistant and the tools feel natural
and useful. The assistant reasons about the goal. Reusable DevForge code handles
known interaction patterns, deterministic checks and native operations. Helpful
nudges should appear at the appropriate moment while work is happening, with
concise explanations and optional deeper help rather than a mandatory lesson.

## Signals and machine-coded nudges

Client adapters may report supported input, submission, review and work events
to a shared, versioned contract. A registered local rule can use the event and
user settings to propose a small, relevant nudge, such as offering to narrow a
search or suggesting a separate project session for a focused task. It must
not require the model to generate a fresh script or explanation for every UI
element. Respect dismissals, frequency settings and project-specific exceptions.

The person can accept, ignore, dismiss or change a suggestion. Suggesting a new
session does not create one: by default ask the person, then use a supported
client adapter and return a concise result to the originating session. Record
what actually occurred. Never infer that typing paused, a session was created,
or a message was delivered without an observed host event.

Keystrokes or chat text in a third-party client are not automatically visible
to an MCP server. Provide input-triggered nudges only where the user has enabled
an actual supported source. In an unconnected client report capture and nudge
coverage as unavailable, not as an empty or complete conversation. Do not
poll or scrape other applications' private interfaces to manufacture coverage.

## Raw project record

For an enabled development project, the requested target is an append-only raw
record in `.ai/chats/` of **every request and chat event the integration
actually receives**. Save the original payload before deriving summaries or
decisions; do not silently sample, discard or replace it with a model summary.
Keep ordering and source, session, project, time and capture-coverage metadata
separate from the original data. Attachments and updates need explicit handling
so a reader can distinguish missing data, edits, and delivery failures. A raw
record is evidence of what the integration received, not proof it captured all
events in an external chat or the model's private reasoning.

Always surface unavailable capture, write errors and gaps. The capture policy
must specify whether work pauses when recording fails; an external chat that
never calls DevForge cannot be blocked or captured by DevForge. A deliberate
user disablement or source limitation must be visible, not falsely reported as
complete capture. Keep derived summaries, indexes and plan links separate from
the raw record so original wording remains available for later review.

Raw transcripts can contain private information and secrets entered in chat.
Keep them local to the selected project and excluded from Git by default, with
clear retention, access, deletion and sharing controls. A future secure-input
component must send its sensitive value directly to its intended destination,
not through AI context or raw chat capture; capture only the approved status.
Never claim that a normal chat message containing a secret is automatically safe
or that encryption, redaction, or complete client coverage is already delivered.

The repository tracks `.ai/intent.md` as project guidance. `.ai/chats/`, the
existing `.ai/sessions/` and `.ai/experiments/` are ignored. A local prompt
recorder and Codex project hook configuration exist, but live client delivery
and a complete session recorder have not been demonstrated;
there is no data-retention service. See [project context](../.ai/README.md).
Consumers must honor each project's privacy and source-control configuration.

## Planning passes and linked work

### Clarification and return to the main chat

The intended internal experience detects missing decisions from supported,
observed inputs and offers concise, context-aware choices and examples. A
person can edit, skip, dismiss or answer in their own words. A configured
workflow may suggest focused project sessions when a question needs deeper
work, but must ask before creating sessions and must use an actual supported
client adapter. Session creation, access, delivery and return are not assumed.

When a workflow has multiple answers or session results, a versioned reducer
should produce a small structured handoff: the original question and decision
IDs, selected answers, supporting artifact references, unresolved conflicts,
provenance and explicit uncertainty. Preserve the original material; never
silently discard disagreements or claim that omitted detail is unimportant.
The user can review the handoff before it is sent to the originating chat.
Call this a structured reduction; a mathematical catamorphism is only an
appropriate term if a recursive data structure and its algebra are actually
defined and tested. This capability is planned, not implemented.

### Internal developer evidence

An internal-only developer surface should correlate interaction IDs, client and
workspace scope, lifecycle transitions, errors, permissions, previews, apply
and verification outcomes. Measure operation latency, failure and cancellation
rates, human review time, changes/rework, and input/output/cached token counts
and cost only when a provider supplies trustworthy measurements. Record the
measurement source, units, time window, model and uncertainty; do not estimate
tokens from characters without clearly labeling the estimate. Compare matched
tasks and baselines, not selected successes. The production build should expose
only intended customer-facing settings; enabling development telemetry must
not silently capture source text, prompts, secrets or cross-project data.

Use the resulting evidence to choose adjustable defaults and nudges, not to
automatically grant permissions or infer the user's understanding. These internal
metrics and experiments are proposed. The bridge indicator counts local MCP
requests; the opt-in internal surface exposes bounded local replacement
lifecycle timestamps. Neither measures model usage or cost.

Allow an internal development operator to compare one, two and three planning
passes against the same task. A pass is an explicitly identified review or
refinement step; do not assume more passes are better. Track the actual prompts,
outputs, versions, model and tool costs where available, elapsed and human time,
correctness evidence, defects, rework and user understanding. Unknown metrics
remain unknown. Compare equivalent tasks, environments and acceptance criteria;
retain failed, partial and cancelled runs rather than selecting only successes.

An approved plan needs a stable project-relative artifact, version or content
identity, source-session reference when available, clear acceptance criteria and
links from the implementation task to the exact plan being followed. A revised
plan must be identifiable as a new version. Context supplied to an assistant
should be purposeful and bounded, with a link to the original record rather
than silently substituting a summary. When a client cannot provide a durable
session reference or cannot receive the link, expose that limitation.

For a future implementation-to-merge workflow, model each stage as a visible,
versioned state with explicit evidence: approved intent, change preview,
application result, audit of the actual diff, required checks, commit, push,
merge and confirmation that the target branch contains the intended commit.
An incomplete, stale or failed stage cannot silently satisfy a dependent stage;
re-run only the affected stages after a change. The person's selected policy
governs approvals and permitted destinations. A replacement approval does not
itself authorize a later push or merge. Expose conflicts, failed checks and
partial outcomes, preserving existing work. This pipeline is a requirement,
not an implemented automatic Git workflow.

Gates are explicit, configurable checks over available evidence: examples
include required acceptance criteria, scope and permissions, relevant tests,
unresolved contradictions, and a fresh preview before a mutation. Their states
must distinguish pass, fail, warning and unavailable. A gate can guide or block
according to the user's chosen policy; it must not declare quality from a pass
count or invent a test result. The first workflow to validate is guided search
and replace, including the dry run and real verification described in
[golden interaction patterns](golden-interaction-patterns.md#4-guided-native-action-search-and-replace).

## Predictable ownership

The shared interaction contracts describe event types and correlation; client
adapters report only supported events; a project-scoped capture component owns
raw persistence; a separate index or planning component derives links; the UI
library presents nudges and reviews; and the permissions layer governs actions.
Developer telemetry and benchmarking consume measured events, not conversation
content by default. Add actual directories when these responsibilities have
implementations and tests; do not create empty framework packages as evidence of
capability.

## Language and packaging choices

The user is open to combining Rust and Python when each is appropriate. Python
is a candidate for evaluation, analysis and experiment tooling; Rust is a
candidate for a local runtime or performance-sensitive components where evidence
supports it. The existing VS Code adapter uses the extension host's TypeScript
APIs. Choose by ownership, deployment, reliability, security and measured need,
not by a blanket requirement to rewrite working code. Any cross-language
boundary needs a versioned contract and failure handling. Package the runtimes
and dependencies required by an installed feature so ordinary use does not
silently download libraries. No Rust/Python integration is claimed by this plan.
