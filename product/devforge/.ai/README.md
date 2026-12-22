# Project development context

This directory holds project-specific guidance and development integration data.
`intent.md` describes the product; `workflows/` defines how changes are assessed;
`decisions/` records boundaries; and `plans/` tracks execution and evidence.
Implementations belong with the feature that owns them, not in a speculative
tree of empty technology folders. Platform-specific entry points are exceptions
when the platform requires a particular location.

`chats/` is local, ignored raw input received by enabled integrations. Existing
`sessions/` remains private and untouched. Neither directory proves complete
capture. Prompts may contain secrets: files are unencrypted, protected only by
the local filesystem, and can be deleted by the project owner. Do not add them
to commits, telemetry, examples or model context without an explicit decision.
No retention, redaction, backup or cross-client capture service is implemented.

## Codex project hook

The repository includes `.codex/hooks.json`, a platform-required discovery path,
and its implementation in `.ai/capture/`. In a trusted project, enable/review
both hooks in Codex Settings > Hooks (or `/hooks` in the CLI). Node and Git must
be available on the host PATH. Re-review after changes if Codex requests it.
Open Codex with this repository or a subdirectory as its project. An existing
chat rooted elsewhere will not necessarily discover this project hook.

When invoked, the hook records the submitted user prompt and the latest assistant
message provided on `Stop`, grouped by a hash of the session ID. Success adds no
model context; on failure the host receives a generic error without chat text.
This does not capture every intermediate assistant message, attachment, tool
event, earlier conversation, other project, ChatGPT, Claude or another client.
An event whose working directory is outside this project is rejected. Hook
registration and automated tests do not establish that the local app has
enabled the hooks or that a live conversation was captured. Normal local OS
permissions apply; Unix mode settings do not configure Windows ACLs.

See [development workflow](workflows/development.md), [boundary decision](decisions/0001-development-pipeline.md),
and [implementation plan](plans/development-pipeline.md).
The planned project and unassigned-chat interface is described in
[conversation organization](plans/conversation-organization.md).
The phased engineering plan, run checkpoints and internal-build boundaries are
in [resumable development workflows](plans/resumable-development-workflows.md).
For visible milestones and manual checks of the native UI, see
[native interaction validation](plans/native-interactions-validation.md).
