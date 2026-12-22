# DevForge extension

**Search review:** `DevForge: Find and Replace` opens VS Code's native Find and Replace. On the experimental patched Code - OSS workbench, `DevForge: Review Current VS Code Search` opens a separate review of the completed native results. A person can inspect changes and confirm replacement in one file or all reviewed files; `ide_native_search_review` and `ide_native_search_status` provide the corresponding MCP request and compact outcome. The structured `find_replace` intent uses this review when it is available. Stock VS Code lacks the workbench hooks: there the intent opens native search and reports that review results are unavailable. Neither request applies a replacement without a local decision. Native search follows VS Code's exclusion and ignore settings; the native review also rejects private session paths and results outside the trusted project. The existing DevForge text preview remains available and uses a separate scanner and workspace edits; it does not share all native search semantics and can be slow on large projects. See [the workbench integration](../../integrations/vscode/workbench/README.md) for its scope and build status.

Install the VSIX in VS Code using **Extensions: Install from VSIX…**. Open a
trusted workspace, then run **DevForge: Open Workspace** from the command
palette. Choose a workspace document to review, edit and save; use headings
to navigate, read in a formatted view, switch to Edit and save. The search controls open VS Code's native Find and Replace with
the terms filled in. Opening search does not apply a replacement.

Run **DevForge: Start MCP Bridge and Copy Configuration** to start an opt-in,
loopback-only MCP endpoint. Its URL and bearer token are copied to the clipboard.
Add the URL and Authorization header to an MCP client that supports authenticated
Streamable HTTP. Client configuration formats differ; the copied JSON is a
starting point, not a claim that every client accepts that exact format. The
token is regenerated when the bridge stops and starts; copy the new config.
Use **DevForge: Stop MCP Bridge** to stop it. Treat the copied token as a secret.

Experimental paired stdio configurations are available through **DevForge: Copy
Paired Codex Configuration** and **DevForge: Copy Paired MCP Relay
Configuration**. After pairing, trusted single-folder local workspaces attempt
to restore their bridge automatically. New configurations use encrypted,
project-bound announcements; they reject ambiguous active windows. The pairing
key in the copied configuration is a secret. This is not per-client permission.
The upgraded stable relay also detects the registry for older paired
configurations. If no registry exists, older configurations use the legacy
last-publisher mechanism; copy a fresh paired configuration if needed.
From 0.1.13 onward the relay path is stored outside the versioned extension
directory. Copy an older paired configuration once more to migrate; subsequent
compatible extension updates preserve that entry point. Moving VS Code, changing
profiles or removing extension storage can still require re-pairing.

For Codex, run **DevForge: Copy Codex MCP Configuration** and add the copied
TOML entry to its configuration. For Claude Desktop, run **DevForge: Copy Claude
Desktop MCP Configuration** and merge the copied JSON entry into Claude's local
MCP server configuration. Restart or reload the client after updating its
configuration. These commands start the local bridge if necessary. Keep VS Code
open, and copy fresh configuration if the bridge restarts. The Claude connector
uses the runtime already included with VS Code; it downloads no libraries.

The current MCP tools discover capabilities, open the DevForge UI, request a
learning modal or guided Find and Replace, open native workspace search, request a document review, and
ask the IDE's existing reference provider for results. Document review waits
for the developer to save or cancel and returns a compact outcome. There is no
silent replacement, arbitrary command execution, cross-file rename or move.
`ide_route_intent` plans a supported visual/IDE action, while
`ide_execute_intent` dispatches it through the same user-controlled host methods.
`ide_select_model` recommends a model from profiles supplied in the request;
it does not verify those facts, contact a provider or run a model.
The guided Find and Replace presents the proposed terms and waits for the user
to choose whether to open the native search. Its MCP acknowledgement means the
guide was requested, not that a search or replacement was completed.

In VS Code, **Ctrl+Shift+Q** opens the DevForge editor view. On Windows with
Edge or Chrome, **DevForge: Open Standalone Search Guide** opens the separate
DevForge window. A global shortcut from another app is not implemented. Choose a workspace document there to read, navigate,
edit and save, or start a guided search. `ui_review_workspace_document` lets an
MCP client request a workspace plan or ADR review and receive the user's save or
cancel outcome. `ui_start_guidance` requests the guided search
experience over MCP and returns a request ID; `ui_guidance_status` reports its
state and eventual outcome. The standalone window is a first portable surface,
served by the running VS Code extension, and is not always-on-top. Its native
search button opens VS Code search; it does not apply a replacement.

The separate window includes developer traces in extension-development mode or
the separately packaged internal build.
It shows local guide counts and bounded review/replacement lifecycle events and
elapsed time; it does not include source text or file paths. It does not measure
model tokens, provider cost or accuracy. The trace is in process memory only.

Build the separate internal VSIX with `npm run vscode:package:internal`. Install
it into a separate VS Code profile or disable the customer extension first: both
builds register the same normal DevForge commands. In the internal build, run
**DevForge Internal: Open Workflow Diagnostics** to inspect editor-hosted
search-and-replace events. A SQLite database in VS Code's local workspace storage
keeps at most 200 events without search text, source, or paths when the extension
host supports `node:sqlite`. If unavailable, the view says history is in memory.
Earlier workspace-state records are left untouched and are not imported. This is diagnostic history, not a
durable workflow checkpoint or proof that a user saw a view. Tokens and cost are
not measured. Resumed workflows are not implemented.
The first deterministic native nudge warns when an editor-hosted replacement
preview skips files or is incomplete; it never applies changes. Choose to
review the preview, dismiss it, or hide this warning for the workspace. Reset
the preference with **DevForge: Reset Review Preferences**. The internal view
records the request and eventual outcome when available; requesting a VS Code
notification is not proof the person saw it. Other nudge rules remain unimplemented.

The internal command **DevForge Internal: Replay Preview Guidance** lets you
select a previously recorded, sanitized preview signal and compare what the
current incomplete-preview rule would do with guidance enabled or suppressed.
It is a deterministic simulation: it does not show the original prompt, edit
files, invoke an agent, measure tokens, or establish a measured baseline. Only
preview signals recorded by this version are available to replay.

`ui_review_instruction` asks the developer to review a proposed workspace rule
or memory. The separate window shows its scope and text, allows editing, and
returns the explicit approval or rejection; changed text is returned on approval.
It does not write a file, change a client memory, or grant access to later actions.
When approving, you can hide future proposals of that type in the current
workspace. A hidden request returns `not_presented`, not approval; it does not
authorize writing. Run **DevForge: Reset Review Preferences** to show rule and
memory proposals again. This first preference applies only to explicit instruction
review requests, not all documents or activities in other clients.

`ui_review_plan` presents a proposed plan supplied by an MCP client as Markdown.
The developer can navigate headings, edit, approve or reject it. Approval returns
edited text only when changed; it neither saves a file nor authorizes execution.
The plan preference is workspace-scoped and is reset by the same command.

`ui_present_document` accepts a versioned, correlated `plan` or `adr` signal
and opens the same local review component. The client must explicitly call it;
DevForge cannot infer every action in an external chat. A recent duplicate ID is
rejected within the bounded in-memory trace window; this is not durable replay
protection. Review traces record request ID, kind, phase and timing in local
process memory only. They exclude document text and paths, and can be inspected
using the developer toggle in the window. No model tokens or costs are measured.

Workspace review checks the source version and content before applying an
editor edit and saving. This is a best-effort precheck, not an atomic transaction
against simultaneous external changes. The VSIX contains its Svelte UI and
extension JavaScript; no npm install or library download is required to run it
inside the editor.

Theia VSIX compatibility and actual Codex and Claude Desktop client connections
have not yet been verified. The included connector has been tested through the
real VS Code extension host with an MCP client. See the repository documentation
for detailed setup, the separate experimental ChatGPT app, and limitations.

# Workspace replacement preview

In a trusted, single-folder local workspace, open **DevForge: Open Workspace**,
enter literal text and choose **Preview changes**. Optionally enter a
project-relative file or folder, then refresh. Navigate the affected files,
compare before and after, and explicitly confirm the group to apply it. Edits
use VS Code's workspace edit and remain unsaved unless editor settings save them.
Open native Find and Replace from the same view for VS Code's search features.

The connected MCP tool `ide_preview_workspace_replace` requests a review in the
separate DevForge window. It returns a request ID before scanning; the person
chooses **Preview changes**, then may confirm application. The assistant can
query `ide_workspace_replace_status` with that request ID. Neither MCP tool
authorizes a scan or applies changes. **DevForge: Find and Replace** opens the
separate window for a local request; select the replacement option to use this
review. The original embedded review also remains available.

The review is bound to the trusted, single local project that was open when it
was requested. Switching project cancels a pending review. The separate window
uses a host-neutral review lifecycle and a VS Code implementation for scanning
and editing. A connected client still needs the paired bridge started. Actual
An installed Codex app-server was exercised against an isolated VS Code host
using simulated local decisions. The separate review was also exercised using
fixture data. A Codex desktop or CLI chat driving the visible window and a full
VS Code process restart are not yet verified.

Search is case-sensitive literal text only, and scans workspace files of up
to 10 MB each. Previewing is bounded to 10,000 matches and 50 million characters
of affected before/after text. `.git`,
`node_modules`, binary, non-UTF-8 and private `.ai` chat, session, run and
experiment files are excluded. If a scan hits its limit or encounters
an inaccessible or oversized file, application is disabled; narrow the scope.
No regex, semantic rename, individual-match selection, benchmark, or guarantee
of unsaved-file persistence is provided. An editor document changed since the
preview invalidates the entire group; preview again. Outside processes may race
editor events, so inspect the changes and use version control as usual.
The implementation uses VS Code's documented
[`findFiles`, document, and workspace edit APIs](https://code.visualstudio.com/api/references/vscode-api)
and its [workspace search command](https://code.visualstudio.com/api/references/commands).
