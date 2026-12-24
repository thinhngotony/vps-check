import type {
  CheckState,
  IsaEvaluation,
  ProfileId,
  SummaryCheckItem,
  TerminalFrameOutput,
  TerminalToken,
  TerminalTokenColor,
  VpsReport,
} from './types.ts';

export const ISA_V2_REQUIRED = ['sse4_1', 'sse4_2', 'ssse3', 'popcnt', 'cx16'] as const;
export const ISA_V3_REQUIRED = [
  'avx',
  'avx2',
  'bmi1',
  'bmi2',
  'f16c',
  'fma',
  'movbe',
  'xsave',
  'lzcnt',
] as const;

export const ARM64_CAPABILITIES = ['neon', 'aes', 'sha2', 'crc32'] as const;

export function isArm64Arch(arch: string): boolean {
  const norm = arch.trim().toLowerCase();
  return norm === 'arm64' || norm === 'aarch64';
}

export function normalizeMacCpuFlags(rawFlags: string): string[] {
  return rawFlags
    .toLowerCase()
    .replace(/\bsse4\.1\b/g, 'sse4_1')
    .replace(/\bsse4\.2\b/g, 'sse4_2')
    .replace(/\bavx1\.0\b/g, 'avx')
    .split(/\s+/)
    .filter(Boolean);
}

export function evaluateIsaFlags(
  rawFlags: string[],
  hasFlagSource = true,
  arch = 'x86_64',
): IsaEvaluation {
  if (isArm64Arch(arch)) {
    const flagSet = new Set(rawFlags.map((f) => f.trim().toLowerCase()).filter(Boolean));
    const hasExplicit = flagSet.size > 0;
    const armFlags = ARM64_CAPABILITIES.map((name) => ({
      name,
      present: !hasExplicit || flagSet.has(name) || (name === 'neon' && flagSet.has('asimd')),
    }));

    return {
      isArm64: true,
      v2: true,
      v3: true,
      v2Flags: armFlags.slice(0, 2),
      v3Flags: armFlags.slice(2),
      missing: [],
      verdict: 'ok',
      verdictMessage: 'ARM64 CPU supports modern toolchains (Bun, Redis 7+, MongoDB 5+)',
    };
  }

  const flagSet = new Set(rawFlags.map((f) => f.trim().toLowerCase()).filter(Boolean));
  const hasFlags = hasFlagSource && flagSet.size > 0;

  const v2Flags = ISA_V2_REQUIRED.map((name) => ({
    name,
    present: hasFlags && flagSet.has(name),
  }));

  const v3Flags = ISA_V3_REQUIRED.map((name) => {
    const present =
      hasFlags &&
      (name === 'lzcnt' ? flagSet.has('lzcnt') || flagSet.has('abm') : flagSet.has(name));
    return { name, present };
  });

  const v2 = hasFlags && v2Flags.every((f) => f.present);
  const v3 = hasFlags && v3Flags.every((f) => f.present);

  const missing: string[] = [];
  if (hasFlags) {
    for (const f of v2Flags) {
      if (!f.present) missing.push(f.name);
    }
    for (const f of v3Flags) {
      if (!f.present) missing.push(f.name);
    }
  }

  return {
    isArm64: false,
    v2,
    v3,
    v2Flags,
    v3Flags,
    missing,
    verdict: v2 ? 'ok' : 'fail',
    verdictMessage: v2
      ? 'CPU supports modern toolchains (Bun, Redis 7+, MongoDB 5+)'
      : 'CPU too old: Bun, Redis 7+, MongoDB 5+ will not work',
  };
}

export function getUsageSeverity(pct: number): 'ok' | 'warn' | 'fail' {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  if (clamped >= 85) return 'fail';
  if (clamped >= 65) return 'warn';
  return 'ok';
}

export function formatLatencyMs(latencyMs: string, spaced = false): string {
  const trimmed = latencyMs.trim();
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    return spaced ? `${trimmed} ms` : `${trimmed}ms`;
  }
  return '-';
}

export function parseThroughputMBps(raw: string): number | null {
  const m = raw.trim().match(/^([0-9]+(?:\.[0-9]+)?)\s*(GB\/s|MB\/s|KB\/s)$/i);
  if (!m) return null;
  const val = Number(m[1]);
  if (!Number.isFinite(val)) return null;
  const unit = m[2].toLowerCase();
  if (unit === 'gb/s') return val * 1024;
  if (unit === 'kb/s') return val / 1024;
  return val;
}

export function parseBandwidthMbps(raw: string): number | null {
  const m = raw.trim().match(/^([0-9]+(?:\.[0-9]+)?)\s*(Gbps|Mbps|Kbps)$/i);
  if (!m) return null;
  const val = Number(m[1]);
  if (!Number.isFinite(val)) return null;
  const unit = m[2].toLowerCase();
  if (unit === 'gbps') return val * 1000;
  if (unit === 'kbps') return val / 1000;
  return val;
}

export function parseNumericMetric(raw: string | number): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const cleaned = raw.replace(/,/g, '').trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function compareMetric(
  left: number | null,
  right: number | null,
  direction: 'higher' | 'lower',
): 'left' | 'right' | 'tie' | null {
  if (left === null || right === null) return null;
  if (Math.abs(left - right) < 0.001) return 'tie';
  if (direction === 'higher') return left > right ? 'left' : 'right';
  return left < right ? 'left' : 'right';
}

export function buildSummaryChecks(report: VpsReport): SummaryCheckItem[] {
  const netState: CheckState =
    report.network.ipv4 && report.network.ipv4 !== 'N/A' ? 'ok' : 'fail';
  const v6State: CheckState =
    report.network.ipv6Status === 'working'
      ? 'ok'
      : report.network.ipv6Status === 'no-egress'
        ? 'warn'
        : 'na';
  const dockerState: CheckState =
    report.runtime.dockerVersion && report.runtime.dockerVersion !== 'none' ? 'ok' : 'na';
  const secState: CheckState = report.security.appArmorEnabled ? 'ok' : 'warn';
  const secLabel = report.security.securityLabel || 'AppArmor';

  const cpuChecks: SummaryCheckItem[] = report.isa.isArm64
    ? [{ label: 'ARM64', state: 'ok', detail: 'Native ARMv8' }]
    : [
        {
          label: 'ISA-v2',
          state: report.isa.v2 ? 'ok' : 'fail',
          detail: report.isa.v2 ? 'Supported' : 'Missing flags',
        },
        {
          label: 'ISA-v3',
          state: report.isa.v3 ? 'ok' : 'fail',
          detail: report.isa.v3 ? 'Supported' : 'Missing flags',
        },
      ];

  return [
    ...cpuChecks,
    { label: 'Network', state: netState, detail: report.network.ipv4 },
    {
      label: 'IPv6',
      state: v6State,
      detail:
        report.network.ipv6Status === 'working'
          ? 'Working'
          : report.network.ipv6Status === 'no-egress'
            ? 'No egress'
            : 'Unavailable',
    },
    {
      label: 'Docker',
      state: dockerState,
      detail: dockerState === 'ok' ? report.runtime.dockerVersion : 'Not installed',
    },
    {
      label: secLabel,
      state: secState,
      detail: report.security.appArmorEnabled ? 'Enabled' : 'Off',
    },
  ];
}

function tokenLength(tokens: TerminalToken[]): number {
  return tokens.reduce((sum, t) => sum + t.text.length, 0);
}

function truncateTokens(tokens: TerminalToken[], max: number): TerminalToken[] {
  if (max <= 0) return [];
  const total = tokenLength(tokens);
  if (total <= max) return tokens;

  const target = Math.max(0, max - 1);
  const out: TerminalToken[] = [];
  let used = 0;

  for (const tok of tokens) {
    if (used >= target) break;
    const remaining = target - used;
    if (tok.text.length <= remaining) {
      out.push(tok);
      used += tok.text.length;
    } else {
      out.push({ ...tok, text: tok.text.slice(0, remaining) });
      used += remaining;
      break;
    }
  }
  out.push({ text: '…', color: 'dim' });
  return out;
}

function cellTokens(tokens: TerminalToken[], width: number): TerminalToken[] {
  const innerMax = Math.max(1, width - 2);
  const truncated = truncateTokens(tokens, innerMax);
  const pad = Math.max(0, width - 1 - (1 + tokenLength(truncated)));
  return [
    { text: ' ', color: 'light' },
    ...truncated,
    { text: ' '.repeat(pad + 1), color: 'light' },
  ];
}

function barTokens(pct: number, width: number): TerminalToken[] {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  const filled = Math.floor((clamped * width) / 100);
  const severity = getUsageSeverity(clamped);
  const barColor: TerminalTokenColor =
    severity === 'fail' ? 'red' : severity === 'warn' ? 'amber' : 'green';
  return [
    { text: '▓'.repeat(filled), color: barColor },
    { text: '░'.repeat(width - filled), color: 'dim' },
    { text: ` ${String(clamped).padStart(3, ' ')}%`, color: 'light' },
  ];
}

function chipTokens(label: string, state: CheckState): TerminalToken[] {
  switch (state) {
    case 'ok':
      return [{ text: `✓ ${label}`, color: 'green' }];
    case 'fail':
      return [{ text: `✗ ${label}`, color: 'red' }];
    case 'warn':
      return [{ text: `⚠ ${label}`, color: 'amber' }];
    default:
      return [{ text: `-- ${label}`, color: 'dim' }];
  }
}

function ruleSegment(title: string, width: number): TerminalToken[] {
  const dash = Math.max(1, width - title.length - 3);
  return [
    { text: '─ ', color: 'border' },
    { text: title, color: 'cyan', bold: true },
    { text: ` ${'─'.repeat(dash)}`, color: 'border' },
  ];
}

export function renderTerminalFrame(report: VpsReport, requestedColumns = 110): TerminalFrameOutput {
  const W = Math.max(68, Math.min(120, Math.round(requestedColumns)));
  const LEFT_W = Math.floor((W - 3) / 2);
  const RIGHT_W = W - 3 - LEFT_W;
  const BAR_W = W >= 100 ? 14 : 8;
  const labelMode = W < 88 ? 'compact' : W < 100 ? 'standard' : 'wide';

  const summary = buildSummaryChecks(report);
  const lines: TerminalToken[][] = [];

  // Line 1: frame_top
  const title = 'VPS HEALTH CHECK';
  const topDash = Math.max(1, W - title.length - 7);
  lines.push([
    { text: '╭─ ', color: 'border' },
    { text: `» ${title}`, color: 'cyan', bold: true },
    { text: ` ${'─'.repeat(topDash)}╮`, color: 'border' },
  ]);

  // Line 2: host / OS / virt / cores + timestamp spread
  const rightMeta: TerminalToken[] = [{ text: report.timestampUtc, color: 'dim' }];
  const leftMetaRaw: TerminalToken[] = [
    { text: report.system.hostname, color: 'white', bold: true },
    { text: '  ', color: 'light' },
    { text: report.system.os, color: 'light' },
    { text: '  ', color: 'light' },
    { text: report.system.virt, color: 'muted' },
    { text: '  ', color: 'light' },
    { text: `${report.system.cores} cores`, color: 'muted' },
  ];
  const contentW = W - 4;
  const rightLen = tokenLength(rightMeta);
  const leftMeta = truncateTokens(leftMetaRaw, Math.max(1, contentW - rightLen - 1));
  const gap = Math.max(1, contentW - tokenLength(leftMeta) - rightLen);
  lines.push([
    { text: '│', color: 'border' },
    ...cellTokens([...leftMeta, { text: ' '.repeat(gap), color: 'light' }, ...rightMeta], W - 2),
    { text: '│', color: 'border' },
  ]);

  // Line 3: verdict badge + message
  const verdictMsg =
    W < 70
      ? report.isa.verdict === 'ok'
        ? 'Modern toolchain CPU support'
        : 'CPU lacks modern ISA support'
      : report.isa.verdictMessage;
  lines.push([
    { text: '│', color: 'border' },
    ...cellTokens(
      [
        {
          text: report.isa.verdict === 'ok' ? '  OK  ' : ' FAIL ',
          color: report.isa.verdict === 'ok' ? 'badge-ok' : 'badge-fail',
          bold: true,
        },
        { text: '  ', color: 'light' },
        { text: verdictMsg, color: report.isa.verdict === 'ok' ? 'green' : 'red' },
      ],
      W - 2,
    ),
    { text: '│', color: 'border' },
  ]);

  const pushSplitHeading = (leftTitle: string, rightTitle: string, joint: '┬' | '┼' = '┼') => {
    lines.push([
      { text: '├', color: 'border' },
      ...ruleSegment(leftTitle, LEFT_W),
      { text: joint, color: 'border' },
      ...ruleSegment(rightTitle, RIGHT_W),
      { text: '┤', color: 'border' },
    ]);
  };

  const pushSplitLine = (left: TerminalToken[], right: TerminalToken[]) => {
    lines.push([
      { text: '│', color: 'border' },
      ...cellTokens(left, LEFT_W),
      { text: '│', color: 'border' },
      ...cellTokens(right, RIGHT_W),
      { text: '│', color: 'border' },
    ]);
  };

  // SYSTEM | MEMORY
  pushSplitHeading('SYSTEM', 'MEMORY', '┬');

  const mt = report.memory.totalGb.toFixed(1);
  const ma = report.memory.availableGb.toFixed(1);
  const memorySummary: TerminalToken[] =
    W < 88
      ? [
          { text: 'Total ', color: 'muted' },
          { text: `${mt}G`, color: 'white' },
          { text: '  Avail ', color: 'muted' },
          { text: `${ma}G`, color: 'green' },
        ]
      : [
          { text: 'Total ', color: 'muted' },
          { text: `${mt} GB`, color: 'white' },
          { text: '  Available ', color: 'muted' },
          { text: `${ma} GB`, color: 'green' },
        ];

  pushSplitLine(
    [
      { text: 'CPU  ', color: 'muted' },
      { text: report.system.cpu, color: 'light' },
    ],
    memorySummary,
  );

  pushSplitLine(
    [
      { text: 'Arch ', color: 'muted' },
      { text: report.system.arch, color: 'white' },
      { text: '  Cores ', color: 'muted' },
      { text: String(report.system.cores), color: 'white' },
      { text: '  Virt ', color: 'muted' },
      { text: report.system.virt, color: 'light' },
    ],
    [{ text: 'Used  ', color: 'muted' }, ...barTokens(report.memory.usedPct, BAR_W)],
  );

  const swapTokens: TerminalToken[] =
    report.memory.swapGb > 0
      ? [{ text: `${report.memory.swapGb.toFixed(1)} GB`, color: 'light' }]
      : [{ text: '-', color: 'dim' }];

  pushSplitLine(
    [
      { text: 'Kernel  ', color: 'muted' },
      { text: report.system.kernel, color: 'dim' },
    ],
    [{ text: 'Swap  ', color: 'muted' }, ...swapTokens],
  );

  // CPU / ISA | NETWORK
  pushSplitHeading('CPU / ISA', 'NETWORK');

  const isaChips: TerminalToken[] = report.isa.isArm64
    ? [...chipTokens('ARM64', 'ok'), { text: '  ', color: 'light' }, ...chipTokens('NEON/AES', 'ok')]
    : [
        ...chipTokens('ISA-v2', report.isa.v2 ? 'ok' : 'fail'),
        { text: '  ', color: 'light' },
        ...chipTokens('ISA-v3', report.isa.v3 ? 'ok' : 'fail'),
      ];

  const netTopRight: TerminalToken[] = [
    { text: `${report.network.iface}  `, color: 'muted' },
    { text: 'IPv4 ', color: 'muted' },
    { text: report.network.ipv4, color: 'white' },
  ];
  if (report.network.downloadSpeed && report.network.downloadSpeed !== '-' && W >= 96) {
    netTopRight.push({ text: '  DL ', color: 'muted' });
    netTopRight.push({ text: report.network.downloadSpeed, color: 'green' });
  }

  pushSplitLine(isaChips, netTopRight);

  const flagsLine: TerminalToken[] = report.isa.isArm64
    ? [
        { text: '✓ ', color: 'green' },
        { text: 'Native 64-bit ARMv8 instruction set', color: 'light' },
      ]
    : report.isa.v3 && report.isa.missing.length === 0
      ? [
          { text: '✓ ', color: 'green' },
          { text: 'All required ISA flags present', color: 'light' },
        ]
      : report.isa.missing.length > 0
        ? [
            { text: 'Missing ', color: 'amber' },
            { text: report.isa.missing.join(' '), color: 'light' },
          ]
        : [{ text: 'ISA flags unavailable', color: 'dim' }];

  const v6Tokens: TerminalToken[] =
    report.network.ipv6Status === 'working'
      ? [
          { text: '✓', color: 'green' },
          { text: ' working', color: 'light' },
        ]
      : report.network.ipv6Status === 'no-egress'
        ? [
            { text: '⚠', color: 'amber' },
            { text: ' no egress', color: 'light' },
          ]
        : [{ text: '-- unavailable', color: 'dim' }];

  const googleLabel = W < 88 ? 'G' : 'Google';
  pushSplitLine(flagsLine, [
    { text: 'IPv6 ', color: 'muted' },
    ...v6Tokens,
    { text: '  CF ', color: 'muted' },
    { text: formatLatencyMs(report.network.cfLatencyMs), color: 'white' },
    { text: `  ${googleLabel} `, color: 'muted' },
    { text: formatLatencyMs(report.network.googleLatencyMs), color: 'white' },
  ]);

  // STORAGE | DISK BENCHMARK
  pushSplitHeading('STORAGE', 'DISK BENCHMARK');

  pushSplitLine(
    [
      { text: `${report.storage.size} `, color: 'white' },
      { text: `${report.storage.diskType}  `, color: 'dim' },
      { text: 'Free ', color: 'muted' },
      { text: report.storage.free, color: 'green' },
    ],
    [
      { text: 'Write ', color: 'muted' },
      { text: `${report.benchmark.writeSpeed}  `, color: 'white' },
      { text: 'Read ', color: 'muted' },
      { text: report.benchmark.readSpeed, color: 'white' },
    ],
  );

  pushSplitLine(
    [{ text: 'Used  ', color: 'muted' }, ...barTokens(report.storage.usedPct, BAR_W)],
    [
      { text: '4K IOPS ', color: 'muted' },
      { text: `${report.benchmark.iops4k}  `, color: 'white' },
      { text: report.benchmark.cacheNote, color: 'dim' },
    ],
  );

  // RUNTIME | SECURITY
  pushSplitHeading('RUNTIME', 'SECURITY');

  const dockerTokens: TerminalToken[] =
    report.runtime.dockerVersion !== 'none'
      ? [{ text: report.runtime.dockerVersion, color: 'green' }]
      : [{ text: 'not installed', color: 'dim' }];

  const secTokens: TerminalToken[] = report.security.appArmorEnabled
    ? [
        { text: '✓', color: 'green' },
        { text: ' enabled', color: 'light' },
      ]
    : [
        { text: '⚠', color: 'amber' },
        { text: ' off', color: 'light' },
      ];

  pushSplitLine(
    [{ text: 'Docker ', color: 'muted' }, ...dockerTokens],
    [
      { text: 'CPU vulns ', color: 'muted' },
      {
        text: `${report.security.cpuVulns}  `,
        color: report.security.cpuVulns === 0 ? 'green' : 'amber',
      },
      { text: `${report.security.securityLabel || 'AppArmor'} `, color: 'muted' },
      ...secTokens,
    ],
  );

  // Bottom border
  lines.push([{ text: `╰${'─'.repeat(LEFT_W)}┴${'─'.repeat(RIGHT_W)}╯`, color: 'border' }]);

  // Footer summary line (Line 17)
  const footerTokens: TerminalToken[] = [{ text: '  ', color: 'light' }];
  summary.forEach((item, index) => {
    if (index > 0) footerTokens.push({ text: '  ', color: 'light' });
    footerTokens.push(...chipTokens(item.label, item.state));
  });
  lines.push(footerTokens);

  const plainText = lines.map((line) => line.map((t) => t.text).join('')).join('\n');

  return {
    columns: W,
    leftWidth: LEFT_W,
    rightWidth: RIGHT_W,
    barWidth: BAR_W,
    labelMode,
    lines,
    plainText,
  };
}

function escapeCsv(value: string | number | boolean): string {
  const s = String(value);
  if (/[",\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function formatReportCsv(report: VpsReport): string {
  const rows: [string, string, string | number | boolean][] = [
    ['System', 'Hostname', report.system.hostname],
    ['System', 'OS', report.system.os],
    ['System', 'CPU', report.system.cpu],
    ['System', 'Arch', report.system.arch],
    ['System', 'Cores', report.system.cores],
    ['System', 'Virtualization', report.system.virt],
    ['System', 'Kernel', report.system.kernel],
    ['System', 'Load Average', report.system.loadAvg],
    ['System', 'CPU Steal %', report.system.stealPct],
    ['Memory', 'Total GB', report.memory.totalGb.toFixed(1)],
    ['Memory', 'Available GB', report.memory.availableGb.toFixed(1)],
    ['Memory', 'Used %', report.memory.usedPct],
    ['Memory', 'Swap GB', report.memory.swapGb.toFixed(1)],
    ['CPU / ISA', 'Architecture Class', report.isa.isArm64 ? 'ARM64' : 'x86_64'],
    ['CPU / ISA', 'ISA-v2', report.isa.v2 ? 'pass' : 'fail'],
    ['CPU / ISA', 'ISA-v3', report.isa.v3 ? 'pass' : 'fail'],
    ['CPU / ISA', 'Missing Flags', report.isa.missing.join(' ') || 'none'],
    ['CPU / ISA', 'Verdict', report.isa.verdict],
    ['Network', 'Interface', report.network.iface],
    ['Network', 'IPv4', report.network.ipv4],
    ['Network', 'IPv6', report.network.ipv6Status],
    ['Network', 'Cloudflare Latency (ms)', report.network.cfLatencyMs],
    ['Network', 'Google Latency (ms)', report.network.googleLatencyMs],
    ['Network', 'Download Speed', report.network.downloadSpeed],
    ['Storage', 'Size', report.storage.size],
    ['Storage', 'Type', report.storage.diskType],
    ['Storage', 'Free', report.storage.free],
    ['Storage', 'Used %', report.storage.usedPct],
    ['Disk Benchmark', 'Sequential Write', report.benchmark.writeSpeed],
    ['Disk Benchmark', 'Sequential Read', report.benchmark.readSpeed],
    ['Disk Benchmark', '4K Random IOPS', report.benchmark.iops4k],
    ['Disk Benchmark', 'CPU SHA-256', report.benchmark.cpuHashSpeed],
    ['Disk Benchmark', 'Cache Status', report.benchmark.cacheNote],
    ['Runtime', 'Docker', report.runtime.dockerVersion],
    ['Runtime', 'Listening Ports', report.runtime.openPorts],
    ['Runtime', 'Failed systemd Units', report.runtime.failedUnits],
    ['Security', 'CPU Vulnerabilities', report.security.cpuVulns],
    [
      'Security',
      report.security.securityLabel || 'AppArmor',
      report.security.appArmorEnabled ? 'enabled' : 'off',
    ],
  ];

  const header = 'Group,Metric,Value';
  return [header, ...rows.map((r) => r.map(escapeCsv).join(','))].join('\n');
}

export const PRESET_PROFILES: Record<Exclude<ProfileId, 'live' | 'imported'>, VpsReport> = {
  'reference-xeon': {
    id: 'reference-xeon',
    sourceLabel: 'Reference Xeon VPS (README)',
    isLive: false,
    timestampUtc: '2026-08-25 15:53 UTC',
    system: {
      hostname: 'cosmaxis',
      os: 'Debian 13',
      osType: 'Linux',
      cpu: 'Intel(R) Xeon(R) CPU E5-2699A v4 @ 2.40GHz',
      arch: 'x86_64',
      cores: 6,
      virt: 'qemu',
      kernel: '6.12.101+deb13-amd64',
      loadAvg: '0.18',
      stealPct: '0.2',
    },
    memory: {
      totalGb: 15.6,
      availableGb: 12.3,
      usedPct: 21,
      swapGb: 8.1,
    },
    isa: evaluateIsaFlags([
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
    ]),
    network: {
      iface: 'eth0',
      ipv4: '64.235.43.39',
      ipv6Status: 'working',
      cfLatencyMs: '8',
      googleLatencyMs: '0',
      downloadSpeed: '2.4 Gbps',
      regional: [
        { region: 'US-East', label: 'Cloudflare', latencyMs: '8' },
        { region: 'US-East', label: 'Google', latencyMs: '2' },
        { region: 'SG', label: 'Singapore', latencyMs: '188' },
        { region: 'EU', label: 'Frankfurt', latencyMs: '86' },
      ],
    },
    storage: {
      device: '/dev/vda1',
      size: '150G',
      diskType: 'HDD',
      free: '117G',
      usedPct: 17,
    },
    benchmark: {
      writeSpeed: '1.1 GB/s',
      readSpeed: '4.0 GB/s',
      iops4k: '405369',
      cpuHashSpeed: '612 MB/s',
      downloadSpeed: '2.4 Gbps',
      cacheNote: 'may be cached',
      sizeMb: 512,
      benchmarkedAt: '2026-08-25 15:53 UTC',
    },
    runtime: {
      dockerVersion: '29.7.2',
      openPorts: 4,
      failedUnits: 0,
    },
    security: {
      cpuVulns: 0,
      securityLabel: 'AppArmor',
      appArmorEnabled: true,
    },
  },
  'macos-m2': {
    id: 'macos-m2',
    sourceLabel: 'Apple M2 Pro (macOS ARM64)',
    isLive: false,
    timestampUtc: '2026-10-20 08:26 UTC',
    system: {
      hostname: 'macbook-m2pro',
      os: 'macOS 15.4',
      osType: 'Darwin',
      cpu: 'Apple M2 Pro',
      arch: 'arm64',
      cores: 10,
      virt: 'apple-silicon',
      kernel: '24.4.0',
      loadAvg: '1.42',
      stealPct: '0.0',
    },
    memory: {
      totalGb: 16.0,
      availableGb: 6.4,
      usedPct: 60,
      swapGb: 2.0,
    },
    isa: evaluateIsaFlags(['neon', 'aes', 'sha2', 'crc32'], true, 'arm64'),
    network: {
      iface: 'en0',
      ipv4: '151.186.178.82',
      ipv6Status: 'working',
      cfLatencyMs: '12',
      googleLatencyMs: '18',
      downloadSpeed: '840 Mbps',
      regional: [
        { region: 'VN / APAC', label: 'Cloudflare', latencyMs: '12' },
        { region: 'SG', label: 'Singapore', latencyMs: '34' },
        { region: 'JP', label: 'Tokyo', latencyMs: '64' },
        { region: 'EU', label: 'Frankfurt', latencyMs: '162' },
      ],
    },
    storage: {
      device: '/dev/disk3s5',
      size: '460Gi',
      diskType: 'SSD',
      free: '148Gi',
      usedPct: 68,
    },
    benchmark: {
      writeSpeed: '3.1 GB/s',
      readSpeed: '5.2 GB/s',
      iops4k: '198400',
      cpuHashSpeed: '1840 MB/s',
      downloadSpeed: '840 Mbps',
      cacheNote: 'may be cached',
      sizeMb: 256,
      benchmarkedAt: '2026-10-20 08:26 UTC',
    },
    runtime: {
      dockerVersion: '29.7.2',
      openPorts: 3,
      failedUnits: 0,
    },
    security: {
      cpuVulns: 0,
      securityLabel: 'SIP',
      appArmorEnabled: true,
    },
  },
  'legacy-vps': {
    id: 'legacy-vps',
    sourceLabel: 'Legacy Budget VPS (Fail / Warn)',
    isLive: false,
    timestampUtc: '2026-12-23 14:20 UTC',
    system: {
      hostname: 'node-west-04',
      os: 'Ubuntu 22.04.5 LTS',
      osType: 'Linux',
      cpu: 'QEMU Virtual CPU version 2.5+',
      arch: 'x86_64',
      cores: 2,
      virt: 'kvm',
      kernel: '5.15.0-119-generic',
      loadAvg: '2.74',
      stealPct: '11.4',
    },
    memory: {
      totalGb: 2.0,
      availableGb: 0.3,
      usedPct: 86,
      swapGb: 0,
    },
    isa: evaluateIsaFlags(['sse4_1', 'ssse3', 'cx16']),
    network: {
      iface: 'ens3',
      ipv4: '198.51.100.42',
      ipv6Status: 'no-egress',
      cfLatencyMs: '44',
      googleLatencyMs: '51',
      downloadSpeed: '92 Mbps',
      regional: [
        { region: 'US-West', label: 'Cloudflare', latencyMs: '44' },
        { region: 'SG', label: 'Singapore', latencyMs: '215' },
        { region: 'JP', label: 'Tokyo', latencyMs: '132' },
        { region: 'EU', label: 'Frankfurt', latencyMs: '178' },
      ],
    },
    storage: {
      device: '/dev/sda1',
      size: '25G',
      diskType: 'HDD',
      free: '6.8G',
      usedPct: 73,
    },
    benchmark: {
      writeSpeed: '84 MB/s',
      readSpeed: '142 MB/s',
      iops4k: '3420',
      cpuHashSpeed: '185 MB/s',
      downloadSpeed: '92 Mbps',
      cacheNote: 'cache dropped',
      sizeMb: 256,
      benchmarkedAt: '2026-12-23 14:20 UTC',
    },
    runtime: {
      dockerVersion: 'none',
      openPorts: 9,
      failedUnits: 2,
    },
    security: {
      cpuVulns: 3,
      securityLabel: 'AppArmor',
      appArmorEnabled: false,
    },
  },
};
