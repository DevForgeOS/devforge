# Benchmark plan

For reporting recorded runs, see [benchmark reporting](REPORTING.md).

No token-saving percentage is claimed. Compact outputs and a single discoverable
tool reduce payload surface by design, but actual model tokens and task success
must be measured. Bytes are not tokens.

The internal dashboard's recording control pauses new local diagnostic events
and relay measurements. Previous events remain in local SQLite history; writes
already queued may finish. The latest native search review shows recorded preview,
audit, decision and replacement events when present. Its review interval includes
assistant work and human waiting; the interval from replacement request through
verification includes the local confirmation. Neither is model execution time.
Recording can be resumed per workspace. This is not a client authorization or
role-based access control mechanism.

OpenAI documents provider usage in `codex exec --json` turn-completion events:
[Testing Agent Skills Systematically with Evals](https://developers.openai.com/blog/eval-skills).
That is a possible source for a separately authorized benchmark runner; this
editor's MCP connection does not receive those events from the existing desktop
chat. The internal diagnostics must continue to show token usage as unavailable
until a real, attributable usage source is connected. A token count alone is
not a bill or a measured savings comparison.

Use pinned repositories and equivalent tasks: reference discovery, same-file
semantic rename, cross-file rename (currently unsupported), literal replacement,
import-aware move (currently unsupported), and diagnostics after an edit. Include
unicode, comments/string false positives, generated files, stale edits, provider
absence and broken builds. Record unsupported cases as unsupported, never success.

Compare a plain agent, Serena at a recorded version, and DevForge using the same
model, tokenizer, prompts, language servers and machine. Separate warm and cold
runs; record duplicate language-server process counts. Randomize run order and
repeat. Store raw traces with secrets/source redacted and a fixed expected patch.

Capture: input/output tokens including tool definitions, tool calls, bytes,
latency p50/p95, provider startup/index time, files read, edit correctness against
the expected patch, fresh compile/test outcomes, undo behavior and total cost per
successful task. Report median and spread, failures and exclusions. Do not compare
latency from mocked provider tests with a real IDE run.

Suggested result columns: revision, task, adapter, model, tokenizer, warm, inputTokens,
outputTokens, calls, responseBytes, elapsedMs, servers, exactPatch, buildPassed,
status, environment. A future CI job can emit these after real-provider fixtures
exist; no fake benchmark data is included here.

## Human understanding and return on time

Compare the same task with and without a DevForge interaction: reviewing and
editing a plan, deciding on a proposed multi-file change once supported, and a
guided native search. Include people with different IDE experience. Record
task completion and correctness, active human time, waiting time, errors and
recoveries, and whether the participant can explain the action and its undo
path afterward. Observe keyboard and assistive-technology access separately.

Pair those observations with measured model input/output tokens, tool schemas
and calls, monetary cost when available, and end-to-end duration. Report the
number of participants/runs, warm or cold state, failures, uncertainty and
spread. Do not call faster UI navigation a model saving or treat lower token
usage as an improvement when it reduces understanding or correctness. Obtain
consent before recording interaction traces; omit source and secrets from shared
results. These are future measurements, not results already achieved.

## Evidence for social demonstrations

An eventual devtool should export a redacted, versioned evidence bundle alongside
the visual recording so a demo can be reproduced. Record the baseline and
DevForge run for the same task, pinned source revision, model, tokenizer and
host; include the full tool-schema/call overhead and actual provider-reported
input/output tokens, retries, elapsed time, correctness and failures. Label
simulated UI or mocked providers and distinguish bytes from tokens. An example
clip can show the guided UI, the native IDE action and a side-by-side measured
result, with accessible labels and enough context to avoid implying that an
unobserved operation occurred. Obtain consent and redact private code, secrets,
tokens and identifying paths before sharing. No such exporter or measured savings
is implemented in this repository today.

The [paired-run reporting guide](REPORTING.md) explains how to summarize supplied observations. It does not collect measurements or establish savings on its own.
