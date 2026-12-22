# AI clients and visual activity: product contract

Status: design proposal. The existing VS Code extension supports a separate
review window, guided search and selected MCP tools; the event stream and
components described below are not yet implemented.

## Connection and ownership

An AI client calls DevForge's MCP server; the server validates a small,
versioned request and routes it to the interaction runtime. A presentation
adapter renders reusable components, and an IDE adapter invokes only discovered,
supported native operations. The UI library and interaction contracts are
independent of VS Code and any model provider. The current separate window is
served by the VS Code extension and is not an independent desktop runtime.

Codex CLI/IDE and Claude Code have documented MCP support. The repository has
configuration helpers for Codex and Claude Desktop, but actual client sessions
have not been verified. Grok is not a single integration target: xAI documents
remote MCP tools in its API, which does not establish that the Grok consumer app
can connect to a local VS Code endpoint. Verify each specific client and its
transport. Never expose the local bridge to the public internet as a shortcut.
ChatGPT MCP Apps are a separate host surface and connection problem.

## Activity signals

DevForge can show actions it performs and events a client explicitly sends or
exposes through a supported integration. MCP alone does not give DevForge an
automatic feed of every action or private reasoning in another client. Label
unconfirmed client statements as reported, and do not claim to observe actions
outside the integration. Avoid collecting hidden reasoning, transcripts, source
contents or secrets by default.

Proposed envelope: schema version, event ID, correlation/operation ID, timestamp,
source (client-reported, DevForge runtime, or host-observed), workspace identity,
event type, lifecycle state, bounded safe data and optional registered action ID.
The authenticated host supplies identity and scope, not a model-provided label.
Deduplicate events, bound queues and sizes, expire stale requests, and make
disconnects and missing events visible. Do not render model-supplied HTML or run
model-supplied scripts, selectors or arbitrary commands.

| Event family | Plain-language presentation | Evidence and action |
| --- | --- | --- |
| Intent reported | “The assistant wants to find where this name is used.” | A statement, not proof an action ran. |
| Action requested / running | “Looking for references in your project.” | A registered capability; show workspace and cancel where supported. |
| Action completed / failed | “Found 3 references” or “The search could not finish.” | Only host-observed results may claim completion; show partial results. |
| Review requested | A plan, ADR, file change, rule or memory in a navigable review | Show exact scope, edit, approve/reject and actual effect. |
| Permission requested | “Allow this action once” with resource and operation | Local user decides; host enforces the exact grant before execution. |
| Learning moment | Tooltip, DidYouKnow, KnowledgeDrop, or guided step | Registered content/anchor; fallback if host cannot highlight it. |
| Verification | “Tests passed”, “Not run”, or actual failure | Derive from an observed test result, never from intent. |

## Initial reusable components

An activity timeline groups related steps; a plain-language action card gives
what, where, why and status; a foreground review modal supports outline, next/
previous, edit, save and decisions; a permission card shows once/session/deny;
a guided walkthrough advances only on observed results; a factoid or tooltip
explains a specific control; and a results card links to verifiable evidence.
Each component needs keyboard access, screen-reader labels, focus restoration,
bounded text, loading/empty/error states and a clear distinction between a
client's claim and an observed result. Unknown event types get a safe generic
view, not executable markup.

## First acceptance slice

From a real configured Codex or Claude client, invoke a DevForge MCP tool in an
actual trusted VS Code workspace; display a correlated requested/running/result
sequence in the separate window; call the real supported editor action; verify
success, failure and cancellation; and return a compact outcome. Demonstrate a
second client separately. Until tested, report client setup as unverified. Rule
approval currently returns text only; scoped grants are a tested policy primitive
and are not yet enforced by the host. No token reduction is established until
matched real measurements, including tool overhead, are recorded.

## References

- [Codex MCP setup](https://developers.openai.com/learn/docs-mcp)
- [Claude Code overview](https://code.claude.com/docs/en/overview)
- [xAI API remote MCP tools](https://docs.x.ai/developers/pricing)
- [ChatGPT MCP Apps quickstart](https://developers.openai.com/plugins/build/app-quickstart)
- [MCP progress notifications](https://py.sdk.modelcontextprotocol.io/handlers/progress/)
