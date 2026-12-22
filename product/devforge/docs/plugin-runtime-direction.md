# Plugin and runtime direction

DevForge's target is a separate, reusable interaction component with its own
signal and experience lifecycle. The VS Code extension is one host and engine
adapter, not the product boundary. See [interaction fabric](interaction-fabric.md)
for the component boundaries, guided workflow and current host limitations.

DevForge should meet developers in a familiar IDE, let an AI invoke native
capabilities through MCP, and bring clear, interactive guidance to the foreground.
The user can review and edit a plan or ADR, navigate a series of files or
questions, and choose what to save or apply. AI feedback should be compact and
include whether the user changed anything, with content requested only when needed.

## Proposed layers

1. **IDE plugin:** uses the host's real commands, document models and language
   providers. It owns workspace identity and the connection to the visual UI.
2. **Local MCP bridge:** lets external clients such as Codex and Claude request
   registered actions and retrieve structured outcomes. A client connection does
   not imply IDE control without authentication, workspace binding and consent.
3. **Shared contract:** versioned, bounded data for capabilities, guided steps,
   documents, user decisions and outcomes. The AI requests an intent; each host
   reports actual success, failure or unsupported status.
4. **Visual components:** a Svelte-based renderer for initial learning and review,
   document review, help and changes, backed by a host-controlled component
   catalog. Svelte is a UI framework, not the process fabric or MCP transport.
5. **Adapters:** the VS Code extension and native Theia adapter; Theia
   can host compatible VS Code extensions or supply a native adapter where its
   APIs differ. No cross-host compatibility is claimed without runtime tests.

The VS Code extension and bundled Svelte UI now exist, with the tested scope in
[VS Code validation](vscode-validation.md). A2UI and specific Codex/Claude
client integrations require separate end-to-end tests; clients may support MCP
differently.

During local testing, after one client disconnected, a second new MCP session
received an HTTP 500 because the Theia server reported it was already connected
to a transport. Reconnection and multiple clients therefore remain blockers for
the shared-bridge goal; do not advertise them as working.

## Guided actions

Actions are bounded, typed and allowlisted: for example, open a workspace search,
prepare a literal replacement, present a specific document, or reveal a known
editor location. They call actual IDE services and surface visible progress.
They do not execute arbitrary model-provided JavaScript, impersonate user
clicks, or imply an operation succeeded merely because a panel opened. The
host validates schema, scopes the workspace and reports outcomes. The developer
can pause, dismiss, edit, approve or reject as appropriate.

Actual workspace-wide search and replacement needs native host integration,
coverage of file inclusion/exclusion and dirty documents, preview, explicit
approval, version safety and meaningful partial-failure reporting. The present
literal operation applies to a single loaded document.

## UI host constraints

Svelte can build a reusable UI bundle, but the host supplies its surface and
message transport. VS Code's supported extension APIs include webview panels,
views and standard dialogs. A webview panel occupies an editor surface; a
custom viewport-wide modal over the native workbench is not a documented
general-purpose extension surface. A modal *inside* the webview is possible;
equivalence to a true workbench overlay requires verification or a custom
distribution. Theia's native extension system can provide its own workbench
dialog. Preserve the same intent and component design while acknowledging each
host's real UI capabilities.

The VS Code extension bundles Svelte components and uses the host message
channel; it does not require SvelteKit or an additional web server to draw the
UI. Validate messages on both sides; do not interpolate untrusted content into
executable HTML. Accessibility, usability and behavior across hosts still need
broader testing.

## Next validation gates

- Verify specific external MCP clients can connect to the VS Code bridge and
  receive the outcome of a real review in the intended workspace.
- Verify native search/replace, document versions, saves, conflicts and undo in
  a real VS Code-derived host; test the same extension on Theia separately.
- Evaluate the Svelte component bundle in a webview and Theia host, including
  keyboard navigation, focus, theme and screen-reader behavior.
- Prototype multi-document review with per-file state and honest partial results.
- Measure tool schemas, calls and model tokens before claiming savings.

References: [VS Code webviews](https://code.visualstudio.com/api/extension-guides/webview),
[extension hosts](https://code.visualstudio.com/api/advanced-topics/extension-host),
[MCP integration](https://code.visualstudio.com/api/extension-guides/ai/mcp),
[Theia VS Code extensions](https://theia-ide.org/docs/authoring_vscode_extensions/),
and [Svelte documentation](https://svelte.dev/docs/svelte/overview).
