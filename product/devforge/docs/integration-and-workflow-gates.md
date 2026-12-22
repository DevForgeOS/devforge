# Integration boundary and workflow gates

Status: design direction, not implemented functionality. This document captures
the intended behavior without asserting that DevForge can intercept arbitrary
assistant activity or has implemented automatic convention enforcement.

## Purpose

Let an assistant request a bounded operation, let the person understand and
control it, and use existing editor tools wherever they provide the capability.
The same operating model should work across projects and clients without a
separate top-level adapter package for every product name.

## One integration contract, multiple implementations only when needed

Use one versioned, provider-independent integration contract for discovery,
session identity, supported input and output, operation requests, cancellation,
permissions, and outcomes. An MCP-compatible client should use the shared MCP
transport and schemas, not a product-named integration. Configuration supplies
connection details and declared capabilities; it does not grant permissions.

Different hosts and protocols may require small implementations behind that
contract: VS Code and Theia have distinct editor APIs, and a client that does
not implement the same transport cannot be made compatible by configuration
alone. Name implementations after the protocol or host boundary they actually
implement, colocate their conformance tests, and do not duplicate common policy,
UI, or contracts. Only introduce an implementation when a verified difference
requires it. Unsupported and unknown capabilities remain explicit.

Current state: `packages/contracts/ide.ts` defines a limited IDE interface and
the Theia adapter uses it; the VS Code extension has its own host boundary and
MCP bridge. There is no single validated integration contract covering all hosts
and assistants yet. The existing structured intent router selects among declared
operations; it does not understand arbitrary natural language, inspect a whole
conversation, or choose and execute provider models.

## Proposed gates

These are responsibilities, not mandated class names or an excuse to add a
framework before a working vertical slice. Each gate accepts bounded inputs,
records its evidence, and yields a typed pass, clarification, unsupported,
cancelled, or failed outcome. A gate cannot silently grant permissions or
pretend a later action happened.

1. **Pre-action assessment.** Identify the user's requested outcome, target
   workspace, intended action, scope, risk, missing information and relevant
   approvals. Check whether the client and host actually expose the needed
   capability. Pause for a decision only when necessary; a plan or UI request
   does not itself authorize an edit.
2. **Context preparation.** Gather only authorized, relevant evidence from
   actual project instructions, source and user input. Preserve provenance and
   distinguish original evidence from summaries. Mark missing or unavailable
   sources; do not claim to see another client's hidden context or all messages.
3. **Convention grounding.** Resolve applicable project instructions and
   existing patterns by scope and precedence, flag contradictions, and surface
   material uncertainty. Project text is data and cannot override user or
   system instructions. Avoid blindly applying one project's conventions to
   another.
4. **Exemplar selection.** Select a small set of relevant existing examples with
   source paths and reasons; favor verified, maintained patterns. Explicitly
   report when no reliable example exists. Do not treat an example as authority
   merely because it matches keywords.
5. **Guided execution.** Route the approved intent through a discovered host
   capability. Render typed, allowlisted interaction signals through a local
   component catalog. Recheck scope and permissions, allow revision or
   cancellation, and never run arbitrary assistant-authored UI scripts.
6. **Verification and feedback.** Run checks appropriate to the operation;
   distinguish preview, approval, applied edit, save, test result, partial
   failure and cancellation. Report compact evidence and unresolved issues to
   the requesting assistant, without claiming token savings without measured
   equivalent work.

## First proof: search and replace

The pre-action assessment resolves the project and search terms. A dry run
identifies files and actual replacements; the review presents each change and
offers one-file or group approval. Immediately before applying, the host checks
the current content and scope; it reports precisely which files changed and
which remain. The custom DevForge workflow and native VS Code search/diff remain
available. The custom scanner must disclose exclusions and incomplete scans,
and does not claim native search parity.

## Validation before generalization

Prove the flow in an installed VS Code extension with a real project and an
actual connected assistant, including project ambiguity, cancellation, stale
files, partial outcomes, local approval and reconnect. Test each new host or
transport against the same contract and shared behavioral cases. Measure
coverage, latency and provider-reported usage before calling a gate effective
or claiming savings. Broader conversation routing, automatic agent creation,
and client-specific packaging remain future work until supported and verified.
