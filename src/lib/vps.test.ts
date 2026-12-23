import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSummaryChecks,
  evaluateIsaFlags,
  formatReportCsv,
  getUsageSeverity,
  PRESET_PROFILES,
  renderTerminalFrame,
} from './vps.ts';

test('evaluateIsaFlags passes v2 and v3 when all flags present (accepting abm for lzcnt)', () => {
  const res = evaluateIsaFlags([
    'sse4_1',
    'sse4_2',
    'ssse3',
    'popcnt',
    'cx16',
    'avx',
    'avx2',
    'bmi1',
    'bmi2',
    'f16c',
    'fma',
    'movbe',
    'xsave',
    'abm',
  ]);
  assert.equal(res.v2, true);
  assert.equal(res.v3, true);
  assert.equal(res.verdict, 'ok');
  assert.deepEqual(res.missing, []);
});

test('evaluateIsaFlags fails v2 and lists missing flags on older CPUs', () => {
  const res = evaluateIsaFlags(['sse4_1', 'ssse3', 'cx16']);
  assert.equal(res.v2, false);
  assert.equal(res.v3, false);
  assert.equal(res.verdict, 'fail');
  assert.ok(res.missing.includes('sse4_2'));
  assert.ok(res.missing.includes('popcnt'));
  assert.ok(res.missing.includes('avx2'));
  assert.ok(res.missing.includes('lzcnt'));
});

test('evaluateIsaFlags returns unavailable failure state on non-Linux hosts', () => {
  const res = evaluateIsaFlags([], false);
  assert.equal(res.v2, false);
  assert.equal(res.v3, false);
  assert.equal(res.verdict, 'fail');
  assert.deepEqual(res.missing, []);
});

test('getUsageSeverity matches check-vps.sh thresholds (<65 ok, 65-84 warn, >=85 fail)', () => {
  assert.equal(getUsageSeverity(0), 'ok');
  assert.equal(getUsageSeverity(64), 'ok');
  assert.equal(getUsageSeverity(65), 'warn');
  assert.equal(getUsageSeverity(84), 'warn');
  assert.equal(getUsageSeverity(85), 'fail');
  assert.equal(getUsageSeverity(100), 'fail');
});

test('renderTerminalFrame keeps exact 17-line output and exact clamped frame width across 68..120 columns', () => {
  const report = PRESET_PROFILES['reference-xeon'];

  for (const cols of [60, 68, 80, 88, 100, 110, 120, 140]) {
    const frame = renderTerminalFrame(report, cols);
    const expectedW = Math.max(68, Math.min(120, cols));
    assert.equal(frame.columns, expectedW);
    assert.equal(frame.lines.length, 17, `expected 17 lines at ${cols} cols`);

    const textLines = frame.plainText.split('\n');
    // Lines 0..15 are the framed dashboard rows; every row must be exactly expectedW characters wide
    for (let i = 0; i < 16; i += 1) {
      assert.equal(
        textLines[i].length,
        expectedW,
        `line ${i + 1} width mismatch at ${cols} cols: got ${textLines[i].length}, expected ${expectedW}\n${textLines[i]}`,
      );
    }
  }
});

test('renderTerminalFrame switches labels and bar widths at documented breakpoints', () => {
  const report = PRESET_PROFILES['reference-xeon'];

  const compact = renderTerminalFrame(report, 76);
  assert.equal(compact.barWidth, 8);
  assert.equal(compact.labelMode, 'compact');
  assert.ok(compact.plainText.includes('Avail 12.3G'));
  assert.ok(compact.plainText.includes('G 0ms'));

  const wide = renderTerminalFrame(report, 110);
  assert.equal(wide.barWidth, 14);
  assert.equal(wide.labelMode, 'wide');
  assert.ok(wide.plainText.includes('Available 12.3 GB'));
  assert.ok(wide.plainText.includes('Google 0ms'));
});

test('buildSummaryChecks and formatReportCsv reflect legacy fail/warn statuses accurately', () => {
  const legacy = PRESET_PROFILES['legacy-vps'];
  const summary = buildSummaryChecks(legacy);
  assert.equal(summary.length, 6);
  assert.equal(summary[0].state, 'fail'); // ISA-v2
  assert.equal(summary[3].state, 'warn'); // IPv6 no-egress
  assert.equal(summary[4].state, 'na'); // Docker not installed
  assert.equal(summary[5].state, 'warn'); // AppArmor off

  const csv = formatReportCsv(legacy);
  assert.ok(csv.startsWith('Group,Metric,Value\n'));
  assert.ok(csv.includes('System,Hostname,node-west-04'));
  assert.ok(csv.includes('Security,CPU Vulnerabilities,3'));
});
