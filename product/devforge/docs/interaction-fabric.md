# Interaction fabric: a separate DevForge component

DevForge's intended product is a reusable visual interaction runtime that helps
people understand and control AI-assisted work. An IDE is an engine and a host
for some experiences; it is not the definition or owner of the interaction
library. The same experience should be usable, where supported, from an IDE,
a chat client, or a separate DevForge surface. The AI supplies an intent and
bounded task data. The fabric presents the experience, runs approved steps,
and returns an honest compact outcome.

This document records the target architecture and the distinction between
present behavior and future work. A first standalone browser-app window now
supports guided search and single-document review, hosted by the VS Code adapter. It is not yet a fully
independent installed application, an always-on-top overlay, or a connection to
every client.

## Component boundaries

1. **Interaction contracts:** versioned, bounded data describing an intent,
   a correlation ID, a permitted experience, user choices and outcomes. These
   types must not depend on VS Code, Theia, a model provider, or a UI framework.
2. **Interaction runtime:** owns the lifecycle of an experience, including
   validation, capability checks, ordering, step transitions, cancellation,
   expiry and compact outcomes. It does not trust an agent to assert that the
   user accepted a step. A transport is separate from this state machine.
3. **Experience library:** reusable user-facing patterns such as a tooltip,
   DidYouKnow, KnowledgeDrop, document review, change review, and guided IDE
   task. A named, versioned experience combines host-owned components, bounded
   data, known steps and safe operation identifiers. It is not generated HTML
   or arbitrary code supplied by a model.
4. **Presentation adapters:** render those patterns on a supported surface,
   deliver authenticated user events to the runtime and report surface status.
   A Svelte implementation is one renderer, not the whole runtime. A chat UI,
   native window, VS Code webview or Theia dialog needs its own adapter.
5. **Engine adapters:** expose discovered capabilities such as workspace
   search, a language-server reference provider, document saving or navigation.
   VS Code is one engine; Theia or a future headless engine may provide others.
   The engine enforces workspace scope, trust, permissions and version checks.
6. **MCP and clients:** translate an assistant's typed request into the runtime
   contract and return a correlated outcome. MCP is a protocol boundary, not
   a visual host or the only possible transport. Codex, Claude Desktop and
   ChatGPT must each be connected and tested through their actual supported
   extension or MCP facilities.

Deploying these modules as a separate process or window is a product and host
integration decision. A shared TypeScript library can establish separable
contracts first, but compiling shared code into the VSIX alone does not create a
standalone app, independent IPC, or a portable desktop overlay. The chosen
deployment must define lifecycle, authentication, workspace identity, reconnect
and platform behavior before claiming independence.

## Signals and guided experiences

An assistant should be able to request an experience with one compact signal,
such as “guide a workspace search for this literal term,” using an approved
experience ID and parameters. The runtime looks up the host-owned recipe,
checks the required presentation and engine capabilities, and starts the
experience. The human sees the goal, terms and steps and can navigate or cancel.
When they choose the relevant action, an adapter calls the real host service.
The runtime advances on an observed result, not merely because a signal was
sent. It returns the meaningful final status and only the detail needed by the
caller. It does not require the model to generate every click, line of narration
or UI frame.

“Like Playwright running” describes the desired observable, step-by-step
experience: focus and progress should be understandable; controls should be
reachable; the actual operation should work; and failure or cancellation should
be visible. It does not promise that the extension can paint over arbitrary
workbench chrome or control any UI element. Where a host exposes a stable,
supported native action or semantic anchor, an adapter can use it. Where it does
not, the fabric must report the missing capability or offer a clearly labeled
fallback instead of claiming that a highlight, click or action occurred.

The first safe recipe is guided Find and Replace:

- The signal supplies bounded literal search and optional replacement terms.
- A foreground explanation shows scope and terms, with Back, Next and Cancel as
  appropriate. A user explicitly chooses whether to open the search.
- The host invokes its registered workspace-search action with the terms. This
  is a search presentation, not an applied replacement.
- The result distinguishes requested, presented, user decision, native action
  opened, failed, unsupported, cancelled and expired where actually observed.
  It must not claim matches were reviewed or replacements applied merely because
  the search view opened.

The existing VS Code extension already has a guided search modal and a native
search invocation. The IDE-neutral `GuidanceRuntime` models this recipe with
a request ID, bounded queue, capability checks, presentation acknowledgement,
user step events, an `open_search` effect, and a reported host result. It does
not invoke an IDE or authenticate a caller. A separate static UI renders it
in an Edge or Chrome app window on Windows, communicating with the local VS Code
adapter. The MCP tools `ui_start_guidance` and `ui_guidance_status` request and
inspect a correlated experience. The broader cross-host lifecycle
above is the architecture to prove through integration, not a statement that
every step or outcome is currently supported.

Other initial recipes should reuse the same mechanisms: show a contextual
tooltip at a host-owned anchor; present a factoid; navigate a KnowledgeDrop;
bring a plan or ADR forward for read, edit, save or cancel; and present a queue
of file changes one at a time. Multi-file decisions require per-item state,
version checks, explicit group choice and truthful partial results. Those are
not provided by the current single-document VS Code review.

## Semantics, safety and failure

Each request must be bounded and validated before presentation or execution.
Attach the request to the intended session, workspace and user; authenticate
clients; enforce per-workspace scope and trust; and reject arbitrary shell,
model-provided JavaScript, HTML, selectors, unregistered commands and hidden
edits. Named anchors and operations are registered by adapters. Edits require
the relevant user decision and a fresh state check. A native operation's
success does not prove a build passed or that the user understood it.

The runtime must define duplicate request handling, ordering and queue limits,
capability negotiation, user dismissal, disconnect, timeout and disposal. A
request accepted into a queue is not automatically shown or completed. A stale
user decision or event belonging to another request cannot approve a mutation.
If the renderer or engine disappears, pending work must settle as a specific
failure or cancellation rather than hang or be treated as success.

Action routing and model/provider routing are independent decisions. The
current deterministic model recommender ranks caller-supplied facts; it does
not call a model or verify price, quality, availability or privacy. Future
model routing needs user-controlled policy, overrides and measured outcomes.
Neither a recommendation nor a UI signal authorizes an editor mutation.

## Portability and observed host limits

| Host | Surface / integration direction | Current evidence and limit |
| --- | --- | --- |
| VS Code / compatible engine | Extension host invokes registered editor operations; a presentation adapter renders a supported surface | Existing VSIX renders dialogs inside its webview editor, not a general overlay over the full workbench. The VS Code host tests and separate browser fixture cover parts of the flow. |
| Theia | Native extension and dialog adapter, or a separately verified VS Code extension host | Existing native Theia adapter is separate. The VSIX and any shared fabric integration have not been verified on Theia. |
| Codex and Claude Desktop | Local MCP client connects to an authenticated engine/runtime and requests a known experience | Configuration and a local stdio relay exist; actual end-to-end client sessions remain unverified. |
| ChatGPT | MCP Apps host may render an in-chat surface; an external or tunneled service may be needed for a custom app | The experimental draft app handles supplied text; it is not connected to IDE workspace files or verified inside ChatGPT. |
| Separate desktop / web surface | A separate renderer using a local host adapter | Guided search and single-document review open in an Edge/Chrome app window on Windows, served by the VS Code extension over authenticated loopback. It is not an always-on-top overlay or an independently installed runtime. |

## Evidence and acceptance

For each added recipe, demonstrate the same contract through at least two
independent host adapters before calling it portable. For the first VS Code
vertical slice, test an MCP request, the actual host and webview message flow,
the user's choice, the real native action, and an outcome that reflects what
was observed. Include keyboard/focus behavior, a missing capability, denial,
cancellation, duplicate signals and a disconnected renderer. Test any claimed
workbench overlay in the actual supported host and operating system.

Compare the same tasks and model with and without a reusable recipe. Record
tool schemas and calls, actual input/output tokens, bytes, provider charges,
elapsed and human interaction time, completion correctness, reversibility,
user comprehension, accessibility and failure/cancellation rates. Keep
per-step traces sufficiently detailed to diagnose failures without leaking
secrets or source by default. A single signal and compact result are design
choices, not proof of lower model cost or improved return on time invested.
See the [benchmark plan](../benchmarks/README.md).
