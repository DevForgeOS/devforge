# Experimental MCP Apps draft review

`apps/chatgpt-app` is a separate, local, stdio MCP Apps example. It is an
experiment, not a ChatGPT or Codex plugin installation or a connection to the
VS Code workspace. An MCP client can call `review_draft` with a title and a
draft of up to 20,000 characters. Compatible MCP Apps hosts may render the
associated HTML resource as a review editor with a heading outline. When the
person explicitly chooses **Share reviewed draft**, the UI asks the host to
include the text and a changed flag in model context. The host controls whether
and when that context is used. The example does not save or read workspace
files, initiate a new conversation turn, or connect to the IDE.

From `apps/chatgpt-app`, run `npm ci --workspaces=false`, `npm run build`, and `npm test`. Launch
the server with `node server.mjs` as a local stdio MCP server; stdout is reserved
for the MCP protocol. The HTML bundle contains the official MCP Apps client
bridge and has no runtime package fetches. Development installs require npm.

The local tests use the official MCP SDK in-memory transport to inspect tool
and UI-resource registration, structured content and input bounds; a second
test launches the server as a real stdio subprocess. No actual
ChatGPT or Codex UI host has been tested. A generic MCP client may see the tool
but not render its UI; `ui/update-model-context` support depends on the host.

ChatGPT web custom MCP plugins need a publicly reachable HTTPS service or an
[OpenAI Secure MCP Tunnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels);
this stdio example provides neither. Do not expose it publicly without an
authenticated, isolated service design. Desktop-only plugin publication is
[limited to approved partners](https://developers.openai.com/plugins/deploy/desktop-only).
Codex's direct MCP configuration may launch stdio servers, but this example's
UI rendering and context delivery have not been verified in Codex.

References: [MCP Apps SDK](https://github.com/modelcontextprotocol/ext-apps),
[OpenAI MCP Apps UI guide](https://developers.openai.com/plugins/build/chatgpt-ui),
and [Codex MCP configuration](https://learn.chatgpt.com/docs/extend/mcp?surface=cli).
The pinned `@modelcontextprotocol/ext-apps` SDK is MIT licensed; its bundled
dependencies require their own license notices when distributing the bundle.
