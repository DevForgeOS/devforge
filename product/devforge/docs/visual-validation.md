# Foreground review validation — 2026-12-03

Windows, Node 24.8, Theia 1.77.1. `npm test` passed 27 tests, including
compact outcome queries and concurrency checks. `npm run ide:build` built
browser and backend bundles without errors.

A real SDK client connected to the built local IDE and invoked
`devforge_review_document` on an open fixture. A foreground modal appeared;
the document was edited and saved. The file contents changed on disk and the
MCP client received `status: saved`, `changed: true` and a document version,
without receiving the contents. The fixture was restored after the test.

In a fresh server session, a real SDK preview request opened the foreground
change-review dialog. It showed the workspace-relative file, before/after code,
approval, rejection, help and Review later. Clicking Approve applied the change
to the editor and the dialog showed the applied outcome. The preview used one
file and one change; multi-file review execution was not tested.

Opening a second MCP client session after the document-review client disconnected
returned HTTP 500 with an already-connected transport error. A server restart was
needed for the preview test. Multi-client and reconnect behavior are unverified
and currently unreliable. The tested client was the official SDK, not Codex or
Claude. The browser also logged the known missing favicon 404.

The present dialogs are a Theia implementation. A reusable Svelte renderer,
VS Code extension, A2UI protocol, document sequence navigation and native
workspace search/replace remain proposed, not implemented by this test.
