export type CheckState = 'ok' | 'warn' | 'fail' | 'na';

export type ProfileId = 'live' | 'imported' | 'reference-xeon' | 'macos-m2' | 'legacy-vps';

export interface IsaEvaluation {
  isArm64: boolean;
  v2: boolean;
  v3: boolean;
  v2Flags: { name: string; present: boolean }[];
  v3Flags: { name: string; present: boolean }[];
  missing: string[];
  verdict: 'ok' | 'fail';
  verdictMessage: string;
}

export interface RegionalLatency {
  region: string;
  label: string;
  latencyMs: string;
}

export interface DiskBenchmarkResult {
  writeSpeed: string;
  readSpeed: string;
  iops4k: string;
  cpuHashSpeed: string;
  downloadSpeed: string;
  cacheNote: 'cache dropped' | 'may be cached' | 'not benchmarked';
  sizeMb: number;
  benchmarkedAt: string | null;
}

export interface VpsReport {
  id: string;
  sourceLabel: string;
  isLive: boolean;
  timestampUtc: string;
  system: {
    hostname: string;
    os: string;
    osType: string;
    cpu: string;
    arch: string;
    cores: number;
    virt: string;
    kernel: string;
    loadAvg: string;
    stealPct: string;
  };
  memory: {
    totalGb: number;
    availableGb: number;
    usedPct: number;
    swapGb: number;
  };
  isa: IsaEvaluation;
  network: {
    iface: string;
    ipv4: string;
    ipv6Status: 'working' | 'no-egress' | 'unavailable';
    cfLatencyMs: string;
    googleLatencyMs: string;
    downloadSpeed: string;
    regional: RegionalLatency[];
  };
  storage: {
    device: string;
    size: string;
    diskType: 'SSD' | 'HDD';
    free: string;
    usedPct: number;
  };
  benchmark: DiskBenchmarkResult;
  runtime: {
    dockerVersion: string;
    openPorts: number;
    failedUnits: number;
  };
  security: {
    cpuVulns: number;
    securityLabel: string;
    appArmorEnabled: boolean;
  };
}

export interface SummaryCheckItem {
  label: string;
  state: CheckState;
  detail: string;
}

export type TerminalTokenColor =
  | 'border'
  | 'cyan'
  | 'white'
  | 'light'
  | 'muted'
  | 'dim'
  | 'green'
  | 'amber'
  | 'red'
  | 'badge-ok'
  | 'badge-fail'
  | 'badge-warn';

export interface TerminalToken {
  text: string;
  color: TerminalTokenColor;
  bold?: boolean;
}

export interface TerminalFrameOutput {
  columns: number;
  leftWidth: number;
  rightWidth: number;
  barWidth: number;
  labelMode: 'compact' | 'standard' | 'wide';
  lines: TerminalToken[][];
  plainText: string;
}
