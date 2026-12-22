# Conversation organization

Status: requirements and implementation plan; the organizer is not built.

People need a visible place to find chats and sessions connected to their
projects, and an inbox for conversations that have no verified project. They
should be able to inspect the source, capture coverage, project and save status,
then explicitly associate an unassigned conversation with a project. A session
may be ongoing: organization must not silently change the destination of a
running recorder, move another client's authoritative history, lose messages,
duplicate a conversation without identifying the copy, or overwrite a record.

1. Define a provider-neutral session identity and source contract, including
   discovery, project association, freshness, access rights and unsupported states.
   An absent client connection is unavailable, not an empty list.
2. Add a local unassigned inbox and project registry with explicit selection,
   private storage, conflict-safe reassignment and clear audit provenance.
   Decide whether raw records are copied or relocated and how an active capture
   switches destinations before implementing either action.
3. Build an accessible, theme-aware VS Code view with project and unassigned
   groups, search, source/coverage labels, preview, and a user-controlled
   association action. Support multiple workspace folders and avoid assuming
   that the current working directory proves intent for every conversation.
4. Integrate supported client APIs individually behind the shared contract.
   Report whether the operation organizes DevForge's local record or actually
   changes an external client's project association. Never infer the latter.
5. Test duplicate IDs, partial capture, offline sources, interrupted writes,
   reassignment during capture, project boundaries, privacy and recovery.
   Verify the real UI in VS Code and real client interactions before release.

The current project hook stores only received user-prompt and stop events for
this repository, when enabled. It is not the inbox, organizer, a registry of
all existing chats or a cross-client session integration.
