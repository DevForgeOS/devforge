# Local security boundary

This prototype supports one local user, one backend, one workspace root and one
active IDE window. It is not a tenant isolation system. Never expose it directly
to a network or put multiple customers into one backend.

- The launch command binds to 127.0.0.1. The MCP guard requires a 32-character
  minimum bearer secret, rejects browser Origin headers and non-loopback Host
  headers, and fails closed when the secret is missing. No token is committed.
- Reads and planning require contextual consent in the IDE. Workspace trust is
  required. Mutations require a local decision in the visual review dialog, which
  shows the target and actual code changes. Agent-requested apply waits for that
  decision; the UI can also initiate apply through the same checked core path.
- Only existing local file URIs in the single workspace root are accepted.
  Backend realpath checks reject symlinks/junctions escaping that root, sibling
  prefixes, virtual files and missing files. Only loaded editor models are used.
- Apply rechecks canonical scope and trust after confirmation. In-memory version
  and exact-text checks reject concurrent editor changes. Previews expire and
  are single use, scoped to the frontend instance. Inputs and outputs are bounded.
- No shell, terminal, task execution, arbitrary command invocation or extension
  installation is exposed through this tool. No automatic fallback exists.

Theia itself is a development environment with wider filesystem and process
capabilities. Root validation is defense in depth, not an OS sandbox. Concurrent
external filesystem changes, hostile extensions and a compromised IDE/frontend
are outside this boundary. Auto-save can persist native edits. References and
diagnostics may reveal source details to the authorized client. Provider calls
currently have no cancellation/deadline or service-level rate limit, and marker
snapshots may be stale. Do not infer compile success from an empty marker list.

For managed hosting, first provide a separate OS user/container/VM, filesystem,
process namespace, credentials and backend per tenant; an authenticated gateway
with origin checks, TLS, quotas, audit retention and explicit consent; constrained
network egress; extension allowlists; and lifecycle/secret rotation tests. Those
are launch requirements for a future service, not implemented capabilities.
