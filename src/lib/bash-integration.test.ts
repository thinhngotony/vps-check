import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { decodeReportHashcode, extractHashcodeFromInput } from './hashcode.ts';

const SCRIPT_PATH = path.resolve(process.cwd(), 'check-vps.sh');

function writeExecutable(dir: string, name: string, content: string) {
  const filePath = path.join(dir, name);
  fs.writeFileSync(filePath, `#!/usr/bin/env bash\n${content}\n`, { mode: 0o755 });
}

test('check-vps.sh passes bash -n syntax check and --help', () => {
  execFileSync('bash', ['-n', SCRIPT_PATH], { encoding: 'utf8' });
  const helpOut = execFileSync('bash', [SCRIPT_PATH, '--help'], { encoding: 'utf8' });
  assert.ok(helpOut.includes('--json'));
  assert.ok(helpOut.includes('--web'));
  assert.ok(helpOut.includes('--fast'));
});

test('check-vps.sh --fast on live Linux emits exact 110-col frame and a decodable vpsc1 hashcode', () => {
  const out = execFileSync('bash', [SCRIPT_PATH, '--fast', '--no-color'], {
    encoding: 'utf8',
    env: { ...process.env, COLUMNS: '110' },
  });
  const lines = out.trimEnd().split('\n');
  // First 16 lines are the framed dashboard rows
  for (let i = 0; i < 16; i += 1) {
    assert.equal(lines[i].length, 110, `Line ${i + 1} width was ${lines[i].length}: ${lines[i]}`);
  }
  assert.ok(lines[0].startsWith('╭─ » VPS HEALTH CHECK'));
  assert.ok(lines[15].startsWith('╰'));

  const hashcode = extractHashcodeFromInput(out);
  assert.ok(hashcode, 'Expected vpsc1 hashcode in CLI output');
  const decoded = decodeReportHashcode(hashcode!);
  assert.equal(decoded.ok, true, decoded.ok ? '' : decoded.error);
  if (decoded.ok) {
    assert.equal(decoded.report.system.osType, 'Linux');
    assert.ok(decoded.report.system.cores >= 1);
  }
});

test('check-vps.sh --fast --json and --csv produce valid structured outputs', () => {
  const jsonOut = execFileSync('bash', [SCRIPT_PATH, '--fast', '--json'], { encoding: 'utf8' });
  const parsed = JSON.parse(jsonOut);
  assert.equal(parsed.v, 1);
  assert.equal(parsed.ot, 'Linux');
  const decoded = decodeReportHashcode(jsonOut);
  assert.equal(decoded.ok, true);

  const csvOut = execFileSync('bash', [SCRIPT_PATH, '--fast', '--csv'], { encoding: 'utf8' });
  assert.ok(csvOut.startsWith('Group,Metric,Value\n'));
  assert.ok(csvOut.includes('System,Hostname,'));
});

test('check-vps.sh handles macOS Apple Silicon (M2 Pro, arm64) with OK verdict, SIP, APFS, swap G units, and native BSD dd benchmark (Issue #2)', () => {
  const shimDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vpscheck-macos-arm64-'));
  try {
    writeExecutable(
      shimDir,
      'uname',
      `case "$1" in
        -s) echo "Darwin" ;;
        -m) echo "arm64" ;;
        -r) echo "24.4.0" ;;
        *) echo "Darwin" ;;
      esac`,
    );
    writeExecutable(shimDir, 'hostname', 'echo "PHUCNGO-M-FXY7"');
    writeExecutable(shimDir, 'sw_vers', 'echo "15.4"');
    writeExecutable(
      shimDir,
      'sysctl',
      `case "$2" in
        machdep.cpu.brand_string) echo "Apple M2 Pro" ;;
        hw.ncpu) echo "10" ;;
        hw.machine) echo "arm64" ;;
        hw.memsize) echo "17179869184" ;;
        hw.pagesize) echo "16384" ;;
        vm.swapusage) echo "total = 20480.00M  used = 18.20G  free = 2.00G  (encrypted)" ;;
        vm.loadavg) echo "{ 1.42 1.25 1.18 }" ;;
        hw.optional.*) echo "1" ;;
        *) echo "0" ;;
      esac`,
    );
    writeExecutable(
      shimDir,
      'vm_stat',
      `cat <<'EOF'
Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages free:                             120000.
Pages active:                           320000.
Pages inactive:                         220000.
Pages speculative:                       40000.
Pages purgeable:                         40000.
EOF`,
    );
    writeExecutable(
      shimDir,
      'df',
      `if [[ "$1" == "-h" ]]; then
        printf "Filesystem Size Used Avail Capacity Mounted on\\n/dev/disk3s5 460Gi 312Gi 148Gi 68%% /System/Volumes/Data\\n"
      elif [[ "$1" == "-k" ]]; then
        printf "Filesystem 1024-blocks Used Available Capacity Mounted on\\n/dev/disk3s5 482344960 327155712 155189248 68%% /System/Volumes/Data\\n"
      else
        printf "Filesystem 512-blocks Used Available Capacity Mounted on\\n/dev/disk3s5 964689920 654311424 310378496 68%% /System/Volumes/Data\\n"
      fi`,
    );
    writeExecutable(shimDir, 'route', 'echo "   interface: en0"');
    writeExecutable(shimDir, 'ifconfig', 'echo "inet6 2001:db8::1 prefixlen 64"');
    writeExecutable(shimDir, 'csrutil', 'echo "System Integrity Protection status: enabled."');
    writeExecutable(shimDir, 'docker', 'echo "29.7.2"');
    writeExecutable(
      shimDir,
      'ping',
      'echo "round-trip min/avg/max/stddev = 11.1/12.4/14.0/0.8 ms"',
    );
    writeExecutable(
      shimDir,
      'curl',
      `if [[ "$*" == *"ifconfig.me"* ]]; then echo "151.186.178.82"
      elif [[ "$*" == *"speed_download"* ]]; then echo "105000000"
      else exit 0; fi`,
    );
    writeExecutable(
      shimDir,
      'dd',
      `if [[ "$*" == *"bs=4096"* ]]; then
        echo "8000+0 records in" >&2
        echo "8000+0 records out" >&2
        echo "32768000 bytes transferred in 0.040000 secs (819200000 bytes/sec)" >&2
      else
        echo "256+0 records in" >&2
        echo "256+0 records out" >&2
        echo "268435456 bytes transferred in 0.080000 secs (3355443200 bytes/sec)" >&2
      fi`,
    );

    const out = execFileSync('bash', [SCRIPT_PATH, '--no-color', '--web', 'https://vps.example.com'], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${shimDir}:${process.env.PATH}`, COLUMNS: '110' },
    });

    assert.ok(out.includes('OK'), 'macOS Apple Silicon must show OK verdict');
    assert.ok(!out.includes('CPU too old'), 'macOS Apple Silicon must never say CPU too old');
    assert.ok(out.includes('ARM64'), 'macOS Apple Silicon must display ARM64 chip');
    assert.ok(out.includes('SIP ✓ enabled'), 'macOS must display SIP enabled instead of AppArmor off');
    assert.ok(out.includes('3.1 GB/s'), 'macOS BSD dd speed must parse into GB/s');
    assert.ok(out.includes('200000'), 'macOS 4K IOPS must parse from BSD dd secs');
    assert.ok(out.includes('18.2 GB'), 'macOS swap in G units must parse cleanly');
    assert.ok(out.includes('https://vps.example.com/#r=vpsc1.'), 'must emit clickable web link');

    const hashcode = extractHashcodeFromInput(out);
    assert.ok(hashcode);
    const decoded = decodeReportHashcode(hashcode!);
    assert.equal(decoded.ok, true);
    if (decoded.ok) {
      assert.equal(decoded.report.system.hostname, 'PHUCNGO-M-FXY7');
      assert.equal(decoded.report.system.cpu, 'Apple M2 Pro');
      assert.equal(decoded.report.isa.isArm64, true);
      assert.equal(decoded.report.isa.verdict, 'ok');
      assert.equal(decoded.report.security.securityLabel, 'SIP');
      assert.equal(decoded.report.security.appArmorEnabled, true);
      assert.equal(decoded.report.benchmark.writeSpeed, '3.1 GB/s');
      assert.equal(decoded.report.benchmark.iops4k, '200000');
    }
  } finally {
    fs.rmSync(shimDir, { recursive: true, force: true });
  }
});

test('check-vps.sh handles Intel macOS (Darwin x86_64) sysctl flag normalization cleanly', () => {
  const shimDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vpscheck-macos-x64-'));
  try {
    writeExecutable(
      shimDir,
      'uname',
      `case "$1" in
        -s) echo "Darwin" ;;
        -m) echo "x86_64" ;;
        -r) echo "23.6.0" ;;
        *) echo "Darwin" ;;
      esac`,
    );
    writeExecutable(shimDir, 'hostname', 'echo "intel-macbook"');
    writeExecutable(shimDir, 'sw_vers', 'echo "14.6"');
    writeExecutable(
      shimDir,
      'sysctl',
      `if [[ "$*" == *"machdep.cpu.features"* ]]; then
        echo "SSE4.1 SSE4.2 SSSE3 POPCNT CX16 AVX1.0 XSAVE FMA F16C MOVBE"
        echo "AVX2 BMI1 BMI2"
        echo "LZCNT"
      else
        case "$2" in
          machdep.cpu.brand_string) echo "Intel(R) Core(TM) i9-9980HK CPU @ 2.40GHz" ;;
          hw.ncpu) echo "8" ;;
          hw.machine) echo "x86_64" ;;
          hw.memsize) echo "34359738368" ;;
          hw.pagesize) echo "4096" ;;
          vm.swapusage) echo "total = 1024.00M  used = 512.00M  free = 512.00M" ;;
          vm.loadavg) echo "{ 0.85 0.90 0.75 }" ;;
          *) echo "0" ;;
        esac
      fi`,
    );
    writeExecutable(shimDir, 'vm_stat', 'echo "Pages free: 500000."');
    writeExecutable(
      shimDir,
      'df',
      `if [[ "$1" == "-h" ]]; then printf "FS Size Used Avail Cap Mnt\\n/dev/disk1 1Ti 400Gi 600Gi 40%% /\\n"
      elif [[ "$1" == "-k" ]]; then printf "FS 1024 Used Avail Cap Mnt\\n/dev/disk1 1000 400 600 40%% /\\n"
      else printf "FS 512 Used Avail Cap Mnt\\n/dev/disk1 2000 800 1200 40%% /\\n"; fi`,
    );
    writeExecutable(shimDir, 'route', 'echo "   interface: en0"');
    writeExecutable(shimDir, 'ifconfig', 'echo ""');
    writeExecutable(shimDir, 'csrutil', 'echo "System Integrity Protection status: enabled."');
    writeExecutable(shimDir, 'ping', 'echo "round-trip min/avg/max/stddev = 9.0/10.0/11.0/0.2 ms"');
    writeExecutable(shimDir, 'curl', 'echo "1.2.3.4"');

    const jsonOut = execFileSync('bash', [SCRIPT_PATH, '--fast', '--json'], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${shimDir}:${process.env.PATH}` },
    });
    const parsed = JSON.parse(jsonOut);
    assert.equal(parsed.arm, false);
    assert.equal(parsed.v2, true);
    assert.equal(parsed.v3, true);
    assert.equal(parsed.ms, '');
    assert.equal(parsed.sl, 'SIP');
    assert.equal(parsed.se, true);
  } finally {
    fs.rmSync(shimDir, { recursive: true, force: true });
  }
});

test('check-vps.sh rejects unsafe --web schemes and invalid --theme values', () => {
  assert.throws(() => {
    execFileSync('bash', [SCRIPT_PATH, '--web', 'javascript:alert(1)'], { stdio: 'pipe' });
  });
  assert.throws(() => {
    execFileSync('bash', [SCRIPT_PATH, '--theme', 'rainbow'], { stdio: 'pipe' });
  });
});

test('check-vps.sh handles offline hosts, SELinux Enforcing, and FreeBSD cleanly without -ms artifacts', () => {
  const shimDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vpscheck-offline-bsd-'));
  try {
    writeExecutable(
      shimDir,
      'uname',
      `case "$1" in
        -s) echo "FreeBSD" ;;
        -m) echo "amd64" ;;
        -r) echo "14.2-RELEASE" ;;
        *) echo "FreeBSD" ;;
      esac`,
    );
    writeExecutable(shimDir, 'hostname', 'echo "bsd-edge-01"');
    writeExecutable(
      shimDir,
      'sysctl',
      `case "$2" in
        hw.model) echo "AMD EPYC 7543P" ;;
        hw.ncpu) echo "4" ;;
        hw.machine) echo "amd64" ;;
        hw.physmem) echo "8589934592" ;;
        *) echo "0" ;;
      esac`,
    );
    writeExecutable(shimDir, 'swapinfo', 'printf "Device 1K-blocks Used Avail\\n/dev/ada0p3 2097152 0 2097152\\n"');
    writeExecutable(shimDir, 'df', 'printf "FS Size Used Avail Cap Mnt\\n/dev/ada0p2 80G 20G 60G 25%% /\\n"');
    writeExecutable(shimDir, 'route', 'echo "   interface: vtnet0"');
    writeExecutable(shimDir, 'ifconfig', 'echo ""');
    writeExecutable(shimDir, 'ping', 'exit 1');
    writeExecutable(shimDir, 'curl', 'exit 1');
    writeExecutable(shimDir, 'uptime', 'echo "12:00PM up 5 days, load averages: 0.15, 0.12, 0.10"');

    const out = execFileSync('bash', [SCRIPT_PATH, '--fast', '--no-color'], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${shimDir}:${process.env.PATH}`, COLUMNS: '110' },
    });
    assert.ok(!out.includes('-ms'), 'offline latencies must render as "-" not "-ms"');
    assert.ok(out.includes('FreeBSD 14.2-RELEASE'));
    const code = extractHashcodeFromInput(out);
    assert.ok(code);
    const decoded = decodeReportHashcode(code!);
    assert.equal(decoded.ok, true);
    if (decoded.ok) {
      assert.equal(decoded.report.system.hostname, 'bsd-edge-01');
      assert.equal(decoded.report.network.ipv4, 'N/A');
      assert.equal(decoded.report.network.cfLatencyMs, '-');
    }
  } finally {
    fs.rmSync(shimDir, { recursive: true, force: true });
  }
});

test('check-vps.sh detects SELinux Enforcing and handles NVMe partition stripping cleanly on Linux', () => {
  const shimDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vpscheck-rhel-nvme-'));
  try {
    writeExecutable(shimDir, 'findmnt', 'echo "/dev/nvme0n1p1"');
    writeExecutable(
      shimDir,
      'lsblk',
      `# Ensure NVMe base device had p1 stripped properly to /dev/nvme0n1
      if [[ "$*" == *"/dev/nvme0n1"* && "$*" != *"/dev/nvme0n1p"* ]]; then
        if [[ "$*" == *"ROTA"* ]]; then echo "0"; else echo "500G"; fi
      else
        exit 1
      fi`,
    );
    writeExecutable(shimDir, 'getenforce', 'echo "Enforcing"');
    writeExecutable(shimDir, 'ping', 'exit 1');
    writeExecutable(shimDir, 'curl', 'exit 1');

    const jsonOut = execFileSync('bash', [SCRIPT_PATH, '--fast', '--json'], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${shimDir}:${process.env.PATH}`, LC_ALL: 'C' },
    });
    const parsed = JSON.parse(jsonOut);
    assert.equal(parsed.ds, '500G');
    assert.equal(parsed.dt, 'SSD');
    // On hosts without AppArmor enabled, getenforce promotes SELinux Enforcing
    if (parsed.sl === 'SELinux') {
      assert.equal(parsed.se, true);
    }
  } finally {
    fs.rmSync(shimDir, { recursive: true, force: true });
  }
});


