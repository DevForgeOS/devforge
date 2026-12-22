# DevForge

DevForgeOS is a UI-first developer environment built on Code - OSS and code-server. The DevForge assistant extension, MCP bridge and Svelte UI live in this repository alongside the hosted editor.

## Status

The original `main` baseline is a hard copy of [coder/code-server](https://github.com/coder/code-server) at `15047abf271f8705139e2bca056846db731c683c` (2026-11-30). It is not a GitHub fork. `package.json` still names the package `code-server`.

Not built:

- DevForge branding. `ci/build/build-vscode.sh` still writes `code-server` into VS Code's `product.json` at build time.
- A complete hosted DevSpace, including verified remote assistant pairing.

The initial [DevForge Guide extension](extensions/devforge-guide/README.md) provides a short find-and-replace lesson and opens the native Search view on a user action. A Chromium test verifies opening the packaged Guide, opening Search, and navigating the lesson. The [DevForge product source](product/devforge/DEVFORGEOS-INTEGRATION.md) contains the assistant bridge, Svelte views, and native search review. Release packaging includes both extensions.

A separate Chromium test uses a scripted, authenticated MCP client against the hosted editor to request a native preview for a disposable file. It checks that sharing evidence requires a local decision, submits an advisory review from the test client, verifies cancellation leaves the file unchanged, and confirms that the approved replacement changes the file. The test disables workspace trust for its isolated fixture. It does not run an AI model or establish remote pairing or a live Codex conversation; those remain unverified.

The standard release bundles the customer extension. Set `DEVFORGE_INTERNAL_BUILD=1` when running `pnpm run release` to bundle the internal extension with its developer diagnostics. The extension uses its own npm lockfile and existing VSIX build scripts; the release build fails if it cannot produce the selected extension.

ColdLight is the planned design system for that UI. It is not in this repository, and its location is not decided.

The hosted editor uses code-server's upstream scripts with DevForge extensions included in the release. `docs/CONTRIBUTING.md` is code-server's contributor guide; `AGENTS.md` covers this repository. `docs/README.md` remains the upstream project description and is copied into the release directory.

The baseline already uses the Open VSX gallery when `EXTENSIONS_GALLERY` is unset (`patches/marketplace.diff`). That is code-server's behavior.

## Attribution

DevForge is based on [code-server](https://github.com/coder/code-server) by Coder Technologies Inc. code-server is MIT licensed. The copyright and permission text are in `LICENSE` (Copyright (c) 2019 Coder Technologies Inc.) and are unchanged.

code-server runs [Code-OSS](https://github.com/microsoft/vscode), checked out as the `lib/vscode` submodule (`.gitmodules`). On this commit the submodule is `69047191fc427f2f92828279aae1d90d8eeda7ab`, tag `1.146.0`. Code-OSS is MIT licensed by Microsoft. This repository does not contain Microsoft's proprietary Visual Studio Code build, and it does not use the Visual Studio Marketplace. Microsoft's marketplace terms limit that marketplace to Microsoft's products. This baseline follows code-server and uses Open VSX.

`ThirdPartyNotices.txt` at the repository root is code-server's notice file. The submodule has its own `lib/vscode/ThirdPartyNotices.txt` once it is checked out. The release script copies both into `release/`.

## Tracking upstream

Add the local remote once, then update from code-server `main`:

```sh
git remote add upstream https://github.com/coder/code-server.git
git fetch upstream
git merge upstream/main
```

`upstream` is not stored in the repository. After a merge that moves the submodule, run `git submodule update --init` and `quilt push -a`.

VS Code changes stay in code-server's quilt series (`patches/series`, diffs in `patches/`). Keeping DevForge's own VS Code edits there, instead of editing `lib/vscode` as a normal tree, is what makes those merges small. Do not vendor the submodule.

## License

Code in this repository is under the MIT license in `LICENSE`. Code-OSS under `lib/vscode` remains under its own MIT license, which ships with the submodule.
