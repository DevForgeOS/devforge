# Declarative UI and installation

DevForge's interaction catalog establishes portable building blocks for
contextual help: short tooltips, DidYouKnow factoids, KnowledgeDrops with steps,
and named guided experiences. Catalog entries and local user choices are bounded
data. An adapter decides which host surface exists and whether a requested
experience can actually be shown; a trigger alone never asserts an IDE action
was executed.

## A2UI mapping to evaluate

The [A2UI messages documentation](https://a2ui.org/concepts/messages/) defines
agent-to-renderer messages including `createSurface`, `updateComponents`,
`updateDataModel`, and `deleteSurface`; renderer-to-agent messages include
`action`. Version 1.0 documents additional function calls and responses. A user
action returned by a renderer is distinct from an agent request to show a
DevForge experience. Don't accept an agent-provided event as a local user choice.

The [basic catalog](https://a2ui.org/concepts/catalogs/) includes `Modal`;
tooltip, DidYouKnow and KnowledgeDrop are DevForge-specific concepts. The
v0.9.1 basic-catalog Modal has a user-triggered entry point, so an agent-initiated
foreground prompt requires explicitly designed host behavior rather than
assuming it is an automatic property of that component. The
[A2UI source](https://github.com/a2ui-project/a2ui) identifies v0.9.1 as stable
and v1.0 as a release candidate at the time of this audit; pin the chosen version
and verify its actual schemas before implementing interoperability.

Possible adapter flow, not implemented A2UI wire behavior:

1. Validate a supported host catalog and declared capabilities.
2. Create a surface and supply components and data through the selected version's
   official schemas. Resolve the catalog from locally packaged assets.
3. Render with host-owned components; interpret no caller-supplied code or HTML.
4. Send a correlated local user action or dismissal as a small structured result.
5. Remove the surface and release its state. No full document or data model is
   included unless explicitly needed and authorized.

This repository does not yet include an A2UI parser, renderer or compatibility
test and makes no A2UI conformance claim. The current catalog is a DevForge
contract, not an A2UI message. The official renderer guide describes
[`@a2ui/web_core`](https://github.com/a2ui-project/a2ui/blob/main/docs/public/guides/renderer-development.md)
as shared protocol infrastructure. A community
[Svelte renderer](https://github.com/ChaliceForAuri/a2ui-svelte) exists, but
its compatibility must be independently assessed before adoption. No renderer
has been added as a dependency merely because it exists.

## Packaging contract

The desired user installation contains all required UI code, bridge code,
catalogs, styles and assets. It must not fetch a framework, catalog, CDN script
or library at runtime. Catalog identifiers may identify a specification without
being network URLs that the app loads. Agent-supplied content stays data.

An already-built artifact is distinct from a source checkout. Today `npm ci`
resolves and downloads dependencies to **build** the current project; this is
not an offline installer. The VS Code `.vsix` bundles its UI, host code and
notices; it needs VS Code as its host. Any future standalone distribution must
include its required assets and platform-specific runtime, with documented
host prerequisites.
The editor's extension API is normally supplied by the editor. Building a release
can use a controlled registry or pre-seeded cache; installing or running an
already-built offline artifact should not need to download packages.

To substantiate a release: build from the lockfile; inspect the manifest and
licenses; install the built artifact into clean target editor profiles; deny
network access; exercise each example and local bridge; inspect attempted
requests and ensure failures are explicit. Repeat for each supported operating
system and editor host. The current VSIX has been installed and exercised in an
isolated VS Code profile, but a network-denied installation/run and every host
have not been verified. See [VS Code extension bundling](https://code.visualstudio.com/api/working-with-extensions/bundling-extension)
and [webview security](https://code.visualstudio.com/api/extension-guides/webview).
