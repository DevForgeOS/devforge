# DevForgeOS product source

This directory is the canonical DevForge extension and assistant source for
DevForgeOS. It was imported from `EonsofStupid/devforge-app` commit
`7df42c7d5b2ac5389a28a2caf69f547ef2678259`. The source history is retained for
the DevForgeOS integration merge. The original checkout remains untouched.

The import also includes the previously uncommitted native-review workbench
patch, visual regression test, and extension cancellation fix. Those changes
were copied from the existing checkout, not from a published commit. The
original checkout retains these and its other uncommitted work unchanged. The
imported workbench patch targets a different Code - OSS revision from
DevForgeOS. Its separate port for the hosted editor is maintained in the root
`patches/` quilt series. A Chromium test now drives a hosted native preview,
evidence-sharing decision, scripted advisory review, cancellation and approved
replacement through an authenticated local MCP client. It uses an isolated
fixture with workspace trust disabled, and does not demonstrate a live model,
Codex conversation, or remote assistant pairing.

The DevForgeOS release invokes the existing extension build and VSIX packaging
scripts and bundles the resulting extension. Set `DEVFORGE_INTERNAL_BUILD=1`
for the internal diagnostics build; omit it or set `0` for the customer build.
These builds do not by themselves configure remote assistant pairing.
