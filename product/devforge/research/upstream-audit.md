# Upstream audit — 2026-12-03

## Codex and VS Code recheck — 2026-12-05

- [Codex MCP configuration](https://learn.chatgpt.com/docs/config-file/config-reference)
  documents stdio server commands, working directories and environment variables.
  An installed Codex app-server was tested against the project-bound relay in an
  isolated VS Code host. This does not prove every desktop chat uses the same
  server working directory.
- [VS Code activation events](https://code.visualstudio.com/api/references/activation-events)
  describe `onStartupFinished`; [workspace trust](https://code.visualstudio.com/api/extension-guides/workspace-trust)
  describes the trust checks and grant event. The bridge uses these APIs after
  initial pairing; actual full process restart remains to be verified on a profile
  with persistent test storage.
- [VS Code search API discussion](https://code.visualstudio.com/updates/v1_92#_search-apis)
  describes `findTextInFiles` as a proposed API. The installed stable VS Code
  declarations do not expose it. DevForge uses `findFiles` and document APIs;
  it must not claim its search shares all native search semantics.

## Bridge and plugin recheck — 2026-12-04

- [OpenAI plugin packaging](https://developers.openai.com/plugins/build/plugins)
  documents separate plugin manifests and MCP server configuration, including
  local marketplaces. DevForge's VSIX is not itself an assistant-side plugin;
  that package and an actual desktop installation test remain outstanding.
- [OpenAI desktop-only plugin submission](https://developers.openai.com/plugins/deploy/desktop-only)
  documents stdio servers and an approved-partner requirement for public local
  MCP submissions. A local development test is not a public listing.
- [VS Code SecretStorage](https://code.visualstudio.com/api/references/vscode-api#SecretStorage)
  supplies the host API used for the local pairing key. The copied client config
  also contains that key and must be treated as a secret. Secret storage alone
  does not establish per-client grants or workspace isolation.
- [MCP security guidance](https://modelcontextprotocol.io/docs/2025-11-25/tutorials/security/security_best_practices)
  discusses local server, proxy and session risks. The current paired relay is
  a single-publisher development mechanism; client identity, revocation,
  multi-window isolation and replay resistance remain open engineering work.
- [Claude Desktop local MCP servers](https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop)
  documents local extension packaging; this does not demonstrate that DevForge
  has been installed or exercised in Claude Desktop.

Inspected current official documentation, GitHub source and installed npm package
declarations. Claims below distinguish observed APIs from runtime verification.
Dependency versions are pinned by the root package-lock.json. The experimental
Code - OSS integration now includes a patch with upstream source context; its
MIT license and pinned revision are recorded in `integrations/vscode/workbench`.
Other reference implementations below have not been copied into DevForge.

| Source | Verified observation | DevForge decision |
| --- | --- | --- |
| [Theia extension guide](https://theia-ide.org/docs/authoring_extensions/) | Native frontend/backend modules and dependency injection are extension mechanisms | Compose an app and extension; no fork |
| [Theia MCP source](https://github.com/eclipse-theia/theia/tree/cc6b386dc4eeab2348ce11da5b82007460eb5918/packages/ai-mcp-server) | MCPFrontendContribution, frontend RPC delegation, SDK Streamable HTTP at `/mcp`; tool names receive delegate suffixes, args become JSON strings, frontend results become text content | Reuse transport and contributions; add fail-closed authentication guard |
| Installed Theia 1.77.1 `monaco` declarations/source | Native language-feature registries expose rename/reference providers; models support version IDs and undoable edits | Invoke existing providers; reject unsupported edit types |
| [Theia issue 17668](https://github.com/eclipse-theia/theia/issues/17668) | Open proposal to expose warm language-server intelligence to AI, not proof that all listed operations ship | Treat as motivation; do not count its proposed features as implemented |
| [VS Code built-in commands](https://code.visualstudio.com/api/references/commands) and [API](https://code.visualstudio.com/api/references/vscode-api) | `vscode.executeDocumentRenameProvider`, `vscode.executeReferenceProvider`, workspace edit APIs exist | VS Code extension uses references and workspace edits; semantic rename is not implemented there |
| [LSP 3.17](https://microsoft.github.io/language-server-protocol/specifications/lsp/3.17/specification/) | Rename, references, versioned document edits and will/did-rename file flows are distinct capabilities | No import-update guarantee from a filesystem move; support must be negotiated |
| [MCP SDK documentation](https://modelcontextprotocol.io/docs/sdk) and installed SDK 1.32.2 | Official TypeScript SDK supports discovery, transports, tool results and an in-memory transport | Use the SDK for tests and the VS Code local bridge; the Theia adapter uses Theia's server |
| [JetBrains MCP docs](https://www.jetbrains.com/help/idea/mcp-server.html) | Bundled IDE server, explicit enabling and client configuration; native IDE tools are documented | Product/security reference only; no binary or source integrated |
| [Serena](https://github.com/oraios/serena/tree/46f5dca7a0847be965bee988b4efa3ca14cedb3b) | Semantic toolkit uses existing language tooling; current LICENSE splits application GPL-3.0-or-later and SolidLSP MIT | Learn capability design; do not embed or start a second language server |
| [BifrostMCP](https://github.com/biegehydra/BifrostMCP/tree/366af89e937be9b97b6c08075b58389b876b4bfe) | README describes VS Code semantic tools; license API reports AGPL-3.0 | Reference only; no copied code or dependency |
| [VS Code LSP MCP Bridge](https://github.com/AlwaysHC/vscode-lsp-mcp-bridge/tree/653163cae91d329f21c75242bebbe58b6c2745cf) | VS Code language-provider bridge source/README; license API reports MIT | Reference only, not validated in Theia |

The Theia source review above used master commit
`cc6b386dc4eeab2348ce11da5b82007460eb5918`; installed release declarations and
runtime builds use **1.77.1** and were separately checked. These are not asserted
to be the same revision. Documentation can advance; recheck on upgrade.
The published `@theia/core@1.77.1` npm metadata identifies gitHead
`30110040ad492edb4838e563947ecc7042139ae0`; the corresponding source is available
at https://github.com/eclipse-theia/theia/tree/30110040ad492edb4838e563947ecc7042139ae0.

## Licensing findings

- Theia installed packages declare `EPL-2.0 OR GPL-2.0-only WITH
  Classpath-exception-2.0`. Evaluate EPL distribution/source obligations when
  distributing a composed browser IDE. Keep notices and offer corresponding
  covered source. No upstream Theia files are modified in this scaffold.
- MCP SDK 1.32.2 includes an MIT license, copyright Anthropic, PBC. Code-OSS's
  repository license is MIT; this does not license Microsoft's branded binaries,
  marketplace or proprietary extensions. None are bundled here.
- Current Serena is **not uniformly MIT**. Its root LICENSE explicitly identifies
  GPL-3.0-or-later application code, MIT SolidLSP, and a last-MIT cutoff at
  `74c38a65f03fc0764d7ee4b3016ef6a07572ed64` (v1.7.0). No Serena code is used.
- JetBrains docs are a behavior reference. A queried `JetBrains/mcp-server`
  license endpoint returned 404; no license for copying that implementation is
  inferred. The IDE's separate terms remain applicable.
- DAP, Tree-sitter and Open VSX are architectural references, not added execution
  engines or redistributable extension selections in this slice. No license or
  compatibility claim is made for unselected extensions.
- Original DevForge code uses MIT as the initial permissive OSS license.
  OSS contracts/adapters and proprietary services are separate concerns;
  a repository split does not remove upstream obligations. There is no legal
  clearance claim for a commercial distribution.

See THIRD_PARTY_NOTICES and the generated dependency inventory. An inventory is
not a complete legal review or vulnerability audit. Future release engineering
must package full transitive notices, exact corresponding source locations and
an SBOM for the delivered artifact and selected extensions.
