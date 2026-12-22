---
name: guided-ide
description: Use DevForge's native editor tools when the user wants guided VS Code search and replace or an audit of its proposed changes.
---

Use the DevForge MCP tools when the user wants to see or review a native Find and Replace. Check available tools and the paired project before acting.

Call `ide_open_assisted_search` to open native VS Code Find and Replace and a separate DevForge guidance window. When supported by the discovered tool schema, optional `query`, `replacement`, and `scope` values prefill the guide; the person can change them. On the patched workbench, typing find and replacement text in the guide updates the native search inputs; the optional scope is applied when the person opens the preview. Selecting the preview button starts the local review. On an older host, follow the tool's actual response. Use `ide_wait_native_search_review` to wait for the review without repeated model turns, or `ide_native_search_active` to discover a review already open. These return its request ID, revision and counts and request an advisory assistant audit. `ide_native_search_review` can still request a native preview directly when appropriate.

Report the returned file and match counts without guessing. For an audit, request `ide_native_search_evidence`, which asks the person locally before sharing source text and paths. Read all pages and inspect the actual proposed edits; if evidence is denied, incomplete, truncated or changed, say so and do not report an audit as complete. Send findings using `ide_native_search_submit_review` for the same revision. The local person decides whether to approve. Never claim an edit was applied, saved, verified or reviewed unless the corresponding tool reports it. The visible DevForge guidance is deterministic automation, not a model response.
