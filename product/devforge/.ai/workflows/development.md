# Development workflow

Apply this sequence to implementation work. It is guidance for contributors,
not an automatically enforced agent pipeline. Existing project and user
instructions always apply. Scale the written evidence to the decision's risk.

1. **Interrupt and assess.** Identify the requested outcome, existing work,
   authority, risks, acceptance criteria and whether any uncertainty blocks
   execution. Preserve and extend useful existing behavior.
2. **Ingest and normalize context.** Read relevant instructions, code, tests,
   previous decisions and source material. Separate observed facts, user intent,
   assumptions and open questions; retain links to original evidence.
3. **Set the boundary and plan.** Record consequential boundaries and tradeoffs
   as an ADR. Link a plan of action and milestones (POA&M) to the decision,
   ordered work, dependencies, verification and outstanding risks. Small changes
   may use an existing decision and concise task plan instead of a new ADR.
4. **Ground conventions.** Load applicable repository, platform, language,
   accessibility and security guidance. Check which constraints are actually
   supported by the selected host and scope. Do not invent a rule from a name.
5. **Select exemplars.** Inspect relevant maintained implementations and tests;
   cite paths and explain which patterns apply and where they do not. Check
   provenance before copying third-party code.
6. **Implement and prevent drift.** Follow the established ownership and typed
   boundaries; align UI and engine around capabilities and contracts, not
   artificial matching directory trees. Keep technology-specific conventions
   idiomatic. Prefer existing APIs and dependencies when they fit.
7. **Verify and report.** Run appropriate deterministic checks and real
   integration tests, inspect the actual result, and document evidence, failures,
   unsupported cases and remaining work. Pass, fail, warning and unavailable
   are distinct; a proposed gate is not an executed test.

Revisit affected decisions and checks when scope, constraints or implementation
changes. Require explicit approval where a real operation or platform requires
it. Linking plans, invoking skills, selecting exemplars and running gates are
not yet automated by this document.
