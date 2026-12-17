# Connect an assistant to DevForge

DevForge's VS Code extension exposes a local, authenticated MCP endpoint. The
assistant can discover workspace documents and request that a plan or ADR be
opened for review. The developer reviews and saves or cancels in VS Code. An
assistant may use the tools when prompted; automatic tool selection depends on
the client and its instructions and is not guaranteed by the extension.

Install the VSIX, open a trusted local workspace in VS Code and keep VS Code
open. The connection's port and bearer secret change when the bridge restarts.
The original connection configurations require a fresh copy; the experimental
paired relay can discover a restarted bridge after it is started again. Copied configuration
contains a secret. Do not post it or commit it to a repository.

## Codex desktop and CLI

The local `devforge-assistant` Agent Plugin is available from this repository's
`devforge-local` marketplace. Its bundled JavaScript relay requires Node.js on
the machine; no JavaScript packages are downloaded at runtime. The internal
editor's **DevForge: Pair Assistant Plugin** command asks for local approval,
starts the bridge and associates the plugin with the currently open trusted
single-folder project. Then start a new Codex chat: existing chats may not load
newly installed plugins. The current connection is pinned to that one project;
it does not infer a different chat's project. A conflicting existing pairing
is not overwritten. Keep the editor open while using its tools.

The next internal build records the paired editor executable in the private
connection file. If no matching bridge is running, its assistant relay can
launch that editor on the paired project and wait for the bridge. It fails
closed for multiple matching hosts. Existing matching pairings are upgraded
when the paired editor restores its bridge. Launch and foreground behavior
depend on the operating system and have not yet been demonstrated end to end.
Clients that initialize all enabled plugins when a chat starts may launch the
paired editor at that point. Startup is bounded and may exceed a client's MCP
initialization timeout; it is not yet a verified on-demand launcher.

`ide_open_assisted_search` opens native Find and Replace for the person to
enter the values. `ide_wait_native_search_review` waits locally for a review
and returns its file and match counts; `ide_native_search_active` discovers an
already-open review. The assistant can then request consent to audit evidence
and return advisory concerns. The visible DevForge Assist frame and guidance
are deterministic UI; an assistant report is labeled separately. These new
tools and the Assist frame are implemented but not yet demonstrated in a live
assistant conversation.

The local pairing file contains a shared bridge credential. On Windows the
editor creates a directory restricted to the current account, administrators
and SYSTEM before writing it; on other platforms it requires private POSIX
permissions. This is not individual assistant authentication. A real installed
Codex app-server in an isolated profile has discovered the plugin, invoked the
editor tools and received a result. A live model conversation and ChatGPT
Desktop remain unverified.

For experimental pairing, run **DevForge: Copy Paired Codex Configuration** and
add the copied TOML to the user's configuration without removing other entries.
Restart Codex. After pairing, trusted single-folder workspaces attempt to restore
the bridge on startup. The installed Codex app-server was tested in an isolated
profile; a desktop chat and complete VS Code process restart remain unverified.

In VS Code run **DevForge: Copy Codex MCP Configuration**. Add the copied TOML
to Codex's user configuration, preserving any existing server entries. Reload
or restart the client as needed. This config uses the documented local HTTP
MCP settings and extends the tool timeout for a human review. Ask Codex, for
example: “Use DevForge to open `docs/plan.md` for me to review.”

Reference: [Codex MCP configuration](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)
and [configuration reference](https://learn.chatgpt.com/docs/config-file/config-reference).

## Claude Desktop

For experimental pairing, run **DevForge: Copy Paired MCP Relay Configuration**
and merge its `devforge` entry into the existing local Claude Desktop config.
The bridge attempts to restore after restarting VS Code. Claude Desktop has not been tested.

In VS Code run **DevForge: Copy Claude Desktop MCP Configuration**. Merge the
copied `devforge` entry into Claude Desktop's local MCP configuration; preserve
your other entries. Restart Claude Desktop and ask it to use DevForge to review
the workspace plan. The packaged stdio relay uses VS Code's existing runtime,
so it does not download a runtime or libraries. Keep VS Code and the bridge
running. This is a local-server configuration, not Claude's cloud-hosted
remote connector: a cloud connector cannot reach your loopback address.

See [Claude Desktop local MCP servers](https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop)
and [remote connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp).
Claude Desktop itself was not available for an end-to-end test on this machine.

## ChatGPT

ChatGPT's in-chat app is a separate integration surface. Its custom app flow
uses a reachable MCP service or a supported secure tunnel; the VS Code
extension's loopback endpoint cannot simply be pasted into ChatGPT. The app
also needs an MCP Apps UI to render the review inside chat. Do not expose the
local IDE endpoint directly to the internet. Follow the separate ChatGPT app
[draft review example](chatgpt-app.md) and its verification status before connecting it.

References: [MCP server and UI quickstart](https://developers.openai.com/plugins/build/app-quickstart),
[secure MCP tunnels](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels),
and [desktop-only plugins](https://developers.openai.com/plugins/deploy/desktop-only).

## What the IDE tools do

In the internal build, select the **DevForge MCP** status item to toggle the
developer diagnostics window. The patched workbench moves only the identified
DevForge diagnostics webview; if it cannot create the separate window the
extension reports an error instead of silently leaving the panel in a tab. It
displays local bridge state and request counts,
recognized MCP tool names, structured tool statuses, transport outcomes,
monotonic request timing, native review and replacement events, and UTF-8 byte
counts for request bodies and structured results. These byte counts are not
model tokens or the complete response on the wire. A tool's structured status
and the HTTP transport outcome are separate events; an HTTP 200 does not mean
the tool succeeded. Known failure codes get an explanation; when no structured
result or specific cause is observed, the UI says so. Activity is stored locally in a bounded
SQLite history when available. It does not save tool arguments, source text,
paths or credentials. The shared bridge key cannot identify which assistant
client made a call; HTTP delivery is not evidence that a tool succeeded. The
current instrumentation cannot measure model tokens, provider cost or actual
savings, and must not be presented as doing so. It also cannot observe errors
in the assistant relay before a request reaches the editor bridge. The window
labels this source as not reported; inspect the client error for those failures.
The separate-window command has returned success in a local MCP request, but its
actual appearance has not yet been visually confirmed.

- `ide_native_search_evidence` requests paged before/after matches for the
  current native review revision. The local person must first consent to sharing
  matching source text and paths. `ide_native_search_submit_review` records an
  assistant's advisory findings against the same unchanged revision; the tools
  reject stale or incompletely read evidence. A reported review is not approval
  and does not establish correctness. The local user still decides whether to
  continue and must confirm the native replacement. The current local bridge
  uses a shared pairing credential and does not authenticate individual models.
- The extension contributes a VS Code MCP server definition while its local
  bridge is running in a single trusted workspace. VS Code can discover the
  definition through its [MCP integration API](https://code.visualstudio.com/api/extension-guides/ai/mcp).
  Actual discovery and calls from a Copilot chat have not yet been demonstrated.
- `ide_native_search_review` requests a native VS Code search and opens the
  reviewed results in a separate VS Code window when the experimental patched
  Code - OSS workbench is running. `ide_native_search_status` returns the local
  decision and compact outcome. A person must confirm replacement locally.
  Stock VS Code does not expose the workbench hooks required by this flow, so
  the tool reports unsupported there. A real editor test covers per-file and
  all-file approval on a disposable project copy. In an isolated protocol test,
  the installed Codex app-server discovered the bridge, requested native review
  and received its cancellation status. This did not run a model or demonstrate
  a call from a Codex or ChatGPT desktop conversation.
- `ide_preview_workspace_replace` requests a separate-window review for a
  literal find and replace. The assistant gets a request ID, not approval; the
  user chooses to scan and then may apply. `ide_workspace_replace_status` takes
  the request ID and reports compact progress, affected paths and outcome.
  This flow has been exercised in an isolated VS Code host using an MCP client
  and simulated surface decisions. An installed Codex app-server also issued
  the request and retrieved the result from the isolated VS Code host. The
  separate window was exercised visually with fixture data; actual Codex
  desktop/CLI chat use still requires verification. Status includes `termsChanged` if the
  person changed the requested terms; it does not return those terms or file
  contents to the assistant.
- `ui_present_document` accepts a versioned `plan` or `adr` signal with a fresh
  UUID, title, Markdown content and optional workspace name. The separate review
  returns the same request ID and the decision, plus text only when edited. An
  assistant must explicitly invoke it; installing the VSIX alone does not
  intercept plans in other clients. The user may opt out of future reviews of
  that type in the workspace, producing `not_presented`, not approval.
- `ui_review_plan` sends a proposed plan as bounded Markdown to the separate
  DevForge window and waits for the person's approval or rejection. It returns
  edited text only when changed; approval neither writes a file nor authorizes
  execution. The user can hide later plan reviews for this workspace and can
  restore them with **DevForge: Reset Review Preferences**. A hidden review
  returns `not_presented`, not approval.
- `ide_list_review_documents` lists up to 50 Markdown and text workspace paths.
- `ide_review_workspace_file` opens an existing workspace-relative file for a
  local user decision; specify the workspace folder for a multi-root workspace.
- `ide_review_document` accepts a local file URI for clients that already have one.

The review result is compact and reports save or cancellation and whether the
document changed; it does not return the edited document. Saving rechecks the
source version and content, but does not lock out simultaneous external writes.
Ask the client to read the file afterward when it needs the revised content.

In extension-development mode or the internal build, the separate window's **Developer trace** toggle shows the bounded in-memory
review lifecycle: requested, renderer-acknowledged presented, and final outcome
or error, with request ID and elapsed time. It does not record document text,
paths, tokens, model cost or arbitrary assistant activity. The trace is not
persisted and the 200-event bound means duplicate-ID detection is not durable.

## Agent plugin and bridge status

The local assistant plugin and the manually copied configurations use a paired
relay to discover an authenticated running DevForge host. The paired relay reads
an AES-GCM encrypted endpoint announcement. Its pairing key is held by VS Code's
secret storage and copied into client configuration. Treat that configuration
as a secret: anyone with it can access this local bridge. This is not per-client
authorization. Newly copied configurations select an encrypted announcement
matching the client's working directory and fail closed if multiple live windows
match. The upgraded stable relay also discovers the registry for older paired
configurations. If no registry is present, those configurations retain the
legacy last-publisher behavior. Older versioned relay paths may require recopying.
After initial pairing, trusted single-folder local workspaces attempt automatic
startup. A full VS Code process restart has not been verified: this machine's
isolated test profile used in-memory storage while other VS Code windows were open.
Starting with 0.1.13,
the relay entry point lives in stable extension storage; compatible updates
switch content-addressed relay assets while preserving that entry point. A
configuration copied from 0.1.12 or earlier must be recopied once to migrate.
Moving VS Code, changing profiles, deleting extension storage, or changing its
runtime executable can still require re-pairing. Live desktop conversations,
project switching, and packaging a runtime for a turnkey public release still
need end-to-end validation or implementation.

OpenAI documents both [desktop-only plugins](https://developers.openai.com/plugins/deploy/desktop-only)
and [Secure MCP Tunnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels)
for different deployment contexts. They have different installation and access
requirements; desktop-only public submissions currently require approved-partner
access. Tunnel availability depends on the user's organization and workspace.
Do not assume either route is configured or expose the local IDE endpoint publicly.

### Internal measurements in MCP Apps hosts

The internal editor registers `ide_developer_measurements` and the
`ui://devforge/measurements-v1.html` MCP Apps resource. The tool returns a
bounded, read-only snapshot from the paired editor; it excludes paths, source,
search terms, credentials, and prompt contents. The component requests a fresh
snapshot when its Refresh button is selected. Its counters are since editor
startup; the latest result excludes the measurement tool itself. It does not
measure model tokens, provider cost, baseline savings, or relay failures before
the editor receives a request. The structured tool result remains usable by
clients that do not render MCP Apps.

The local relay can discover the tool, fetch the resource, and return real
measurements. Rendering and Refresh inside a particular ChatGPT or Codex host
must be verified in that host; registration alone does not establish support.
See [OpenAI MCP App UI documentation](https://developers.openai.com/plugins/build/chatgpt-ui)
and the [MCP Apps overview](https://modelcontextprotocol.io/extensions/apps/overview).


### Internal diagnostic history

In an internal build, hover over **DevForge MCP** in the editor status bar to see the latest editor and assistant relay observations, connection counts and local history state. Values have timestamps and may refer to different calls. A pending write has not yet been confirmed saved; an unavailable or failed history means not all events are durable. The tooltip refreshes while the extension runs.

A paired assistant may call `ide_developer_diagnostic_events` with `limit` (1–50, default 20) and `offset` (0–199) to read recent bridge metadata, newest first. The shared `runId` correlates editor-side and relay-side observations when relay reporting succeeds. The SQLite store retains up to 200 events total, including non-bridge events; pagination is over the currently retained bridge events and can shift as new events arrive. Results do not include source, search terms, paths, prompts or credentials. The history state reports unavailable or failed persistence; events still in memory must not be described as saved. Relay HTTP status describes transport, not whether the IDE operation succeeded. This interface is only exposed in the internal build.

Model token usage, provider cost and savings are unavailable unless a client supplies verified usage and a comparable baseline. Request and response byte counts are not token counts. A disconnected relay cannot report a measurement to the editor; check the relay process errors for that failure.


### Guided native search handoff

The assistant requests `ide_open_assisted_search`; DevForge opens native Search and the guidance window. The user supplies or edits the values and starts the preview. The assistant can use `ide_wait_native_search_review` to wait for the editor's review-ready event; a closed guide reports cancellation instead of waiting for the timeout. A review initiated from native Search is handled by the same ready event. The response contains the review ID and revision for evidence and advisory audit; local consent is still required to share the evidence, and local approval controls native application. A workspace change interrupts the wait. A bounded timeout still applies when neither event occurs.

The event handoff does not itself perform an audit or approve changes. The stock VS Code extension-host integration test uses a simulated patched-workbench contract; it does not establish actual native apply behavior. Import-aware file moves and token-savings comparisons remain separate, unverified capabilities.
