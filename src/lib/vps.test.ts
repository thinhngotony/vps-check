import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSummaryChecks,
  compareMetric,
  evaluateIsaFlags,
  formatLatencyMs,
  formatReportCsv,
  getUsageSeverity,
  normalizeMacCpuFlags,
  parseBandwidthMbps,
  parseNumericMetric,
  parseThroughputMBps,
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
  assert.equal(res.isArm64, false);
  assert.equal(res.v2, true);
  assert.equal(res.v3, true);
  assert.equal(res.verdict, 'ok');
  assert.deepEqual(res.missing, []);
});

test('evaluateIsaFlags supports Apple Silicon / Linux ARM64 without false failure (Issue #2)', () => {
  const res = evaluateIsaFlags(['neon', 'aes', 'sha2', 'crc32'], true, 'arm64');
  assert.equal(res.isArm64, true);
  assert.equal(res.v2, true);
  assert.equal(res.v3, true);
  assert.equal(res.verdict, 'ok');
  assert.ok(res.verdictMessage.includes('ARM64'));
  assert.deepEqual(res.missing, []);
});

test('normalizeMacCpuFlags maps macOS Intel sysctl flag names cleanly', () => {
  const flags = normalizeMacCpuFlags('SSE4.1 SSE4.2 SSSE3 POPCNT CX16 AVX1.0 AVX2 BMI1 BMI2 F16C FMA MOVBE XSAVE LZCNT');
  const res = evaluateIsaFlags(flags, true, 'x86_64');
  assert.equal(res.v2, true);
  assert.equal(res.v3, true);
  assert.equal(res.verdict, 'ok');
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

test('getUsageSeverity matches check-vps.sh thresholds (<65 ok, 65-84 warn, >=85 fail)', () => {
  assert.equal(getUsageSeverity(0), 'ok');
  assert.equal(getUsageSeverity(64), 'ok');
  assert.equal(getUsageSeverity(65), 'warn');
  assert.equal(getUsageSeverity(84), 'warn');
  assert.equal(getUsageSeverity(85), 'fail');
  assert.equal(getUsageSeverity(100), 'fail');
});

test('renderTerminalFrame keeps exact 17-line output and exact clamped frame width across 68..120 columns for Linux and macOS ARM64', () => {
  for (const profile of Object.values(PRESET_PROFILES)) {
    for (const cols of [60, 68, 80, 88, 100, 110, 120, 140]) {
      const frame = renderTerminalFrame(profile, cols);
      const expectedW = Math.max(68, Math.min(120, cols));
      assert.equal(frame.columns, expectedW);
      assert.equal(frame.lines.length, 17, `expected 17 lines for ${profile.id} at ${cols} cols`);

      const textLines = frame.plainText.split('\n');
      for (let i = 0; i < 16; i += 1) {
        assert.equal(
          textLines[i].length,
          expectedW,
          `line ${i + 1} width mismatch for ${profile.id} at ${cols} cols`,
        );
      }
    }
  }
});

test('renderTerminalFrame renders ARM64 and SIP labels cleanly for Apple M2 Pro', () => {
  const frame = renderTerminalFrame(PRESET_PROFILES['macos-m2'], 110);
  assert.ok(frame.plainText.includes('ARM64'));
  assert.ok(frame.plainText.includes('SIP ✓ enabled'));
  assert.ok(!frame.plainText.includes('AppArmor'));
  assert.ok(!frame.plainText.includes('CPU too old'));
});

test('buildSummaryChecks and formatReportCsv reflect legacy fail/warn and macOS SIP statuses accurately', () => {
  const legacy = PRESET_PROFILES['legacy-vps'];
  const summary = buildSummaryChecks(legacy);
  assert.equal(summary.length, 6);
  assert.equal(summary[0].state, 'fail');
  assert.equal(summary[3].state, 'warn');
  assert.equal(summary[4].state, 'na');
  assert.equal(summary[5].state, 'warn');

  const macSummary = buildSummaryChecks(PRESET_PROFILES['macos-m2']);
  assert.equal(macSummary[0].label, 'ARM64');
  assert.equal(macSummary[0].state, 'ok');
  assert.equal(macSummary[macSummary.length - 1].label, 'SIP');
  assert.equal(macSummary[macSummary.length - 1].state, 'ok');

  const csv = formatReportCsv(legacy);
  assert.ok(csv.startsWith('Group,Metric,Value\n'));
  assert.ok(csv.includes('System,Hostname,node-west-04'));
  assert.ok(csv.includes('Security,CPU Vulnerabilities,3'));
});

test('formatLatencyMs and metric comparison helpers parse throughput, bandwidth, and offline values cleanly', () => {
  assert.equal(formatLatencyMs('18'), '18ms');
  assert.equal(formatLatencyMs('18', true), '18 ms');
  assert.equal(formatLatencyMs('-'), '-');
  assert.equal(formatLatencyMs('-', true), '-');

  assert.equal(parseThroughputMBps('3.1 GB/s'), 3.1 * 1024);
  assert.equal(parseThroughputMBps('512 MB/s'), 512);
  assert.equal(parseThroughputMBps('Not run'), null);

  assert.equal(parseBandwidthMbps('2.4 Gbps'), 2400);
  assert.equal(parseBandwidthMbps('840 Mbps'), 840);
  assert.equal(parseBandwidthMbps('-'), null);

  assert.equal(parseNumericMetric('405,369'), 405369);
  assert.equal(compareMetric(3100, 1100, 'higher'), 'left');
  assert.equal(compareMetric(12, 44, 'lower'), 'left');
  assert.equal(compareMetric(10, 10, 'lower'), 'tie');
  assert.equal(compareMetric(null, 10, 'higher'), null);

  const offlineReport = {
    ...PRESET_PROFILES['legacy-vps'],
    network: {
      ...PRESET_PROFILES['legacy-vps'].network,
      cfLatencyMs: '-',
      googleLatencyMs: '-',
    },
  };
  const frame = renderTerminalFrame(offlineReport, 110);
  assert.ok(!frame.plainText.includes('-ms'), 'offline terminal frame must never print -ms');
});

