# Native interactions: implementation and validation plan

Status: planned work, with one existing preview-warning example. This plan
provides checkpoints a person can inspect in an installed VS Code internal build.
It extends [resumable workflows](resumable-development-workflows.md), not a
replacement for that plan or the existing custom search-and-replace review.

## What exists and what it proves

At revision `e087da1`, the internal VSIX is version `0.1.23` and is installed
in a separate local VS Code data directory. The editor-hosted replacement
review produces a structured incomplete-preview signal. The VS Code adapter
requests a native warning with **Review preview** and **Do not show again**;
its diagnostic view records the request and any observed choice. A real VS
Code extension-host test scans an oversized file, checks that the warning was
requested, and verifies the incomplete preview cannot be applied. It does not
prove a person saw or clicked the notification. The current internal view is
bounded diagnostic history, not replay, an experiment harness or a durable run
checkpoint. There is no verified token saving or baseline configuration.

**P0 privacy gap identified at revision `e087da1`:** `apps/vscode-extension/src/workspace-replace.ts` explicitly
excludes `.ai/sessions/` and `.ai/experiments/`, but not `.ai/chats/`. VS Code
settings or ignore behavior may also affect discovery; they are not a reliable
substitute for an explicit private-data boundary. Do not perform project-wide
search/replace tests in a project containing sensitive chat records until the
boundary is fixed and verified. The eventual policy must cover `.ai/chats/`,
the proposed `.ai/runs/`, existing private areas, and exact paths, nested paths,
explicit scopes, case and junction/symlink variants as appropriate to the host.
Test exclusions for all scan and revalidation paths and ensure private files
are not returned in previews, counts or diagnostic payloads. Record what was
actually tested on each platform; do not promise complete OS isolation.

Implementation in progress after `e087da1`: the custom scanner checks private
areas and canonical targets before preview, progress reporting, and application;
the native-search request rejects explicitly scoped private paths. Native
VS Code search itself uses VS Code's exclusions, not this scanner policy.
Windows host integration is being verified; this is not an OS isolation guarantee.

## What you can inspect now

In the already-open **DevForge Internal** VS Code window, reload the window so
the `0.1.23` extension is active. Use **DevForge: Open Workspace** and
**DevForge Internal: Open Workflow Diagnostics** from the Command Palette.
Confirm the view identifies itself as internal, states that tokens and cost are
unavailable, and contains only the events actually recorded. If an earlier run
exists, compare its run ID and order; otherwise an empty view is expected.
Opening the diagnostics view alone does not generate a preview or a nudge.

For a manual end-to-end check, use a **separate disposable project** containing
no private chats or important work. Create two small text files with the same
distinctive phrase. Open that folder as the single trusted project in the
internal window. In the DevForge editor view, preview a literal replacement:
confirm the file paths and counts, step through the affected files, compare
before/after and the native diff, and confirm nothing changes before a deliberate
apply. Reject/cancel once, then run another preview, apply the intended scope,
and inspect editor contents and save state. Open diagnostics and compare the
preview, completeness and apply/cancel events against what actually happened.
If the controls or result differ, record the exact step and stop: the diagnostic
history is not evidence that a visual action happened.

To check the incomplete case, add a **new disposable file larger than
10,000,000 bytes** in that test project, and scope a preview to it. The current
scanner checks file size before reading; the expected result is a skipped file,
no authorized apply, and a native VS Code warning. Try dismissal and then,
on a fresh preview, **Do not show again**; a further preview should suppress
the warning for that workspace. **DevForge: Reset Review Preferences** resets
that preference. The internal timeline should distinguish `requested from VS
Code`, `dismissed`, `hidden for workspace` or `suppressed` as actually observed.
If the warning is not visible, record that as a failure; a requested event alone
does not pass the visual test. Do not create oversized files in the real repo.

These manual checks are not the realistic-project benchmark. After the privacy
fix, test a scoped, read-only preview against the real DevForge project, inspect
the listed files and native diffs, and do not approve changes to production files
for demonstration. A realistic apply benchmark needs a separately prepared copy
of an actual project with a known expected patch and its own disposable Git
state, never an arbitrary fixture presented as a full product demonstration.

## Milestones and user-visible checks

| Milestone | Implement | What you can test | Pass evidence |
| --- | --- | --- | --- |
| 0. Protect private project data | Fix private-path exclusions in all search and verification paths. Keep precise exclusion counts without exposing private paths or contents. | Run project-wide and explicit private-path previews in an isolated project with private-looking sentinel data. | Sentinels never appear in result/preview/trace; no apply against them; real-project read-only preview safe to attempt within documented limits. |
| 1. Verify installed experience | Resolve version/profile identity, command discoverability, theme and accessibility; preserve the existing editor and native search. | Reload the internal window and perform the manual checks above on a real installed VSIX. | Recorded video or screenshots and observation of actual warnings, review navigation, cancel, apply, undo/save state and diagnostics; failures retained. |
| 2. Define signal and catalog contract | Versioned, bounded event envelope and allowlisted interaction catalog with stable IDs, host capability requirements, policy and schema. Refactor the existing preview signal only with behavioral compatibility. | Inspect an internal catalog showing the actual entries and whether each host supports it; trigger genuine supported events. | Unknown version/fields/actions rejected; unavailable host is reported; no arbitrary scripts, commands or selectors. |
| 3. Native interaction examples | Implement only useful, real scenarios: incomplete preview, no matches/adjust search, and a plan/ADR review request through an actually connected client. Use native notification, picker or diff where appropriate; preserve custom UI for content review. | Trigger each from its real workflow; choose, dismiss, suppress and restore preferences. Verify it never grants edit authority. | Actual visible result and response, stale/workspace-change behavior, per-workspace settings, no duplicate notification storm; accessibility and theme checks. |
| 4. Internal event inspector | Add run correlation, signal and catalog IDs, stage, policy reason, timestamps, outcomes, display capability and failure visibility. Keep private content excluded by default. | Open a run, expand why an interaction was selected or suppressed, and compare the UI with the actual action taken. | Clearly separates received, matched, requested, presentation observed only when the host exposes it, chosen/dismissed, and action result; unknown stays unknown. |
| 5. Safe replay | Replay saved, sanitized, versioned event sequences through a deterministic policy engine against a simulated clock and simulated host; no real IDE mutation, tool call, network or provider invocation. | Pick a recorded test scenario, change a local nudge preference or threshold, and compare the predicted timeline. | Repeatable output, visible simulation label, original run immutable, incompatible versions rejected, no live side effects, no silent content export. |
| 6. Evaluation and comparison | Versioned scenario definitions, paired executions, correctness checks, missing-data handling, and export of explicitly approved redacted evidence. Build on `benchmarks/report.mjs` where appropriate. | Run the same task with and without a DevForge nudge; view both outcomes, timing, user actions and available provider usage. Include a failed or interrupted case. | Equivalent inputs and acceptance criteria; failures retained; token/cost shown only when provider supplied with source; no claim that UI actions prove quality or savings. |
| 7. Baseline configuration | Tune only allowlisted settings backed by measured scenarios, with a named revision, evidence, confidence and rollback. Respect project/user overrides. | Compare candidate defaults against the current baseline, approve a candidate for local use, then revert it. | A candidate becomes a default only after quality and safety thresholds, comparable measured evidence and explicit release review; zero fake usage values. |
| 8. Resume and expansion | Connect the proven catalog to durable run checkpoints, supported Codex handoff, plan/ADR, and later client/IDE integrations. | Interrupt or compact a supported session, reopen the run, check which decisions remain valid, then continue a safe pending step. | No blind replay of writes; stale approvals fail closed; original evidence linked; unsupported clients and missing history visible. |

Milestones 0–1 come before generalizing the catalog. Milestones can be reviewed
individually; no later milestone is assumed complete because a fixture passes.
The real Codex desktop/CLI-to-visible-VS-Code flow and a complete restart must
be demonstrated separately from a simulated decision in the extension-host test.

## Event and state contract to implement

Each event has a schema version, unique event and run IDs, source/host identity,
workspace identity, occurrence time, parent/correlation IDs and an allowlisted
event-specific payload. Search terms, code, secrets and paths do not belong in
developer telemetry by default. Define ordered, versioned semantics and bounded
retention; distinguish host-reported facts from derived rule decisions. Reject
unsupported versions, malformed data, executable fields and oversized input.

Use distinct records: `received` means a source sent an event; `matched` means a
rule selected a catalog interaction; `requested` means the renderer was called;
`presented` is recorded only if the host provides evidence for that claim;
`accepted`, `dismissed`, `suppressed`, `expired`, `unavailable` and `failed`
describe actual outcomes; an operation's `applied` and `verified` results come
from the real executor and verifier. A VS Code notification request does not
itself supply a reliable "user saw it" event. Associate a response with the
original run and exact preview; project switching and stale decisions fail closed.

The catalog maps structured facts to known UI, fixed or localized copy and
allowlisted actions. VS Code native APIs implement compatible components; Svelte
or another approved component is appropriate for a richer review the native API
cannot express. An assistant cannot submit arbitrary HTML, JS, shell commands,
selectors or an approval. MCP responses are compact, correlated and truthful.

## Comparison and baseline decisions

Define a scenario before collecting data: project revision, task, exact starting
state, expected result, permitted tools, relevant settings and correctness checks.
Compare equivalent plain-agent and DevForge runs under the same host, model and
constraints. Randomize order where practical, repeat enough to show spread, and
keep failures, cancellations and retries. Track end-to-end elapsed and human
review time, actual results, verification, provider-reported input/output/cached
tokens and cost, and their source. If usage is unavailable, label it unavailable;
bytes are not tokens. Include tool schemas, planning, retries and verification in
the total when measurable. A baseline must improve an agreed measure without
failing correctness, safety or accessibility. Small samples and model changes
limit conclusions; present counts, spread and uncertainty, not a universal claim.

The first baseline should be conservative: one incomplete-preview warning per
active review; a workspace suppression choice; no automatic apply; user-controlled
review. Treat this as a **candidate to measure**, not a proven optimized default.
Configuration changes require a comparison result, visible rationale, version and
revert path. Internal data and exports are opt-in and must not silently include
prompts, source code, credentials, paths or unredacted recordings.

## Proposed ownership and delivery

Extend `packages/interaction/preview-nudge.ts` and existing interaction schemas
as concrete reuse appears. Put host-specific native presentation under the VS
Code extension, shared policy and contracts under `packages/interaction/` or
`packages/contracts/`, and developer-only inspection under
`apps/vscode-extension/src/devtools/`. Put scenario definitions and measurement
logic under `benchmarks/`, with meaningful contract tests in `tests/` and real
VS Code-host cases in `tests/vscode/`. Add directories only when they contain
working behavior; do not create provider-named packages without a real protocol
difference. Record decisions, plan versions and durable run links under `.ai`
according to the linked resumable-workflow design; raw chat and run data remain
ignored and private. Any change in the approved plan or resource versions must
invalidate affected approvals before a mutation.

Each milestone is complete only after relevant unit and security tests, actual
installed-extension and visual checks, and honest documentation. Build and test
internal and customer artifacts separately and verify internal-only controls are
absent from the customer package. Preserve current Git work. Commit and push
verified work; merge into `master` only after reviewing the complete changes,
confirming the target state, resolving conflicts without overwrites, and running
the necessary checks. Do not represent the branch as merged before verifying it.
