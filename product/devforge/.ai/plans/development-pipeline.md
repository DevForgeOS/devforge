# Development pipeline: plan of action and milestones

Boundary: [ADR 0001](../decisions/0001-development-pipeline.md).
Detailed implementation and recovery design:
[resumable development workflows](resumable-development-workflows.md).

| Milestone | Dependency and evidence | Status |
| --- | --- | --- |
| Document contributor stages and project ownership | Existing project instructions and maintained patterns | Established as guidance |
| Preserve received prompt events locally | Scoped recorder, ignored storage and deterministic tests | Implemented locally; host delivery requires separate validation |
| Enable Codex event delivery | Project hook registration, user trust and real desktop/CLI test | Registered; user trust and live desktop/CLI delivery not yet demonstrated |
| Capture other conversation events and clients | Documented client integration and source-specific coverage tests | Not implemented |
| Link request, decision, plan, constraints and implementation | Stable identities and reviewable evidence | Not implemented |
| Execute configurable gates and collect evaluation evidence | Tested contracts, policy, actual checks and failure reporting | Not implemented |
| Integrate guided VS Code search/replace | Native review, scoped approval, stale checks and real UI validation | Existing work; end-to-end status must be verified separately |

Record source coverage, user-visible errors, privacy, permissions and test
results before claiming completion. Measure time, quality and provider-reported
tokens for comparable tasks before claiming savings. This plan is not itself an
automatic gate or permission to merge or deploy.
