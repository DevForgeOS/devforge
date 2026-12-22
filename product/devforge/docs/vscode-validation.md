# VS Code extension validation

The VSIX is a first working slice of DevForge, not the complete product. Its
original Svelte interface is displayed in a VS Code webview editor. On Windows,
the separate browser-app window also presents document and instruction reviews;
it is not an always-on-top overlay.

## Verified locally

- The bundled VSIX was installed into an isolated extension directory with
  VS Code 1.107.1. The installed package was then loaded in a separate VS Code
  extension-host test workspace and profile.
- The host test activated the extension, checked its registered commands,
  exercised the editor's reference provider, opened a review, submitted a
  simulated webview save event and verified the file was saved to disk. It
  opened native workspace search and initialized and called the authenticated
  MCP endpoint in the real extension host.
- The compiled Svelte interface was also exercised in a local browser harness
  with a simulated editor API. This covers its modal and edit interactions,
  but is not an end-to-end test of an actual webview message round trip.
- For version 0.1.1, the browser harness exercised the contextual tooltip,
  KnowledgeDrop step navigation, and a simulated host-triggered guided-search
  dialog. Its Open native search button sent the expected terms to the mocked
  editor API. The installed VS Code host separately tested the MCP request,
  verified that requesting guidance did not edit the file, and invoked native
  workspace search. The full MCP-to-real-webview-to-native-search sequence was
  not automated end to end.
- The repository test suite includes real MCP SDK clients, reconnection, bearer
  authentication, origin checks and token rotation.
- Version 0.1.2 tests a workspace-relative MCP review request and cancellation
  in the real extension host. It also launches the generated Claude stdio
  command with VS Code's executable and initializes through the local bridge.
  This uses a test MCP client; it is not a test of Claude Desktop itself.
- Version 0.1.4 tests a standalone guided-search signal through the real VS Code
  extension host and MCP endpoint. Simulated local UI events invoke the real
  native search command and the correlated outcome is read over MCP. Separately,
  a real browser exercised the standalone page against a local test host through
  all three steps. The actual browser-app launch and the browser-to-real-VS-Code
  click path were not automated together.
- Version 0.1.6 opens the separate window without an editor input prompt. A real
  browser connected to an isolated VS Code extension host displayed a workspace
  document, edited it, and saved it through VS Code; the file and compact result
  were verified. Automated host tests separately exercised the MCP request,
  authorization, save, cancel and conflict checks. The complete real-client
  Codex/Claude/ChatGPT-to-UI flow has not yet been validated.
- Version 0.1.7 tested rule and memory proposals through an MCP test client in
  an isolated real extension host, with simulated local decisions. Separately,
  a browser connected to that host displayed a rule proposal, edited it, and
  returned the changed text after a local approval. This does not write a rule
  or update a client memory. No external AI client was used in that visual test.

## Boundaries and next work

The local endpoint is opt-in, bound to loopback, authenticated with a random
bearer token, and rejects browser origins. A user should keep its configuration
secret. The document review requires a trusted workspace and checks file scope,
version and content before saving. Those checks are not atomic against external
writes. The endpoint is not a multi-user isolation boundary.

Find and Replace opens the native VS Code view with the requested terms; it does
not apply replacements. Reference results depend on installed language
providers. Multi-file review, semantic rename, file moves with import updates,
arbitrary scripted editor actions, full A2UI interoperability, and demonstrated
token savings are not implemented in this extension. Specific Codex and Claude
client connections have not been verified.

Theia's VS Code-extension compatibility varies by API and has not been tested
for this VSIX. A trial of adding its plugin host to the existing app failed to
build on Windows due to an unresolved `@vscode/windows-ca-certs` dependency;
those trial dependencies were removed to preserve the existing Theia build.
The existing Theia adapter is a separate implementation.
