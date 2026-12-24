import { useState } from 'react';
import type { CheckState, VpsReport } from '../lib/types';
import { buildSummaryChecks, formatLatencyMs, getUsageSeverity } from '../lib/vps';
import { encodeReportHashcode } from '../lib/hashcode';
import { copyToClipboard } from '../lib/clipboard';
import { Check, AlertTriangle, X, Minus, Play, Loader2, Share2 } from 'lucide-react';

interface DashboardViewProps {
  report: VpsReport;
  benchmarking: boolean;
  benchmarkSizeMb: number;
  onBenchmarkSizeChange: (size: number) => void;
  onRunBenchmark: () => void;
}

function StatusIcon({ state }: { state: CheckState }) {
  switch (state) {
    case 'ok':
      return <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />;
    case 'fail':
      return <X className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />;
    case 'warn':
      return <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />;
    default:
      return <Minus className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />;
  }
}

function statusTextClass(state: CheckState): string {
  switch (state) {
    case 'ok':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'fail':
      return 'text-rose-700 dark:text-rose-400';
    case 'warn':
      return 'text-amber-700 dark:text-amber-400';
    default:
      return 'text-slate-500 dark:text-slate-400';
  }
}

function UsageBar({ pct, label }: { pct: number; label: string }) {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  const severity = getUsageSeverity(clamped);
  const segments = 14;
  const filled = Math.floor((clamped * segments) / 100);

  const fillClass =
    severity === 'fail'
      ? 'bg-rose-500 dark:bg-rose-400'
      : severity === 'warn'
        ? 'bg-amber-500 dark:bg-amber-400'
        : 'bg-emerald-500 dark:bg-emerald-400';

  return (
    <div className="flex items-center gap-3 shrink-0">
      <div
        className="flex items-center gap-0.5 w-32 sm:w-44 shrink-0"
        role="progressbar"
        aria-label={label}
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        {Array.from({ length: segments }).map((_, idx) => (
          <span
            key={idx}
            className={`h-2.5 flex-1 rounded-[1px] ${
              idx < filled ? fillClass : 'bg-slate-200 dark:bg-slate-800'
            }`}
          />
        ))}
      </div>
      <span className="font-mono text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-200 w-9 text-right">
        {clamped}%
      </span>
    </div>
  );
}

function KeyValueRow({
  label,
  value,
  mono = false,
  muted = false,
}: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
  muted?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5 text-sm">
      <span className="text-slate-500 dark:text-slate-400 shrink-0">{label}</span>
      <span
        className={`text-right truncate ${mono ? 'font-mono text-[13px] tabular-nums' : ''} ${
          muted
            ? 'text-slate-500 dark:text-slate-400'
            : 'text-slate-900 dark:text-slate-100 font-medium'
        }`}
      >
        {value}
      </span>
    </div>
  );
}

export function DashboardView({
  report,
  benchmarking,
  benchmarkSizeMb,
  onBenchmarkSizeChange,
  onRunBenchmark,
}: DashboardViewProps) {
  const [copiedShare, setCopiedShare] = useState(false);

  const summaryChecks = buildSummaryChecks(report);
  const verdictOk = report.isa.verdict === 'ok';
  const benchmarkNotRun = report.benchmark.cacheNote === 'not benchmarked';
  const stealVal = Number.parseFloat(report.system.stealPct) || 0;

  const handleCopyShareLink = async () => {
    const code = encodeReportHashcode(report);
    const origin =
      typeof window !== 'undefined' && window.location.origin ? window.location.origin : '';
    const shareUrl = origin ? `${origin}/#r=${code}` : code;
    const ok = await copyToClipboard(shareUrl);
    setCopiedShare(ok);
    if (ok) {
      setTimeout(() => setCopiedShare(false), 1800);
    }
  };

  return (
    <div className="space-y-4">
      <section
        aria-label="VPS Health Overview"
        className="bg-white dark:bg-[#111723] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
      >
        {/* Host Metadata & Toolchain Verdict Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 text-sm">
              <h2 className="text-base font-bold text-slate-900 dark:text-white tracking-tight font-mono">
                {report.system.hostname}
              </h2>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                ·
              </span>
              <span className="text-slate-700 dark:text-slate-200">{report.system.os}</span>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                ·
              </span>
              <span className="text-slate-500 dark:text-slate-400 font-mono text-xs">
                {report.system.virt}
              </span>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                ·
              </span>
              <span className="text-slate-500 dark:text-slate-400 font-mono text-xs tabular-nums">
                {report.system.cores} {report.system.cores === 1 ? 'core' : 'cores'}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <time className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {report.timestampUtc}
              </time>
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedShare ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                    Link Copied
                  </>
                ) : (
                  <>
                    <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Share Link
                  </>
                )}
              </button>
            </div>
          </div>

          <div
            className="flex flex-wrap items-center gap-3 pt-0.5"
            data-testid="verdict-banner"
            data-verdict={report.isa.verdict}
          >
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-xs font-mono font-bold tracking-wide ${
                verdictOk
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300'
                  : 'bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300'
              }`}
            >
              {verdictOk ? (
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {verdictOk ? 'OK' : 'FAIL'}
            </span>
            <p
              className={`text-sm font-medium ${
                verdictOk
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {report.isa.verdictMessage}
            </p>
          </div>
        </div>

        {/* 2-Column 8-Group Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 border-b border-slate-200 dark:border-slate-800">
          {/* Row 1 Left: System */}
          <div className="p-4 sm:px-5 sm:py-4 lg:border-r lg:border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-xs font-semibold tracking-wider text-cyan-700 dark:text-cyan-400 mb-2">
              System
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
              <KeyValueRow label="CPU Model" value={report.system.cpu} mono />
              <KeyValueRow
                label="Arch & Virtualization"
                value={`${report.system.arch} · ${report.system.cores} cores · ${report.system.virt}`}
                mono
              />
              <KeyValueRow
                label="Kernel / Load / Steal"
                value={
                  <span>
                    <span className="text-slate-500 dark:text-slate-400">{report.system.kernel}</span>
                    <span className="text-slate-400 dark:text-slate-600 mx-1.5">·</span>
                    <span>load {report.system.loadAvg}</span>
                    <span className="text-slate-400 dark:text-slate-600 mx-1.5">·</span>
                    <span
                      className={
                        stealVal >= 5
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-600 dark:text-slate-300'
                      }
                    >
                      {report.system.stealPct}% steal
                    </span>
                  </span>
                }
                mono
              />
            </div>
          </div>

          {/* Row 1 Right: Memory */}
          <div className="p-4 sm:px-5 sm:py-4 lg:border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-xs font-semibold tracking-wider text-cyan-700 dark:text-cyan-400 mb-2">
              Memory
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
              <KeyValueRow
                label="Total / Available"
                value={
                  <span>
                    <span className="text-slate-900 dark:text-white">
                      {report.memory.totalGb.toFixed(1)} GB
                    </span>
                    <span className="text-slate-400 dark:text-slate-600 mx-1.5">/</span>
                    <span className="text-emerald-700 dark:text-emerald-400">
                      {report.memory.availableGb.toFixed(1)} GB free
                    </span>
                  </span>
                }
                mono
              />
              <div className="flex items-center justify-between gap-4 py-2 text-sm">
                <span className="text-slate-500 dark:text-slate-400 shrink-0">Used</span>
                <div className="flex-1 flex justify-end">
                  <UsageBar pct={report.memory.usedPct} label="Memory utilization" />
                </div>
              </div>
              <KeyValueRow
                label="Swap"
                value={report.memory.swapGb > 0 ? `${report.memory.swapGb.toFixed(1)} GB` : 'None'}
                mono
                muted={report.memory.swapGb <= 0}
              />
            </div>
          </div>

          {/* Row 2 Left: CPU / ISA */}
          <div className="p-4 sm:px-5 sm:py-4 lg:border-r lg:border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between gap-4 mb-2">
              <h3 className="text-xs font-semibold tracking-wider text-cyan-700 dark:text-cyan-400">
                CPU / ISA Flags
              </h3>
              <div className="flex items-center gap-4 text-xs font-mono">
                {report.isa.isArm64 ? (
                  <>
                    <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                      <StatusIcon state="ok" />
                      ARM64
                    </span>
                    <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                      <StatusIcon state="ok" />
                      NEON/AES
                    </span>
                  </>
                ) : (
                  <>
                    <span
                      className={`inline-flex items-center gap-1 ${statusTextClass(
                        report.isa.v2 ? 'ok' : 'fail',
                      )}`}
                    >
                      <StatusIcon state={report.isa.v2 ? 'ok' : 'fail'} />
                      ISA-v2
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 ${statusTextClass(
                        report.isa.v3 ? 'ok' : 'fail',
                      )}`}
                    >
                      <StatusIcon state={report.isa.v3 ? 'ok' : 'fail'} />
                      ISA-v3
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="space-y-2.5">
              <p className="text-sm text-slate-700 dark:text-slate-300">
                {report.isa.isArm64 ? (
                  <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                    <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                    Native 64-bit ARMv8 instruction set verified
                  </span>
                ) : report.isa.v3 && report.isa.missing.length === 0 ? (
                  <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                    <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                    All 14 required ISA-v2 and ISA-v3 flags present
                  </span>
                ) : report.isa.missing.length > 0 ? (
                  <span>
                    <span className="font-semibold text-amber-700 dark:text-amber-400">
                      Missing:{' '}
                    </span>
                    <span className="font-mono text-xs text-slate-700 dark:text-slate-300">
                      {report.isa.missing.join(', ')}
                    </span>
                  </span>
                ) : (
                  <span className="text-slate-500 dark:text-slate-400">
                    ISA flags unavailable on this host
                  </span>
                )}
              </p>

              <div className="grid grid-cols-2 gap-x-6 gap-y-1 pt-0.5 text-xs font-mono">
                <div>
                  <div className="text-slate-500 dark:text-slate-400 mb-1 font-sans font-medium">
                    {report.isa.isArm64 ? 'ARMv8 Vector / Crypto' : 'x86-64-v2 (5 flags)'}
                  </div>
                  <div className="flex flex-wrap gap-x-2.5 gap-y-1">
                    {report.isa.v2Flags.map((flag) => (
                      <span
                        key={flag.name}
                        className={
                          flag.present
                            ? 'text-slate-800 dark:text-slate-200'
                            : 'text-rose-600 dark:text-rose-400 line-through'
                        }
                      >
                        {flag.present ? '✓' : '✗'} {flag.name}
                      </span>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400 mb-1 font-sans font-medium">
                    {report.isa.isArm64 ? 'ARMv8 Hashing / CRC' : 'x86-64-v3 (9 flags)'}
                  </div>
                  <div className="flex flex-wrap gap-x-2.5 gap-y-1">
                    {report.isa.v3Flags.map((flag) => (
                      <span
                        key={flag.name}
                        className={
                          flag.present
                            ? 'text-slate-800 dark:text-slate-200'
                            : 'text-amber-700 dark:text-amber-400 line-through'
                        }
                      >
                        {flag.present ? '✓' : '✗'} {flag.name}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Row 2 Right: Network */}
          <div className="p-4 sm:px-5 sm:py-4 lg:border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-xs font-semibold tracking-wider text-cyan-700 dark:text-cyan-400 mb-2">
              Network & Regional Latency
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
              <KeyValueRow
                label="Interface & IPv4"
                value={
                  <span>
                    <span>
                      {report.network.iface} · {report.network.ipv4}
                    </span>
                    {report.network.downloadSpeed !== '-' && (
                      <>
                        <span className="text-slate-400 dark:text-slate-600 mx-1.5">·</span>
                        <span className="text-emerald-700 dark:text-emerald-400">
                          {report.network.downloadSpeed}
                        </span>
                      </>
                    )}
                  </span>
                }
                mono
              />
              <KeyValueRow
                label="IPv6 Connectivity"
                value={
                  <span
                    className={`inline-flex items-center gap-1.5 ${statusTextClass(
                      report.network.ipv6Status === 'working'
                        ? 'ok'
                        : report.network.ipv6Status === 'no-egress'
                          ? 'warn'
                          : 'na',
                    )}`}
                  >
                    <StatusIcon
                      state={
                        report.network.ipv6Status === 'working'
                          ? 'ok'
                          : report.network.ipv6Status === 'no-egress'
                            ? 'warn'
                            : 'na'
                      }
                    />
                    {report.network.ipv6Status === 'working'
                      ? 'Working'
                      : report.network.ipv6Status === 'no-egress'
                        ? 'No egress'
                        : 'Unavailable'}
                  </span>
                }
              />
              <div className="pt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] font-mono">
                {(report.network.regional.length > 0
                  ? report.network.regional
                  : [
                      { region: 'Global', label: 'Cloudflare', latencyMs: report.network.cfLatencyMs },
                      { region: 'Global', label: 'Google', latencyMs: report.network.googleLatencyMs },
                    ]
                ).map((item) => (
                  <span key={item.label} className="inline-flex items-baseline gap-1 whitespace-nowrap">
                    <span className="text-slate-500 dark:text-slate-400">{item.label}</span>
                    <span className="text-slate-900 dark:text-slate-100 font-semibold tabular-nums">
                      {formatLatencyMs(item.latencyMs, true)}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Row 3 Left: Storage */}
          <div className="p-4 sm:px-5 sm:py-4 lg:border-r lg:border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-xs font-semibold tracking-wider text-cyan-700 dark:text-cyan-400 mb-2">
              Storage
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
              <KeyValueRow
                label="Root Volume"
                value={
                  <span>
                    <span>{report.storage.size}</span>
                    <span className="text-slate-400 dark:text-slate-500 ml-1.5">
                      {report.storage.diskType}
                    </span>
                    <span className="text-slate-400 dark:text-slate-600 mx-2">·</span>
                    <span className="text-emerald-700 dark:text-emerald-400">
                      Free {report.storage.free}
                    </span>
                  </span>
                }
                mono
              />
              <div className="flex items-center justify-between gap-4 py-2 text-sm">
                <span className="text-slate-500 dark:text-slate-400 shrink-0">Used</span>
                <div className="flex-1 flex justify-end">
                  <UsageBar pct={report.storage.usedPct} label="Disk utilization" />
                </div>
              </div>
              <KeyValueRow label="Mount Source" value={report.storage.device} mono muted />
            </div>
          </div>

          {/* Row 3 Right: Disk & CPU Benchmark */}
          <div className="p-4 sm:px-5 sm:py-4 lg:border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between gap-3 mb-2">
              <h3 className="text-xs font-semibold tracking-wider text-cyan-700 dark:text-cyan-400">
                Disk & CPU Benchmark
              </h3>
              {report.isLive && (
                <div className="flex items-center gap-2">
                  <label htmlFor="benchmark-size" className="sr-only">
                    Benchmark size
                  </label>
                  <select
                    id="benchmark-size"
                    value={benchmarkSizeMb}
                    onChange={(e) => onBenchmarkSizeChange(Number(e.target.value))}
                    disabled={benchmarking}
                    className="h-7 px-2 text-xs font-mono rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 focus-visible:outline-2 focus-visible:outline-cyan-500"
                  >
                    <option value={32}>32 MB</option>
                    <option value={64}>64 MB</option>
                    <option value={128}>128 MB</option>
                  </select>
                  <button
                    type="button"
                    onClick={onRunBenchmark}
                    disabled={benchmarking}
                    className="inline-flex items-center gap-1.5 h-7 px-3 rounded-md text-xs font-medium bg-cyan-600 hover:bg-cyan-500 disabled:opacity-60 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {benchmarking ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        Running…
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3" aria-hidden="true" />
                        Run Benchmark
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>

            <div
              className="divide-y divide-slate-100 dark:divide-slate-800/70"
              data-testid="benchmark-panel"
            >
              <KeyValueRow
                label="Sequential Write / Read"
                value={
                  benchmarkNotRun
                    ? 'Not yet measured'
                    : `${report.benchmark.writeSpeed} write · ${report.benchmark.readSpeed} read`
                }
                mono
                muted={benchmarkNotRun}
              />
              <KeyValueRow
                label="4K IOPS / CPU SHA-256"
                value={
                  benchmarkNotRun
                    ? 'Not yet measured'
                    : `${report.benchmark.iops4k} IOPS · ${report.benchmark.cpuHashSpeed}`
                }
                mono
                muted={benchmarkNotRun}
              />
              <KeyValueRow
                label="Cache & Payload"
                value={
                  benchmarkNotRun
                    ? report.isLive
                      ? 'Click Run Benchmark to measure disk, CPU & download speed'
                      : 'Skipped (--fast / --no-bench mode)'
                    : `${report.benchmark.cacheNote} · ${report.benchmark.sizeMb} MB test`
                }
                muted
              />
            </div>
          </div>

          {/* Row 4 Left: Runtime */}
          <div className="p-4 sm:px-5 sm:py-4 lg:border-r border-slate-200 dark:border-slate-800">
            <h3 className="text-xs font-semibold tracking-wider text-cyan-700 dark:text-cyan-400 mb-2">
              Runtime & Services
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
              <KeyValueRow
                label="Docker Engine"
                value={
                  report.runtime.dockerVersion !== 'none' ? (
                    <span className="text-emerald-700 dark:text-emerald-400">
                      {report.runtime.dockerVersion}
                    </span>
                  ) : (
                    'Not installed'
                  )
                }
                mono
                muted={report.runtime.dockerVersion === 'none'}
              />
              <KeyValueRow
                label="Listening Ports / Failed Units"
                value={
                  <span>
                    <span>{report.runtime.openPorts} ports</span>
                    <span className="text-slate-400 dark:text-slate-600 mx-1.5">·</span>
                    <span
                      className={
                        report.runtime.failedUnits > 0
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }
                    >
                      {report.runtime.failedUnits} failed
                    </span>
                  </span>
                }
                mono
              />
            </div>
          </div>

          {/* Row 4 Right: Security */}
          <div className="p-4 sm:px-5 sm:py-4">
            <h3 className="text-xs font-semibold tracking-wider text-cyan-700 dark:text-cyan-400 mb-2">
              Security
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
              <KeyValueRow
                label="CPU Vulnerabilities"
                value={
                  <span
                    className={
                      report.security.cpuVulns === 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }
                  >
                    {report.security.cpuVulns} unmitigated
                  </span>
                }
                mono
              />
              <KeyValueRow
                label={report.security.securityLabel || 'AppArmor'}
                value={
                  <span
                    className={`inline-flex items-center gap-1.5 ${statusTextClass(
                      report.security.appArmorEnabled ? 'ok' : 'warn',
                    )}`}
                  >
                    <StatusIcon state={report.security.appArmorEnabled ? 'ok' : 'warn'} />
                    {report.security.appArmorEnabled ? 'Enabled' : 'Off'}
                  </span>
                }
              />
            </div>
          </div>
        </div>

        {/* Footer Health Summary Strip */}
        <div
          aria-label="Health Summary"
          className="px-5 py-3.5 bg-slate-50/70 dark:bg-[#0D121D] flex flex-wrap items-center justify-between gap-x-6 gap-y-2"
        >
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {summaryChecks.map((check) => (
              <div key={check.label} className="inline-flex items-center gap-1.5 text-xs font-mono">
                <StatusIcon state={check.state} />
                <span className={`font-semibold ${statusTextClass(check.state)}`}>
                  {check.label}
                </span>
                <span className="text-slate-500 dark:text-slate-400 hidden sm:inline">
                  ({check.detail})
                </span>
              </div>
            ))}
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Source: {report.sourceLabel}
          </span>
        </div>
      </section>
    </div>
  );
}
