# Native search and replacement review

## Objective

Let an assistant request a search in the selected VS Code workspace, show the
real VS Code search and replacement controls, and explain the next decision
without executing an edit. People can inspect results and native diffs and make
the final replacement themselves. DevForge should use editor theme colors and
native components wherever possible, adding accessible guidance only when it
helps the person understand or decide.

## Platform boundary

Stable VS Code exposes `workbench.action.findInFiles` to open workspace search
and `vscode.diff` to open a native diff. Its proposed text-search API is not a
stable Marketplace extension API. Opening native search does not return a list
of matches, the user's decision, or a verified application outcome. DevForge
must report the action as shown, never as previewed, approved, or applied.
See [VS Code commands](https://code.visualstudio.com/api/references/commands)
and [proposed APIs](https://code.visualstudio.com/api/advanced-topics/using-proposed-api).

## Implementation sequence

1. Route local and MCP-guided search to the native search UI with bounded terms,
   explicit workspace trust and no edit on dispatch. Provide concise contextual
   guidance with an opt-out and a route back to VS Code search.
2. Keep any independent replacement scanner explicitly identified as such;
   never represent it as native search or treat its exclusions as native search
   semantics. Reject incomplete previews and stale versions before any edit.
3. Verify actual visible behavior on the DevForge repository, including search
   terms and native search results, with no changes made. Exercise the host
   through a real MCP client and verify compact, truthful outcomes.
4. Measure real project latency, scope/exclusion differences and cancellation.
   Keep token savings unclaimed until measured against equivalent tasks.

## Acceptance and gaps

Native search must open in the selected trusted project, accept literal terms,
and let the user review before any change. A request acknowledgement cannot
stand in for a completed replacement. A reliable native result stream, full
per-file AI review, cross-client integration, progress, cancellation and the
independent scanner's large-project scalability remain separate work until
tested. No browser window is needed for the VS Code flow.
