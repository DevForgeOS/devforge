# Interaction validation — 2026-12-03

On Windows with Node 24.8 and Theia 1.77.1, `npm test` passed 31 tests and
`npm run ide:build` built the browser and backend bundles without errors.
The tests include catalog schema validation, bounded requests and tooltip focus,
click and Escape behavior, plus existing edit and workspace checks.

A real MCP SDK client connected to the actual local IDE, listed eight examples,
and triggered `knowledge-drop.find-replace` and `did-you-know.undo`. The first
showed a foreground modal with three explanation steps and returned `completed`
after the local user chose Got it. The second showed a factoid and returned
`dismissed` after Close. Requests for an unavailable tooltip anchor and an
unimplemented guided action returned `unsupported`.

In a new single-client IDE session, an actual text replacement preview opened
the review dialog. An MCP request for `tooltip.preview` returned `shown`; the
browser accessibility snapshot showed the tooltip beside its real host-owned
help control. The preview was rejected, the fixture stayed unchanged, and the
test browser and IDE server were stopped. The tested client was the official
MCP SDK, not a Codex or Claude client. `npm run test:learning` repeats the
modal/list portion with a trusted fixture workspace and manual interaction.

`npm run gallery:build` built the standalone gallery ZIP from the catalog and
shared renderer. `npm run gallery:verify` compared archive entries to the build
and passed static checks for external imports, remote resources and listed
network APIs; the HTML sets `connect-src 'none'`. A browser session served on
loopback opened the gallery and navigated a KnowledgeDrop. A direct `file:`
browser run and a network-disabled clean IDE-plugin install were not tested.
Windows Expand-Archive also extracted the delivered ZIP successfully and found
the expected local HTML, CSS, JavaScript and license files.
The gallery is not a VSIX, bundled IDE, or A2UI protocol implementation.

The existing Theia MCP reconnect issue and dependency audit findings remain
open. This iteration adds esbuild as an explicit pinned build dependency; its
runtime code is not loaded by the packaged gallery.
