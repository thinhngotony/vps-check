# vps-check

A compact, production-ready Bash & Web health inspection toolkit for Linux, macOS (Apple Silicon & Intel), and BSD servers — with a 17-line 256-color terminal dashboard, disk/CPU/network benchmarks, and a **stateless report hashcode** (`vpsc1.`) you can open directly in the web console.

## Features

- **17-line terminal dashboard**: all eight health groups fit cleanly within a standard 24-row terminal (68–120 columns)
- **Full Linux, macOS (ARM64 + Intel) & BSD support**:
  - Native ARM64 / Apple Silicon verification (`ARM64` + `NEON/AES` — no false x86-64 failures)
  - Intel macOS `sysctl` ISA-v2 / ISA-v3 flag normalization
  - Native macOS & BSD disk benchmarks (`bs=1m` + 4K IOPS), APFS storage accounting, accurate available memory, IPv6 detection, and SIP (`csrutil`) status
- **Production Benchmarks**:
  - Sequential disk write/read (`dd` + automatic `fio` 4K random IOPS when installed)
  - Single-core CPU SHA-256 throughput & hypervisor CPU steal % detection
  - Multi-region latency & fast Cloudflare edge download burst
- **Stateless Web Hashcode (`vpsc1.`)**:
  - Prints a compact URL-safe report code (or clickable `#r=vpsc1...` link via `--web <url>`)
  - Paste any report code, share URL, or `--json` payload into the web console to inspect, compare side-by-side, or export JSON/CSV — zero database required
- **CLI Modes**: `--json`, `--csv`, `--fast` / `--no-bench`, `--bench-mb <N>`, `--web <URL>`, `--theme dark|light|no-color`

## Quick Usage

```bash
# Run directly on any Linux or macOS server
bash check-vps.sh

# Quick inspection (~2 seconds, skip disk & download tests)
bash check-vps.sh --fast

# Print clickable web dashboard link with stateless report hashcode
curl -fsSL https://<your-host>/check-vps.sh | bash -s -- --web https://<your-host>

# Machine-readable JSON / CSV output
bash check-vps.sh --json
bash check-vps.sh --csv

# Run over SSH with explicit terminal width
ssh root@<host> -p <port> "COLUMNS=110 bash /path/to/check-vps.sh"
```

## Self-Hosting the Web Console

```bash
npm install
npm run build
npm start
```

The web server runs on port `3000`, serves the raw `check-vps.sh` at `/check-vps.sh`, and provides live host inspection (`/api/inspect`) alongside stateless `#r=vpsc1...` report decoding.

## License

MIT
