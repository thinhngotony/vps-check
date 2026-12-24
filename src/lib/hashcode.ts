import type { VpsReport } from './types.ts';
import { ISA_V2_REQUIRED, ISA_V3_REQUIRED, isArm64Arch, evaluateIsaFlags } from './vps.ts';

export const HASHCODE_PREFIX = 'vpsc1.';
export const MAX_HASHCODE_INPUT_LENGTH = 8192;

interface CompactPayloadV1 {
  v: 1;
  ts: string;
  h: string;
  os: string;
  ot: string;
  cpu: string;
  ar: string;
  c: number;
  vi: string;
  k: string;
  mt: number;
  ma: number;
  mp: number;
  sw: number;
  arm: boolean;
  v2: boolean;
  v3: boolean;
  ms: string;
  if: string;
  ip: string;
  v6: 'working' | 'no-egress' | 'unavailable';
  l1: string;
  l8: string;
  lsg?: string;
  ljp?: string;
  leu?: string;
  dl: string;
  ds: string;
  dt: 'SSD' | 'HDD';
  df: string;
  dp: number;
  dw: string;
  dr: string;
  io: string;
  cn: 'cache dropped' | 'may be cached' | 'not benchmarked';
  bm: number;
  dk: string;
  vl: number;
  sl: string;
  se: boolean;
  ld: string;
  st: string;
  ch: string;
  op: number;
  fu: number;
}

export type DecodeResult =
  | { ok: true; report: VpsReport; hashcode: string }
  | { ok: false; error: string };

function sanitizeString(value: unknown, fallback: string, maxLen = 96): string {
  if (typeof value !== 'string') return fallback;
  // Strip ASCII control chars, zero-width chars, and bidi overrides/isolates
  const cleaned = value
    .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    .trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen);
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function toBase64Url(input: string): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(input, 'utf8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');
  }
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(b64url: string): string | null {
  if (!/^[A-Za-z0-9_-]+$/.test(b64url)) return null;
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4);
  try {
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(padded, 'base64').toString('utf8');
    }
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

export function extractHashcodeFromInput(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > MAX_HASHCODE_INPUT_LENGTH) return null;

  // Accept full URL containing #r=vpsc1.... or ?r=vpsc1....
  const urlMatch = trimmed.match(/(?:[#?&]r=)(vpsc1\.[A-Za-z0-9_-]+)/);
  if (urlMatch) {
    return urlMatch[1];
  }

  // Accept pasted terminal line like "Report Code  vpsc1.eyJ..."
  const tokenMatch = trimmed.match(/\b(vpsc1\.[A-Za-z0-9_-]+)\b/);
  if (tokenMatch) {
    return tokenMatch[1];
  }

  return null;
}

export function encodeReportHashcode(report: VpsReport): string {
  const findRegional = (label: string) =>
    report.network.regional.find((r) => r.label.toLowerCase() === label.toLowerCase())?.latencyMs;
  const lsg = findRegional('Singapore');
  const ljp = findRegional('Tokyo');
  const leu = findRegional('Frankfurt');

  const payload: CompactPayloadV1 = {
    v: 1,
    ts: report.timestampUtc,
    h: report.system.hostname,
    os: report.system.os,
    ot: report.system.osType,
    cpu: report.system.cpu,
    ar: report.system.arch,
    c: report.system.cores,
    vi: report.system.virt,
    k: report.system.kernel,
    mt: Number(report.memory.totalGb.toFixed(1)),
    ma: Number(report.memory.availableGb.toFixed(1)),
    mp: Math.round(report.memory.usedPct),
    sw: Number(report.memory.swapGb.toFixed(1)),
    arm: report.isa.isArm64,
    v2: report.isa.v2,
    v3: report.isa.v3,
    ms: report.isa.missing.join(' '),
    if: report.network.iface,
    ip: report.network.ipv4,
    v6: report.network.ipv6Status,
    l1: report.network.cfLatencyMs,
    l8: report.network.googleLatencyMs,
    ...(lsg && lsg !== '-' ? { lsg } : {}),
    ...(ljp && ljp !== '-' ? { ljp } : {}),
    ...(leu && leu !== '-' ? { leu } : {}),
    dl: report.network.downloadSpeed,
    ds: report.storage.size,
    dt: report.storage.diskType,
    df: report.storage.free,
    dp: Math.round(report.storage.usedPct),
    dw: report.benchmark.writeSpeed,
    dr: report.benchmark.readSpeed,
    io: report.benchmark.iops4k,
    cn: report.benchmark.cacheNote,
    bm: report.benchmark.sizeMb,
    dk: report.runtime.dockerVersion,
    vl: report.security.cpuVulns,
    sl: report.security.securityLabel || 'AppArmor',
    se: report.security.appArmorEnabled,
    ld: report.system.loadAvg,
    st: report.system.stealPct,
    ch: report.benchmark.cpuHashSpeed,
    op: report.runtime.openPorts,
    fu: report.runtime.failedUnits,
  };

  return `${HASHCODE_PREFIX}${toBase64Url(JSON.stringify(payload))}`;
}

function hydrateReportFromCompact(raw: Record<string, unknown>, hashcode: string): DecodeResult {
  if (raw.v !== 1) {
    return { ok: false, error: 'Unsupported report format version. Expected vpsc1.' };
  }

  const arch = sanitizeString(raw.ar, 'x86_64', 24);
  const isArm64 = Boolean(raw.arm) || isArm64Arch(arch);
  const missingStr = sanitizeString(raw.ms, '', 160);
  const missingSet = new Set(missingStr.split(/\s+/).filter(Boolean));
  const v2 = isArm64 ? true : Boolean(raw.v2);
  const v3 = isArm64 ? true : Boolean(raw.v3);

  const flagsUnavailable = !isArm64 && !v2 && missingSet.size === 0;
  const isa = isArm64
    ? evaluateIsaFlags(['neon', 'aes', 'sha2', 'crc32'], true, arch)
    : {
        isArm64: false,
        v2,
        v3,
        v2Flags: ISA_V2_REQUIRED.map((name) => ({
          name,
          present: flagsUnavailable ? false : v2 || !missingSet.has(name),
        })),
        v3Flags: ISA_V3_REQUIRED.map((name) => ({
          name,
          present: flagsUnavailable ? false : v3 || (!missingSet.has(name) && v2),
        })),
        missing: Array.from(missingSet),
        verdict: (v2 ? 'ok' : 'fail') as 'ok' | 'fail',
        verdictMessage: v2
          ? 'CPU supports modern toolchains (Bun, Redis 7+, MongoDB 5+)'
          : flagsUnavailable
            ? 'CPU ISA flags unavailable for verification'
            : 'CPU too old: Bun, Redis 7+, MongoDB 5+ will not work',
      };

  const v6Raw = sanitizeString(raw.v6, 'unavailable', 20);
  const ipv6Status: 'working' | 'no-egress' | 'unavailable' =
    v6Raw === 'working' || v6Raw === 'no-egress' ? v6Raw : 'unavailable';

  const dtRaw = sanitizeString(raw.dt, 'SSD', 8).toUpperCase();
  const diskType: 'SSD' | 'HDD' = dtRaw === 'HDD' ? 'HDD' : 'SSD';

  const cnRaw = sanitizeString(raw.cn, 'may be cached', 24);
  const cacheNote: 'cache dropped' | 'may be cached' | 'not benchmarked' =
    cnRaw === 'cache dropped' || cnRaw === 'not benchmarked' ? cnRaw : 'may be cached';

  const hostname = sanitizeString(raw.h, 'remote-vps', 64);
  const cfLatencyMs = sanitizeString(raw.l1, '-', 12);
  const googleLatencyMs = sanitizeString(raw.l8, '-', 12);
  const downloadSpeed = sanitizeString(raw.dl, '-', 24);
  const cpuHashSpeed = sanitizeString(raw.ch, '-', 24);
  const timestampUtc = sanitizeString(raw.ts, new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC', 32);

  const sgLatencyMs = sanitizeString(raw.lsg, '-', 12);
  const jpLatencyMs = sanitizeString(raw.ljp, '-', 12);
  const euLatencyMs = sanitizeString(raw.leu, '-', 12);
  const regional = [
    { region: 'Global', label: 'Cloudflare', latencyMs: cfLatencyMs },
    { region: 'Global', label: 'Google', latencyMs: googleLatencyMs },
    ...(sgLatencyMs !== '-' ? [{ region: 'APAC', label: 'Singapore', latencyMs: sgLatencyMs }] : []),
    ...(jpLatencyMs !== '-' ? [{ region: 'APAC', label: 'Tokyo', latencyMs: jpLatencyMs }] : []),
    ...(euLatencyMs !== '-' ? [{ region: 'Europe', label: 'Frankfurt', latencyMs: euLatencyMs }] : []),
  ];

  const report: VpsReport = {
    id: 'imported',
    sourceLabel: `Imported (${hostname})`,
    isLive: false,
    timestampUtc,
    system: {
      hostname,
      os: sanitizeString(raw.os, 'Linux', 48),
      osType: sanitizeString(raw.ot, 'Linux', 24),
      cpu: sanitizeString(raw.cpu, 'Unknown CPU', 96),
      arch,
      cores: Math.round(clampNumber(raw.c, 1, 2048, 1)),
      virt: sanitizeString(raw.vi, 'unknown', 24),
      kernel: sanitizeString(raw.k, 'unknown', 64),
      loadAvg: sanitizeString(raw.ld, '-', 16),
      stealPct: sanitizeString(raw.st, '0.0', 12),
    },
    memory: {
      totalGb: Number(clampNumber(raw.mt, 0, 131072, 0).toFixed(1)),
      availableGb: Number(clampNumber(raw.ma, 0, 131072, 0).toFixed(1)),
      usedPct: Math.round(clampNumber(raw.mp, 0, 100, 0)),
      swapGb: Number(clampNumber(raw.sw, 0, 131072, 0).toFixed(1)),
    },
    isa,
    network: {
      iface: sanitizeString(raw.if, 'eth0', 24),
      ipv4: sanitizeString(raw.ip, 'N/A', 45),
      ipv6Status,
      cfLatencyMs,
      googleLatencyMs,
      downloadSpeed,
      regional,
    },
    storage: {
      device: '/',
      size: sanitizeString(raw.ds, 'N/A', 16),
      diskType,
      free: sanitizeString(raw.df, 'N/A', 16),
      usedPct: Math.round(clampNumber(raw.dp, 0, 100, 0)),
    },
    benchmark: {
      writeSpeed: sanitizeString(raw.dw, 'Not run', 24),
      readSpeed: sanitizeString(raw.dr, 'Not run', 24),
      iops4k: sanitizeString(raw.io, 'Not run', 24),
      cpuHashSpeed,
      downloadSpeed,
      cacheNote,
      sizeMb: Math.round(clampNumber(raw.bm, 16, 4096, 256)),
      benchmarkedAt: cacheNote === 'not benchmarked' ? null : timestampUtc,
    },
    runtime: {
      dockerVersion: sanitizeString(raw.dk, 'none', 32),
      openPorts: Math.round(clampNumber(raw.op, 0, 65535, 0)),
      failedUnits: Math.round(clampNumber(raw.fu, 0, 10000, 0)),
    },
    security: {
      cpuVulns: Math.round(clampNumber(raw.vl, 0, 1000, 0)),
      securityLabel: sanitizeString(raw.sl, 'AppArmor', 24),
      appArmorEnabled: Boolean(raw.se),
    },
  };

  return { ok: true, report, hashcode };
}

export function decodeReportHashcode(rawInput: string): DecodeResult {
  if (typeof rawInput !== 'string' || !rawInput.trim()) {
    return { ok: false, error: 'Paste a vpsc1 report code, share URL, or --json output.' };
  }
  if (rawInput.length > MAX_HASHCODE_INPUT_LENGTH) {
    return { ok: false, error: 'Report input exceeds maximum allowed size (8 KB).' };
  }

  const trimmed = rawInput.trim();

  // Also support pasting raw JSON directly from `bash check-vps.sh --json`
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { ok: false, error: 'Invalid JSON report structure.' };
      }
      const code = `${HASHCODE_PREFIX}${toBase64Url(JSON.stringify(parsed))}`;
      return hydrateReportFromCompact(parsed, code);
    } catch {
      return { ok: false, error: 'Malformed JSON payload.' };
    }
  }

  const token = extractHashcodeFromInput(trimmed);
  if (!token) {
    return {
      ok: false,
      error: 'Unrecognized format. Expected a vpsc1.<code> token, a #r=vpsc1... link, or JSON.',
    };
  }

  const encodedPart = token.slice(HASHCODE_PREFIX.length);
  const decodedJson = fromBase64Url(encodedPart);
  if (!decodedJson) {
    return { ok: false, error: 'Report code is corrupted or truncated.' };
  }

  try {
    const parsed = JSON.parse(decodedJson) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'Decoded report payload is not a valid object.' };
    }
    return hydrateReportFromCompact(parsed, token);
  } catch {
    return { ok: false, error: 'Report code contains invalid JSON data.' };
  }
}
