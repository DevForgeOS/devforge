# Continuous integration

GitHub `master` is the source of truth. The existing checks in
`.github/workflows/check.yml` run on pushes, pull requests, or a manual dispatch.
They build and test the core, Theia application, VS Code package, standalone
UI, benchmark reporting, ChatGPT example, and interaction gallery. These checks
do not establish compatibility with every desktop client or prove token savings.

Forgejo can run the same workflow from a private pull mirror. Forgejo 17 reads
`.github/workflows` when no `.forgejo/workflows` directory exists. A runner must
advertise `ubuntu-latest`, have network access to the configured actions source,
and be isolated appropriately for code it executes. Manual dispatch is enabled
to verify a freshly created mirror without changing the source repository.

Mirror synchronization and an Actions run are different events: verify that the
mirror has the expected commit, that Actions is enabled, and that the run itself
completed successfully. A successful GitHub run is not evidence of a Forgejo run.
Never store access tokens in workflow files, commits, logs, or screenshots.

References: [Forgejo Actions overview](https://forgejo.org/docs/v17.0/user/actions/overview/)
and [runner administration](https://forgejo.org/docs/latest/admin/actions/).
