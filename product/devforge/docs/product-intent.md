# DevForge product intent

DevForge should let a person understand and control the work an AI is doing,
while learning the real development environment as they go. The visual layer
is a product capability, not decoration: plans, decisions, code changes and
IDE actions need a clear foreground experience with straightforward navigation,
editing and decisions. The assistant reasons about the goal; DevForge should
route an explicit intent to existing IDE capabilities and the right interaction.

DevForge's target is a separate interaction component and experience library:
the assistant emits a bounded signal, the fabric controls a guided experience,
and host adapters present it and execute supported deterministic actions. VS
Code can be an engine and surface; it is not the definition of the product.
See [interaction fabric](interaction-fabric.md) for the architecture and what
has and has not been verified.

The same interaction vocabulary should work with different model providers and
IDE hosts. A host adapter is responsible for using the surfaces and operations
that host actually supports. The intended result is better return on the
developer's time and model use (ROTI): useful work completed with understanding,
correctness and appropriate human control. These outcomes remain hypotheses
until measured; reducing response bytes does not establish lower token cost.

## Interaction library

Build reusable, versioned patterns from host-owned components, text and typed
data. Include accessibility, keyboard behavior, user choice and lifecycle
results in the pattern, not only its appearance. A model can request a known
intent and supply bounded data; it cannot supply executable UI code, arbitrary
host commands or pretend that a person approved an action.

| Experience | What the developer should be able to do | Current status |
| --- | --- | --- |
| Contextual tooltip | Learn what a nearby control or outcome means, by pointer or keyboard | Reusable VS Code webview component and Theia review examples exist; agent-addressable anchors differ by host |
| DidYouKnow factoid | Read and dismiss a short, relevant fact | Catalog examples and VS Code/Theia presentations exist |
| KnowledgeDrop | Navigate a short explanation one step at a time | Find/replace and document-review examples exist |
| Guided IDE action | See a goal and the real action, then choose when to proceed | VS Code guided search requests a modal and can open native search; it does not apply replacement |
| Plan or ADR review | Read, navigate headings, edit, save or cancel, and return a compact result | VS Code reviews one existing workspace file with best-effort conflict checks |
| Multi-item review | Browse files or questions one at a time, preserve state and make individual or clearly labeled group decisions | Proposed; not implemented in the VS Code extension |
| In-chat review | Read and edit a draft inside a supported chat host and communicate the user's decision | Experimental MCP Apps example accepts supplied draft text; actual ChatGPT/Codex host rendering, workspace integration and saving are unverified |

The first complete workflow is guided workspace search and replacement. Its
agreed target includes a dry run by default, file-grouped review and alternate
views, re-preview after changes, explicit approval, state-safe apply and
verification. It should work in any open project, enhance familiar native Find
and Replace, and teach concisely during actual work. Optional deeper help and
input should stay connected to the active assistant session where a supported
adapter can prove delivery. See the [detailed pattern](golden-interaction-patterns.md#4-guided-native-action-search-and-replace).
The existing search guide does not yet implement this full workflow.

The [golden interaction patterns](golden-interaction-patterns.md) document
concrete examples, request shapes and expected outcomes. Add patterns alongside
real usage and tests rather than scattering one-off modals through adapters.

## Intent and semantic routing

An assistant's request must be grounded in a typed intent and current host
capabilities. Routing should select an appropriate supported operation and
presentation, then report a compact outcome. For example, a request to review a
workspace plan should resolve to a supported document-review surface and the
actual workspace file; a search walkthrough should open the registered native
search only after the person's choice. Unknown intent, unavailable provider,
missing presentation surface, insufficient permission and ambiguous scope must
be explicit outcomes. Do not silently substitute a text replacement for a
semantic rename or imply that displaying a guide applied an edit.

Here “semantic” means preserving the intended operation and its constraints;
it does not by itself mean embeddings, model inference or guessing from natural
language. A deterministic router can map validated intent to declared
capabilities. The AI remains responsible for producing the correct intent.
Language-aware actions must continue to use the host's registered providers.

The semantic router also covers **model and provider selection**, as a separate
decision from choosing an IDE action or UI surface. The first implementation
selects among profiles supplied with a request, using declared modality, context,
local execution, tool support, provider and input-price constraints. It can rank
by caller priority, input price or context size and explains the result. The
facts are not verified; this is a recommendation, not a model invocation. No
profiles, credentials, live prices or availability probes are included.

A fuller policy should support durable user configuration, latency and total
cost, explicit overrides and measured task quality. An eventual intelligent
router can evolve with real outcomes while retaining transparent constraints.
DevForge does not currently benchmark models or invoke a selected provider.
Neither routing decision should hide unsupported work or bypass review.

## Host surfaces and delivery

The VS Code extension renders custom dialogs inside an editor webview. This is
not a general workbench-wide overlay; other host surfaces require their own
supported APIs and verification. Theia's native adapter is separate, and the
VSIX has not been verified in Theia. The experimental in-chat app is another
surface with its own host lifecycle. Codex, Claude Desktop and ChatGPT
connections and end-to-end UI behavior must be tested independently; a tool
being discoverable is not proof that every client will invoke it automatically.

An installed artifact should include its components, assets and runtime
dependencies appropriate to its host. Source-build downloads are separate from
runtime downloads. A user-facing decision should never depend on an agent
asserting that a click, save or completion took place.

## Evidence for ROTI

Evaluate both experienced and novice developers on pinned, realistic tasks.
Record whether they finish correctly, how much time they spend and wait, whether
they can explain the action and undo or recover, and how many corrections and
failures occur. In parallel record model identity, actual input/output tokens,
tool definitions and calls, monetary cost where available, native-operation
latency and end-to-end elapsed time. Compare equivalent tasks and account for
provider availability, user familiarity, warm/cold state and cancellation.

Use a plain agent as a baseline and compare each visual/routing pattern under
the same conditions. Report distributions, task success and accessibility
findings alongside cost; do not optimize token count by withholding information
needed for a good decision. The detailed [benchmark plan](../benchmarks/README.md)
defines initial tasks and records. No numerical improvement is claimed today.
