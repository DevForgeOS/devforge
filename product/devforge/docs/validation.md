# Validation — 2026-12-03

Environment: Windows, Node v24.8.0, npm 11.6.0, Theia 1.77.1, MCP SDK 1.32.2.

## Tests

`npm test`: **11 passed, 0 failed, 0 skipped**. This compiles the actual adapter
against installed upstream declarations and exercises literal preview/apply,
exact-text/version conflicts, approval denial, expiry/reuse, invalid inputs,
provider delegation, provider-time concurrency, bounded results, overlap checks,
real MCP SDK initialize/list/call, bearer/Origin/Host policy and canonical file
scope including a Windows junction escape. The semantic provider unit tests use
an explicitly named test double, not a real language server.

The junction test initially failed because the restricted test process could not
create a junction. It passed when run with ordinary local filesystem privileges;
it was not skipped or weakened.

## Application build and live integration

`npm run ide:build`: browser and node builds each completed with **0 errors**.
The browser-only application reports skipped optional Electron/React type peers.
An initial startup failed because separate npm installs created duplicate native
service identities; a single root npm workspace corrected that. The final app
started at `http://127.0.0.1:3137`, and its browser reached ready state.

A real MCP SDK client connected over Streamable HTTP to the actual Theia
backend while a real browser had the fixture open. It discovered the suffixed
tool and passed the following sequence through the upstream frontend RPC bridge:

1. Capability discovery reported literal operations available and semantic
   providers unavailable in the minimal app (no language extension installed).
2. Preview `hello DevForge` → `hello MCP`: one edit, version 1, no mutation.
3. Explicit access approval and separate native edit confirmation.
4. Apply: `status=applied`, one file/one edit, no persistence guarantee.
5. Browser snapshot visibly showed `hello MCP`; MCP literal search returned one match.
6. Diagnostics returned a current marker snapshot, not a fresh compiler result.
7. Workspace move returned `unsupported`; no filesystem fallback occurred.

The live client exited successfully with `PASS`. Its repeatable manual driver is
`tests/live-mcp.mjs` (`npm run test:live`). Set `DEVFORGE_TEST_URL`,
`DEVFORGE_MCP_TOKEN` and `DEVFORGE_TEST_URI`, open the fixture in exactly one IDE
window, and approve each request. Reset the fixture after the test; IDE auto-save
may persist the edit. The test uses a disposable local token and fixture only.

An unauthenticated request to the actual `/mcp` endpoint returned HTTP 403.
The browser's only observed error was a missing `favicon.ico` (404). The test
browser and server were stopped. No successful real-language-server semantic
rename/reference or import-aware move is claimed. No token benchmark was run.

## Dependency audit and release limits

`npm audit --omit=dev --json` reported **25 affected package entries: 21 moderate,
4 high, 0 critical**. These include propagated parent entries, not necessarily
25 distinct advisories. The high chain includes engine.io-client's nested ws
8.21.3 and its memory-exhaustion advisory. A trial override did not update that
nested installed package and was removed rather than claiming a fix. Full audit
output is in research/dependency-audit.json. No forced Theia downgrade or untested
transitive override is committed. Resolve and revalidate these findings before
network hosting or production distribution.

The GitHub Actions workflow was added for Linux install/test/application build;
local Windows results above do not imply that hosted CI has run or passed.

Multi-document transactions, bundled language extensions, real-provider semantic
fixtures, import-aware moves, pagination, cancellation/deadlines, provider token
telemetry and hosted tenant isolation remain future work. This is a tested local
vertical slice, not completion of the full product roadmap.

## Repository and environment provenance

The owner created EonsofStupid/devforge-app; it was public and empty when inspected
(no branches or contents). No pre-existing source was replaced. Work is on the
dedicated codex/devforge-theia-mcp branch. The original conversation was read as
design context; its feature/license claims were independently checked.

W: was not mounted, so W:\\CLYFFY.md could not be read. No WardenClyffe checkout,
runtime launch authority or OneDrive configuration was used or changed. DevForge
was built as this separate requested repository.
