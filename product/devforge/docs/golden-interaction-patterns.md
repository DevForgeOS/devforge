# Golden interaction patterns

These are the first concrete patterns for DevForge's visual layer. They are
product requirements and examples for implementation, not a claim that every
host already supports every behavior. The AI requests an intent through a
bounded interface; the IDE adapter owns presentation, permissions and the
native operation. A visible request is never evidence that an edit occurred.

The VS Code extension has an editor webview and, on supported Windows hosts, a
separate browser-app window for guidance and reviews. The separate window is not
an always-on-top workbench overlay. Theia has a separate native adapter. Test
compatibility separately for each host.

## Shared rules

- Author each experience once as bounded, typed, plain-text data with stable
  IDs. Resolve anchors and actions from host-owned allowlists; never execute
  model-supplied scripts, selectors, HTML, or arbitrary commands.
- Show the purpose and available actions clearly. Make interactions usable by
  keyboard, identify controls for assistive technology, and preserve focus and
  the developer's work when a surface opens or closes.
- Report what happened: a request to show, a user decision, a saved document,
  and an applied edit are separate outcomes. Return compact status and IDs;
  fetch document contents separately when needed.
- Delegate IDE work to real host services. Search results are not replacements;
  a language-provider proposal is not a completed rename. Unsupported or
  unavailable operations must say so.
- Package the component code, data and dependencies in the extension. Running
  the installed VSIX must not depend on fetching a UI framework at runtime.
- Keep protocol and presentation independent of a particular model provider.
  The current catalog is DevForge's own contract, not an A2UI wire protocol.

## 1. Contextual tooltip: explain the current control

**Example:** Explain that a preview shows a proposed change and has not yet
modified the file. Attach the explanation to a host-registered preview control,
not an element selected by the caller.

**Expected interaction:** Open on focus or pointer interaction, stay visible
while the user reads or moves focus into it, close with Escape or dismissal, and
return focus appropriately. If the anchor is absent, report unsupported or use
an explicit accessible fallback. Opening help never applies an operation.

**Present:** `tooltip.preview` and `tooltip.change-status` are catalog entries;
the Theia review dialog attaches them to its own controls. The VS Code webview
has a reusable tooltip component on the document review and search cards. It
opens by hover, focus, or click and supports Escape; these are local examples,
not agent-addressable catalog anchors.

## 2. DidYouKnow: one small fact

**Example:** `did-you-know.undo` explains that editor Undo and saving are
separate. The user can dismiss the foreground modal without changing files.

**Expected interaction:** Keep the fact brief, identify its context, and offer a
clear close action. A fact about a language feature must explain that provider
support varies. If invoked by an agent, distinguish the request to show it from
the user actually reading or dismissing it.

**Present:** VS Code supports catalog IDs `did-you-know.undo` and
`did-you-know.semantic-rename` through its UI and `ide_show_learning`. The MCP
result is `requested`, not a completion or dismissal receipt. Theia's separate
learning tool has its own lifecycle.

## 3. KnowledgeDrop: a short, navigable lesson

**Example:** `knowledge-drop.find-replace` teaches the stages Find, Review and
Apply; `knowledge-drop.review-document` teaches Navigate, Edit and Save.

**Expected interaction:** Present one step at a time with progress, Back, Next
and close controls. State whether a step explains an action or performs it.
Opening a lesson does not itself perform a search, replacement, or save.

**Present:** Both examples are packaged in the VS Code webview and can be
requested through `ide_show_learning`. Navigation is local UI state; the MCP
caller receives a request acknowledgement rather than a step-by-step transcript.

## 4. Guided native action: search and replace

**Example:** The AI requests a literal workspace search for `oldName`, optionally
preparing `newName` as replacement. DevForge brings up the IDE's native search
view so the person can inspect matches and decide what to do next.

```json
{"name":"ide_guide_find_replace","arguments":{"query":"oldName","replacement":"newName"}}
```

**Agreed target:** The developer can describe the desired change naturally.
The assistant requests a bounded operation; DevForge uses its own reusable,
tested workflow and the editor's capabilities rather than asking the model to
write or repair a one-off replacement script. Start with the loaded project as
the default scope and allow the person to narrow it to folders or files. This
must work for arbitrary opened projects, not just the DevForge repository.
Show the actual scope, exclusions and search options so results are interpretable.

Run a non-mutating dry run by default. Present matches grouped by project-relative
path, with understandable before/after views, counts and color coding; preserve
text labels and accessible alternatives to color. Provide convenient views for
individual matches, files and a clearly described group decision. The AI can
inspect a compact, bounded result and identify issues. If the person or assistant
changes terms or scope, run a fresh preview and show what changed before any
approval. Explain incomplete searches, inaccessible files, dirty documents,
limits, and provider failures rather than presenting them as complete.

An approved apply must target exactly the reviewed scope and content, recheck
source state, and report conflicts or partial failures without silently
overwriting concurrent changes. Follow it with an actual verification pass and
report the results. Show available undo or recovery honestly. Literal text
replacement is not semantic rename, and an empty diagnostic list does not prove
that code compiles or that tests passed.

The familiar VS Code Find and Replace experience, including Ctrl+Shift+H, is an
important native entry point and tool to enhance where supported. DevForge's
separate UI should complement the native experience and make its operation
clearer. Do not claim that the extension can alter native workbench controls or
capture all of their state unless a supported host integration proves it.

Teaching happens while the real work progresses: use concise, natural language
to explain what is happening and why it helps, without mandatory hand-holding.
Offer contextual tooltips, foreground explanations and optional deeper learning
or a sidebar conversation when the person wants it. A visual input may provide
feedback to the **existing active assistant session** through a supported,
explicitly connected client adapter. Preserve session identity and report an
unavailable connection; do not silently create a new chat or imply the assistant
received input when delivery is unverified.

Internal developer tools should capture redacted, correlated execution traces,
coverage and failures alongside real measured time and token data when available.
Compare equivalent real-world tasks and validate correctness before claiming
efficiency or ROTI improvements. Compact responses are a design goal, not proof
of token savings.

These are product requirements, not descriptions of the current implementation.
The IDE operation, UI, approval, verification, feedback and trace need real
end-to-end tests before the full workflow can be called delivered.

**Present:** `ide_guide_find_replace` requests a foreground guide containing
the supplied terms, returning `{"status":"requested"}`. The developer can
choose to open the native search; a request is not confirmation that the guide
was viewed or acted on. The separate `ide_find_replace` tool directly invokes
`workbench.action.findInFiles` with literal, case-sensitive search and returns
`{"status":"shown"}`. Neither tool applies replacement or reports match counts.
A walkthrough over native workbench controls and action completion signals
remain future work.

## 5. Review a plan or ADR: one document, real save

**Example:** An AI asks a developer to review an existing workspace plan.
The foreground review provides a heading outline, editable document and Save
and Close controls. The developer can change wording and save it or cancel.

```json
{"name":"ide_review_document","arguments":{"uri":"file:///absolute/workspace/plan.md","purpose":"Review the implementation plan"}}
```

**Expected interaction:** Display the actual workspace file, keep unsaved
changes visible, confirm discard, check current source state before saving,
and send a compact result that says whether it was saved and changed. A caller
can read the updated file separately. A stale file must not be silently
overwritten.

**Present:** The VS Code extension implements single-document review with
Markdown heading navigation, editing, save, cancellation, workspace checks,
and best-effort version/content checks. The precheck is not an atomic lock
against an external writer. A pending MCP request waits for the local decision
or timeout.

For a plan that has not been saved as a file, `ui_review_plan` presents the
supplied Markdown in the separate window. Approval returns the decision and
changed text when applicable; it does not create a file or authorize execution.
It is invoked explicitly by the client, not automatically inferred from chat.

## 6. Review several files or questions: deliberate progression

**Example:** An AI presents three proposed file changes. The developer views
one file at a time, navigates Previous/Next, and can decide on each change or
choose a clearly labeled group decision. The result reports each file's real
outcome, including rejected, stale, or failed items.

**Expected interaction:** Retain per-item state, make remaining work visible,
avoid losing unsaved edits while navigating, and recheck versions immediately
before any approved action. Group approval must still report partial failure;
it cannot turn a partial result into success.

**Present:** This is a product pattern, not an implemented VS Code workflow.
The current extension reviews one document at a time; its `busy` result prevents
parallel review requests. No multi-file approval or batch apply is provided.

## 7. Agent-to-UI events and replies

The existing catalog's `interaction.show`, `interaction.dismiss`, and
`interaction.response` types describe bounded, correlated DevForge events.
They are not all wired as a generic VS Code transport. The working VS Code MCP
entry points use their explicit tool schemas and host messages instead. For
example, calling `ide_show_learning` with
`{"interactionId":"knowledge-drop.find-replace"}` returns `requested`.

A future reusable event lifecycle should distinguish requested, shown,
completed, dismissed, cancelled, unsupported and failed; associate replies
with the original request; define queue/timeout/disposal behavior; and never
accept an agent assertion as a local user decision. A2UI compatibility requires
an explicitly versioned adapter and interoperability tests before it is claimed.

## Acceptance for each new pattern

Add a real example, a discoverable supported capability, a host-owned renderer
or explicit unsupported response, and meaningful tests for the UI, actual host
operation, user choice, cancellation, errors and compact outcome. Validate the
packaged extension in an editor host. Document remaining host and client gaps;
measure token usage and latency before making efficiency claims.
