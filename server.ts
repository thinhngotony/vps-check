import express from 'express';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import type { DiskBenchmarkResult, RegionalLatency, VpsReport } from './src/lib/types.ts';
import { evaluateIsaFlags, isArm64Arch, normalizeMacCpuFlags } from './src/lib/vps.ts';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);

let lastBenchmark: DiskBenchmarkResult = {
  writeSpeed: 'Not run',
  readSpeed: 'Not run',
  iops4k: 'Not run',
  cpuHashSpeed: '-',
  downloadSpeed: '-',
  cacheNote: 'not benchmarked',
  sizeMb: 64,
  benchmarkedAt: null,
};

async function runSafeCommand(
  cmd: string,
  args: string[],
  timeoutMs = 2000,
): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync(cmd, args, {
      timeout: timeoutMs,
      encoding: 'utf8',
    });
    return stdout.trim();
  } catch {
    return null;
  }
}

function formatUtcTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())} UTC`;
}

function formatThroughput(bytesPerSecond: number): string {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return 'N/A';
  const gbPerSec = bytesPerSecond / (1024 * 1024 * 1024);
  if (gbPerSec >= 1) {
    return `${gbPerSec.toFixed(1)} GB/s`;
  }
  const mbPerSec = bytesPerSecond / (1024 * 1024);
  return `${Math.round(mbPerSec)} MB/s`;
}

function formatBandwidthMbps(bytesPerSecond: number): string {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return '-';
  const mbps = (bytesPerSecond * 8) / 1_000_000;
  if (mbps >= 1000) return `${(mbps / 1000).toFixed(1)} Gbps`;
  return `${Math.round(mbps)} Mbps`;
}

async function probeHttpLatency(url: string, timeoutMs = 2000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const start = performance.now();
  try {
    await fetch(url, { method: 'HEAD', signal: controller.signal });
    const ms = Math.max(1, Math.round(performance.now() - start));
    return String(ms);
  } catch {
    return '-';
  } finally {
    clearTimeout(timer);
  }
}

async function fetchPublicIp(timeoutMs = 2200): Promise<string> {
  const ipv4Regex = /^(?:\d{1,3}\.){3}\d{1,3}$/;
  const curlIp = await runSafeCommand('curl', ['-4s', '--max-time', '2', 'https://ifconfig.me'], timeoutMs);
  if (curlIp && ipv4Regex.test(curlIp)) {
    return curlIp;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch('https://api4.ipify.org', {
      signal: controller.signal,
      headers: { 'user-agent': 'vps-check-web/1.0' },
    });
    if (!res.ok) return 'N/A';
    const text = (await res.text()).trim();
    return ipv4Regex.test(text) ? text : 'N/A';
  } catch {
    return 'N/A';
  } finally {
    clearTimeout(timer);
  }
}

async function probeDownloadSpeed(timeoutMs = 3500): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const start = performance.now();
  try {
    const res = await fetch('https://speed.cloudflare.com/__down?bytes=5000000', {
      signal: controller.signal,
    });
    if (!res.ok) return '-';
    const buf = await res.arrayBuffer();
    const sec = Math.max(0.01, (performance.now() - start) / 1000);
    return formatBandwidthMbps(buf.byteLength / sec);
  } catch {
    return '-';
  } finally {
    clearTimeout(timer);
  }
}

async function inspectHost(): Promise<VpsReport> {
  const osType = os.type();
  const isLinux = osType === 'Linux';
  const isDarwin = osType === 'Darwin';
  const arch = os.arch() === 'x64' ? 'x86_64' : os.arch();

  // OS Pretty Name
  let osName = `${osType} ${os.release()}`;
  if (isLinux) {
    try {
      const osRelease = await fs.readFile('/etc/os-release', 'utf8');
      const match = osRelease.match(/^PRETTY_NAME=(.+)$/m);
      if (match) {
        osName = match[1]
          .replace(/^"|"$/g, '')
          .replace(/GNU\/Linux /, '')
          .replace(/ \([^)]+\)$/, '')
          .slice(0, 40);
      }
    } catch {
      // fallback
    }
  } else if (isDarwin) {
    const macVer = await runSafeCommand('sw_vers', ['-productVersion']);
    if (macVer) osName = `macOS ${macVer}`;
  }

  // CPU model & ISA flags
  const cpus = os.cpus();
  let cpuModel = cpus[0]?.model?.trim() || 'Unknown CPU';
  let rawFlags: string[] = [];
  if (isLinux) {
    try {
      const cpuinfo = await fs.readFile('/proc/cpuinfo', 'utf8');
      const modelMatch = cpuinfo.match(/^(?:model name|Model)\s*:\s*(.+)$/m);
      if (modelMatch) cpuModel = modelMatch[1].trim();
      const flagsMatch = cpuinfo.match(/^(?:flags|Features)\s*:\s*(.+)$/m);
      if (flagsMatch) rawFlags = flagsMatch[1].trim().split(/\s+/);
    } catch {
      // fallback
    }
  } else if (isDarwin) {
    const brand = await runSafeCommand('sysctl', ['-n', 'machdep.cpu.brand_string']);
    if (brand) cpuModel = brand;
    if (!isArm64Arch(arch)) {
      const macFlags = await runSafeCommand('sysctl', [
        '-n',
        'machdep.cpu.features',
        'machdep.cpu.leaf7_features',
        'machdep.cpu.extfeatures',
      ]);
      if (macFlags) rawFlags = normalizeMacCpuFlags(macFlags);
    } else {
      rawFlags = ['neon', 'aes', 'sha2', 'crc32'];
    }
  }
  const isa = evaluateIsaFlags(rawFlags, isLinux || isDarwin, arch);

  // Memory
  let totalGb = os.totalmem() / 1024 ** 3;
  let availableGb = os.freemem() / 1024 ** 3;
  let swapGb = 0;
  if (isLinux) {
    try {
      const meminfo = await fs.readFile('/proc/meminfo', 'utf8');
      const getKb = (key: string) => {
        const m = meminfo.match(new RegExp(`^${key}:\\s+(\\d+)`, 'm'));
        return m ? Number(m[1]) : 0;
      };
      const mtKb = getKb('MemTotal');
      const maKb = getKb('MemAvailable') || getKb('MemFree');
      const swKb = getKb('SwapTotal');
      if (mtKb > 0) {
        totalGb = mtKb / (1024 * 1024);
        availableGb = maKb / (1024 * 1024);
        swapGb = swKb / (1024 * 1024);
      }
    } catch {
      // fallback
    }
  } else if (isDarwin) {
    const [pageSizeStr, vmOut, swapOut] = await Promise.all([
      runSafeCommand('sysctl', ['-n', 'hw.pagesize']),
      runSafeCommand('vm_stat', []),
      runSafeCommand('sysctl', ['-n', 'vm.swapusage']),
    ]);
    const pageSize = Number(pageSizeStr) || 4096;
    if (vmOut) {
      const readPages = (label: string) => {
        const m = vmOut.match(new RegExp(`${label}:\\s+(\\d+)`));
        return m ? Number(m[1]) : 0;
      };
      const availBytes =
        (readPages('Pages free') +
          readPages('Pages inactive') +
          readPages('Pages speculative') +
          readPages('Pages purgeable')) *
        pageSize;
      availableGb = Math.min(totalGb, availBytes / 1024 ** 3);
    }
    if (swapOut) {
      const usedMatch = swapOut.match(/used\s*=\s*([0-9.]+)([GMK])/i);
      if (usedMatch) {
        const val = Number(usedMatch[1]) || 0;
        const unit = usedMatch[2].toUpperCase();
        swapGb = unit === 'G' ? val : unit === 'M' ? val / 1024 : val / (1024 * 1024);
      }
    }
  }
  const usedPct =
    totalGb > 0
      ? Math.max(0, Math.min(100, Math.round(((totalGb - availableGb) / totalGb) * 100)))
      : 0;

  // Virtualization, Load, Steal %
  let virt = isDarwin ? (isArm64Arch(arch) ? 'apple-silicon' : 'apple-intel') : 'container';
  if (isLinux) {
    const detectedVirt = await runSafeCommand('systemd-detect-virt', []);
    if (detectedVirt) {
      virt = detectedVirt;
    } else if (os.release().toLowerCase().includes('gvisor')) {
      virt = 'gvisor';
    }
  }

  const loadAvg = os.loadavg()[0]?.toFixed(2) ?? '-';
  let stealPct = '0.0';
  if (isLinux) {
    try {
      const stat = await fs.readFile('/proc/stat', 'utf8');
      const cpuLine = stat.split('\n')[0]?.trim().split(/\s+/) ?? [];
      if (cpuLine[0] === 'cpu' && cpuLine.length >= 9) {
        const nums = cpuLine.slice(1).map(Number).filter(Number.isFinite);
        const total = nums.reduce((a, b) => a + b, 0);
        const steal = nums[7] ?? 0;
        if (total > 0) stealPct = ((steal * 100) / total).toFixed(1);
      }
    } catch {
      // fallback
    }
  }

  // Storage
  let device = '/';
  let diskSize = 'N/A';
  let diskFree = 'N/A';
  let diskPct = 0;
  let diskType: 'SSD' | 'HDD' = 'SSD';

  let dfTarget = '/';
  if (isDarwin) {
    try {
      const st = await fs.stat('/System/Volumes/Data');
      if (st.isDirectory()) dfTarget = '/System/Volumes/Data';
    } catch {
      dfTarget = '/';
    }
  }

  const dfOut = await runSafeCommand('df', ['-h', dfTarget]);
  if (dfOut) {
    const lines = dfOut.split('\n');
    if (lines.length >= 2) {
      const parts = lines[1].trim().split(/\s+/);
      if (parts.length >= 5) {
        device = parts[0];
        diskSize = parts[1];
        diskFree = parts[3];
        diskPct = Number(parts[4].replace('%', '')) || 0;
      }
    }
  }
  if (isDarwin) {
    const dfK = await runSafeCommand('df', ['-k', dfTarget]);
    if (dfK) {
      const lines = dfK.split('\n');
      if (lines.length >= 2) {
        const parts = lines[1].trim().split(/\s+/);
        const totalBlocks = Number(parts[1]) || 0;
        const availBlocks = Number(parts[3]) || 0;
        if (totalBlocks > 0) {
          diskPct = Math.max(0, Math.min(100, Math.round(((totalBlocks - availBlocks) * 100) / totalBlocks)));
        }
      }
    }
  }
  if (isLinux) {
    const baseDev = /^\/dev\/(nvme|mmcblk|loop)/.test(device)
      ? device.replace(/p\d+$/, '')
      : device.replace(/\d+$/, '');
    const rota = await runSafeCommand('lsblk', ['-d', '-o', 'ROTA', '-n', baseDev]);
    if (rota === '1') diskType = 'HDD';
  }

  // Network interface + IPv6
  let iface = isDarwin ? 'en0' : 'eth0';
  if (isLinux) {
    const routeOut = await runSafeCommand('ip', ['-4', 'route', 'show', 'default']);
    if (routeOut) {
      const parts = routeOut.split(/\s+/);
      const devIdx = parts.indexOf('dev');
      if (devIdx !== -1 && parts[devIdx + 1]) {
        iface = parts[devIdx + 1];
      }
    }
  } else {
    const netIfaces = os.networkInterfaces();
    const firstNonInternal = Object.entries(netIfaces).find(([, addrs]) =>
      addrs?.some((a) => !a.internal && a.family === 'IPv4'),
    );
    if (firstNonInternal) iface = firstNonInternal[0];
  }

  let hasIpv6Addr = false;
  if (isLinux) {
    const ipv6Global = await runSafeCommand('ip', ['-6', 'addr', 'show', 'scope', 'global']);
    hasIpv6Addr = Boolean(ipv6Global && ipv6Global.includes('inet6'));
  } else if (isDarwin) {
    const ifconfigOut = await runSafeCommand('ifconfig', []);
    if (ifconfigOut) {
      hasIpv6Addr = ifconfigOut
        .split('\n')
        .some((line) => /\binet6\s+/.test(line) && !/(?:fe80:|::1\b|fd[0-9a-f]{2}:)/i.test(line));
    }
  }

  // Parallel external & regional probes
  const [ipv4, cfLatencyMs, googleLatencyMs, sgLatencyMs, jpLatencyMs, euLatencyMs, dockerOut, ssOut] =
    await Promise.all([
      fetchPublicIp(),
      probeHttpLatency('https://1.1.1.1/cdn-cgi/trace'),
      probeHttpLatency('https://www.google.com/generate_204'),
      probeHttpLatency('https://dynamodb.ap-southeast-1.amazonaws.com/ping'),
      probeHttpLatency('https://dynamodb.ap-northeast-1.amazonaws.com/ping'),
      probeHttpLatency('https://dynamodb.eu-central-1.amazonaws.com/ping'),
      runSafeCommand('docker', ['--version']),
      isLinux ? runSafeCommand('ss', ['-tuln']) : Promise.resolve(null),
    ]);

  const regional: RegionalLatency[] = [
    { region: 'Global', label: 'Cloudflare', latencyMs: cfLatencyMs },
    { region: 'Global', label: 'Google', latencyMs: googleLatencyMs },
    { region: 'APAC', label: 'Singapore', latencyMs: sgLatencyMs },
    { region: 'APAC', label: 'Tokyo', latencyMs: jpLatencyMs },
    { region: 'Europe', label: 'Frankfurt', latencyMs: euLatencyMs },
  ];

  let ipv6Status: 'working' | 'no-egress' | 'unavailable' = 'unavailable';
  if (hasIpv6Addr) {
    const v6Probe = await runSafeCommand('curl', [
      '-6s',
      '--max-time',
      '2',
      '-o',
      '/dev/null',
      'http://[2606:4700:4700::1111]',
    ]);
    ipv6Status = v6Probe !== null ? 'working' : 'no-egress';
  }

  let dockerVersion = 'none';
  if (dockerOut) {
    const m = dockerOut.match(/Docker version\s+([^,\s]+)/i);
    dockerVersion = m ? m[1] : dockerOut;
  }

  const openPorts = ssOut
    ? ssOut
        .split('\n')
        .slice(1)
        .filter((line) => /^(tcp|udp)\b/i.test(line.trim())).length
    : 0;

  let failedUnits = 0;
  if (isLinux) {
    const failedOut = await runSafeCommand('systemctl', ['--failed', '--no-legend']);
    if (failedOut) {
      failedUnits = failedOut.split('\n').filter((l) => l.trim().length > 0).length;
    }
  }

  // Security
  let cpuVulns = 0;
  let securityLabel = isDarwin ? 'SIP' : 'AppArmor';
  let appArmorEnabled = false;

  if (isLinux) {
    try {
      const vulnDir = '/sys/devices/system/cpu/vulnerabilities';
      const files = await fs.readdir(vulnDir);
      const contents = await Promise.all(
        files.map((f) => fs.readFile(path.join(vulnDir, f), 'utf8').catch(() => '')),
      );
      cpuVulns = contents.filter((c) => c.includes('Vulnerable')).length;
    } catch {
      cpuVulns = 0;
    }

    try {
      const aaParam = await fs.readFile('/sys/module/apparmor/parameters/enabled', 'utf8');
      appArmorEnabled = aaParam.trim() === 'Y';
    } catch {
      try {
        const st = await fs.stat('/sys/kernel/security/apparmor');
        appArmorEnabled = st.isDirectory();
      } catch {
        appArmorEnabled = false;
      }
    }
    if (!appArmorEnabled) {
      const selinux = await runSafeCommand('getenforce', []);
      if (selinux) {
        securityLabel = 'SELinux';
        appArmorEnabled = /^enforcing$/i.test(selinux.trim());
      }
    }
  } else if (isDarwin) {
    const sip = await runSafeCommand('csrutil', ['status']);
    appArmorEnabled = Boolean(sip && /enabled/i.test(sip));
  }

  return {
    id: 'live',
    sourceLabel: 'Live Container Host',
    isLive: true,
    timestampUtc: formatUtcTimestamp(),
    system: {
      hostname: os.hostname().split('.')[0] || 'localhost',
      os: osName,
      osType,
      cpu: cpuModel,
      arch,
      cores: cpus.length || 1,
      virt,
      kernel: os.release(),
      loadAvg,
      stealPct,
    },
    memory: {
      totalGb: Number(totalGb.toFixed(1)),
      availableGb: Number(availableGb.toFixed(1)),
      usedPct,
      swapGb: Number(swapGb.toFixed(1)),
    },
    isa,
    network: {
      iface,
      ipv4,
      ipv6Status,
      cfLatencyMs,
      googleLatencyMs,
      downloadSpeed: lastBenchmark.downloadSpeed,
      regional,
    },
    storage: {
      device,
      size: diskSize,
      diskType,
      free: diskFree,
      usedPct: diskPct,
    },
    benchmark: lastBenchmark,
    runtime: {
      dockerVersion,
      openPorts,
      failedUnits,
    },
    security: {
      cpuVulns,
      securityLabel,
      appArmorEnabled,
    },
  };
}

function runCpuHashBenchmark(): string {
  const chunk = Buffer.alloc(1024 * 1024, 0x5a);
  const iterations = 128; // 128 MB SHA-256 single-core
  const start = performance.now();
  const hash = crypto.createHash('sha256');
  for (let i = 0; i < iterations; i += 1) {
    hash.update(chunk);
  }
  hash.digest();
  const sec = Math.max(0.001, (performance.now() - start) / 1000);
  return formatThroughput((iterations * 1024 * 1024) / sec);
}

async function runDiskBenchmark(sizeMb: number): Promise<DiskBenchmarkResult> {
  const clampedMb = Math.max(16, Math.min(128, Math.round(sizeMb)));
  const totalBytes = clampedMb * 1024 * 1024;
  const tmpFile = path.join(
    os.tmpdir(),
    `vpscheck_bench_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.bin`,
  );
  const chunk = Buffer.alloc(1024 * 1024, 0x5a);

  try {
    // 1. Sequential write with fsync
    const writeStart = performance.now();
    const wh = await fs.open(tmpFile, 'w');
    try {
      for (let i = 0; i < clampedMb; i += 1) {
        await wh.write(chunk);
      }
      await wh.datasync();
    } finally {
      await wh.close();
    }
    const writeSec = Math.max(0.001, (performance.now() - writeStart) / 1000);
    const writeSpeed = formatThroughput(totalBytes / writeSec);

    // 2. Sequential read
    const readBuf = Buffer.allocUnsafe(1024 * 1024);
    const readStart = performance.now();
    const rh = await fs.open(tmpFile, 'r');
    try {
      let pos = 0;
      while (pos < totalBytes) {
        const { bytesRead } = await rh.read(readBuf, 0, readBuf.length, pos);
        if (bytesRead <= 0) break;
        pos += bytesRead;
      }
    } finally {
      await rh.close();
    }
    const readSec = Math.max(0.001, (performance.now() - readStart) / 1000);
    const readSpeed = formatThroughput(totalBytes / readSec);

    // 3. 4K random read IOPS
    const ops = 2000;
    const block4k = Buffer.allocUnsafe(4096);
    const maxBlock = Math.max(1, Math.floor(totalBytes / 4096) - 1);
    const ioStart = performance.now();
    const ioh = await fs.open(tmpFile, 'r');
    try {
      for (let i = 0; i < ops; i += 1) {
        const blockIndex = (i * 2654435761) % maxBlock;
        await ioh.read(block4k, 0, 4096, blockIndex * 4096);
      }
    } finally {
      await ioh.close();
    }
    const ioSec = Math.max(0.001, (performance.now() - ioStart) / 1000);
    const iops4k = String(Math.round(ops / ioSec));

    // 4. Single-core CPU SHA-256 & 5 MB network download speed
    const cpuHashSpeed = runCpuHashBenchmark();
    const downloadSpeed = await probeDownloadSpeed();

    lastBenchmark = {
      writeSpeed,
      readSpeed,
      iops4k,
      cpuHashSpeed,
      downloadSpeed,
      cacheNote: 'may be cached',
      sizeMb: clampedMb,
      benchmarkedAt: formatUtcTimestamp(),
    };
    return lastBenchmark;
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  // Baseline security headers
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store');
    }
    next();
  });

  // Handle malformed JSON request bodies cleanly
  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
    next(err);
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/inspect', async (_req, res) => {
    try {
      const report = await inspectHost();
      res.json(report);
    } catch (err) {
      console.error('Failed to inspect host:', err);
      res.status(500).json({ error: 'Host inspection failed' });
    }
  });

  let benchmarkInFlight = false;
  app.post('/api/benchmark', async (req, res) => {
    if (benchmarkInFlight) {
      res.status(429).json({ error: 'A benchmark is already running. Please wait a moment.' });
      return;
    }
    const requestedSize = Number(req.body?.sizeMb ?? 64);
    if (!Number.isFinite(requestedSize) || requestedSize < 16 || requestedSize > 128) {
      res.status(400).json({ error: 'Benchmark size must be between 16 and 128 MB.' });
      return;
    }
    benchmarkInFlight = true;
    try {
      const result = await runDiskBenchmark(requestedSize);
      res.json(result);
    } catch (err) {
      console.error('Disk benchmark failed:', err);
      res.status(500).json({ error: 'Disk benchmark failed' });
    } finally {
      benchmarkInFlight = false;
    }
  });

  app.get('/api/script', async (_req, res) => {
    try {
      const script = await fs.readFile(path.join(__dirname, 'check-vps.sh'), 'utf8');
      res.json({ filename: 'check-vps.sh', content: script });
    } catch {
      res.status(404).json({ error: 'check-vps.sh not found' });
    }
  });

  // Unknown API routes return clean JSON 404
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // Direct curl-pipe endpoint: curl -fsSL https://<host>/check-vps.sh | bash
  app.get('/check-vps.sh', async (_req, res) => {
    try {
      const script = await fs.readFile(path.join(__dirname, 'check-vps.sh'), 'utf8');
      res.setHeader('Cache-Control', 'no-cache');
      res.type('text/plain; charset=utf-8').send(script);
    } catch {
      res.status(404).type('text/plain').send('check-vps.sh not found');
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.join(__dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VPS Health Check server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
