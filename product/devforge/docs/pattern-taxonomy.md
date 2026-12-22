# DevForge pattern taxonomy

The product combines a reusable visual interaction library with provider-neutral
signals and host adapters. The assistant requests an intent; DevForge presents
the relevant experience, calls supported IDE operations, and reports what
actually happened. A pattern includes its data and lifecycle, not just a screen.

This page separates the examples implemented today from patterns to build. A
document review is distinct from a proposal to create a rule or memory, and a bearer
token or workspace trust is not a scoped grant.

## Pattern families

| Family | Intent and first example | Host-owned action | Current status |
| --- | --- | --- | --- |
| Understand | Tooltip explains a control; DidYouKnow explains Undo; KnowledgeDrop shows steps | Render known text beside a known anchor or in a foreground view | Catalog and examples exist; surfaces and anchor support differ by host |
| Follow along | Guide Find and Replace with terms and steps | Open the editor's native search after user choice | Standalone Windows browser-app guide uses the VS Code adapter; it does not replace text |
| Review a document | Bring an existing plan or ADR forward for reading, section navigation, editing and save/cancel | Resolve a workspace file, check its state, save through the editor | `ui_review_workspace_document` reviews one existing workspace file |
| Decide on a proposal | Present a proposed rule or memory, its scope and exact proposed text; allow edit, approve or reject | Return the approved text to the caller; an eventual destination adapter must independently enforce its write | `ui_review_instruction` supports text-only approval; it does not create a file, update an external memory, or grant future access |
| Review a proposed plan | Present supplied Markdown with an outline, editing and a decision | Return the decision and changed text to the caller | `ui_review_plan` supports one workspace-scoped proposal; it does not save a file or authorize execution |
| Present a document signal | Present a versioned plan or architecture decision proposal and return the correlated decision | Validate a bounded signal and delegate to the registered review surface | `ui_present_document` accepts one plan or ADR; clients must explicitly call it |
| Review a sequence | Navigate multiple files or questions, with per-item decisions and an optional clearly labeled group decision | Revalidate and apply each approved operation, reporting partial failures | Literal replacement supports file-by-file review and group confirmation; individual-file approval and other review types remain proposed |
| Authorize an action | Explain the requested IDE action and grant scope; allow once, scoped session, or deny where supported | Enforce the resulting grant at the operation boundary | Proposed UI and end-to-end enforcement; a capability advertisement or model suggestion is not authorization |
| Verify and explain | Report what actually ran, what was saved, and what the user can do next | Query the real host; return bounded state and evidence | Compact statuses exist for selected operations; full verification and all host events remain incomplete |

Each pattern should have a stable ID and version, bounded input, a host-resolved
presentation, explicit allowed actions, keyboard and accessibility behavior,
correlated outcomes, and tests for its supported lifecycle. Missing hosts,
anchors or operations return `unsupported`; the assistant cannot supply arbitrary
JavaScript, HTML, selectors or executable host commands. Do not treat showing a
view as approval or opening search as a completed replacement.

## Rule and memory approval pattern

The first implementation returns a reviewed text proposal and does not write to
any destination. The following describes the complete pattern to build. When an AI wants
to create or change a rule or memory, it sends a bounded **proposal** rather
than writing it and announcing success. Present at least:

1. What is proposed, why, and the exact content or before/after change.
2. The destination and scope: project/workspace, user, or a named client/store
   as applicable. Show when a destination or capability is unavailable.
3. Controls to edit the proposal, approve the precise version and scope, reject,
   or cancel. A changed proposal needs a fresh decision.
4. A compact, correlated result: approved and applied, rejected, cancelled,
   expired, unsupported, conflict or failed. Include a destination/version and
   whether the user changed the proposal when known, not a redundant transcript.

Do not infer that a project file rule is a ChatGPT or Claude memory. Each host
needs a real, supported adapter and must enforce workspace identity, destination,
size and conflict checks. The visible user decision, and not an MCP caller's
assertion, is the source of approval. Undo and partial-failure behavior must be
explicit when the destination supports it.

## Scoped-grant pattern

Grants describe a specific subject, operation, resource/workspace, lifetime and
decision. The authorization adapter must validate the real request against the
active scope immediately before performing it. A one-time grant is consumed once;
a session grant is limited to the named session and scope, expires or can be
revoked, and never silently widens to another workspace or operation. Denial,
expiration, unavailable identity and mismatched scope fail closed. No agent may
mint its own approval. A UI prompt must clearly show what will be allowed and
offer a meaningful denial path.

The repository's existing local endpoint authentication and workspace checks
are useful boundaries, but they do not implement this full grant UX and
enforcement. A reusable permissions primitive and its tests exist; each host integration,
revocation behavior and the actual grant screen must be verified before this is
advertised as delivered.

## Predictable ownership and naming

For the connected replacement work in progress, `packages/interaction/replace-review.ts`
owns the project-bound review lifecycle, `apps/vscode-extension/src/workspace-replace.ts`
owns the VS Code scanning and edit adapter, and `apps/standalone-ui/replace-view.js`
owns the separate-window presentation. The standalone host translates authenticated
surface actions into lifecycle decisions; the MCP bridge exposes requests and
compact status, not a remote approval action. This separation is a candidate
pattern, not yet a golden pattern: actual Codex client and integrated visual verification,
multi-window routing, and automatic reconnect remain outstanding.

Use the existing repository structure and add a folder only when it owns real
code or data. Prefer the smallest cohesive unit that a second host can use.

| Location | Owns |
| --- | --- |
| `packages/contracts/` | IDE-neutral operation and result contracts |
| `packages/interaction/` | Known interaction IDs, bounded signals and host-independent lifecycle |
| `packages/capabilities/` | Capability discovery and routing decisions; never UI or provider credentials |
| `packages/permissions/` | Scope and authorization rules; host adapters enforce them before actions |
| `packages/review/` | Reusable review data and decision logic |
| `apps/standalone-ui/` | Separate-window presentation, document model and visual components |
| `apps/vscode-extension/` | VS Code adapter, local transport and real editor operations |
| `packages/adapters/theia/` | Theia-native adapter; independent compatibility verification |
| `packages/mcp-server/` | MCP boundary and compact tool contracts where shared |
| `tests/` | Contract, security and integration tests by behavior |
| `benchmarks/` | Reproducible tasks, measurement method and evidence; never invented results |
| `docs/` | Architecture, pattern contracts, client setup and verified limits |

Name files for their responsibility, use typed data at the boundaries, and keep
presentation, authorization and execution independently replaceable. A static
component should not depend on a particular model provider. A host may render
the same experience differently only when it reports the actual surface and
capability. Avoid duplicate language servers, unneeded IDE forks and empty
future-adapter scaffolds.

### Current VS Code bridge ownership

The VS Code adapter is currently one flat source directory. These files have
distinct responsibilities; create subdirectories when moving them solves an
actual ownership or reuse problem rather than creating empty future folders.

| File | Responsibility |
| --- | --- |
| `apps/vscode-extension/src/extension.ts` | VS Code activation, commands, workspace decisions and host integration |
| `apps/vscode-extension/src/mcp-bridge.ts` | MCP tool registration and authenticated local HTTP boundary |
| `apps/vscode-extension/src/bridge-pairing.ts` | VS Code secret storage, paired relay configuration and publication lifecycle |
| `apps/vscode-extension/src/bridge-discovery.cjs` | Versioned encrypted endpoint announcement shared by host and relay |
| `apps/vscode-extension/src/relay-install.cjs` and `relay-launcher.cjs` | Stable relay entry point and content-addressed runtime selection across compatible updates |
| `apps/vscode-extension/src/stdio-proxy.cjs` | Local stdio-to-HTTP transport; no IDE operations or permission decisions |
| `apps/vscode-extension/src/standalone.ts` | Local separate-window transport and review/guidance lifecycle |
| `packages/interaction/document-signal.ts` | Versioned, IDE-neutral plan and decision-record signal schema |
| `apps/vscode-extension/src/review-trace.ts` | Bounded in-memory review lifecycle events, without document content or paths |
| `apps/standalone-ui/document-view.js` | Presentation and user choices for a single review |
| `tests/vscode-stdio.test.ts` | Real MCP relay and restart behavior, including malformed discovery |
| `tests/vscode/suite.cjs` | Packaged extension behavior inside a VS Code extension host |

Use **bridge** for the local MCP boundary, **pairing** for the local key and
connection configuration, **discovery** for the endpoint announcement, and
**relay** for stdio-to-HTTP forwarding. A relay is not an IDE adapter or a
permission grant. The assistant-side installable plugin and cross-client session
identity do not yet exist. Do not promise a generic host-independent fabric until
the same contracts have been implemented and tested across hosts.

## Evidence and shareable demonstrations

Devtools should make it possible to record an opt-in, reproducible task and
export a redacted evidence bundle and visual walkthrough. The bundle should
contain the tested revision, task, host, model, tokenizer, comparable baseline,
actual measured input/output tokens, tool-schema and call overhead, elapsed and
human time, outcome and correctness. Render an accessible side-by-side visual
and a short teaching clip from that evidence. Preserve attribution, participant
consent and only disclose the values a viewer needs; exclude private source,
authentication secrets and workspace identifiers by default.

Social content is a presentation of recorded evidence, not a substitute for a
benchmark. A demo must identify simulated steps, stale or unsupported actions,
omitted trials, model/provider versions and whether the measurement includes
tool definitions and retries. Payload bytes cannot be labeled tokens. Show
uncertainty and failures, and do not publish a savings percentage until measured.
There is currently no production recording/export tool or verified savings
claim; see the [benchmark plan](../benchmarks/README.md).
