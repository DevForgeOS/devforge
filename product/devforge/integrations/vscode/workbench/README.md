# Native search review workbench integration

This patch targets the MIT-licensed Code - OSS source at commit
`fd90a6deb021003d28f232fd2199a70348aa3d28` (version 1.149.0). The workbench
patch adds
internal commands used by the DevForge extension to capture the current native
search, open its native diff, and apply reviewed results through the editor's
replacement service. The patch is experimental and is not a release artifact.

Stock VS Code does not contain these commands. The extension reports native
review as unavailable when the patched workbench is absent; installing the
extension alone does not enable this feature. A modified Code - OSS build is
required for this implementation. The existing extension find-and-replace
experience remains separate and is not removed by this patch.

The native capture gate requires completion of the current search generation
and matching search inputs before producing a review. Optional match indexes
crossing the extension-host boundary may arrive as `null`; the workbench treats
that as omitted while still validating supplied indexes. On 15 December 2026,
the packaged internal editor passed selected-file, all-file (102 files), and
cancel-confirmation checks against a disposable archive of this repository.
Those checks do not prove a live Codex-to-editor audit or token savings.
In a later live Codex review, the approved one-match edit was saved but the
result was reported as a verification failure: the editor had already removed
the last result before the review attempted to remove it again. The workbench
now checks which reviewed results remain before removing them, then verifies
the resulting content. The single-match regression passed in both development
and packaged editors; the corrected package still requires a new live review.

For local Windows development, after building the source and extension, run
`./integrations/vscode/workbench/start-dev-editor.ps1 -CodeOssRoot <source-checkout> -Workspace <project>`
from PowerShell. The launcher uses an isolated profile in `work/` and loads the
development extension; it does not install a release or alter the existing VS
Code profile. With `devforge.guidedSearch.enabled` on, Ctrl+Shift+H opens the
native Search view with guidance. Its Replace All action and native result-tree
replacement actions open the DevForge review before making changes. The review
currently presents the complete search and allows approval per match, per file,
or for all files. Starting from a single result selects that match. The setting
can be disabled to use the usual workbench actions. Editor-local replacement and
other tools are outside this search-view gate. The single-match path has been
compiled but has not yet been demonstrated end to end. This
development launcher is not a packaged product. Use `-ElectronExecutable` if
the matching downloaded Electron executable is outside the source checkout.

The search is limited to one trusted local workspace. Capture rejects incomplete
searches, unsupported or read-only results, and results over its current size
limits. It records file and editor state and rechecks it before a local user
confirms an edit. Results should still be inspected. In a local normal-editor
run on a disposable archive of DevForge, the separate window and confirmation
were exercised for one file and for all 96 matching files; the resulting files
were compared with the expected replacements. Cancelling the normal-editor
confirmation also left the reviewed files unchanged. An additional replace-all
run covered 101 files using the full source build and independently compiled
native modules. The installed Codex app-server discovered and called the bridge
in an isolated protocol test. It does not establish a distributable build or a
live desktop chat connection, and other workspace types and sizes remain unverified.

To reproduce, check out the pinned upstream revision, apply both
`native-search-review.patch` and `build-dependencies.patch` with `git apply`,
then follow the upstream build instructions including the platform's native
dependencies. The dependency patch supplies missing direct dependencies for the
version-pinned webview toolkit and Mermaid declarations; its updated lockfile
keeps those dependencies reproducible. On Windows with the required C++ Spectre
libraries, `pnpm install --frozen-lockfile` and `pnpm run build-fast` completed
in an isolated checkout. Build and run the
DevForge extension against that workbench using an isolated profile before
considering distribution. Preserve Microsoft's MIT license and copyright
notice; see `LICENSE.vscode.txt` and the repository's `THIRD_PARTY_NOTICES`.

For a separate Windows packaging output, the optional `package-output-root.patch`
adds `DEVFORGE_PACKAGE_OUTPUT_ROOT` to the pinned upstream packaging task. Set it
to a new directory before running the Windows package task to preserve an earlier
`VSCode-win32-x64` build. The native workbench patch also adds dismissible guidance
around the actual Search view. It does not yet highlight the activity-bar icon,
and assistant-client installation remains separate.

For the visual end-to-end check on Windows, set `DEVFORGE_VSCODE_DEV_ROOT` to
the built checkout and run `node tests/vscode/native-review-visual.cjs` from the
repository root. Set `DEVFORGE_CHECK_ALL=1` to check all reviewed files; without
it, the test approves one file. Set `DEVFORGE_CHECK_CANCEL=1` to exercise
cancellation instead, and `DEVFORGE_TEST_THEME` selects a VS Code color theme.
The test creates a disposable project archive
and isolated editor profile under `work/`, and uses the checkout's Playwright
dependency. `DEVFORGE_UI_TEST_PORT` can select a free local debugging port. This
is an interactive editor test and must not be run against a real workspace.

### Windows internal evaluation package

An upstream `vscode-win32-x64` package and an unpacked DevForge internal VSIX
can be assembled into a new, isolated directory with:

```powershell
node integrations/vscode/workbench/assemble-windows.mjs <editor-package> <unpacked-internal-extension> <new-output-directory>
```

The output includes the internal extension and a portable profile. Open
`Code - OSS.exe` from that directory and select a trusted local project. The
assembly command refuses to replace an existing output. It does not configure
an assistant client or produce a signed or public release. Packaging requires
the Windows SDK tools, including `signtool.exe`, on the build process's PATH.
On a local Windows x64 assembly, the packaged editor's real confirmation flow
was exercised for one selected file, all 101 files, and cancellation against
a disposable archive of this repository. This does not establish behavior for
every project or prove a connection to a desktop assistant.

To run the visual check on an assembled package, set
`DEVFORGE_TEST_PACKAGED=1` and `DEVFORGE_VSCODE_EXECUTABLE` to its executable;
`DEVFORGE_VSCODE_DEV_ROOT` still points to the source checkout for Playwright.
The check uses its own portable profile and does not use the evaluation build's
profile. Do not distribute this internal package without a separate dependency
and licensing review.

### Live guided input (internal Code - OSS build)

The separate guide sends debounced Find and Replace text to the patched native
Search view while the person types, without simulating keys or applying edits.
The workbench command updates VS Code's search parameters and preserves focus.
The guide reports when the workbench accepts an update and displays an error if
mirroring is unavailable. Existing native search text is left alone until the
person types or a guide is opened with explicit initial values. Folder or file
scope is validated and applied when the preview is requested. The guide-to-editor
direction is implemented; changes typed directly into native search are not yet
mirrored back to the guide. The person still reviews and confirms replacements.

The local assistant relay currently attempts automatic editor startup when it
cannot find the paired workspace; it waits for an authenticated announcement
without requiring repeated model calls. A user-facing ask-before-start decision,
explicit launch provenance, and an event-driven startup readiness handshake are
not yet implemented or verified. Do not describe automatic startup as approved
or as event-driven.

Visual Assist is controlled separately by the application setting `devforge.assist.visualGuidance` or the command **DevForge: Toggle Visual Assist**. Turning it off removes the frame and contextual guidance; it does not disable the native search review or its approval. This visual setting is not an internal diagnostics or telemetry switch.
