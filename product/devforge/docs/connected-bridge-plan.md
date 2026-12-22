# Connected bridge implementation plan

The connected search workflow and its reusable review lifecycle live on
`feature/connected-search-review`. This plan builds on that work. Do not call
the result turnkey until an actual Codex client and the visible review have
been exercised together.

1. **Project-bound discovery.** Each trusted VS Code window publishes its own
   authenticated, encrypted local endpoint with its canonical workspace root.
   A paired relay selects the most specific workspace containing the client
   working directory. No match or multiple live matches at the same specificity
   fail closed. Upgraded stable relays detect the registry for older paired
   configurations; if it is absent, legacy routing is single-publisher. Verify process working-directory
   behavior in Codex desktop and CLI rather than assuming it.
2. **Lifecycle and visibility.** Once the user has paired a client, restore the
   bridge on startup in trusted local workspaces, remove this window's own
   announcement on clean shutdown, and report startup failures. A status bar
   indicator shows the local host state and explicitly labels unmeasured
   token/cost statistics. Never claim an assistant is connected just because
   the local listener is running.
3. **Connection and verification.** Preserve existing client configuration and
   provide a new paired configuration when upgrading. Test two independent IDE
   hosts, ambiguity, stale entries, workspace switching, endpoint rotation,
   existing clients, and a real Codex CLI/desktop request with an actual local
   decision and returned outcome. Keep credentials out of logs and repository.
4. **Search scalability.** Preserve the incomplete-preview safety boundary.
   Replace arbitrary scan ceilings with bounded streaming, cancellation and
   paginated results only when completeness and stale-file detection remain
   testable. Native search APIs and excludes must be compared against actual
   VS Code support; opening native search does not expose its results.
5. **Organization.** Treat future generated-file organization as a separate,
   previewed and configurable operation. Do not move user files or hide project
   content merely to enforce a scaffold.

The requested spacious surface can be a full VS Code editor view or a separate
window; it needs to be dismissible and easy to reopen. Ctrl+Shift+Q in VS Code
opens the DevForge view. A shortcut while a different desktop application has
focus requires a separate system-level shortcut provider; VS Code keybindings
do not implement that behavior. That provider and conflict handling are not
implemented. Future project-relationship graphs should represent explicit,
scoped directional permissions and workflow dependencies; they do not grant
access or satisfy a workflow step merely by drawing a connection. Search and
replace remains the first workflow to prove before generalizing the catalog.

References: [VS Code activation events](https://code.visualstudio.com/api/references/activation-events),
[workspace trust](https://code.visualstudio.com/api/extension-guides/workspace-trust),
[VS Code API](https://code.visualstudio.com/api/references/vscode-api), and
[Codex MCP configuration](https://developers.openai.com/codex/mcp/).
