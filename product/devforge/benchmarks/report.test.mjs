import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildReport, renderMarkdown } from './report.mjs';

// Synthetic fixtures test the calculations; these are not benchmark results.
const scenario = { id: 'fixture', revision: 'test', provider: 'fixture-provider', model: 'fixture/model-v1', tokenizer: 'test-tokenizer', environment: 'test-machine', measurementSource: 'fixture' };
const input = (runs) => ({ schemaVersion: 1, scenario, runs });
const measured = (pairId, variant, inputTokens, outputTokens, elapsedMs, costMicroUsd) => ({ pairId, variant, status: 'success', warm: true, inputTokens, outputTokens, elapsedMs, ...(costMicroUsd === undefined ? {} : { costMicroUsd }) });

test('compares only matched successful measurements and includes missing-run counts', () => {
  const report = buildReport(input([
    measured('one', 'baseline', 100, 50, 1000, 5), measured('one', 'devforge', 70, 30, 500, 3),
    measured('two', 'baseline', 50, 50, 2000, 4), measured('two', 'devforge', 30, 20, 1000, 2),
    { pairId: 'three', variant: 'baseline', status: 'unsupported', warm: true }, measured('three', 'devforge', 2, 2, 30),
    measured('four', 'baseline', 2, 2, 30)
  ]));
  assert.deepEqual(report.coverage, { recordedRuns: 7, successfulPairs: 2, incompletePairs: 1, unsuccessfulPairs: 1 });
  assert.deepEqual(report.tokens, { baseline: 250, devforge: 150, reductionPercent: 40 });
  assert.deepEqual(report.elapsedMs, { baselineMedian: 1500, devforgeMedian: 750, reductionPercent: 50 });
  assert.deepEqual(report.costMicroUsd, { baseline: 9, devforge: 5, reductionPercent: 44.44 });
  assert.match(renderMarkdown(report), /2 successful pairs/);
  assert.match(renderMarkdown(report), /recorded runs only/);
});

test('omits costs if any successful measurement is missing and does not divide by zero', () => {
  const report = buildReport(input([measured('one', 'baseline', 0, 0, 0), measured('one', 'devforge', 4, 2, 1, 3)]));
  assert.equal(report.tokens.reductionPercent, null);
  assert.equal(report.elapsedMs.reductionPercent, null);
  assert.equal(report.costMicroUsd, null);
  assert.match(renderMarkdown(report), /Cost comparison unavailable/);
});

test('rejects fabricated or ambiguous inputs and avoids reporting a reduction without a valid pair', () => {
  const baseline = measured('one', 'baseline', 3, 1, 5);
  assert.throws(() => buildReport(input([baseline, baseline])), /Duplicate/);
  assert.throws(() => buildReport(input([baseline, { ...measured('one', 'devforge', 1, 1, 2), warm: false }])), /warm and cold/);
  assert.throws(() => buildReport(input([{ ...baseline, inputTokens: undefined }])), /Invalid benchmark input/);
  assert.throws(() => buildReport(input([{ ...baseline, elapsedMs: -1 }])), /Invalid benchmark input/);
  assert.throws(() => buildReport({ schemaVersion: 1, scenario: { ...scenario, id: '<script>' }, runs: [baseline] }), /Invalid benchmark input/);
  const report = buildReport(input([baseline]));
  assert.equal(report.tokens, null);
  assert.match(renderMarkdown(report), /No matched successful runs/);
});

test('CLI exports the measured JSON report and rejects an incomplete format option', () => {
  const directory = mkdtempSync(join(tmpdir(), 'devforge-report-test-'));
  const fixture = join(directory, 'input.json');
  try {
    writeFileSync(fixture, JSON.stringify(input([measured('one', 'baseline', 3, 1, 5), measured('one', 'devforge', 2, 1, 4)])));
    const cli = fileURLToPath(new URL('./report.mjs', import.meta.url));
    const result = spawnSync(process.execPath, [cli, fixture, '--format', 'json'], { encoding: 'utf8' });
    assert.equal(result.status, 0);
    assert.equal(JSON.parse(result.stdout).tokens.reductionPercent, 25);
    assert.equal(spawnSync(process.execPath, [cli, fixture, '--format'], { encoding: 'utf8' }).status, 2);
  } finally { unlinkSync(fixture); rmdirSync(directory); }
});
