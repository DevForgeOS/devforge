# ADR 0001: Development workflow and evidence boundaries

Status: accepted as contributor guidance; automated enforcement is future work.

DevForge needs reusable development practices across UI, IDE integration,
permissions and runtime without hard-coding each provider or inventing a
language-specific framework. A contributor follows the stages in
`../workflows/development.md`; consequential decisions link to an actionable
POA&M and evidence. Relevant existing architecture, instructions and tested
examples take precedence over assumed parallel Rust/Svelte structures. The
VS Code host is currently TypeScript; Svelte exists in the repository. No Rust
runtime is established by this decision.

Client-specific integrations translate supported events into a shared capture
boundary. They cannot see messages a client does not send. The first recorder
stores received prompt and stop events as separate files in ignored `.ai/chats/`,
retaining the original parsed event and separate provenance. A stop event contains
only the latest assistant message when supplied by the host. Intermediate
messages, attachments, delivery, full transcripts and other clients are not
covered by this recorder. A hook must be configured and trusted in its actual host before any
automatic capture occurs; a test with a simulated event does not prove that.

Raw records can contain secrets and are not encrypted. Capture is local,
project-scoped and opt-in by installing/enabling an integration. Derived
summaries and plans never replace source records. Failure must be visible to
the invoking integration rather than silently treated as successful capture.
Do not read unstable transcript formats to claim complete history.

Sources: [Codex hooks](https://developers.openai.com/codex/hooks/),
[VS Code extension capabilities](https://code.visualstudio.com/api/extension-capabilities/overview),
and [MCP specification](https://modelcontextprotocol.io/specification/).
