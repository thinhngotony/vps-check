import { useEffect, useMemo, useState } from 'react';
import type { ProfileId, VpsReport } from '../lib/types';
import {
  compareMetric,
  formatLatencyMs,
  parseBandwidthMbps,
  parseNumericMetric,
  parseThroughputMBps,
  PRESET_PROFILES,
} from '../lib/vps';

interface CompareViewProps {
  primaryReport: VpsReport;
  liveReport: VpsReport | null;
  importedReport: VpsReport | null;
}

interface CompareRow {
  group: string;
  metric: string;
  left: string;
  right: string;
  winner?: 'left' | 'right' | 'tie' | null;
}

export function CompareView({ primaryReport, liveReport, importedReport }: CompareViewProps) {
  const candidates = useMemo(() => {
    const list: { id: ProfileId; label: string; report: VpsReport }[] = [];
    if (importedReport) {
      list.push({
        id: 'imported',
        label: `Imported: ${importedReport.system.hostname}`,
        report: importedReport,
      });
    }
    if (liveReport) {
      list.push({ id: 'live', label: 'Live Container Host', report: liveReport });
    }
    list.push(
      { id: 'reference-xeon', label: 'Xeon Debian 13 (README)', report: PRESET_PROFILES['reference-xeon'] },
      { id: 'macos-m2', label: 'Apple M2 Pro (macOS ARM64)', report: PRESET_PROFILES['macos-m2'] },
      { id: 'legacy-vps', label: 'Legacy Budget VPS', report: PRESET_PROFILES['legacy-vps'] },
    );
    return list;
  }, [liveReport, importedReport]);

  const pickDefaultBaseline = (activeId: string): ProfileId => {
    if (activeId !== 'reference-xeon') return 'reference-xeon';
    return 'macos-m2';
  };

  const [baselineId, setBaselineId] = useState<ProfileId>(() =>
    pickDefaultBaseline(primaryReport.id),
  );

  // Auto-avoid comparing a host against itself or a removed candidate
  useEffect(() => {
    const exists = candidates.some((c) => c.id === baselineId);
    if (!exists || baselineId === primaryReport.id) {
      const next = candidates.find((c) => c.id !== primaryReport.id)?.id ?? 'reference-xeon';
      setBaselineId(next);
    }
  }, [primaryReport.id, baselineId, candidates]);

  const baseline =
    candidates.find((c) => c.id === baselineId)?.report ?? PRESET_PROFILES['reference-xeon'];

  const rows: CompareRow[] = [
    {
      group: 'System',
      metric: 'Host / OS',
      left: `${primaryReport.system.hostname} · ${primaryReport.system.os}`,
      right: `${baseline.system.hostname} · ${baseline.system.os}`,
    },
    {
      group: 'System',
      metric: 'CPU & Cores',
      left: `${primaryReport.system.cpu} (${primaryReport.system.cores}c)`,
      right: `${baseline.system.cpu} (${baseline.system.cores}c)`,
      winner: compareMetric(primaryReport.system.cores, baseline.system.cores, 'higher'),
    },
    {
      group: 'System',
      metric: 'Arch / Virt',
      left: `${primaryReport.system.arch} · ${primaryReport.system.virt}`,
      right: `${baseline.system.arch} · ${baseline.system.virt}`,
    },
    {
      group: 'System',
      metric: 'Load / CPU Steal',
      left: `${primaryReport.system.loadAvg} · ${primaryReport.system.stealPct}% steal`,
      right: `${baseline.system.loadAvg} · ${baseline.system.stealPct}% steal`,
      winner: compareMetric(
        parseNumericMetric(primaryReport.system.stealPct),
        parseNumericMetric(baseline.system.stealPct),
        'lower',
      ),
    },
    {
      group: 'CPU / ISA',
      metric: 'Toolchain Verdict',
      left: primaryReport.isa.isArm64
        ? 'OK (ARM64)'
        : `${primaryReport.isa.verdict.toUpperCase()} (v2:${primaryReport.isa.v2 ? '✓' : '✗'} v3:${primaryReport.isa.v3 ? '✓' : '✗'})`,
      right: baseline.isa.isArm64
        ? 'OK (ARM64)'
        : `${baseline.isa.verdict.toUpperCase()} (v2:${baseline.isa.v2 ? '✓' : '✗'} v3:${baseline.isa.v3 ? '✓' : '✗'})`,
      winner: compareMetric(
        primaryReport.isa.verdict === 'ok' ? 1 : 0,
        baseline.isa.verdict === 'ok' ? 1 : 0,
        'higher',
      ),
    },
    {
      group: 'Memory',
      metric: 'RAM / Used',
      left: `${primaryReport.memory.totalGb.toFixed(1)} GB (${primaryReport.memory.usedPct}% used)`,
      right: `${baseline.memory.totalGb.toFixed(1)} GB (${baseline.memory.usedPct}% used)`,
      winner: compareMetric(primaryReport.memory.totalGb, baseline.memory.totalGb, 'higher'),
    },
    {
      group: 'Storage',
      metric: 'Root Volume',
      left: `${primaryReport.storage.size} ${primaryReport.storage.diskType} (${primaryReport.storage.usedPct}% used)`,
      right: `${baseline.storage.size} ${baseline.storage.diskType} (${baseline.storage.usedPct}% used)`,
    },
    {
      group: 'Benchmark',
      metric: 'Sequential Write',
      left: primaryReport.benchmark.writeSpeed,
      right: baseline.benchmark.writeSpeed,
      winner: compareMetric(
        parseThroughputMBps(primaryReport.benchmark.writeSpeed),
        parseThroughputMBps(baseline.benchmark.writeSpeed),
        'higher',
      ),
    },
    {
      group: 'Benchmark',
      metric: 'Sequential Read',
      left: primaryReport.benchmark.readSpeed,
      right: baseline.benchmark.readSpeed,
      winner: compareMetric(
        parseThroughputMBps(primaryReport.benchmark.readSpeed),
        parseThroughputMBps(baseline.benchmark.readSpeed),
        'higher',
      ),
    },
    {
      group: 'Benchmark',
      metric: '4K Random IOPS',
      left: primaryReport.benchmark.iops4k,
      right: baseline.benchmark.iops4k,
      winner: compareMetric(
        parseNumericMetric(primaryReport.benchmark.iops4k),
        parseNumericMetric(baseline.benchmark.iops4k),
        'higher',
      ),
    },
    {
      group: 'Benchmark',
      metric: 'CPU SHA-256 (1-core)',
      left: primaryReport.benchmark.cpuHashSpeed,
      right: baseline.benchmark.cpuHashSpeed,
      winner: compareMetric(
        parseThroughputMBps(primaryReport.benchmark.cpuHashSpeed),
        parseThroughputMBps(baseline.benchmark.cpuHashSpeed),
        'higher',
      ),
    },
    {
      group: 'Network',
      metric: 'Download Burst',
      left: primaryReport.network.downloadSpeed,
      right: baseline.network.downloadSpeed,
      winner: compareMetric(
        parseBandwidthMbps(primaryReport.network.downloadSpeed),
        parseBandwidthMbps(baseline.network.downloadSpeed),
        'higher',
      ),
    },
    {
      group: 'Network',
      metric: 'Latency (CF / Google)',
      left: `${formatLatencyMs(primaryReport.network.cfLatencyMs, true)} / ${formatLatencyMs(primaryReport.network.googleLatencyMs, true)}`,
      right: `${formatLatencyMs(baseline.network.cfLatencyMs, true)} / ${formatLatencyMs(baseline.network.googleLatencyMs, true)}`,
      winner: compareMetric(
        parseNumericMetric(primaryReport.network.cfLatencyMs),
        parseNumericMetric(baseline.network.cfLatencyMs),
        'lower',
      ),
    },
    {
      group: 'Security',
      metric: 'Vulns & Protection',
      left: `${primaryReport.security.cpuVulns} vulns · ${primaryReport.security.securityLabel} ${primaryReport.security.appArmorEnabled ? 'on' : 'off'}`,
      right: `${baseline.security.cpuVulns} vulns · ${baseline.security.securityLabel} ${baseline.security.appArmorEnabled ? 'on' : 'off'}`,
      winner: compareMetric(
        primaryReport.security.cpuVulns,
        baseline.security.cpuVulns,
        'lower',
      ),
    },
  ];

  return (
    <section
      aria-label="VPS Comparison Matrix"
      className="bg-white dark:bg-[#111723] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
    >
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Side-by-Side Host Comparison
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Compare the active profile against live, imported, or reference Linux and macOS hosts. Faster or healthier metrics are highlighted.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="compare-baseline"
            className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap"
          >
            Baseline
          </label>
          <select
            id="compare-baseline"
            value={baselineId}
            onChange={(e) => setBaselineId(e.target.value as ProfileId)}
            className="h-8 px-2.5 rounded-md text-xs font-medium bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-cyan-500"
          >
            {candidates.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D121D] text-xs font-semibold text-slate-600 dark:text-slate-400">
              <th className="py-2.5 px-5 w-44">Metric</th>
              <th className="py-2.5 px-5 text-cyan-700 dark:text-cyan-400">
                Active: {primaryReport.sourceLabel}
              </th>
              <th className="py-2.5 px-5">Baseline: {baseline.sourceLabel}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {rows.map((row) => (
              <tr
                key={`${row.group}-${row.metric}`}
                className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
              >
                <td className="py-2.5 px-5 text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  {row.metric}
                </td>
                <td
                  className={`py-2.5 px-5 font-mono text-xs tabular-nums ${
                    row.winner === 'left'
                      ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {row.left}
                </td>
                <td
                  className={`py-2.5 px-5 font-mono text-xs tabular-nums ${
                    row.winner === 'right'
                      ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {row.right}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
