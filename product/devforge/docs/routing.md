# Routing an intent

DevForge separates a routing decision from execution. An assistant supplies a
structured intent; it does not send arbitrary code, commands or selectors. The
VS Code bridge advertises `ide_route_intent` to preview a route and
`ide_execute_intent` to dispatch one through the normal host checks.

For example, pass this as the tool arguments to `ide_execute_intent`:

```json
{"request":{"intent":"review_document","path":"docs/plan.md","purpose":"Review the plan"}}
```

The host opens its existing workspace-file review, waits for the developer's
save or cancellation, and returns its compact outcome. `find_replace` routes
directly to VS Code's native workspace search with an optional relative file or
folder scope; `learn` routes to a known learning item. Search returns `requested`,
with results unavailable and replacement not applied. It does not prove the user
has reviewed, approved, changed, or saved anything. The optional guide and
DevForge custom preview remain separately callable. The router
returns unsupported for semantic rename and import-aware file moves; it does
not substitute literal text replacement or a raw move. The router does not
interpret free-form text or bypass trust and workspace checks.

## Model recommendation

`ide_select_model` accepts profiles and explicit requirements in a request and
returns a deterministic recommendation or `no_eligible`. For example:

```json
{"request":{"profiles":[{"id":"local-example","provider":"example","available":true,"runsLocally":true,"supportsTools":true,"inputModalities":["text"],"contextWindowTokens":32000,"priority":1}],"requirements":{"inputModalities":["text"],"minContextTokens":4000,"localOnly":true,"requireTools":true},"preference":"priority"}}
```

Other supported preferences are `lowest_input_price` and `largest_context`.
Optional requirements can restrict providers and maximum declared input price.
All profile facts are caller-supplied, and are not checked against real provider
availability, privacy policies or current prices. Input price alone is not total
task cost. No providers or credentials are configured, no model is invoked, and
no quality, latency or token savings are claimed. Durable user profiles, explicit
override UX, real provider execution and evaluation are future work.
