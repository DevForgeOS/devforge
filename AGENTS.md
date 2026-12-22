# AGENTS.md

Operating guide for coding agents in this repository. Commands and paths below are the ones in the tree at the imported code-server commit. Prefer them over `docs/CONTRIBUTING.md` where the two disagree.

## Purpose and status

DevForgeOS is a UI-first developer environment for non-technical and new developers. Code - OSS is the engine; the DevForge product source includes Svelte UI, the assistant bridge, and the extension.

A first DevForge Guide extension exists under `extensions/devforge-guide`. The assistant extension, Svelte UI, bridge and search review source are under `product/devforge`; see its `DEVFORGEOS-INTEGRATION.md` for provenance. An isolated Chromium test exercises the hosted review with a scripted MCP client, not a live model or remote Codex pairing. The original `main` baseline is a hard copy of [coder/code-server](https://github.com/coder/code-server) at `15047abf271f8705139e2bca056846db731c683c` (2026-11-30). It is not a GitHub fork. The root `package.json` is still `"name": "code-server"`; product branding is not complete.

`upstream` is `https://github.com/coder/code-server.git`. That remote is local git config; it is not stored in the repository.

Planned, and not started. Do not implement these unless the task is specifically that work:

- DevForge names in the `product.json` rewrite in `ci/build/build-vscode.sh` (today it sets `nameShort`, `nameLong`, and `applicationName` to `code-server`)

ColdLight is the name of a future design system that will supply the base component contract for that UI. Its repository, package, tokens, and components are undecided. Do not invent them.

Open VSX is already the gallery in this baseline. `patches/marketplace.diff` sets `extensionsGallery` to `https://open-vsx.org` when `EXTENSIONS_GALLERY` is unset. That is code-server behavior, not a DevForge feature. Do not point the gallery at the Visual Studio Marketplace.

## Layout

Node is `24.22.1` (`.node-version`). `package.json` asks for Node 24 and pins `pnpm@12.16.0`. npm is not the build tool (see the 4.146.0 note in `CHANGELOG.md`).

The imported `product/devforge` has its own npm lockfile and uses npm for its extension build. DevForgeOS release packaging builds it automatically; `DEVFORGE_INTERNAL_BUILD=1` selects its internal diagnostics build.

- `src/node/` — CLI and HTTP server. Entry is `src/node/entry.ts`. `package.json` `main` and `bin` point at the compiled `out/node/entry.js`. Routes are `src/node/routes/`. Default bind is `127.0.0.1:8080` (`src/node/cli.ts`).
- `src/browser/` — code-server's own login and error pages, plus `src/browser/serviceWorker.ts`. This is not the VS Code workbench.
- `src/common/` — small server modules that already live here (`emitter.ts`, `http.ts`, `util.ts`). Leave this directory. Do not add new top-level buckets modeled on it.
- `lib/vscode` — gitlink, not a vendored tree. `.gitmodules` points at `https://github.com/microsoft/vscode`, commit `69047191fc427f2f92828279aae1d90d8eeda7ab`, which is tag `1.146.0`. `git submodule update --init` checks it out. The directory is empty until then.
- `patches/` — quilt patches against `lib/vscode`. Application order is `patches/series`.
- `product/devforge/` — canonical DevForge extension, bridge, Svelte UI and associated product source, imported from devforge-app. Its own workspace and lockfile are separate from the code-server dependency graph.
- `ci/build/`, `ci/dev/`, `ci/lib.sh` — build, test, and package scripts. `package.json` `scripts` only wrap them.
- `test/unit/`, `test/scripts/`, `test/integration/`, `test/e2e/` — the four suites. Jest is a dependency of `test/package.json`, not the root, because VS Code's types collide with it otherwise. `ci/dev/test-unit.sh` runs `test/node_modules/.bin/jest` from the repo root so coverage still sees `src/`.
- `docs/` — upstream code-server documentation. `docs/README.md` is the text code-server publishes (`ci/build/build-release.sh` copies it into `release/`). `docs/CONTRIBUTING.md` and `docs/MAINTAINING.md` describe Coder's project. Two paths they name are missing: `./ci/build/update.sh` and `ci/build/release-prep.sh` (`package.json` `release:prep` points at the latter). The script that updates the VS Code pin is `ci/build/update-vscode.sh`.
- `.github/workflows/` — upstream CI. `build.yaml` applies patches and builds. `release.yaml` and `publish.yaml` tag and publish as Coder (`code-server-release-team`, the `coder-release-publisher` app). `update.yaml` opens `update/<version>` pull requests on `coder/code-server` via the `coder-automations` app. Do not treat those workflows as DevForge's release process, and do not retarget them as a side effect.

`out/`, `release/`, `release-packages/`, `node_modules/`, and quilt's `.pc/` are gitignored.

## Patches to lib/vscode

Run quilt from the repository root, after the submodule is initialized. Diffs are recorded with a `code-server/` prefix. Quilt invokes `patch -p1`, which strips that prefix, so the files that change are under `lib/vscode/`.

```sh
git submodule update --init
quilt push -a
```

`quilt push` and `quilt pop` walk one patch. `quilt pop -a` removes them all. State is `.pc/` (gitignored). A fresh checkout has no patches applied until `quilt push -a`. `.github/workflows/build.yaml` does that after `actions/checkout` with `submodules: true`.

To change Code:

1. `quilt new <name>.diff`, or push/pop until the patch you are editing is on top.
2. `quilt add [-P <patch>] <path>` before editing. Quilt will not record a file that was not added.
3. Edit the file under `lib/vscode/`.
4. `quilt refresh` rewrites `patches/<name>.diff`. `quilt new` appends the name to `patches/series`.
5. Keep the comment at the top of the diff: why the patch exists, and how to see the behavior. Match `patches/marketplace.diff` and `patches/app-name.diff`.

Each patch must leave a working tree. Patches may depend on earlier entries in `patches/series`.

A VS Code bump that conflicts: `quilt push -a` until it stops, `quilt push -f`, put the rejected hunks back, `quilt refresh`, repeat. Then run `./ci/build/update-vscode.sh`. With `VERSION` set to the target Code version (no leading `v`), it checks that version out in `lib/vscode`, refreshes the series, copies Node and pnpm versions from `lib/vscode/remote/package.json` into `.node-version` and `package.json`, deletes and regenerates `patches/csp-hashes.diff`, and inserts a changelog line. Without `VERSION`, it assumes the submodule is already on the target and still refreshes CSP hashes.

`ci/build/build-vscode.sh` checks out `lib/vscode/product.json`, rewrites it for the build, compiles, then checks it out clean. Do not commit that temporary `product.json`.

Anything that does not need Code source belongs in `src/`, not a new patch. `docs/CONTRIBUTING.md` says the same.

## Upstream sync

Keep DevForge-specific edits to VS Code inside `patches/`, so a merge from code-server is the submodule pointer plus patch files, not a divergent `lib/vscode` tree.

```sh
git remote add upstream https://github.com/coder/code-server.git   # once, local only
git fetch upstream
git merge upstream/main
git submodule update --init
quilt push -a
```

Do not merge `microsoft/vscode` into this branch. Code updates arrive as code-server's submodule pointer and a refreshed `patches/` series. Do not replace the submodule with a copied tree.

Leave `.github/workflows/update.yaml` alone unless the task is about that workflow. It still authenticates as Coder and runs `gh pr create --repo coder/code-server`.

## Build and test

`docs/CONTRIBUTING.md` lists the host tools: git, git-lfs, pnpm, quilt, jq, rsync, unzip. Packaging wants `nfpm`. `pnpm run test:scripts` wants `bats`. `pnpm run lint:scripts` wants `shellcheck`. On Linux, Code's native build needs `build-essential`, `g++`, `libx11-dev`, `libxkbfile-dev`, `libsecret-1-dev`, `libkrb5-dev`, and `python-is-python3`.

Day-to-day loop:

```sh
git submodule update --init
quilt push -a
pnpm install
pnpm run watch
```

`pnpm install` runs `ci/dev/preinstall.js` and `ci/dev/postinstall.sh`. Postinstall installs `test/` and `test/e2e/extensions/test-extension`, and installs `lib/vscode` unless `SKIP_SUBMODULE_DEPS=1`. It fails if `lib/vscode/package.json` is missing. `pnpm run watch` is `ci/dev/watch.ts` with `VSCODE_DEV=1`. It runs `tsc --watch`, VS Code's `pnpm run watch` and `watch-web` inside the submodule, and spawns `out/node/entry.js`. Refresh the browser yourself. Display languages work only in a full build, not in this mode.

A production-shaped build, as `docs/CONTRIBUTING.md` and the scripts actually implement:

```sh
git submodule update --init
quilt push -a
pnpm install
pnpm run build
VERSION=0.0.0 pnpm run build:vscode
KEEP_MODULES=1 pnpm run release
./release/bin/code-server
```

- `pnpm run build` → `ci/build/build-code-server.sh` (`tsc`, then a shebang on `out/node/entry.js`)
- `pnpm run build:vscode` → `ci/build/build-vscode.sh`. Requires `VERSION`. `VSCODE_TARGET` selects the server package (CI uses `linux-x64`).
- `pnpm run release` → `ci/build/build-release.sh`. Writes `./release` (`RELEASE_PATH` in `ci/lib.sh`). `KEEP_MODULES=1` keeps the platform-specific `node_modules` and bundles Node. Omit it for a generic package and run `pnpm install --prod` inside `release/` afterward.
- `pnpm run package` → `ci/build/build-packages.sh` (tarball, plus deb/rpm via nfpm on Linux) into `release-packages/`.
- `pnpm run clean` → `ci/build/clean.sh`, which is `git clean -Xffd`. That deletes ignored build output, dependencies, and `.pc/`. Do not run it to be tidy.

`pnpm run test` exits 1 on purpose. The real commands:

- `pnpm run test:unit` → `ci/dev/test-unit.sh`. Jest on `test/unit/**/*.ts`. Root Jest config collects coverage from `src/**/*.ts` with a 60% line threshold. Does not need a VS Code build. CI runs it with `SKIP_SUBMODULE_DEPS=1`.
- `pnpm run test:scripts` → `ci/dev/test-scripts.sh` (`bats ./test/scripts`).
- `pnpm run test:integration` → `ci/dev/test-integration.sh`. Needs `release/bin/code-server` from `KEEP_MODULES=1 pnpm run release`, or `CODE_SERVER_PATH`.
- `pnpm run test:e2e` → `ci/dev/test-e2e.sh` (Playwright under `test/e2e`). Needs `out/` and `lib/vscode/out`. `CODE_SERVER_TEST_ENTRY` points at another build. `pnpm run test:e2e:proxy` sets `USE_PROXY=1`.
- `pnpm run test:native` → `ci/dev/test-native.sh`. Same binary requirement, and it only runs `test/integration/help.test.ts`.

Lint and format only when the change needs them. `pnpm run lint:ts` runs eslint `--fix` on tracked `*.ts` and `*.js` outside `lib/vscode`. `pnpm run lint:scripts` is shellcheck. `pnpm run fmt` is prettier plus `ci/dev/doctoc.sh`, which rewrites the generated tables of contents in markdown. Do not run `fmt` across the repo as a drive-by.

A full `build:vscode` is slow. Do not start one to answer a question or to check a docs change.

## Rules

Write new code the way this stack actually works: TypeScript with the strict flags in `tsconfig.json`, pnpm, the Node server in `src/node/` until a Svelte 5 UI is in the tree, and quilt for every change under `lib/vscode`. When an instruction conflicts with that, say so in the reply and follow the stack. Do not add a one-off to make the instruction true.

Do not copy code, structure, or project knowledge from other repositories or from local projects unless the owner explicitly allows that source. This tree, code-server upstream, the patched VS Code submodule, and public web documentation are allowed.

Names for new directories and modules: do not use `utils`, `helpers`, `common`, `shared`, `_internal`, or `_shared`. `src/common/`, `test/unit/common/`, and `test/utils/` already exist. Do not rename them in an unrelated change, and do not add more. Use the word "core" only as an established industry term, such as Core Web Vitals. Do not introduce the names MAESTRO, Gus, or Gussette.

End-user configuration is UI-driven. The inherited CLI and YAML config in `src/node/cli.ts` stay, because this baseline is code-server. New DevForge settings a person would change belong in the UI once that UI exists, not in a new flag, environment variable, or config key. If a task asks for the opposite, say so before adding the flag.

Report the full path of every file you create or change.

## Do not

- Edit files under `lib/vscode` without `quilt add` and `quilt refresh`. Unpatched edits disappear on `quilt pop` or a clean checkout.
- Commit the contents of the submodule, or vendor `lib/vscode`.
- Edit `LICENSE` or `ThirdPartyNotices.txt`. The release script copies both, and also `lib/vscode/ThirdPartyNotices.txt`, into `release/`.
- Commit secrets, tokens, `.env` files, or credentials. Workflow secrets stay in GitHub. Do not copy them into the tree or into a patch.
- Document unbuilt DevForge work as if it already runs. `README.md` is the status page. `docs/README.md` is still the code-server document.
- Rewrite history, force-push `main`, or change repository settings.
- Retarget `release.yaml`, `publish.yaml`, or `update.yaml` while doing other work.
