# Interaction catalog: first examples

DevForge helps people understand an IDE through visible, context-sensitive
interaction. The first catalog lives in `packages/interaction/catalog.ts`; it
uses portable data and does not depend on an editor, model provider or renderer.
It is an internal vocabulary for future adapters, not the A2UI wire protocol.

| Pattern | First examples | Intended presentation |
| --- | --- | --- |
| Tooltip | Preview; change status | Short text near a registered host anchor, reachable by focus as well as pointer |
| DidYouKnow | Undo; semantic rename availability | A short factoid in a foreground modal, with dismiss control |
| KnowledgeDrop | Find and replace; review a plan | A small, navigable explanation of a task and its decisions |
| Guided event | Review a proposed change; review a document | Present a task using a host-approved surface and real host capabilities |

`interaction.show` contains a UUID request ID and one approved catalog ID.
`interaction.dismiss` carries the same request ID. `interaction.response`
returns `completed`, `dismissed` or `cancelled`. This is interaction state, not
permission to apply edits. The host remains responsible for matching responses
to an active request, checking trust and permissions, tracking actual lifecycle,
calling real IDE operations and sending the correct outcome. Static parsing
alone does not implement or authorize a workflow.
These are catalog contract examples: the present Theia MCP tool exposes its
own `list` and `show` requests and returns a result after modal interaction.
It does not yet implement generic `interaction.dismiss` or `interaction.response`
transport messages.

Every entry includes text, desired surface, optional semantic anchor and
capability prerequisites. Anchors are stable names resolved by each host, not
agent-provided CSS selectors. Missing anchors, surfaces or capabilities must
report unsupported or use an explicit accessible host fallback; never silently
claim success. Entries contain no executable instructions. Render all text as
text, never as HTML. The parser rejects extra fields, unknown catalog IDs,
unbounded external content, commands and arbitrary links. The source links in
the catalog are host-authored attribution; the first implementation does not
automatically open them.

The Theia adapter provides a `devforge_learning` MCP tool to list catalog IDs
and show the known DidYouKnow and KnowledgeDrop examples in native modals. Two
tooltip examples attach to host-created controls in the change-review dialog;
without the associated anchor, the request reports unsupported. Guided-event
entries also report unsupported, rather than pretending to run an IDE action.
The independent gallery demonstrates the same shared renderer without an IDE.

The VS Code extension also renders the DidYouKnow and KnowledgeDrop entries;
its `ide_show_learning` MCP tool acknowledges the request without reporting
whether the user completed it. It opens native workspace search with supplied
terms, but does not apply a workspace-wide replacement. The current Theia
literal replacement operates on one loaded file. Codex/Claude connections and
an A2UI renderer remain unverified; the semantic rename factoid applies only
where a suitable provider is installed. See the [golden patterns](golden-interaction-patterns.md)
for concrete examples and host-specific boundaries.

## A2UI direction

The [official A2UI documentation](https://a2ui.org/) describes a declarative
catalog and native rendering approach. An eventual compatibility adapter can
translate a pinned A2UI protocol/version and approved components into these
host-owned events. Its exact mappings, validation, state and lifecycle require
integration tests; this catalog is not a claim of A2UI conformance. No generated
HTML, scripts, arbitrary IDE commands or caller-selected code are accepted.

Recommended future events: open a supported surface, update a bounded piece of
view state, move between explicitly declared steps, collect a local user choice,
report completion/cancellation, and close a surface. Version and correlate each
event, bound queues and text, and report support per host. Add data models for
editable plans, files and questions only when corresponding native operations
and user-visible outcomes are implemented and tested.
