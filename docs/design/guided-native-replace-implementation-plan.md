# Guided native find and replace: implementation plan

Status: proposed implementation plan, not a claim that the complete workflow
works. This plan extends the existing DevForge repository and its experimental
Code - OSS workbench integration. It does not remove the existing custom search
experience. Product behavior and accessibility requirements are also described
in [guided search and replace](guided-search-experience.md).

## Outcome

A person or connected assistant requests a find-and-replace operation in an
open project. DevForge makes the real VS Code search fields and results visible,
guides the person with focused visual cues, captures a non-mutating dry run,
enables review by file or across the selected group, and asks for an explicit
local decision. After approval it invokes the editor's actual replacement
service for that exact reviewed scope. The person sees progress and a truthful
outcome, while the initiating assistant receives compact, correlated status.
This first end-to-end workflow establishes the pattern to extend to other IDE
operations; unrelated routing and other adapters remain part of the product
direction without being represented as already implemented.

## Current starting point

- `apps/vscode-extension/src/native-search/review.ts` owns the current native
  search snapshot, review window and one-file/all-file actions. Its workbench
  commands are supplied by the pinned Code - OSS patch in
  `integrations/vscode/workbench/`. The custom replacement experience remains
  available separately.
- `apps/vscode-extension/src/mcp-bridge.ts` has capability discovery,
  `ide_native_search_review`, `ide_native_search_status` and an intent route.
  An isolated Codex app-server protocol test exercised a request and cancel;
  no actual Codex desktop chat or Copilot end-to-end flow has been demonstrated.
- A packaged Windows internal evaluation editor was tested with a disposable
  archive for one-file, all-file and cancel actions. The separate review also
  opened on the real DevForge project after the extension started. A visible,
  end-to-end assistant-guided workflow, including its learning cues and audit,
  has not been demonstrated. Previous tests disabled workspace trust in an
  isolated profile and do not establish first-run onboarding behavior.
- The packaged editor is not a signed public release. Native review depends on
  the patched workbench; installing the extension alone into stock VS Code does
  not provide those hooks. The existing paired local bridge is not a finished
  assistant plugin or per-client authorization system.

## Desired interaction

1. **Start.** The user describes the task in an assistant, or starts the same
   flow locally. The assistant invokes a typed request with the find text,
   replacement and optional file/folder scope; missing information is requested
   with concise, editable inputs. Project scope defaults to the active trusted
   project. The person can narrow it. A user edit to the inputs is authoritative.
2. **Show VS Code.** Bring the correct project window forward. Fill VS Code's
   native search and replacement fields; highlight the Search activity icon,
   search panel and relevant fields with theme-aware outlines and brief labels.
   Cues are dismissible, keyboard accessible and respect reduced motion. They
   explain where to find the feature without blocking ordinary editor use.
3. **Dry run.** Run the actual native search, with its current options and
   exclusions visible. Wait for a complete search and capture a snapshot before
   presenting proposed changes. Show files, counts and before/after changes;
   color plus text labels communicate removal and addition. Incomplete, limited,
   unsupported or failed searches are never labeled complete.
4. **Inspect and revise.** In a focused, dismissible, reopenable window owned by
   the editor, navigate previous/next files and open the native diff. Let the
   person select an individual file or a clearly identified group. Changes to
   inputs, selections, scope or underlying files invalidate the relevant review;
   rerunning produces a new snapshot and requires review again.
5. **Assistant review.** Offer the assistant bounded, scoped evidence and a
   deterministic checklist: intended literal operation, file scope, exclusions,
   completion, unexpected matches, stale documents and any reported failures.
   The assistant can flag concerns or request another preview. A model review is
   advisory, not proof of correctness. Record whether it completed, was skipped,
   failed or was unavailable; do not fabricate it. The initial policy for an
   assistant-initiated operation should require a completed review or an explicit
   user decision to continue without it, with the exception made visible.
6. **Approve and execute.** A local confirmation names the exact project, scope,
   selected files and counts. Only the person can authorize that one snapshot.
   Execute through the workbench's native replacement service, with fresh checks
   for trust, canonical paths, search settings, document versions and content.
   If the reviewed snapshot is stale, incomplete, cancelled or mismatched, do
   not apply it. Clearly distinguish one-file, selected-group and all-file
   operations; do not imply arbitrary groups work until implemented and tested.
7. **Show and report.** Highlight the affected search/results area as the
   editor performs the operation, display completed, partial, failed or cancelled
   status, actual file and match counts, conflict details and save state. Offer
   native undo guidance. Return compact structured status tied to the request;
   distinguish editor contents verified from saved-to-disk verification.

## Architecture and boundaries

Use one versioned operation contract and state machine shared by the local UI,
VS Code tools and MCP. Route structured intent to a named capability, never an
arbitrary command string or AI-generated UI script. Keep query and replacement
as data. Associate request, project, host window, preview revision, selection,
review findings, local decision and actual result using opaque identifiers.
Treat client-reported provider or model labels as unverified metadata unless the
transport can authenticate them; they cannot grant permissions. A reconnect or
multiple matching windows must never silently redirect an approval to a project.

The VS Code adapter owns native commands, search state and editor windows. The
existing workbench patch is the current implementation where public APIs are
insufficient; reevaluate each hook against supported APIs and keep a documented
patch boundary. Stock VS Code must expose honest capability differences instead
of calling a separate scanner native. Preserve the existing custom search path
with explicit differences. Do not fork further or replace search providers
without a specific proven need.

Presentation consumes typed signals from an allowlisted component catalog:
focus target, request inputs, preview ready, review finding, approval needed,
execution progress and outcome. The host validates every target and event. No
assistant-provided HTML, JavaScript, shell commands or unbounded selector is
executed. Native workbench focus effects may require the maintained patch;
verify exact geometry, focus, accessibility and behavior under editor layout,
zoom and theme changes rather than claiming extensions can control all chrome.

For Copilot, evaluate the supported VS Code language-model tool or MCP server
integration and use the same operation service. For Codex, package the local
assistant-side integration and paired bridge with secure initial setup and
reconnection. A client can trigger a workflow only if it supports and calls the
integration; merely mentioning a plan or search in arbitrary chat is not an
observable signal. Claude, Grok, Meta, ChatGPT and other surfaces need their own
verified compatibility and packaging evidence before being called supported.
Public local-plugin submission requirements are separate from local testing.

The intended distribution also includes a free, optional Forge server instance
per user. Keep the hosted runtime independent of the assistant plugin and IDE
adapter, with explicit per-instance project access and lifecycle. A hosted
service must not inherit the local bridge's single-user assumptions: separate
filesystem, processes, identities and secrets per instance, and verify isolation
before onboarding users. Select extensions from sources whose licenses and
distribution terms permit the intended use; preserve notices and report any
unsupported or unavailable extensions. The hosted Forge server, catalog and
isolation guarantees are product requirements, not implemented capabilities.

## Delivery sequence and gates

1. **Baseline and failure reproduction.** Run the current packaged editor on
   the real DevForge checkout with workspace trust enabled and a normal profile.
   Record startup, command discovery, current dry-run behavior and visible
   failures. Capture a trace without query contents or secrets. Identify the
   precise workbench APIs used for search state, result snapshots and apply.
   Gate: another developer can reproduce the baseline and its limitations.
2. **Contract and native service.** Extend the existing typed contracts and
   native adapter around one operation ID and snapshot lifecycle. Preserve
   existing operations; implement incomplete/stale/cancelled/partial outcomes
   and native one/all selection first, then selected groups when supported.
   Gate: complete preview never mutates; stale, out-of-scope and incomplete
   snapshots cannot be approved or silently applied.
3. **Focused interaction and teaching.** Implement request, search-field
   mirroring, native highlights, separate review, file navigation, native diff,
   revise/rerun, confirmation and outcome. First-run activation and workspace
   trust must work in the actual packaged profile, not only in a test profile
   with trust disabled. Gate: visible, keyboard-operable workflow on DevForge
   and a second real project, with light/dark/high-contrast checks.
4. **Assistant review and integration.** Implement bounded checklist findings
   with explicit review status and user-visible exceptions. Connect the same
   capability to Copilot through a supported tool mechanism and to Codex via a
   packaged, locally installable integration. Test each from a real chat, not
   solely an SDK or app-server simulator. Gate: a chat request visibly opens the
   right project, review flows back, and a local decision controls execution.
5. **Installation and upgrade.** Deliver a clearly identified internal Windows
   build and assistant package with dependency notices, onboarding, connection
   status, scoped pairing/revocation, multiple-window selection, restart and
   reconnect tests. Preserve existing user settings and allow a safe upgrade or
   rollback. Gate: clean install on a separate profile, restart both processes,
   and repeat the real chat flow without manually editing secret configuration.
   A customer release and marketplace submission require separate platform,
   packaging, licensing and approval checks.
6. **Measure and establish the pattern.** Internal-only diagnostics record
   operation and stage timing, retries, result completeness, user decisions,
   conflicts and documented token usage when the provider actually supplies it.
   Compare equivalent tasks against ordinary search and assistant-only changes,
   with the same projects and success criteria. Include task completion, error
   rate, time, human effort and provider-reported tokens/cost; report unknowns,
   variation and failed runs. Never claim savings from simulated or incomparable
   results. Gate: document the proven component and service pattern only after
   the flow and measurements have been reproduced.

## Focused verification

Use a small number of meaningful flow tests rather than duplicating internal
implementation. A real editor integration should cover assistant request →
native fields and highlight → complete preview → one-file approval → native
change and returned status. A companion flow covers selected/all files,
revisions, cancellation and conflict after a concurrent edit. Exercise a
restricted or incomplete search, ignored files, unsaved documents, symlinks,
multiple windows and a no-match case. Verify that closing a window or restarting
the host cannot turn a pending request into approval. Validate the output and
save state rather than asserting UI text alone. Separate smoke checks verify
installation, reconnect and accessibility in actual supported clients.

## References

- [VS Code commands](https://code.visualstudio.com/api/references/commands) and
  [VS Code tools in chat](https://code.visualstudio.com/docs/copilot/concepts/tools).
- [VS Code MCP server configuration](https://code.visualstudio.com/docs/agent-customization/mcp-servers).
- [OpenAI plugin packaging](https://developers.openai.com/plugins/build/plugins)
  and [desktop-only plugin submission](https://developers.openai.com/plugins/deploy/desktop-only).
- [MCP tools specification](https://modelcontextprotocol.io/specification/2025-11-25/server/tools).
- Existing [native workbench integration](../../integrations/vscode/workbench/README.md),
  [security boundary](../security.md) and [assistant connection guide](../connecting-assistants.md).
