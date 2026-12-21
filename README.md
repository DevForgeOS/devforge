# DevForge

DevForge is a UI-first surface over VS Code for non-technical and new developers. The longer-term product is a hosted DevSpace. VS Code is the engine underneath. The UI DevForge will add is Svelte 5.

## Status

The original `main` baseline is a hard copy of [coder/code-server](https://github.com/coder/code-server) at `15047abf271f8705139e2bca056846db731c683c` (2026-11-30). It is not a GitHub fork. `package.json` still names the package `code-server`.

Not built:

- DevForge branding. `ci/build/build-vscode.sh` still writes `code-server` into VS Code's `product.json` at build time.
- The Svelte 5 UI.
- A hosted DevSpace.

The initial [DevForge Guide extension](extensions/devforge-guide/README.md) provides a short find-and-replace lesson and opens the native Search view on a user action. The release script includes it as a built-in extension. A Chromium test verifies opening the packaged Guide, opening Search, and navigating the lesson. A native dry-run gate and the complete guided workflow are not implemented.

ColdLight is the planned design system for that UI. It is not in this repository, and its location is not decided.

What builds today is code-server, using the upstream scripts. `docs/CONTRIBUTING.md` is that project's contributor guide. `AGENTS.md` is the guide for working in this repo, including the places those docs name scripts that are not in the tree. `docs/README.md` is still the code-server project description. `ci/build/build-release.sh` copies it into the release directory. This file does not replace that document.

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
