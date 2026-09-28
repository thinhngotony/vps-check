# vps-check

A compact, single-file Bash dashboard for VPS health inspection with a 256-color UI, disk benchmark, and at-a-glance health summary.

## Screenshot

```
╭─ » VPS HEALTH CHECK ───────────────────────────────────────────────────────────────────────────────────────╮
│ cosmaxis  Debian 13  qemu  6 cores                                                     2026-08-25 15:53 UTC │
│   OK    CPU supports modern toolchains (Bun, Redis 7+, MongoDB 5+)                                         │
├─ SYSTEM ────────────────────────────────────────────┬─ MEMORY ─────────────────────────────────────────────┤
│ CPU  Intel(R) Xeon(R) CPU E5-2699A v4 @ 2.40GHz     │ Total 15.6 GB  Available 12.3 GB                     │
│ Arch x86_64  Cores 6  Virt qemu                     │ Used  ▓▓░░░░░░░░░░░░  21%                            │
│ Kernel  6.12.101+deb13-amd64                        │ Swap  8.1 GB                                         │
├─ CPU / ISA ─────────────────────────────────────────┼─ NETWORK ────────────────────────────────────────────┤
│ ✓ ISA-v2  ✓ ISA-v3                                  │ eth0  IPv4 64.235.43.39                              │
│ ✓ All required ISA flags present                    │ IPv6 ✓ working  CF 8ms  Google 0ms                   │
├─ STORAGE ───────────────────────────────────────────┼─ DISK BENCHMARK ─────────────────────────────────────┤
│ 150G HDD  Free 117G                                 │ Write 1.1 GB/s  Read 4.0 GB/s                        │
│ Used  ▓▓░░░░░░░░░░░░  17%                           │ 4K IOPS 405369  may be cached                        │
├─ RUNTIME ───────────────────────────────────────────┼─ SECURITY ───────────────────────────────────────────┤
│ Docker 29.7.2                                       │ CPU vulns 0  AppArmor ✓ enabled                      │
╰─────────────────────────────────────────────────────┴──────────────────────────────────────────────────────╯
  ✓ ISA-v2  ✓ ISA-v3  ✓ Network  ✓ IPv6  ✓ Docker  ✓ AppArmor
```

## Features

- **17-line dashboard**: all eight health groups fit within a standard 24-row terminal
- **Responsive split frame**: adapts labels and bar widths from 68 to 120 columns
- **256-color UI**: electric-cyan accent with semantic green, amber, and red states
- **Disk benchmark**: 512 MB sequential write/read plus 4 K random IOPS
- **ISA flag check**: validates CPU support required by Bun, Redis 7+, and MongoDB 5+
- **Footer summary**: one-line health indicators for every check
- **TTY-aware**: colored when interactive and clean plain text over SSH pipes
- **No dependencies**: pure Bash plus standard Linux tools (`dd`, `ip`, `curl`, `ping`)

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

## Data groups

| Group | What it shows |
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
68-87 columns: compact labels and 8-character usage bars
88-99 columns: full labels and 8-character usage bars
100-120 columns: full labels and 14-character usage bars
Output height: 17 rows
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
