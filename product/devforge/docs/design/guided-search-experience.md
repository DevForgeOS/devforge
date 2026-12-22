# Guided search and replace experience

Status: product design, not a claim of implemented behavior. The accompanying
[dark and light theme concept](search-review-concept.png) is generated artwork,
not a screenshot of the extension. Labels, layout, and exact host presentation
must be validated in the real editor.

The [request and confirmation concept](search-request-confirmation-concept.png)
illustrates the entry and final decision states. Its sample counts are artwork,
and its wording about unsaved changes must be conditional: VS Code Auto Save
may persist edits. Verification indicators must reflect actual checks, not a
claim that an entire project is unchanged.

## Product purpose

An assistant proposes an operation in the project the person is working on.
DevForge brings forward a spacious, dismissible review experience tied to that
VS Code window. The person sees the proposed scope and changes, can understand
and revise them, and chooses whether anything is applied. Contextual learning
is available during the actual task. The custom DevForge search and replacement
experience remains a supported product path; native VS Code search and diff
are integrated capabilities, not replacements for it.

## Intended sequence

1. **Request.** The assistant calls a typed MCP tool with the active project,
   literal search, replacement and optional scope. A local user can start the
   same experience. Missing or ambiguous project selection requires a clear
   choice; a request does not grant access to another project.
2. **Focus and prepare.** Bring the DevForge review forward in or alongside the
   associated VS Code window, keeping the project identifiable. Explain the
   task in plain language and show find, replace, scope and search options.
   Whole project is the initial scope, with folder/file narrowing. No edits.
3. **Dry run.** Show progress, cancellation, matching files and counts; disclose
   exclusions, errors and partial results. A partial scan cannot be represented
   as a complete preview or applied as if it were complete. Make it clear when
   results use DevForge's scanner versus VS Code native search.
4. **Review and revise.** Show a navigable file list, the selected file's actual
   proposed changes with both color and text markers, previous/next navigation,
   and a native VS Code diff when supported. Allow the user to revise terms or
   scope and rerun without losing track of the operation. Offer optional concise
   explanations and teach the corresponding IDE action while it is happening.
5. **Confirm.** A separate final confirmation summarizes the current terms,
   scope, counts and selected files. Applying requires an explicit local user
   action; an assistant request or a displayed preview is not approval.
6. **Apply and verify.** Use supported VS Code edits, recheck scope and versions,
   handle conflicts or partial failures explicitly, and show what changed and
   whether it was saved. Provide undo guidance. Return compact structured status
   to the initiating assistant without claiming validation that did not happen.

## Presentation and accessibility

- A foreground surface should be large enough to review; it must be dismissible,
  reopenable and associated with the correct project. Do not assume VS Code
  extensions can place arbitrary controls over every native workbench element.
  Prototype supported webview/editor and native editor compositions and verify
  focus, multi-window behavior, keyboard navigation and assistive technology.
- Use VS Code theme tokens and native diff/editor colors, including light, dark
  and high-contrast themes. Do not rely on color alone. Honor font and zoom
  settings; provide clear focus indicators, labels and screen-reader status.
- The concept depicts a foreground composition, not proof that a VS Code API
  provides the exact operating-system window shown in the image.
- UI copy and sample paths in the concept are examples. Values and project names
  come from the active operation, not hardcoded product assumptions.

## Architecture and trust

Keep a provider-independent operation request and result contract. A VS Code
adapter resolves a trusted workspace, opens supported native operations and
owns editor-specific interaction. A bounded interaction layer presents the
request and collects decisions; it does not accept arbitrary assistant-supplied
scripts. Keep scoped permissions and explicit cancellation distinct from
presentation state. Maintain the existing optional separate-window path.

Stable VS Code can open native workspace search and a native diff editor. Its
proposed text-search API is not a stable extension API; opening native search
alone does not expose its results or user decisions to the extension. See
[VS Code commands](https://code.visualstudio.com/api/references/commands) and
[proposed API guidance](https://code.visualstudio.com/api/advanced-topics/using-proposed-api).
An independent scanner cannot be called native or assumed to match its ignore,
encoding, scope or search behavior. Document and test differences.

## Evidence required before calling it ready

- A real multi-file dry run on the DevForge repository and at least one other
  project, with generated/ignored files, unsaved edits, changed files, missing
  permissions, and a deliberately incomplete scan.
- A visible foreground experience, file navigation, revise/rerun, cancel,
  confirmation, apply, save state and conflict handling in an installed build.
- Real MCP invocation from Codex and Claude, correct project selection, restart
  behavior, local approval and truthful returned outcomes.
- Light, dark and high-contrast checks, keyboard and screen-reader access, and
  measurement of latency and review effort. Token savings require measured,
  equivalent tasks and provider-reported usage; they are not assumed.

## Observed local check

On the actual DevForge checkout, the installed 0.1.19 build reported 41,782
candidate files during a full-project scan; the operator cancelled it and saw
the cancellation message. A subsequent scan scoped to
`apps/vscode-extension/src` showed 47 matches across 7 files. No replacement was
applied. This does not establish full-project completion or native-search parity.
The summary contrast needed correction in the active high-contrast theme; the
subsequent color change has not yet been visually rechecked across themes.
