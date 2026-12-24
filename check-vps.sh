#!/usr/bin/env bash
# VPS Health Check v6: Production Multi-OS Dashboard (Linux / macOS / BSD, x86_64 & ARM64)
set -eo pipefail
export LC_NUMERIC=C

# ── CLI Options ───────────────────────────────────────────────
OUTPUT_MODE="dashboard"   # dashboard | json | csv
THEME="auto"              # auto | dark | light | no-color
SKIP_BENCH=0
FAST_MODE=0
WEB_URL=""
SHOW_HASH=1
BENCH_MB=256

usage() {
  cat <<'EOF'
Usage: check-vps.sh [OPTIONS]

Compact single-file VPS health inspection dashboard (Linux, macOS, BSD; x86_64 & ARM64).

Options:
  --json              Output structured JSON (no ANSI colors)
  --csv               Output structured CSV (no ANSI colors)
  --fast              Quick mode: skip disk write/read & bandwidth download tests
  --no-bench          Alias for --fast
  --bench-mb <N>      Sequential disk benchmark size in MB (default: 256, range: 16-1024)
  --web <URL>         Include clickable web dashboard URL (#r=<hashcode>)
  --no-hash           Do not print the stateless web report hashcode
  --theme <MODE>      Color mode: auto | dark | light | no-color (default: auto)
  --no-color          Disable ANSI colors
  -h, --help          Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --json)      OUTPUT_MODE="json"; SHOW_HASH=0; shift ;;
    --csv)       OUTPUT_MODE="csv";  SHOW_HASH=0; shift ;;
    --fast|--no-bench) FAST_MODE=1; SKIP_BENCH=1; shift ;;
    --bench-mb)
      [[ -n "${2:-}" && "${2:-}" =~ ^[0-9]+$ ]] || { echo "Error: --bench-mb requires an integer" >&2; exit 2; }
      BENCH_MB="$2"
      (( BENCH_MB < 16 )) && BENCH_MB=16
      (( BENCH_MB > 1024 )) && BENCH_MB=1024
      shift 2
      ;;
    --web)
      [[ -n "${2:-}" && "${2:-}" =~ ^https?://[^[:space:]]+$ ]] || {
        echo "Error: --web requires a valid http:// or https:// URL" >&2
        exit 2
      }
      WEB_URL="${2%/}"
      shift 2
      ;;
    --no-hash)   SHOW_HASH=0; shift ;;
    --no-color)  THEME="no-color"; shift ;;
    --theme)
      case "${2:-}" in
        auto|dark|light|no-color) THEME="$2"; shift 2 ;;
        *) echo "Error: --theme requires auto|dark|light|no-color" >&2; exit 2 ;;
      esac
      ;;
    -h|--help)   usage; exit 0 ;;
    *)           echo "Unknown option: $1 (try --help)" >&2; exit 2 ;;
  esac
done

# ── Terminal & Theme ──────────────────────────────────────────
TTY=0; [[ -t 1 ]] && TTY=1
USE_COLOR=0
if [[ "$OUTPUT_MODE" == "dashboard" && "$THEME" != "no-color" && -z "${NO_COLOR:-}" ]]; then
  if [[ $TTY -eq 1 || "$THEME" == "dark" || "$THEME" == "light" ]]; then
    USE_COLOR=1
  fi
fi

if [[ $USE_COLOR -eq 1 && "$THEME" == "light" ]]; then
  RST=$'\033[0m'; BLD=$'\033[1m'
  CYAN=$'\033[38;5;31m'
  WHT=$'\033[38;5;234m';  LGRY=$'\033[38;5;238m'
  MGRY=$'\033[38;5;242m'; DGRY=$'\033[38;5;245m'
  GRN=$'\033[38;5;28m';   YLW=$'\033[38;5;130m'; RED=$'\033[38;5;160m'
  BG_GRN=$'\033[48;5;194m'; BG_RED=$'\033[48;5;224m'; BG_YLW=$'\033[48;5;230m'
  BDR=$'\033[38;5;250m'
elif [[ $USE_COLOR -eq 1 ]]; then
  RST=$'\033[0m'; BLD=$'\033[1m'
  CYAN=$'\033[38;5;87m'
  WHT=$'\033[38;5;255m';  LGRY=$'\033[38;5;252m'
  MGRY=$'\033[38;5;246m'; DGRY=$'\033[38;5;240m'
  GRN=$'\033[38;5;82m';   YLW=$'\033[38;5;214m'; RED=$'\033[38;5;197m'
  BG_GRN=$'\033[48;5;22m'; BG_RED=$'\033[48;5;52m'; BG_YLW=$'\033[48;5;58m'
  BDR=$'\033[38;5;238m'
else
  RST=''; BLD=''; CYAN=''
  WHT=''; LGRY=''; MGRY=''; DGRY=''
  GRN=''; YLW=''; RED=''
  BG_GRN=''; BG_RED=''; BG_YLW=''; BDR=''
fi

# ── Unicode symbols ───────────────────────────────────────────
ELLIPSIS=$'\xe2\x80\xa6'  # …
CHECK=$'\xe2\x9c\x93'     # ✓
CROSS=$'\xe2\x9c\x97'     # ✗
WARN_S=$'\xe2\x9a\xa0'    # ⚠
HBAR=$'\xe2\x94\x80'      # ─
TL=$'\xe2\x95\xad'        # ╭
TR=$'\xe2\x95\xae'        # ╮
BLC=$'\xe2\x95\xb0'       # ╰
BRC=$'\xe2\x95\xaf'       # ╯
LTEE=$'\xe2\x94\x9c'      # ├
RTEE=$'\xe2\x94\xa4'      # ┤
TTEE=$'\xe2\x94\xac'      # ┬
XTEE=$'\xe2\x94\xbc'      # ┼
BTEE=$'\xe2\x94\xb4'      # ┴
VBAR=$'\xe2\x94\x82'      # │
DIAMOND=$'\xc2\xbb'       # »
BAR_FULL=$'\xe2\x96\x93'  # ▓
BAR_EMPTY=$'\xe2\x96\x91' # ░
RARROW=$'\xe2\x96\xb8'    # ▸
SPINNER=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')

# ── Layout ────────────────────────────────────────────────────
COLS=${COLUMNS:-$(tput cols 2>/dev/null || echo 110)}
[[ "$COLS" =~ ^[0-9]+$ ]] || COLS=110
W=$(( COLS > 120 ? 120 : COLS )); (( W < 68 )) && W=68
LEFT_W=$(( (W - 3) / 2 ))
RIGHT_W=$(( W - 3 - LEFT_W ))
BAR_W=$(( W >= 100 ? 14 : 8 ))

# ── Temp dir cleanup (safe against /tmp races) ────────────────
TMPDIR_WORK=$(mktemp -d "${TMPDIR:-/tmp}/vpscheck_XXXXXX")
cleanup() { rm -rf "$TMPDIR_WORK"; }
trap cleanup EXIT

# ── Helpers ───────────────────────────────────────────────────
repeat() {
  local s="$1" n="$2" i o=''
  for ((i=0;i<n;i++)); do o+="$s"; done
  printf '%s' "$o"
}
strip_ansi() { sed $'s/\033\\[[0-9;]*m//g' <<<"$1"; }
vislen()     { local s; s=$(strip_ansi "$1"); printf '%s' "${#s}"; }
rpad() {
  local str="$1" target="$2"
  local pad=$(( target - $(vislen "$str") ))
  (( pad < 0 )) && pad=0
  printf '%s%*s' "$str" "$pad" ''
}
trunc_vis() {
  local text="$1" max="$2" plain
  plain=$(strip_ansi "$text")
  if (( ${#plain} <= max )); then printf '%s' "$text"
  else printf '%s%s%s%s' "${plain:0:$((max-1))}" "$DGRY" "$ELLIPSIS" "$RST"; fi
}
json_escape() {
  local s="$1"
  s="${s//\\/\\\\}"
  s="${s//\"/\\\"}"
  s="${s//$'\n'/ }"
  s="${s//$'\r'/}"
  s="${s//$'\t'/ }"
  printf '%s' "$s"
}
num_safe() {
  local v="${1//,/.}" fallback="${2:-0}"
  if [[ "$v" =~ ^-?[0-9]+(\.[0-9]+)?$ ]]; then
    printf '%s' "$v"
  else
    printf '%s' "$fallback"
  fi
}
csv_escape() {
  local s="$1"
  if [[ "$s" == *","* || "$s" == *'"'* || "$s" == *$'\n'* ]]; then
    s="${s//\"/\"\"}"
    printf '"%s"' "$s"
  else
    printf '%s' "$s"
  fi
}
fmt_speed() {
  local bps="$1"
  LC_ALL=C awk -v b="$bps" 'BEGIN{
    if (b <= 0) { print "N/A"; exit }
    gb = b / 1073741824.0;
    if (gb >= 1.0) printf "%.1f GB/s", gb;
    else printf "%.0f MB/s", b / 1048576.0;
  }'
}
fmt_mbps() {
  local bps="$1"
  LC_ALL=C awk -v b="$bps" 'BEGIN{
    if (b <= 0) { print "-"; exit }
    mbps = (b * 8.0) / 1000000.0;
    if (mbps >= 1000.0) printf "%.1f Gbps", mbps / 1000.0;
    else printf "%.0f Mbps", mbps;
  }'
}
fmt_ms() {
  local v="$1"
  if [[ "$v" =~ ^[0-9]+$ ]]; then printf '%sms' "$v"; else printf '-'; fi
}

# ── Visual primitives ─────────────────────────────────────────
badge() {
  case "$1" in
    ok|pass) printf '%s%s%s  OK  %s' "$BG_GRN" "$BLD" "$GRN" "$RST" ;;
    fail)    printf '%s%s%s FAIL %s' "$BG_RED"  "$BLD" "$RED"  "$RST" ;;
    warn)    printf '%s%s%s WARN %s' "$BG_YLW"  "$BLD" "$YLW"  "$RST" ;;
    na)      printf '%s  --  %s'     "$DGRY"           "$RST" ;;
    *)       printf '%s' "$1" ;;
  esac
}
bar() {
  local pct=$1 w=${2:-$BAR_W}
  [[ "$pct" =~ ^[0-9]+$ ]] || pct=0
  (( pct < 0   )) && pct=0; (( pct > 100 )) && pct=100
  local filled=$(( pct * w / 100 )) col="$GRN" i
  (( pct >= 85 )) && col="$RED"; (( pct >= 65 && pct < 85 )) && col="$YLW"
  printf '%s' "$col"
  for ((i=0;i<filled;i++)); do printf '%s' "$BAR_FULL"; done
  printf '%s' "$DGRY"
  for ((i=filled;i<w;i++)); do printf '%s' "$BAR_EMPTY"; done
  printf '%s %s%3d%%%s' "$RST" "$LGRY" "$pct" "$RST"
}
chip() {
  local label="$1" state="$2" col icon
  case "$state" in
    ok)   col="$GRN";  icon="$CHECK"  ;;
    fail) col="$RED";  icon="$CROSS"  ;;
    warn) col="$YLW";  icon="$WARN_S" ;;
    *)    col="$DGRY"; icon="--"      ;;
  esac
  printf '%s%s %s%s' "$col" "$icon" "$label" "$RST"
}
cell() {
  local text="$1" width="$2"
  printf '%s ' "$(rpad " $(trunc_vis "$text" $((width-2)))" "$((width-1))")"
}
frame_top() {
  local title="$1" dash=$(( W - ${#1} - 7 ))
  (( dash < 1 )) && dash=1
  printf '%s%s%s %s%s %s%s%s\n' \
    "$BDR" "$TL$HBAR" "$CYAN$BLD" "$DIAMOND $title" "$RST$BDR" \
    "$(repeat "$HBAR" "$dash")$TR" "$RST"
}
frame_line() {
  printf '%s%s%s\n' "$BDR$VBAR$RST" "$(cell "$1" $((W-2)))" "$BDR$VBAR$RST"
}
frame_spread() {
  local left="$1" right="$2" content=$(( W - 4 )) rl max_left ll gap spaces
  rl=$(vislen "$right")
  max_left=$(( content - rl - 1 )); (( max_left < 1 )) && max_left=1
  left=$(trunc_vis "$left" "$max_left")
  ll=$(vislen "$left")
  gap=$(( content - ll - rl )); (( gap < 1 )) && gap=1
  printf -v spaces '%*s' "$gap" ''
  frame_line "${left}${spaces}${right}"
}
rule_segment() {
  local title="$1" width="$2" dash
  dash=$(( width - ${#title} - 3 )); (( dash < 1 )) && dash=1
  printf '%s%s %s%s %s' "$BDR$HBAR" "$CYAN$BLD" "$title" "$RST$BDR" "$(repeat "$HBAR" "$dash")"
}
split_heading() {
  local joint=${3:-$XTEE}
  printf '%s%s%s%s%s%s\n' "$BDR$LTEE" \
    "$(rule_segment "$1" "$LEFT_W")" "$joint" \
    "$(rule_segment "$2" "$RIGHT_W")" "$RTEE$RST"
}
split_line() {
  printf '%s%s%s%s%s\n' "$BDR$VBAR$RST" "$(cell "$1" "$LEFT_W")" \
    "$BDR$VBAR$RST" "$(cell "$2" "$RIGHT_W")" "$BDR$VBAR$RST"
}
frame_bottom() {
  printf '%s%s%s%s%s%s%s\n' "$BDR" "$BLC" "$(repeat "$HBAR" "$LEFT_W")" \
    "$BTEE" "$(repeat "$HBAR" "$RIGHT_W")" "$BRC" "$RST"
}

# ── OS detection & Data collection ────────────────────────────
OSTYPE_SYS=$(uname -s)
ARCH=$(uname -m)
SEC_LABEL="AppArmor"
SEC_ENABLED=0
STEAL_PCT="0.0"
LOAD_AVG="-"
OPEN_PORTS=0
FAILED_UNITS=0
DF_TARGET="/"

case "$OSTYPE_SYS" in
  Linux)
    OS=$( (grep '^PRETTY_NAME=' /etc/os-release 2>/dev/null || true) | head -1 | cut -d= -f2- | tr -d '"' \
      | sed -E 's/GNU\/Linux //;s/ \([^)]+\)$//' | cut -c1-40)
    [[ -z "$OS" ]] && OS="Linux $(uname -r)"
    CPU=$(LC_ALL=C awk -F: '/^model name|^Model/{gsub(/^[ \t]+/,"",$2); print $2; exit}' /proc/cpuinfo 2>/dev/null || echo "unknown")
    [[ -z "$CPU" ]] && CPU="unknown"
    CORES=$(nproc 2>/dev/null || grep -c '^processor' /proc/cpuinfo 2>/dev/null || echo 1)
    VIRT=$(systemd-detect-virt 2>/dev/null || true)
    if [[ -z "$VIRT" ]]; then
      if uname -r | grep -qi gvisor; then VIRT="gvisor"
      elif [[ -f /.dockerenv ]]; then VIRT="docker"
      else VIRT="bare-metal"; fi
    fi
    FL=$(LC_ALL=C awk -F: '/^flags|^Features/{print $2; exit}' /proc/cpuinfo 2>/dev/null || echo "")
    MT=$(LC_ALL=C awk '/^MemTotal/{printf "%.1f",$2/1024/1024}' /proc/meminfo 2>/dev/null || echo "0.0")
    MA=$(LC_ALL=C awk '/^MemAvailable/{printf "%.1f",$2/1024/1024}' /proc/meminfo 2>/dev/null || echo "")
    [[ -z "$MA" ]] && MA=$(LC_ALL=C awk '/^MemFree/{printf "%.1f",$2/1024/1024}' /proc/meminfo 2>/dev/null || echo "0.0")
    SW=$(LC_ALL=C awk '/^SwapTotal/{printf "%.1f",$2/1024/1024}' /proc/meminfo 2>/dev/null || echo "0.0"); SW="${SW:-0.0}"
    MPCT=$(LC_ALL=C awk '/^MemTotal/{mt=$2} /^MemAvailable/{ma=$2} /^MemFree/{mf=$2} END{avail=(ma>0?ma:mf); if(mt>0) printf "%d",(mt-avail)*100/mt; else print 0}' /proc/meminfo 2>/dev/null || echo 0)
    DEV=$(findmnt -n -o SOURCE / 2>/dev/null | head -1 || df / | awk 'NR==2{print $1}')
    # Strip partition suffix accurately: nvme0n1p1 -> nvme0n1, sda1 -> sda
    if [[ "$DEV" =~ ^/dev/(nvme|mmcblk|loop) ]]; then
      BASE=$(printf '%s' "$DEV" | sed -E 's/p[0-9]+$//')
    else
      BASE=$(printf '%s' "$DEV" | sed -E 's/[0-9]+$//')
    fi
    ROT=$(lsblk -d -o ROTA -n "$BASE" 2>/dev/null | xargs || echo "0")
    DS=$(lsblk -d -o SIZE -n "$BASE" 2>/dev/null | xargs || echo "")
    IFACE=$(ip -4 route show default 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="dev"){print $(i+1); exit}}' || true)
    [[ -z "$IFACE" ]] && IFACE="eth0"
    VLNS=$( (grep -rl "Vulnerable" /sys/devices/system/cpu/vulnerabilities/ 2>/dev/null || true) | wc -l | tr -d ' ')
    SEC_LABEL="AppArmor"
    if [[ -f /sys/module/apparmor/parameters/enabled ]] && [[ "$(cat /sys/module/apparmor/parameters/enabled 2>/dev/null || true)" == "Y" ]]; then
      SEC_ENABLED=1
    elif [[ -d /sys/kernel/security/apparmor ]]; then
      SEC_ENABLED=1
    elif command -v getenforce &>/dev/null; then
      SEC_LABEL="SELinux"
      [[ "$(getenforce 2>/dev/null || true)" == "Enforcing" ]] && SEC_ENABLED=1
    fi
    LOAD_AVG=$(LC_ALL=C awk '{print $1}' /proc/loadavg 2>/dev/null || echo "-")
    STEAL_PCT=$(LC_ALL=C awk '/^cpu /{tot=0; for(i=2;i<=NF;i++) tot+=$i; if(tot>0 && NF>=9) printf "%.1f", ($9*100.0)/tot; else print "0.0"}' /proc/stat 2>/dev/null || echo "0.0")
    if command -v ss &>/dev/null; then
      OPEN_PORTS=$(ss -tuln 2>/dev/null | awk 'NR>1 && $1 ~ /tcp|udp/' | wc -l | tr -d ' ') || OPEN_PORTS=0
    fi
    if command -v systemctl &>/dev/null; then
      FAILED_UNITS=$(systemctl --failed --no-legend 2>/dev/null | wc -l | tr -d ' ') || FAILED_UNITS=0
    fi
    ;;
  Darwin)
    OS="macOS $(sw_vers -productVersion 2>/dev/null || echo 'unknown')"
    CPU=$(sysctl -n machdep.cpu.brand_string 2>/dev/null || sysctl -n hw.model 2>/dev/null || echo "Apple Silicon")
    CORES=$(sysctl -n hw.ncpu 2>/dev/null || echo "1")
    ARCH=$(sysctl -n hw.machine 2>/dev/null || uname -m)
    if [[ "$ARCH" == "arm64" || "$ARCH" == "aarch64" ]]; then
      VIRT="apple-silicon"
      FL=""
      [[ "$(sysctl -n hw.optional.neon 2>/dev/null || echo 1)" == "1" ]] && FL+=" neon"
      [[ "$(sysctl -n hw.optional.arm.FEAT_AES 2>/dev/null || echo 1)" == "1" ]] && FL+=" aes"
      [[ "$(sysctl -n hw.optional.arm.FEAT_SHA256 2>/dev/null || echo 1)" == "1" ]] && FL+=" sha2"
      [[ "$(sysctl -n hw.optional.armv8_crc32 2>/dev/null || echo 1)" == "1" ]] && FL+=" crc32"
      FL="${FL# }"
    else
      VIRT="apple-intel"
      raw_mac_flags=$(sysctl -n machdep.cpu.features machdep.cpu.leaf7_features machdep.cpu.extfeatures 2>/dev/null | tr '\n' ' ' || echo "")
      # Portable awk normalization (BSD sed on macOS does not support \b)
      FL=$(LC_ALL=C awk '{
        for (i=1; i<=NF; i++) {
          t = tolower($i);
          if (t == "sse4.1") t = "sse4_1";
          else if (t == "sse4.2") t = "sse4_2";
          else if (t == "avx1.0") t = "avx";
          out = (out == "" ? t : out " " t);
        }
      } END { print out }' <<<"$raw_mac_flags")
    fi
    MT=$(LC_ALL=C awk -v b="$(sysctl -n hw.memsize 2>/dev/null || echo 0)" 'BEGIN{printf "%.1f", b/1073741824.0}')
    page_size=$(sysctl -n hw.pagesize 2>/dev/null || echo 4096)
    vm_out=$(vm_stat 2>/dev/null || echo "")
    vm_free=$(LC_ALL=C awk '/Pages free/{gsub(/\./,"",$3); print $3; exit}' <<<"$vm_out"); vm_free="${vm_free:-0}"
    vm_inact=$(LC_ALL=C awk '/Pages inactive/{gsub(/\./,"",$3); print $3; exit}' <<<"$vm_out"); vm_inact="${vm_inact:-0}"
    vm_spec=$(LC_ALL=C awk '/Pages speculative/{gsub(/\./,"",$3); print $3; exit}' <<<"$vm_out"); vm_spec="${vm_spec:-0}"
    vm_purg=$(LC_ALL=C awk '/Pages purgeable/{gsub(/\./,"",$3); print $3; exit}' <<<"$vm_out"); vm_purg="${vm_purg:-0}"
    MA=$(LC_ALL=C awk -v f="$vm_free" -v i="$vm_inact" -v s="$vm_spec" -v p="$vm_purg" -v ps="$page_size" -v mt="$MT" 'BEGIN{
      avail = (f + i + s + p) * ps / 1073741824.0;
      if (avail > mt) avail = mt;
      printf "%.1f", avail;
    }')
    SW=$(sysctl -n vm.swapusage 2>/dev/null | LC_ALL=C awk '{
      for (i=1; i<=NF; i++) {
        if ($i == "used" && $(i+1) == "=") {
          val = $(i+2);
          if (val ~ /G$/) { gsub(/G/,"",val); printf "%.1f", val+0; exit }
          if (val ~ /M$/) { gsub(/M/,"",val); printf "%.1f", (val+0)/1024.0; exit }
          if (val ~ /K$/) { gsub(/K/,"",val); printf "%.1f", (val+0)/1048576.0; exit }
        }
      }
      print "0.0"
    }' || echo "0.0")
    MPCT=$(LC_ALL=C awk -v mt="$MT" -v ma="$MA" 'BEGIN{if(mt>0) printf "%.0f", ((mt-ma)/mt)*100; else print 0}')
    [[ -d /System/Volumes/Data ]] && DF_TARGET="/System/Volumes/Data" || DF_TARGET="/"
    DEV=$(df "$DF_TARGET" | awk 'NR==2{print $1}')
    BASE="$DEV"
    ROT="0"
    DS=$(df -h "$DF_TARGET" | awk 'NR==2{print $2}')
    IFACE=$(route -n get default 2>/dev/null | awk '/interface:/{print $2; exit}' || echo "en0")
    [[ -z "$IFACE" ]] && IFACE="en0"
    VLNS=0
    SEC_LABEL="SIP"
    if command -v csrutil &>/dev/null && (csrutil status 2>/dev/null || true) | grep -qi "enabled"; then
      SEC_ENABLED=1
    else
      SEC_ENABLED=0
    fi
    LOAD_AVG=$(sysctl -n vm.loadavg 2>/dev/null | awk '{print $2}' || echo "-")
    ;;
  FreeBSD|OpenBSD|NetBSD)
    OS="$OSTYPE_SYS $(uname -r)"
    CPU=$(sysctl -n hw.model 2>/dev/null || echo "unknown")
    CORES=$(sysctl -n hw.ncpu 2>/dev/null || echo "1")
    ARCH=$(sysctl -n hw.machine 2>/dev/null || uname -m)
    VIRT="bsd"
    FL=""
    MT=$(LC_ALL=C awk -v b="$(sysctl -n hw.physmem 2>/dev/null || echo 0)" 'BEGIN{printf "%.1f", b/1073741824.0}')
    MA="$MT"
    SW=$(swapinfo -k 2>/dev/null | LC_ALL=C awk 'NR==2{printf "%.1f",$2/1024/1024}' || echo "0.0")
    MPCT=0
    DEV=$(df / | awk 'NR==2{print $1}')
    BASE="$DEV"
    ROT="0"
    DS=$(df -h / | awk 'NR==2{print $2}')
    IFACE=$(route -n get default 2>/dev/null | awk '/interface:/{print $2; exit}' || echo "em0")
    VLNS=0
    SEC_LABEL="MAC"
    SEC_ENABLED=0
    LOAD_AVG=$(uptime 2>/dev/null | awk -F'load averages:' '{print $2}' | awk '{gsub(/,/,"",$1); print $1}' || echo "-")
    ;;
  *)
    OS="$(uname -s) $(uname -r)"
    CPU="unknown"; CORES="1"; VIRT="unknown"; FL=""
    MT="0.0"; MA="0.0"; SW="0.0"; MPCT=0
    DEV="unknown"; BASE="unknown"; ROT="0"; DS="unknown"
    IFACE="unknown"; VLNS=0; SEC_LABEL="Security"; SEC_ENABLED=0
    ;;
esac

NOW=$(date -u '+%Y-%m-%d %H:%M UTC')
HOST=$(hostname -s 2>/dev/null || hostname | cut -d. -f1)
KERN=$(uname -r)

# ── Architecture-aware CPU / ISA evaluation ───────────────────
IS_ARM64=0
[[ "$ARCH" == "arm64" || "$ARCH" == "aarch64" ]] && IS_ARM64=1

V2=0; V3=0; MISSING=""
if [[ $IS_ARM64 -eq 1 ]]; then
  V2=1; V3=1
  VERDICT="ok"
  VERDICT_MSG="ARM64 CPU supports modern toolchains (Bun, Redis 7+, MongoDB 5+)"
elif [[ -n "$FL" ]]; then
  V2=1; V3=1
  for f in sse4_1 sse4_2 ssse3 popcnt cx16; do
    if ! printf '%s' "$FL" | grep -qw "$f"; then V2=0; MISSING+=" ${f}"; fi
  done
  for f in avx avx2 bmi1 bmi2 f16c fma movbe xsave; do
    if ! printf '%s' "$FL" | grep -qw "$f"; then V3=0; MISSING+=" ${f}"; fi
  done
  if ! printf '%s' "$FL" | grep -Eqw 'lzcnt|abm'; then V3=0; MISSING+=" lzcnt"; fi
  MISSING="${MISSING# }"
  if [[ $V2 -eq 1 ]]; then
    VERDICT="ok"
    VERDICT_MSG="CPU supports modern toolchains (Bun, Redis 7+, MongoDB 5+)"
  else
    VERDICT="fail"
    VERDICT_MSG="CPU too old: Bun, Redis 7+, MongoDB 5+ will not work"
  fi
else
  VERDICT="fail"
  VERDICT_MSG="CPU ISA flags unavailable for verification"
fi

# ── Storage calculations ──────────────────────────────────────
[[ -z "$DS" ]] && DS=$(df -h "$DF_TARGET" | awk 'NR==2{print $2}')
DFREE=$(df -h "$DF_TARGET" | awk 'NR==2{print $4}')
if [[ "$OSTYPE_SYS" == "Darwin" ]]; then
  # On macOS APFS, compute real share utilization from total and available blocks
  DP=$(df -k "$DF_TARGET" | LC_ALL=C awk 'NR==2{if($2>0) printf "%d", (($2-$4)*100)/$2; else print 0}')
else
  DP=$(df "$DF_TARGET" | awk 'NR==2{print $5}' | tr -d '%')
fi
[[ "$DP" =~ ^[0-9]+$ ]] || DP=0
DT="SSD"; [[ "$ROT" == "1" ]] && DT="HDD"

# ── Network probes (Parallel IPv4, IPv6, Global + Regional latency) ─
ping_ms() {
  local target="$1" out
  if [[ "$OSTYPE_SYS" == "Darwin" || "$OSTYPE_SYS" == *BSD ]]; then
    out=$(ping -c1 -t2 "$target" 2>/dev/null || true)
  else
    out=$(ping -c1 -W2 "$target" 2>/dev/null || true)
  fi
  LC_ALL=C awk -F/ '/^rtt|round-trip/{printf "%.0f",$5}' <<<"$out"
}

http_ms() {
  local url="$1" sec
  sec=$(curl -fsS -o /dev/null --max-time 2 -w '%{time_starttransfer}' "$url" 2>/dev/null || echo "")
  if [[ -n "$sec" ]]; then
    LC_ALL=C awk -v s="$sec" 'BEGIN{ms=int(s*1000+0.5); if(ms<1) ms=1; print ms}'
  else
    printf '-'
  fi
}

# Launch independent network probes in parallel to keep total runtime fast
(
  pip=$(curl -4fsS --max-time 2 https://ifconfig.me 2>/dev/null || curl -4fsS --max-time 2 https://api4.ipify.org 2>/dev/null || echo "N/A")
  [[ "$pip" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]] || pip="N/A"
  printf '%s' "$pip" > "$TMPDIR_WORK/pip"
) &
(
  l1=$(ping_ms 1.1.1.1); [[ -z "$l1" ]] && l1=$(http_ms "https://1.1.1.1/cdn-cgi/trace")
  printf '%s' "${l1:--}" > "$TMPDIR_WORK/l1"
) &
(
  l8=$(ping_ms 8.8.8.8); [[ -z "$l8" ]] && l8=$(http_ms "https://www.google.com/generate_204")
  printf '%s' "${l8:--}" > "$TMPDIR_WORK/l8"
) &
(
  http_ms "https://dynamodb.ap-southeast-1.amazonaws.com/ping" > "$TMPDIR_WORK/lsg"
) &
(
  http_ms "https://dynamodb.ap-northeast-1.amazonaws.com/ping" > "$TMPDIR_WORK/ljp"
) &
(
  http_ms "https://dynamodb.eu-central-1.amazonaws.com/ping" > "$TMPDIR_WORK/leu"
) &
wait

PIP=$(cat "$TMPDIR_WORK/pip" 2>/dev/null || echo "N/A")
L1=$(cat "$TMPDIR_WORK/l1" 2>/dev/null || echo "-")
L8=$(cat "$TMPDIR_WORK/l8" 2>/dev/null || echo "-")
LSG=$(cat "$TMPDIR_WORK/lsg" 2>/dev/null || echo "-")
LJP=$(cat "$TMPDIR_WORK/ljp" 2>/dev/null || echo "-")
LEU=$(cat "$TMPDIR_WORK/leu" 2>/dev/null || echo "-")

V6=0; V6H=0
if [[ "$OSTYPE_SYS" == "Darwin" || "$OSTYPE_SYS" == *BSD ]]; then
  if (ifconfig 2>/dev/null || true) | grep -E 'inet6 ' | grep -Ev 'fe80:|::1|fd[0-9a-f]{2}:' | grep -q inet6; then
    V6H=1
  fi
else
  if (ip -6 addr show scope global 2>/dev/null || true) | grep -q inet6; then
    V6H=1
  fi
fi
if [[ $V6H -eq 1 ]] && curl -6s --max-time 2 -o /dev/null 'http://[2606:4700:4700::1111]' &>/dev/null; then
  V6=1
fi

# ── Runtime ───────────────────────────────────────────────────
DV="none"
if command -v docker &>/dev/null; then
  DV=$(docker version --format '{{.Server.Version}}' 2>/dev/null || true)
  [[ -z "$DV" ]] && DV=$( (docker --version 2>/dev/null || true) | awk '{print $3}' | tr -d ',')
  [[ -z "$DV" ]] && DV="none"
fi

# ── Benchmarks (Disk + CPU Hash + Download Bandwidth) ─────────
spin() {
  local pid=$1 msg=$2
  if [[ $TTY -eq 0 || "$OUTPUT_MODE" != "dashboard" ]]; then wait "$pid" 2>/dev/null || true; return; fi
  local i=0
  tput civis 2>/dev/null || true
  while kill -0 "$pid" 2>/dev/null; do
    printf '\r  %s%s%s  %s' "$CYAN" "${SPINNER[$((i%10))]}" "$RST" "$msg"
    i=$(( i+1 )); sleep 0.08
  done
  wait "$pid" 2>/dev/null || true; printf '\r\033[K'; tput cnorm 2>/dev/null || true
}

CACHE_DROPPED=0
WS="skipped"; RS="skipped"; IOPS="skipped"; DL_SPEED="-"; CPU_HASH="-"
if [[ $SKIP_BENCH -eq 0 ]]; then
  TMPF="$TMPDIR_WORK/bench.bin"
  [[ $TTY -eq 1 && "$OUTPUT_MODE" == "dashboard" ]] && \
    printf '\n  %s%s Running benchmarks (%d MB disk I/O + CPU hash + network speed)%s\n' "$DGRY" "$RARROW" "$BENCH_MB" "$RST"

  if [[ "$OSTYPE_SYS" == "Linux" ]]; then
    (
      LC_ALL=C dd if=/dev/zero of="$TMPF" bs=1M count="$BENCH_MB" conv=fdatasync 2>&1 | tail -1 > "$TMPDIR_WORK/w" \
      || LC_ALL=C dd if=/dev/zero of="$TMPF" bs=1M count="$BENCH_MB" 2>&1 | tail -1 > "$TMPDIR_WORK/w" \
      || true
    ) &
    spin $! "Writing ${BENCH_MB} MB ..."
    WR=$(cat "$TMPDIR_WORK/w" 2>/dev/null || true)
    WS=$(LC_ALL=C awk '{v=$(NF-1); u=$NF; gsub(/[()]/,"",u); if(v!="" && v ~ /^[0-9.]+$/) printf "%s %s",v,u; else print "N/A"}' <<<"$WR")
    [[ -z "$WS" ]] && WS="N/A"
    sync
    if [[ $EUID -eq 0 ]] && printf '3\n' 2>/dev/null > /proc/sys/vm/drop_caches; then
      CACHE_DROPPED=1
    fi
    (LC_ALL=C dd if="$TMPF" of=/dev/null bs=1M count="$BENCH_MB" 2>&1 | tail -1 > "$TMPDIR_WORK/r" || true) &
    spin $! "Reading ${BENCH_MB} MB ..."
    RR=$(cat "$TMPDIR_WORK/r" 2>/dev/null || true)
    RS=$(LC_ALL=C awk '{v=$(NF-1); u=$NF; gsub(/[()]/,"",u); if(v!="" && v ~ /^[0-9.]+$/) printf "%s %s",v,u; else print "N/A"}' <<<"$RR")
    [[ -z "$RS" ]] && RS="N/A"
    if command -v fio &>/dev/null; then
      (fio --name=rand4k --filename="$TMPF" --rw=randread --bs=4k --iodepth=16 --numjobs=1 --runtime=3 --time_based --direct=1 --output-format=terse 2>/dev/null | LC_ALL=C awk -F';' '{printf "%.0f",$8}' > "$TMPDIR_WORK/io" || true) &
      spin $! "4K random IOPS (fio) ..."
      IOPS=$(cat "$TMPDIR_WORK/io" 2>/dev/null || true)
      [[ "$IOPS" =~ ^[0-9]+$ && "$IOPS" -gt 0 ]] || IOPS="N/A"
    else
      (LC_ALL=C dd if="$TMPF" of=/dev/null bs=4k count=10000 iflag=direct 2>"$TMPDIR_WORK/io" || LC_ALL=C dd if="$TMPF" of=/dev/null bs=4k count=10000 2>"$TMPDIR_WORK/io" || true) &
      spin $! "4K random IOPS ..."
      IOR=$(cat "$TMPDIR_WORK/io" 2>/dev/null || true)
      IOT=$( (grep "copied," <<<"$IOR" || true) | sed -n 's/.*copied, \([0-9.]*\) s,.*/\1/p')
      IOPS="N/A"; [[ -n "$IOT" && "$IOT" != "0" ]] && IOPS=$(LC_ALL=C awk -v t="$IOT" 'BEGIN{printf "%.0f",10000/t}')
    fi
  else
    # macOS & BSD native dd benchmark (uses lowercase 1m block size & parses BSD bytes/sec)
    (LC_ALL=C dd if=/dev/zero of="$TMPF" bs=1m count="$BENCH_MB" 2>"$TMPDIR_WORK/w" || true) &
    spin $! "Writing ${BENCH_MB} MB ..."
    WBPS=$(sed -nE 's/.*\(([0-9]+(\.[0-9]+)?) bytes\/sec\).*/\1/p' "$TMPDIR_WORK/w" | tail -1)
    WS=$(fmt_speed "${WBPS:-0}")
    sync
    (LC_ALL=C dd if="$TMPF" of=/dev/null bs=1m count="$BENCH_MB" 2>"$TMPDIR_WORK/r" || true) &
    spin $! "Reading ${BENCH_MB} MB ..."
    RBPS=$(sed -nE 's/.*\(([0-9]+(\.[0-9]+)?) bytes\/sec\).*/\1/p' "$TMPDIR_WORK/r" | tail -1)
    RS=$(fmt_speed "${RBPS:-0}")
    (LC_ALL=C dd if="$TMPF" of=/dev/null bs=4096 count=8000 2>"$TMPDIR_WORK/io" || true) &
    spin $! "4K IOPS ..."
    IOT=$(sed -nE 's/.*transferred in ([0-9.]+) secs.*/\1/p' "$TMPDIR_WORK/io" | tail -1)
    IOPS="N/A"; [[ -n "$IOT" && "$IOT" != "0" ]] && IOPS=$(LC_ALL=C awk -v t="$IOT" 'BEGIN{printf "%.0f", 8000/t}')
  fi
  rm -f "$TMPF"

  # Single-core CPU SHA-256 hash throughput (128 MB Python / 64 MB sha256 fallback)
  (
    if command -v python3 &>/dev/null; then
      python3 -c "
import hashlib, time
buf = b'\x5a' * (1024 * 1024)
t0 = time.perf_counter()
h = hashlib.sha256()
for _ in range(128): h.update(buf)
h.digest()
dt = max(0.001, time.perf_counter() - t0)
print(f'{128.0 / dt:.0f} MB/s')
" > "$TMPDIR_WORK/cpu" 2>/dev/null || true
    elif command -v sha256sum &>/dev/null; then
      t0=$(date +%s)
      dd if=/dev/zero bs=1048576 count=64 2>/dev/null | sha256sum >/dev/null || true
      t1=$(date +%s); dt=$(( t1 - t0 )); (( dt < 1 )) && dt=1
      printf '%d MB/s' "$(( 64 / dt ))" > "$TMPDIR_WORK/cpu"
    elif command -v shasum &>/dev/null; then
      t0=$(date +%s)
      dd if=/dev/zero bs=1048576 count=64 2>/dev/null | shasum -a 256 >/dev/null || true
      t1=$(date +%s); dt=$(( t1 - t0 )); (( dt < 1 )) && dt=1
      printf '%d MB/s' "$(( 64 / dt ))" > "$TMPDIR_WORK/cpu"
    fi
  ) &
  spin $! "CPU SHA-256 single-core ..."
  CPU_HASH=$(cat "$TMPDIR_WORK/cpu" 2>/dev/null || echo "-")
  [[ -z "$CPU_HASH" ]] && CPU_HASH="-"

  # Fast 10 MB network download burst (Cloudflare edge, max 4s)
  (curl -fsS -o /dev/null --max-time 4 -w '%{speed_download}' "https://speed.cloudflare.com/__down?bytes=10000000" > "$TMPDIR_WORK/dl" 2>/dev/null || true) &
  spin $! "Network download burst ..."
  DL_BPS=$(cat "$TMPDIR_WORK/dl" 2>/dev/null || echo "0")
  DL_SPEED=$(fmt_mbps "${DL_BPS:-0}")
fi

if [[ $SKIP_BENCH -eq 1 ]]; then
  CACHE_NOTE="not benchmarked"
elif [[ $CACHE_DROPPED -eq 1 ]]; then
  CACHE_NOTE="cache dropped"
else
  CACHE_NOTE="may be cached"
fi

# ── Build Stateless Report Hashcode (vpsc1.<base64url>) ───────
build_compact_json() {
  local v6_str="unavailable"
  [[ $V6 -eq 1 ]] && v6_str="working"
  [[ $V6 -eq 0 && $V6H -eq 1 ]] && v6_str="no-egress"
  local sec_bool="false"
  [[ $SEC_ENABLED -eq 1 ]] && sec_bool="true"
  local arm_bool="false"
  [[ $IS_ARM64 -eq 1 ]] && arm_bool="true"

  printf '{"v":1,"ts":"%s","h":"%s","os":"%s","ot":"%s","cpu":"%s","ar":"%s","c":%s,"vi":"%s","k":"%s","mt":%s,"ma":%s,"mp":%s,"sw":%s,"arm":%s,"v2":%s,"v3":%s,"ms":"%s","if":"%s","ip":"%s","v6":"%s","l1":"%s","l8":"%s","lsg":"%s","ljp":"%s","leu":"%s","dl":"%s","ds":"%s","dt":"%s","df":"%s","dp":%s,"dw":"%s","dr":"%s","io":"%s","cn":"%s","bm":%s,"dk":"%s","vl":%s,"sl":"%s","se":%s,"ld":"%s","st":"%s","ch":"%s","op":%s,"fu":%s}' \
    "$(json_escape "$NOW")" \
    "$(json_escape "$HOST")" \
    "$(json_escape "$OS")" \
    "$(json_escape "$OSTYPE_SYS")" \
    "$(json_escape "$CPU")" \
    "$(json_escape "$ARCH")" \
    "$(num_safe "$CORES" 1)" \
    "$(json_escape "$VIRT")" \
    "$(json_escape "$KERN")" \
    "$(num_safe "$MT" 0)" "$(num_safe "$MA" 0)" "$(num_safe "$MPCT" 0)" "$(num_safe "$SW" 0)" \
    "$arm_bool" \
    "$([[ $V2 -eq 1 ]] && echo true || echo false)" \
    "$([[ $V3 -eq 1 ]] && echo true || echo false)" \
    "$(json_escape "$MISSING")" \
    "$(json_escape "$IFACE")" \
    "$(json_escape "$PIP")" \
    "$v6_str" \
    "$(json_escape "$L1")" \
    "$(json_escape "$L8")" \
    "$(json_escape "$LSG")" \
    "$(json_escape "$LJP")" \
    "$(json_escape "$LEU")" \
    "$(json_escape "$DL_SPEED")" \
    "$(json_escape "$DS")" \
    "$(json_escape "$DT")" \
    "$(json_escape "$DFREE")" \
    "$(num_safe "$DP" 0)" \
    "$(json_escape "$WS")" \
    "$(json_escape "$RS")" \
    "$(json_escape "$IOPS")" \
    "$(json_escape "$CACHE_NOTE")" \
    "$(num_safe "$BENCH_MB" 256)" \
    "$(json_escape "$DV")" \
    "$(num_safe "$VLNS" 0)" \
    "$(json_escape "$SEC_LABEL")" \
    "$sec_bool" \
    "$(json_escape "$LOAD_AVG")" \
    "$(json_escape "$STEAL_PCT")" \
    "$(json_escape "$CPU_HASH")" \
    "$(num_safe "$OPEN_PORTS" 0)" \
    "$(num_safe "$FAILED_UNITS" 0)"
}

encode_hashcode() {
  local payload b64
  payload=$(build_compact_json)
  b64=$(printf '%s' "$payload" | base64 | tr -d '\n\r' | tr '+/' '-_' | tr -d '=')
  printf 'vpsc1.%s' "$b64"
}

# ── JSON / CSV Output Modes ───────────────────────────────────
if [[ "$OUTPUT_MODE" == "json" ]]; then
  build_compact_json
  printf '\n'
  exit 0
fi

if [[ "$OUTPUT_MODE" == "csv" ]]; then
  printf 'Group,Metric,Value\n'
  printf 'System,Hostname,%s\n' "$(csv_escape "$HOST")"
  printf 'System,OS,%s\n' "$(csv_escape "$OS")"
  printf 'System,CPU,%s\n' "$(csv_escape "$CPU")"
  printf 'System,Arch,%s\n' "$(csv_escape "$ARCH")"
  printf 'System,Cores,%s\n' "$(num_safe "$CORES" 1)"
  printf 'System,Virtualization,%s\n' "$(csv_escape "$VIRT")"
  printf 'System,Kernel,%s\n' "$(csv_escape "$KERN")"
  printf 'System,Load Average,%s\n' "$(csv_escape "$LOAD_AVG")"
  printf 'System,CPU Steal %%,%s\n' "$(csv_escape "$STEAL_PCT")"
  printf 'Memory,Total GB,%s\n' "$(num_safe "$MT" 0)"
  printf 'Memory,Available GB,%s\n' "$(num_safe "$MA" 0)"
  printf 'Memory,Used %%,%s\n' "$(num_safe "$MPCT" 0)"
  printf 'Memory,Swap GB,%s\n' "$(num_safe "$SW" 0)"
  printf 'CPU / ISA,ISA-v2,%s\n' "$([[ $V2 -eq 1 ]] && echo pass || echo fail)"
  printf 'CPU / ISA,ISA-v3,%s\n' "$([[ $V3 -eq 1 ]] && echo pass || echo fail)"
  printf 'CPU / ISA,Missing Flags,%s\n' "$(csv_escape "${MISSING:-none}")"
  printf 'CPU / ISA,Verdict,%s\n' "$VERDICT"
  printf 'Network,Interface,%s\n' "$(csv_escape "$IFACE")"
  printf 'Network,IPv4,%s\n' "$(csv_escape "$PIP")"
  printf 'Network,IPv6,%s\n' "$([[ $V6 -eq 1 ]] && echo working || { [[ $V6H -eq 1 ]] && echo no-egress || echo unavailable; })"
  printf 'Network,Cloudflare Latency (ms),%s\n' "$L1"
  printf 'Network,Google Latency (ms),%s\n' "$L8"
  printf 'Network,Singapore Latency (ms),%s\n' "$LSG"
  printf 'Network,Tokyo Latency (ms),%s\n' "$LJP"
  printf 'Network,Frankfurt Latency (ms),%s\n' "$LEU"
  printf 'Network,Download Speed,%s\n' "$(csv_escape "$DL_SPEED")"
  printf 'Storage,Size,%s\n' "$(csv_escape "$DS")"
  printf 'Storage,Type,%s\n' "$DT"
  printf 'Storage,Free,%s\n' "$(csv_escape "$DFREE")"
  printf 'Storage,Used %%,%s\n' "$(num_safe "$DP" 0)"
  printf 'Disk Benchmark,Sequential Write,%s\n' "$(csv_escape "$WS")"
  printf 'Disk Benchmark,Sequential Read,%s\n' "$(csv_escape "$RS")"
  printf 'Disk Benchmark,4K Random IOPS,%s\n' "$(csv_escape "$IOPS")"
  printf 'Disk Benchmark,CPU SHA-256,%s\n' "$(csv_escape "$CPU_HASH")"
  printf 'Runtime,Docker,%s\n' "$(csv_escape "$DV")"
  printf 'Runtime,Listening Ports,%s\n' "$(num_safe "$OPEN_PORTS" 0)"
  printf 'Runtime,Failed Units,%s\n' "$(num_safe "$FAILED_UNITS" 0)"
  printf 'Security,CPU Vulnerabilities,%s\n' "$(num_safe "$VLNS" 0)"
  printf 'Security,%s,%s\n' "$SEC_LABEL" "$([[ $SEC_ENABLED -eq 1 ]] && echo enabled || echo off)"
  exit 0
fi

# ── Compact 17-Line Dashboard ─────────────────────────────────
render_dashboard() {
  local isa2_s isa3_s net_s v6_s docker_s sec_s verdict_col vuln_col
  local isa_chips flags_line v6_line docker_line sec_line swap_line memory_summary google_label verdict_message
  local net_right_line cf_disp g_disp

  [[ $V2 -eq 1 ]]         && isa2_s=ok   || isa2_s=fail
  [[ $V3 -eq 1 ]]         && isa3_s=ok   || isa3_s=fail
  [[ "$PIP" != "N/A" ]]   && net_s=ok    || net_s=fail
  [[ $V6 -eq 1 ]]         && v6_s=ok     || { [[ $V6H -eq 1 ]] && v6_s=warn || v6_s=na; }
  [[ "$DV" != "none" ]]   && docker_s=ok || docker_s=na
  [[ $SEC_ENABLED -eq 1 ]] && sec_s=ok   || sec_s=warn

  case "$VERDICT" in
    ok)   verdict_col="$GRN" ;;
    fail) verdict_col="$RED" ;;
    *)    verdict_col="$YLW" ;;
  esac

  if [[ $IS_ARM64 -eq 1 ]]; then
    isa_chips="$(chip "ARM64" "ok")  $(chip "NEON/AES" "ok")"
    flags_line="${GRN}${CHECK}${RST} ${LGRY}Native 64-bit ARMv8 instruction set${RST}"
  else
    isa_chips="$(chip "ISA-v2" "$isa2_s")  $(chip "ISA-v3" "$isa3_s")"
    if [[ $V3 -eq 1 && -z "$MISSING" ]]; then
      flags_line="${GRN}${CHECK}${RST} ${LGRY}All required ISA flags present${RST}"
    elif [[ -n "$MISSING" ]]; then
      flags_line="${YLW}Missing${RST} ${MISSING}"
    else
      flags_line="${DGRY}ISA flags unavailable${RST}"
    fi
  fi

  if [[ $V6 -eq 1 ]]; then
    v6_line="${GRN}${CHECK}${RST} working"
  elif [[ $V6H -eq 1 ]]; then
    v6_line="${YLW}${WARN_S}${RST} no egress"
  else
    v6_line="${DGRY}-- unavailable${RST}"
  fi
  if [[ "$DV" != "none" ]]; then docker_line="${GRN}${DV}${RST}"
  else docker_line="${DGRY}not installed${RST}"; fi
  if [[ $SEC_ENABLED -eq 1 ]]; then sec_line="${GRN}${CHECK}${RST} enabled"
  else sec_line="${YLW}${WARN_S}${RST} off"; fi
  [[ $VLNS -eq 0 ]] && vuln_col="$GRN" || vuln_col="$YLW"
  if [[ "$SW" != "0" && "$SW" != "0.0" ]]; then swap_line="${LGRY}${SW} GB${RST}"
  else swap_line="${DGRY}-${RST}"; fi

  if (( W < 88 )); then
    memory_summary="Total ${WHT}${MT}G${RST}  Avail ${GRN}${MA}G${RST}"
    google_label="G"
  else
    memory_summary="Total ${WHT}${MT} GB${RST}  Available ${GRN}${MA} GB${RST}"
    google_label="Google"
  fi
  verdict_message="$VERDICT_MSG"
  if (( W < 70 )); then
    [[ "$VERDICT" == "ok" ]] && verdict_message="Modern toolchain CPU support" || verdict_message="CPU lacks modern ISA support"
  fi

  net_right_line="${MGRY}${IFACE}${RST}  ${MGRY}IPv4${RST} ${WHT}${PIP}${RST}"
  if [[ "$DL_SPEED" != "-" && $W -ge 96 ]]; then
    net_right_line+="  ${MGRY}DL${RST} ${GRN}${DL_SPEED}${RST}"
  fi

  cf_disp=$(fmt_ms "$L1")
  g_disp=$(fmt_ms "$L8")

  frame_top "VPS HEALTH CHECK"
  frame_spread "${BLD}${WHT}${HOST}${RST}  ${LGRY}${OS}${RST}  ${MGRY}${VIRT}${RST}  ${MGRY}${CORES} cores${RST}" "${DGRY}${NOW}${RST}"
  frame_line "$(badge "$VERDICT")  ${verdict_col}${verdict_message}${RST}"

  split_heading "SYSTEM" "MEMORY" "$TTEE"
  split_line "${MGRY}CPU${RST}  ${LGRY}${CPU}${RST}" "$memory_summary"
  split_line "${MGRY}Arch${RST} ${WHT}${ARCH}${RST}  ${MGRY}Cores${RST} ${WHT}${CORES}${RST}  ${MGRY}Virt${RST} ${LGRY}${VIRT}${RST}" \
    "${MGRY}Used${RST}  $(bar "$MPCT")"
  split_line "${MGRY}Kernel${RST}  ${DGRY}${KERN}${RST}" "${MGRY}Swap${RST}  $swap_line"

  split_heading "CPU / ISA" "NETWORK"
  split_line "$isa_chips" "$net_right_line"
  split_line "$flags_line" \
    "${MGRY}IPv6${RST} $v6_line  ${MGRY}CF${RST} ${WHT}${cf_disp}${RST}  ${MGRY}${google_label}${RST} ${WHT}${g_disp}${RST}"

  split_heading "STORAGE" "DISK BENCHMARK"
  split_line "${WHT}${DS}${RST} ${DGRY}${DT}${RST}  ${MGRY}Free${RST} ${GRN}${DFREE}${RST}" \
    "${MGRY}Write${RST} ${WHT}${WS}${RST}  ${MGRY}Read${RST} ${WHT}${RS}${RST}"
  split_line "${MGRY}Used${RST}  $(bar "$DP")" \
    "${MGRY}4K IOPS${RST} ${WHT}${IOPS}${RST}  ${DGRY}${CACHE_NOTE}${RST}"

  split_heading "RUNTIME" "SECURITY"
  split_line "${MGRY}Docker${RST} $docker_line" \
    "${MGRY}CPU vulns${RST} ${vuln_col}${VLNS}${RST}  ${MGRY}${SEC_LABEL}${RST} $sec_line"
  frame_bottom

  if [[ $IS_ARM64 -eq 1 ]]; then
    printf '  %s  %s  %s  %s  %s\n' \
      "$(chip "ARM64" "ok")" "$(chip "Network" "$net_s")" \
      "$(chip "IPv6" "$v6_s")" "$(chip "Docker" "$docker_s")" \
      "$(chip "$SEC_LABEL" "$sec_s")"
  else
    printf '  %s  %s  %s  %s  %s  %s\n' \
      "$(chip "ISA-v2" "$isa2_s")" "$(chip "ISA-v3" "$isa3_s")" \
      "$(chip "Network" "$net_s")" "$(chip "IPv6" "$v6_s")" \
      "$(chip "Docker" "$docker_s")" "$(chip "$SEC_LABEL" "$sec_s")"
  fi

  if [[ $SHOW_HASH -eq 1 ]]; then
    local hashcode
    hashcode=$(encode_hashcode)
    printf '\n'
    if [[ -n "$WEB_URL" ]]; then
      printf '  %sWeb Report%s  %s%s/#r=%s%s\n' "$MGRY" "$RST" "$CYAN" "$WEB_URL" "$hashcode" "$RST"
    else
      printf '  %sReport Code%s %s%s%s\n' "$MGRY" "$RST" "$DGRY" "$hashcode" "$RST"
    fi
  fi
}

# ── Render ────────────────────────────────────────────────────
[[ $TTY -eq 1 ]] && clear
render_dashboard
