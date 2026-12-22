# DevForge

AI reasons about intent; DevForge executes established engineering operations.

DevForge now includes an installable VS Code extension alongside the initial
Theia adapter. Both aim to reuse the editor's existing providers rather than
start duplicate language servers. This is an early local prototype, not a hosted
multi-tenant service.

## VS Code extension

Build the bundled VSIX with `npm ci`, `npm run vscode:build`, then
`npm run vscode:package`. Install the built VSIX using **Extensions: Install
from VSIX…** in VS Code. Open a trusted workspace and run **DevForge: Open
Workspace**. The VSIX contains the Svelte UI and host bundle; the installed
extension does not download libraries at runtime. See the
[extension instructions](apps/vscode-extension/README.md) and
[validation notes](docs/vscode-validation.md).

The VS Code extension presents document review, learning and native Find and
Replace, with an opt-in local MCP endpoint. An experimental Code - OSS
workbench integration adds a separate review of native search results, including
confirmation for one file or all reviewed files. It requires the patched
workbench; the VSIX alone does not add this review to stock VS Code. See
[native search review](integrations/vscode/workbench/README.md) for the tested
flow and build limits. Theia and Codex/Claude desktop integration remain to be
tested end to end.

In VS Code, **Ctrl+Shift+Q** opens the DevForge editor view. On Windows with
Edge or Chrome, **DevForge: Open Standalone Search Guide** opens the separate
window. Choose a workspace document to read, navigate, edit and save, or start
a guided search. A replacement request can also open a separate preview with
file navigation, explicit confirmation, and an editor-content verification
outcome. MCP clients can request it with `ide_preview_workspace_replace` and
poll `ide_workspace_replace_status`. The older `ui_start_guidance` guide opens
native search but does not apply replacements. See [interaction fabric](docs/interaction-fabric.md).

The product goal is a clear visual layer over the IDE: people can absorb and
interact with files, folders and code, review changes at their own pace, and
learn through contextual help. Typed operation signals now open a foreground
dialog with before/after code and direct approve/reject controls. Multi-file review
is designed as a queue with per-file navigation or group approval. The native
search review supports one file or all reviewed files in the patched workbench.

## Run

Use Node 22 or 24 and npm. Native dependencies may require a compiler toolchain;
this checkout was validated with Node 24 on Windows. From the repository root:

```sh
npm ci
npm test
npm run ide:build
```

The root npm workspace shares one Theia dependency tree; do not install a
separate dependency tree under apps/ide. Set `DEVFORGE_MCP_TOKEN` to a fresh random secret of at least 32 characters, then
run `npm run ide:start -- /absolute/path/to/workspace`. The application binds to
127.0.0.1. Open the printed local URL. Use exactly one workspace folder, trust it,
and open a file before operating on it. In PowerShell, set the token with:

```powershell
$env:DEVFORGE_MCP_TOKEN = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
npm run ide:start
```

Connect an MCP client to `http://127.0.0.1:3000/mcp` using Streamable HTTP with
`Authorization: Bearer <your token>`. Browser-origin requests are rejected.
Theia appends an IDE-window delegate ID to each tool; discover the full name
with `tools/list`. Never assume the suffix is stable. Keep one IDE window open.
Theia 1.77 wraps frontend results as JSON text in MCP `content`; parse that JSON
and inspect its `status` and `code`. The standalone SDK test also checks
`structuredContent`, but production Theia does not preserve that field.

Example arguments to the discovered tool:

```json
{"request":{"operation":"capabilities","uri":"file:///absolute/workspace/example.ts"}}
```

Then call `text.replace.preview` with `uri`, `literal`, and `replacement`. The
change-review dialog opens over the editor before the file changes. Review the
before/after code, open the full file, and use the tooltips or learning modal.
Click **Approve and apply** directly in the dialog, or **Reject change**. An agent
can also call `edit.apply` with the `changeId`; it waits for the same local UI
decision. A stale, expired, declined or reused preview cannot be applied. Changes
are native undoable editor edits; save through the IDE. Auto-save remains an IDE
setting, so `persisted: false` means DevForge makes no persistence guarantee.

The `devforge_review_document` tool brings one already-open workspace document
into a foreground editor. The developer can navigate Markdown headings, edit
and save, or cancel. The response reports whether it changed without returning
the document; the client can read it separately when needed.

`devforge_learning` lists the approved learning catalog and can show a known
DidYouKnow or KnowledgeDrop modal, or a tooltip at an active review anchor.
Guided IDE actions are described as examples and return unsupported until the
actual host operation is implemented. The tool reports a modal's completed or
dismissed result; it does not perform a search, replacement, or edit by itself.

To build and check the standalone interaction gallery after installing the
development dependencies, run `npm run gallery:build` and
`npm run gallery:verify`. The output ZIP contains its UI code and assets; it is
a demo, not an installable IDE plugin. See the [gallery instructions](examples/interaction-gallery/README.md).

## Actual scope

| Operation | Implemented behavior |
| --- | --- |
| `capabilities` | Discover contract, provider availability, scope and limits |
| `text.search` | Case-sensitive, non-overlapping literal matches in one loaded document |
| `text.replace.preview` | Literal replacement preview; no mutation until apply |
| `symbol.references` | Existing Monaco reference providers; workspace-filtered results |
| `symbol.rename.preview` | Existing rename provider; only plain edits to the same loaded document |
| `code.diagnostics` | Current marker snapshot; not a fresh compilation guarantee |
| `edit.apply` | Human-confirmed, version-checked, one-shot native edit |
| `edit.reject` | Invalidate a retained preview without applying it |
| `edit.status` | Return a compact review state for a change ID, without file contents |
| `workspace.move` | Explicitly unsupported, including import updates; no raw move fallback |
| Cross-document rename, code actions, recursive search | Explicitly unsupported in this slice |

The minimal Theia IDE ships no language extensions. Semantic operations require a
provider installed by an adopter; discovery reports false when absent. Literal
operations do not pretend to be semantic refactoring. JetBrains and headless
adapters are not implemented. There is no model-provider dependency.

## Layout

`apps/ide` composes the optional OSS IDE. `packages/contracts` defines the adapter
boundary; `capabilities` owns planning and limits; `mcp-server` owns the compact
tool contract; `adapters/theia` binds native services; `permissions` owns scope
and transport checks. Tests cover contract behavior and real MCP SDK exchange.
No empty future adapter packages or proprietary service stubs are included.

See [plugin and runtime direction](docs/plugin-runtime-direction.md),
[product intent and routing](docs/product-intent.md),
[golden pattern taxonomy](docs/pattern-taxonomy.md),
[routing examples](docs/routing.md),
[assistant connection instructions](docs/connecting-assistants.md),
[experimental in-chat MCP App](docs/chatgpt-app.md),
[golden interaction patterns and examples](docs/golden-interaction-patterns.md),
[interaction catalog](docs/interaction-catalog.md),
[A2UI and packaging](docs/a2ui-and-packaging.md),
[visual review and signal patterns](docs/visual-review.md),
[architecture](docs/architecture.md), [security](docs/security.md),
[upstream audit](research/upstream-audit.md), [validation](docs/validation.md),
[benchmark plan](benchmarks/README.md), and [notices](THIRD_PARTY_NOTICES).

## License status

Original DevForge source is **MIT licensed**. The contracts and adapters form an
optional OSS layer, separate from any proprietary service; no proprietary service
is implemented or required here. Upstream licenses remain in force, including
Theia's covered-source and notice requirements where applicable.
