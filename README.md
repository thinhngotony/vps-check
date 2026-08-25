# vps-check

A modern, single-file Bash dashboard for VPS health inspection — card-based layout, 256-color UI, disk benchmark, and at-a-glance summary footer.

## Screenshot

```
╭─ » VPS HEALTH CHECK ───────────────────────────────────────────────────────────────────────────────────────╮
│ hyberorbit  ·  Debian 12  ·  kvm  ·  6 cores                                          2026-06-24 08:16 UTC │
├────────────────────────────────────────────────────────────────────────────────────────────────────────────┤
│  FAIL   CPU too old — Bun, Redis 7+, MongoDB 5+ will not work                                              │
╰────────────────────────────────────────────────────────────────────────────────────────────────────────────╯

╭─ » SYSTEM ────────────────────────────────────────╮  ╭─ » MEMORY ────────────────────────────────────────╮
│ Host         hyberorbit                           │  │ Total        11.7 GB                              │
│ OS           Debian 12                            │  │ Usage        ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░░░░░░░░░  55%│
│ CPU          Common KVM processor                 │  │ Available    5.2 GB                               │
│ Cores        6 x x86_64                           │  │ Swap         —                                    │
│ Virt         kvm                                  │  ╰───────────────────────────────────────────────────╯
│ Kernel       6.1.0-45-amd64                       │
╰───────────────────────────────────────────────────╯
...
──────────────────────────────────────────────────────────────────────────────────────────────────────────────
  ✗ ISA-v2  ·  ✗ ISA-v3  ·  ✓ Network  ·  ⚠ IPv6  ·  ✓ Docker  ·  ✓ AppArmor
──────────────────────────────────────────────────────────────────────────────────────────────────────────────
```

## Features

- **8 info cards** — System, Memory, CPU/ISA, Network, Storage, Disk Benchmark, Runtime, Security
- **Two-column layout** at ≥ 88 columns, single-column fallback
- **256-color UI** with electric-cyan accent, green/amber/red thresholds
- **Disk benchmark** — 512 MB sequential write/read + 4 K random IOPS
- **ISA flag check** — validates CPU supports v2/v3 flags required by Bun, Redis 7+, MongoDB 5+
- **Footer summary** — one-line health chips for every check
- **TTY-aware** — colored when interactive, clean plain text over SSH pipes
- **No dependencies** — pure Bash + standard Linux tools (`dd`, `ip`, `curl`, `ping`)

## Usage

```bash
# Run directly on the server
bash check-vps.sh

# Run over SSH with explicit terminal width
ssh root@<host> -p <port> "COLUMNS=110 bash /path/to/check-vps.sh"

# One-liner install
curl -fsSL https://raw.githubusercontent.com/thinhngotony/vps-check/master/check-vps.sh | bash
```

## Requirements

| Tool | Used for |
|------|----------|
| `bash` ≥ 4.0 | Script runtime (`mapfile`, arithmetic) |
| `curl` | Public IP fetch, IPv6 connectivity probe |
| `ping` | Latency to 1.1.1.1 / 8.8.8.8 |
| `dd` | Disk benchmark |
| `ip` | Default interface detection |
| `findmnt`, `lsblk` | Block device info |
| `docker` *(optional)* | Docker version display |
| `aa-status` *(optional)* | AppArmor status |

## Cards

| Card | What it shows |
|------|--------------|
| **SYSTEM** | Hostname, OS, CPU model, core count, virtualisation, kernel |
| **CPU / ISA** | ISA v2 / v3 badge, missing flags list |
| **MEMORY** | Total, usage bar, available, swap |
| **NETWORK** | Interface, IPv4, IPv6 status, latency |
| **STORAGE** | Device, usage bar, free space |
| **DISK BENCHMARK** | Sequential write/read speed, 4 K IOPS |
| **RUNTIME** | Docker version + driver info |
| **SECURITY** | CPU vulnerability count, AppArmor status |

## Layout

```
Width ≥ 88 cols  →  2-column (default COLUMNS=110)
Width  < 88 cols  →  1-column
Max width: 120 cols
```

## Planned improvements

- [ ] CPU temperature (lm-sensors)
- [ ] Network bandwidth test (iperf3 / speedtest)
- [ ] Open port scan summary
- [ ] systemd failed-unit list
- [ ] JSON / CSV output mode (`--json`)
- [ ] Color theme flag (`--theme dark|light|no-color`)

## License

MIT
