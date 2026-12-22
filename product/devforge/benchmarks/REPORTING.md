# Reporting recorded benchmark results

The report tool takes a local JSON file of measured, paired runs and emits
Markdown or JSON. It does not run models, collect telemetry, upload data,
estimate tokens from bytes, or make up measurements. Review and redact your
input before sharing results.

```sh
node benchmarks/report.mjs measurements.json
node benchmarks/report.mjs measurements.json --format json
node --test benchmarks/report.test.mjs
```

Use schema version `1`. The top-level fields are `schemaVersion`, `scenario`,
and `runs`. `scenario` identifies the task, revision, model, tokenizer,
environment, and the source of the measurements using `id`, `revision`,
`provider`, `model`, `tokenizer`, `environment`, and `measurementSource`. All are short
identifiers, not file paths or free-form source text.

Each run has a `pairId`, `variant` (`baseline` or `devforge`), `status`
(`success`, `failed`, or `unsupported`), and `warm` boolean. Successful runs
also require actually measured `inputTokens`, `outputTokens`, and `elapsedMs`
as nonnegative integers. `costMicroUsd`, when available, must be the actual
measured cost in integer millionths of one US dollar. Failed or unsupported
runs may omit measurements. A pair contains at most one run of each variant;
all runs in a report must have the same warm/cold state.

The report compares totals for tokens and median elapsed time across pairs
where both runs succeeded, and reports incomplete and unsuccessful pairs.
It includes cost only when every compared run has a recorded cost. A zero
baseline produces a non-comparable percentage. Neither a small sample nor a
comparison of successful pairs proves that the approach always saves time or
tokens. Use the broader benchmark plan for equivalent tasks, correctness,
human understanding, privacy and uncertainty before publishing any claim.
