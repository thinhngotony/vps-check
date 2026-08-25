#!/usr/bin/env bash
# VPS Health Check v4 — Modern 2026 Dashboard
set -eo pipefail

# ── Terminal ──────────────────────────────────────────────────
TTY=0; [[ -t 1 ]] && TTY=1

if [[ $TTY -eq 1 ]]; then
  RST=$'\033[0m'; BLD=$'\033[1m'; DIM=$'\033[2m'
  CYAN=$'\033[38;5;87m'; BLUE=$'\033[38;5;75m'
  WHT=$'\033[38;5;255m';  LGRY=$'\033[38;5;252m'
  MGRY=$'\033[38;5;246m'; DGRY=$'\033[38;5;240m'
  GRN=$'\033[38;5;82m';   YLW=$'\033[38;5;214m'; RED=$'\033[38;5;197m'
  BG_GRN=$'\033[48;5;22m'; BG_RED=$'\033[48;5;52m'; BG_YLW=$'\033[48;5;58m'
  BDR=$'\033[38;5;238m'
  CYN="$CYAN"; MAG=$'\033[38;5;177m'
else
  RST=''; BLD=''; DIM=''; CYAN=''; BLUE=''
  WHT=''; LGRY=''; MGRY=''; DGRY=''
  GRN=''; YLW=''; RED=''
  BG_GRN=''; BG_RED=''; BG_YLW=''; BDR=''; CYN=''; MAG=''
fi

# ── Unicode symbols (must use $'...' to embed bytes in variables) ──
MDOT=$'\xc2\xb7'          # ·  middle dot
EMDASH=$'\xe2\x80\x94'    # —  em dash
ELLIPSIS=$'\xe2\x80\xa6'  # …  ellipsis
DOT_F=$'\xe2\x97\x8f'     # ●  filled circle
DOT_E=$'\xe2\x97\x8b'     # ○  empty circle
CHECK=$'\xe2\x9c\x93'     # ✓  check mark
CROSS=$'\xe2\x9c\x97'     # ✗  cross mark
WARN_S=$'\xe2\x9a\xa0'    # ⚠  warning sign
HBAR=$'\xe2\x94\x80'      # ─  horizontal bar
TL=$'\xe2\x95\xad'        # ╭  top-left round
TR=$'\xe2\x95\xae'        # ╮  top-right round
BLC=$'\xe2\x95\xb0'       # ╰  bottom-left round
BRC=$'\xe2\x95\xaf'       # ╯  bottom-right round
LTEE=$'\xe2\x94\x9c'      # ├  left tee
RTEE=$'\xe2\x94\xa4'      # ┤  right tee
VBAR=$'\xe2\x94\x82'      # │  vertical bar
DIAMOND=$'\xc2\xbb'     # » right double-angle (1 col)
BAR_FULL=$'\xe2\x96\x93'  # ▓  dark block
BAR_EMPTY=$'\xe2\x96\x91' # ░  light block
RARROW=$'\xe2\x96\xb8'    # ▸  right arrow
SPINNER=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')

# ── Layout ────────────────────────────────────────────────────
COLS=${COLUMNS:-$(tput cols 2>/dev/null || echo 110)}
W=$(( COLS > 120 ? 120 : COLS )); (( W < 68 )) && W=68
CARD_W=$(( (W - 3) / 2 ))
(( CARD_W < 32 )) && CARD_W=$(( W - 2 ))
TWO_COL=0; (( W >= 88 )) && TWO_COL=1
KEY_W=12; BAR_W=20

# ── Helpers ───────────────────────────────────────────────────
repeat() {
  local s="$1" n="$2" i o=''
  for ((i=0;i<n;i++)); do o+="$s"; done
  printf '%s' "$o"
}
strip_ansi() { sed $'s/\x1b\\[[0-9;]*m//g' <<<"$1"; }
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
dot() {
  case "$1" in
    ok|pass) printf '%s%s%s' "$GRN"  "$DOT_F" "$RST" ;;
    fail)    printf '%s%s%s' "$RED"  "$DOT_F" "$RST" ;;
    warn)    printf '%s%s%s' "$YLW"  "$DOT_F" "$RST" ;;
    na)      printf '%s%s%s' "$DGRY" "$DOT_E" "$RST" ;;
  esac
}
bar() {
  local pct=$1 w=${2:-$BAR_W}
  (( pct < 0   )) && pct=0; (( pct > 100 )) && pct=100
  local filled=$(( pct * w / 100 )) col="$GRN" i
  (( pct >= 85 )) && col="$RED"; (( pct >= 65 && pct < 85 )) && col="$YLW"
  printf '%s' "$col"
  for ((i=0;i<filled;i++)); do printf '%s' "$BAR_FULL";  done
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

# ── Card primitives  (each line = exactly <width> visible chars) ──
# card_top : TL HBAR sp DIAMOND sp TITLE sp HBAR...HBAR TR  = 7+|title|+dash
# card_bot : BLC HBAR...HBAR BRC                            = 1+(w-2)+1
# card_line: VBAR inner(w-2 chars) VBAR                     = 1+inner+1
# kv       : VBAR sp KEY(KEY_W) sp VALUE(val_w) VBAR        = 4+KEY_W+val_w
card_top() {
  local title="$1" width="$2"
  local dash=$(( width - ${#title} - 7 )); (( dash < 1 )) && dash=1
  printf '%s%s%s %s%s %s%s%s%s\n' \
    "$BDR" "$TL$HBAR" "$CYAN$BLD" "$DIAMOND $title" "$RST$BDR" \
    "$(repeat "$HBAR" "$dash")$TR" "$RST"
}
card_bot() {
  printf '%s%s%s%s%s\n' "$BDR" "$BLC" "$(repeat "$HBAR" "$(($1-2))")" "$BRC" "$RST"
}
card_line() {
  local width="$1" text="$2" inner=$(( $1 - 2 ))
  printf '%s%s%s%s%s%s\n' "$BDR" "$VBAR" "$RST" \
    "$(rpad " $(trunc_vis "$text" $((inner-1)))" "$inner")" "$BDR$VBAR$RST"
}
kv() {
  local key="$1" value="$2" width="$3" inner=$(( $3 - 2 ))
  local val_w=$(( inner - KEY_W - 2 ))
  printf '%s%s%s %s %s%s%s%s\n' "$BDR" "$VBAR" "$RST" \
    "$(rpad "${MGRY}${key}${RST}" "$KEY_W")" \
    "$(rpad "$(trunc_vis "$value" "$val_w")" "$val_w")" \
    "$BDR" "$VBAR" "$RST"
}


# ── OS detection ──────────────────────────────────────────────
OSTYPE_SYS=$(uname -s)
# ── Data collection ───────────────────────────────────────────
case "$OSTYPE_SYS" in
  Linux)
    OS=$(grep PRETTY_NAME /etc/os-release 2>/dev/null | cut -d= -f2 | tr -d '"' \
      | sed -E 's/GNU\/Linux //;s/ \([^)]+\)$//' | cut -c1-40)
    CPU=$(awk -F: '/^model name/{gsub(/^[ \t]+/,"",$2); print $2; exit}' /proc/cpuinfo)
    CORES=$(nproc)
    ARCH=$(uname -m)
    VIRT=$(systemd-detect-virt 2>/dev/null || echo "unknown")
    FL=$(awk -F: '/^flags/{print $2; exit}' /proc/cpuinfo)
    MT=$(awk '/^MemTotal/{printf "%.1f",$2/1024/1024}' /proc/meminfo)
    MA=$(awk '/^MemAvailable/{printf "%.1f",$2/1024/1024}' /proc/meminfo)
    SW=$(awk '/^SwapTotal/{printf "%.1f",$2/1024/1024}' /proc/meminfo); SW="${SW:-0}"
    MPCT=$(awk '/^MemTotal/{mt=int($2/1024)} /^MemAvailable/{ma=int($2/1024)} END{printf "%d",(mt-ma)*100/mt}' /proc/meminfo)
    DEV=$(findmnt -n -o SOURCE / 2>/dev/null | head -1)
    BASE=$(echo "$DEV" | sed 's/[0-9]*$//;s/p[0-9]$//')
    ROT=$(lsblk -d -o ROTA -n "$BASE" 2>/dev/null | xargs)
    DS=$(lsblk -d -o SIZE -n "$BASE" 2>/dev/null | xargs)
    IFACE=$(ip -4 route show default 2>/dev/null | awk '{print $5;exit}' || echo "eth0")
    VLNS=$(grep -rl "Vulnerable" /sys/devices/system/cpu/vulnerabilities/ 2>/dev/null | wc -l) || true
    AA=0; [[ -f /sys/module/apparmor/parameters/enabled ]] && [[ $(cat /sys/module/apparmor/parameters/enabled) == "Y" ]] && AA=1 || { [[ -d /sys/kernel/security/apparmor ]] && AA=1; }
    ;;
  Darwin)
    OS="macOS $(sw_vers -productVersion 2>/dev/null || echo 'unknown')"
    CPU=$(sysctl -n machdep.cpu.brand_string 2>/dev/null || echo "unknown")
    CORES=$(sysctl -n hw.ncpu 2>/dev/null || echo "1")
    ARCH=$(sysctl -n hw.machine 2>/dev/null || uname -m)
    VIRT="apple"
    FL=""
    MT=$(awk "BEGIN{printf \"%.1f\",$(sysctl -n hw.memsize 2>/dev/null || echo 0)/1024/1024/1024}")
    vm_free=$(vm_stat | awk '/Pages free/{print $3}' | tr -d '.')
    page_size=$(sysctl -n hw.pagesize 2>/dev/null || echo 4096)
    vm_inactive=$(vm_stat | awk '/Pages inactive/{print $3}' | tr -d '.')
    MA=$(awk "BEGIN{printf \"%.1f\",($vm_free + $vm_inactive) * $page_size / 1024 / 1024 / 1024}")
    SW=$(sysctl -n vm.swapusage 2>/dev/null | awk '{gsub(/M/,""); print $6}' || echo "0")
    MPCT=$(awk "BEGIN{if($MT>0) printf \"%.0f\",(($MT-$MA)/$MT)*100; else print 0}")
    DEV=$(df / | awk 'NR==2{print $1}')
    BASE="$DEV"
    ROT="0"
    DS=$(df -h / | awk 'NR==2{print $2}')
    IFACE=$(route -n get default 2>/dev/null | awk '/interface:/{print $2}' || echo "en0")
    VLNS=0
    AA=0
    ;;
  FreeBSD|OpenBSD|NetBSD)
    OS="$OSTYPE_SYS $(uname -r)"
    CPU=$(sysctl -n hw.model 2>/dev/null || echo "unknown")
    CORES=$(sysctl -n hw.ncpu 2>/dev/null || echo "1")
    ARCH=$(sysctl -n hw.machine 2>/dev/null || uname -m)
    VIRT="unknown"
    FL=""
    MT=$(awk "BEGIN{printf \"%.1f\",$(sysctl -n hw.physmem 2>/dev/null || echo 0)/1024/1024/1024}")
    MA="$MT"
    SW=$(swapinfo -k 2>/dev/null | awk 'NR==2{printf "%.0f",$2/1024}' || echo "0")
    MPCT=0
    DEV=$(df / | awk 'NR==2{print $1}')
    BASE="$DEV"
    ROT="0"
    DS=$(df -h / | awk 'NR==2{print $2}')
    IFACE=$(route -n get default 2>/dev/null | awk '/interface:/{print $2}' || echo "em0")
    VLNS=0
    AA=0
    ;;
  *)
    OS="$(uname -s) $(uname -r)"
    CPU="unknown"
    CORES="1"
    ARCH=$(uname -m)
    VIRT="unknown"
    FL=""
    MT="0"
    MA="0"
    SW="0"
    MPCT=0
    DEV="unknown"
    BASE="unknown"
    ROT="0"
    DS="unknown"
    IFACE="unknown"
    VLNS=0
    AA=0
    ;;
esac

NOW=$(date -u '+%Y-%m-%d %H:%M UTC')
HOST=$(hostname -s 2>/dev/null || hostname | cut -d. -f1)
KERN=$(uname -r)

# CPU ISA detection (Linux x86_64 only)
V2=1; V3=1
if [[ "$OSTYPE_SYS" == "Linux" && -n "$FL" ]]; then
  for f in sse4_1 sse4_2 ssse3 popcnt cx16;          do printf '%s' "$FL" | grep -qw "$f" || V2=0; done
  for f in avx avx2 bmi1 bmi2 f16c fma movbe xsave; do printf '%s' "$FL" | grep -qw "$f" || V3=0; done
  printf '%s' "$FL" | grep -Eqw 'lzcnt|abm' || V3=0
else
  V2=0; V3=0
fi

[[ -z "$DS" ]] && DS=$(df -h / | awk 'NR==2{print $2}')
DFREE=$(df -h / | awk 'NR==2{print $4}')
DP=$(df / | awk 'NR==2{print $5}' | tr -d '%')
PIP=$(curl -4s --max-time 3 https://ifconfig.me 2>/dev/null || echo "N/A")
L1=$(ping -c1 -W2 1.1.1.1 2>/dev/null | awk -F/ '/^rtt|round-trip/{printf "%.0f",$5}' || echo "-")
L8=$(ping -c1 -W2 8.8.8.8 2>/dev/null | awk -F/ '/^rtt|round-trip/{printf "%.0f",$5}' || echo "-")
DV="none"; if command -v docker &>/dev/null; then DV=$(docker version --format '{{.Server.Version}}' 2>/dev/null) || DV=$(docker --version 2>/dev/null | awk '{print $3}' | tr -d ','); fi
V6=0; V6H=0
ip -6 addr show scope global 2>/dev/null | grep -q inet6 && V6H=1
[[ $V6H -eq 1 ]] && curl -6s --max-time 3 -o /dev/null http://[2606:4700:4700::1111] &>/dev/null && V6=1
MISSING=""
if [[ -n "$FL" ]]; then
  for f in sse4_1 sse4_2 ssse3 popcnt cx16 avx avx2 bmi1 bmi2 fma f16c movbe xsave; do
    printf '%s' "$FL" | grep -qw "$f" || MISSING="${MISSING} ${f}"
  done
  printf '%s' "$FL" | grep -Eqw 'lzcnt|abm' || MISSING="${MISSING} lzcnt"
fi
MISSING="${MISSING# }"
DT="SSD"; [[ "$ROT" == "1" ]] && DT="HDD"
if [[ $V2 -eq 1 ]]; then VERDICT=ok;   VERDICT_MSG="CPU supports modern toolchains (Bun, Redis 7+, MongoDB 5+)"
else                      VERDICT=fail; VERDICT_MSG="CPU too old — Bun, Redis 7+, MongoDB 5+ will not work"; fi

# ── Disk benchmark ────────────────────────────────────────────
TMPF=$(mktemp /tmp/vpscheck_XXXXXX); trap 'rm -f "$TMPF"' EXIT
spin() {
  local pid=$1 msg=$2
  if [[ $TTY -eq 0 ]]; then wait "$pid" 2>/dev/null || true; return; fi
  local i=0
  tput civis 2>/dev/null || true
  while kill -0 "$pid" 2>/dev/null; do
    printf '\r  %s%s%s  %s' "$CYAN" "${SPINNER[$((i%10))]}" "$RST" "$msg"
    i=$(( i+1 )); sleep 0.08
  done
  wait "$pid" 2>/dev/null || true; printf '\r\033[K'; tput cnorm 2>/dev/null || true
}
if [[ "$OSTYPE_SYS" == "Linux" ]]; then
  [[ $TTY -eq 1 ]] && printf '\n  %s%s Disk benchmark %s 512 MB write/read + 4K IOPS%s\n' "$DGRY" "$RARROW" "$EMDASH" "$RST"
  (LC_ALL=C dd if=/dev/zero of="$TMPF" bs=1M count=512 conv=fdatasync 2>&1 | tail -1 > /tmp/.vps_w) &
  spin $! "Writing 512 MB ..."
  WR=$(cat /tmp/.vps_w 2>/dev/null); rm -f /tmp/.vps_w
  WS=$(echo "$WR" | awk '{v=$(NF-1); u=$NF; gsub(/[()]/,"",u); printf "%s %s",v,u}')
  sync
  if [[ $EUID -eq 0 ]]; then
    echo 3 > /proc/sys/vm/drop_caches 2>/dev/null || true
    CACHED=""
  else
    CACHED=" ${DGRY}(may be cached)${RST}"
  fi
  (LC_ALL=C dd if="$TMPF" of=/dev/null bs=1M count=512 2>&1 | tail -1 > /tmp/.vps_r) &
  spin $! "Reading 512 MB ..."
  RR=$(cat /tmp/.vps_r 2>/dev/null); rm -f /tmp/.vps_r
  RS=$(echo "$RR" | awk '{v=$(NF-1); u=$NF; gsub(/[()]/,"",u); printf "%s %s",v,u}')
  (LC_ALL=C dd if="$TMPF" of=/dev/null bs=4k count=10000 iflag=direct 2>/tmp/.vps_io || true) &
  spin $! "4K random IOPS ..."
  IOR=$(cat /tmp/.vps_io 2>/dev/null); rm -f /tmp/.vps_io
  IOT=$(echo "$IOR" | grep "copied," | sed -n 's/.*copied, \([0-9.]*\) s,.*/\1/p')
  IOPS="N/A"; [[ -n "$IOT" && "$IOT" != "0" ]] && IOPS=$(awk "BEGIN{printf \"%.0f\",10000/$IOT}")
else
  WS="(not available)"
  RS="(not available)"
  IOPS="(not available)"
fi

# ── Card renderers ────────────────────────────────────────────
render_card_system() {
  card_top "SYSTEM" "$CARD_W"
  kv "Host"   "${BLD}${WHT}${HOST}${RST}"                                       "$CARD_W"
  kv "OS"     "${LGRY}${OS}${RST}"                                              "$CARD_W"
  kv "CPU"    "${LGRY}$(echo "$CPU" | cut -c1-$((CARD_W-KEY_W-5)))${RST}"       "$CARD_W"
  kv "Cores"  "${WHT}${CORES}${RST} ${DGRY}x${RST} ${MGRY}${ARCH}${RST}"       "$CARD_W"
  kv "Virt"   "${MGRY}${VIRT}${RST}"                                            "$CARD_W"
  kv "Kernel" "${DGRY}$(echo "$KERN" | cut -c1-$((CARD_W-KEY_W-5)))${RST}"      "$CARD_W"
  card_bot "$CARD_W"
}
render_card_cpu() {
  local isa2_s isa3_s
  [[ $V2 -eq 1 ]] && isa2_s=ok || isa2_s=fail
  [[ $V3 -eq 1 ]] && isa3_s=ok || isa3_s=fail
  card_top "CPU / ISA" "$CARD_W"
  kv "ISA v2"  "$(badge "$isa2_s")" "$CARD_W"
  kv "ISA v3"  "$(badge "$isa3_s")" "$CARD_W"
if [[ $V3 -eq 1 && -z "$MISSING" ]]; then
  card_line "$CARD_W" "${GRN}${CHECK}${RST} ${LGRY}All required ISA flags present${RST}"
elif [[ -n "$MISSING" ]]; then
  kv "Missing" "${YLW}${MISSING}${RST}" "$CARD_W"
fi
  card_bot "$CARD_W"
}
render_card_memory() {
  local bw=$(( CARD_W - KEY_W - 9 )); (( bw < 5 )) && bw=5
  card_top "MEMORY" "$CARD_W"
  kv "Total"     "${WHT}${MT} GB${RST}"                "$CARD_W"
  kv "Usage"     "$(bar "$MPCT" "$bw")"                "$CARD_W"
  kv "Available" "${GRN}${MA} GB${RST}"                "$CARD_W"
  if [[ "$SW" != "0" && "$SW" != "0.0" ]]; then
    kv "Swap" "${LGRY}${SW} GB${RST}"                  "$CARD_W"
  else
    kv "Swap" "${DGRY}${EMDASH}${RST}"                 "$CARD_W"
  fi
  card_bot "$CARD_W"
}
render_card_network() {
  local v4 v6
  v4="$(dot ok) ${WHT}${PIP}${RST}"
  if   [[ $V6  -eq 1 ]]; then v6="$(dot ok)   ${LGRY}working${RST}"
  elif [[ $V6H -eq 1 ]]; then v6="$(dot warn)  ${YLW}assigned, no egress${RST}"
  else                        v6="$(dot na)   ${DGRY}not available${RST}"; fi
  card_top "NETWORK" "$CARD_W"
  kv "Interface" "${MGRY}${IFACE}${RST}"                                             "$CARD_W"
  kv "IPv4"      "$v4"                                                                "$CARD_W"
  kv "IPv6"      "$v6"                                                                "$CARD_W"
  kv "Latency"   "${DGRY}CF${RST} ${WHT}${L1}ms${RST}  ${DGRY}${MDOT}${RST}  ${DGRY}Google${RST} ${WHT}${L8}ms${RST}" "$CARD_W"
  card_bot "$CARD_W"
}
render_card_storage() {
  local bw=$(( CARD_W - KEY_W - 9 )); (( bw < 5 )) && bw=5
  card_top "STORAGE" "$CARD_W"
  kv "Device" "${WHT}${DS}${RST}  ${DGRY}${DT}${RST}"      "$CARD_W"
  kv "Usage"  "$(bar "$DP" "$bw")"                           "$CARD_W"
  kv "Free"   "${GRN}${DFREE}${RST}"                         "$CARD_W"
  card_bot "$CARD_W"
}
render_card_benchmark() {
  card_top "DISK BENCHMARK" "$CARD_W"
  kv "Write"   "${WHT}${WS}${RST}"    "$CARD_W"
  kv "Read"    "${WHT}${RS}${RST}${CACHED}"    "$CARD_W"
  kv "4K IOPS" "${WHT}${IOPS}${RST}"  "$CARD_W"
  card_bot "$CARD_W"
}
render_card_runtime() {
  card_top "RUNTIME" "$CARD_W"
  if [[ "$DV" != "none" ]]; then
    kv "Docker" "${GRN}${DV}${RST}" "$CARD_W"
  else
    kv "Docker" "${DGRY}not installed${RST}" "$CARD_W"
  fi
  card_bot "$CARD_W"
}
render_card_security() {
  local aa_line vc
  [[ $VLNS -eq 0 ]] && vc="$GRN" || vc="$YLW"
  if [[ $AA -eq 1 ]]; then aa_line="$(dot ok)  ${GRN}AppArmor enabled${RST}"
  else                      aa_line="$(dot warn)  ${YLW}AppArmor off / unavailable${RST}"; fi
  card_top "SECURITY" "$CARD_W"
  kv "CPU vulns" "${vc}${VLNS}${RST} ${DGRY}reported${RST}" "$CARD_W"
  card_line "$CARD_W" "$aa_line"
  card_bot "$CARD_W"
}

# ── Banner ────────────────────────────────────────────────────
render_banner() {
  local inner=$(( W - 2 ))
  # Title line
  local title="VPS HEALTH CHECK"
  local dash=$(( W - ${#title} - 7 )); (( dash < 1 )) && dash=1
  printf '%s%s%s %s%s %s%s%s%s%s\n' \
    "$BDR" "$TL$HBAR" \
    "$CYAN$BLD" "$DIAMOND $title" "$RST$BDR" \
    "$(repeat "$HBAR" "$dash")" "$TR" "" "" "$RST"
  # Info + right-aligned timestamp
  local lc="${BLD}${WHT}${HOST}${RST}  ${BDR}${MDOT}${RST}  ${LGRY}${OS}${RST}  ${BDR}${MDOT}${RST}  ${LGRY}${VIRT}${RST}  ${BDR}${MDOT}${RST}  ${MGRY}${CORES} cores${RST}"
  local rc="${DGRY}${NOW}${RST}"
  local ll; ll=$(vislen "$lc"); local rl; rl=$(vislen "$rc")
  local gap=$(( inner - ll - rl - 2 )); (( gap < 1 )) && gap=1
  printf '%s%s%s %s%*s%s %s%s%s\n' \
    "$BDR" "$VBAR" "$RST" "$lc" "$gap" "" "$rc" "$BDR$VBAR" "" "$RST"
  # Divider
  printf '%s%s%s%s%s\n' "$BDR" "$LTEE" "$(repeat "$HBAR" "$inner")" "$RTEE" "$RST"
  # Status line
  local bvis sc
  case "$VERDICT" in
    ok)   bvis="${BG_GRN}${BLD}${GRN}  OK  ${RST}"; sc="$GRN" ;;
    fail) bvis="${BG_RED}${BLD}${RED} FAIL ${RST}"; sc="$RED"  ;;
    *)    bvis="${BG_YLW}${BLD}${YLW} WARN ${RST}"; sc="$YLW"  ;;
  esac
  local sline="${bvis}  ${sc}${VERDICT_MSG}${RST}"
  printf '%s%s%s%s%s%s\n' "$BDR" "$VBAR" "$RST" \
    "$(rpad " $(trunc_vis "$sline" $((inner-1)))" "$inner")" "$BDR$VBAR" "$RST"
  # Bottom
  printf '%s%s%s%s%s\n' "$BDR" "$BLC" "$(repeat "$HBAR" "$inner")" "$BRC" "$RST"
}

# ── Footer summary ────────────────────────────────────────────
render_footer() {
  local sep="  ${BDR}${MDOT}${RST}  "
  local isa2_s isa3_s net_s v6_s docker_s aa_s
  [[ $V2 -eq 1 ]]       && isa2_s=ok   || isa2_s=fail
  [[ $V3 -eq 1 ]]       && isa3_s=ok   || isa3_s=fail
  [[ "$PIP" != "N/A" ]] && net_s=ok    || net_s=fail
  [[ $V6 -eq 1 ]]       && v6_s=ok     || { [[ $V6H -eq 1 ]] && v6_s=warn || v6_s=na; }
  [[ "$DV" != "none" ]] && docker_s=ok || docker_s=na
  [[ $AA -eq 1 ]]        && aa_s=ok    || aa_s=warn
  local row
  row="$(chip "ISA-v2" "$isa2_s")${sep}$(chip "ISA-v3" "$isa3_s")${sep}$(chip "Network" "$net_s")${sep}$(chip "IPv6" "$v6_s")${sep}$(chip "Docker" "$docker_s")${sep}$(chip "AppArmor" "$aa_s")"
  printf '%s%s%s\n' "$BDR" "$(repeat "$HBAR" "$W")" "$RST"
  printf '  %s\n' "$row"
  printf '%s%s%s\n' "$BDR" "$(repeat "$HBAR" "$W")" "$RST"
}

# ── Two-column layout ─────────────────────────────────────────
join_cards() {
  local left_fn=$1 right_fn=$2 lf rf
  lf=$(mktemp /tmp/vpscard_l.XXXXXX); rf=$(mktemp /tmp/vpscard_r.XXXXXX)
  "$left_fn" > "$lf"
  [[ -n "$right_fn" ]] && "$right_fn" > "$rf" || : > "$rf"
  local left_lines right_lines i ll rl lc rc max
  mapfile -t left_lines  < "$lf"; mapfile -t right_lines < "$rf"
  lc=${#left_lines[@]}; rc=${#right_lines[@]}
  max=$lc; (( rc > max )) && max=$rc
  for ((i=0;i<max;i++)); do
    ll=${left_lines[$i]:-}; rl=${right_lines[$i]:-}
    if   [[ -n "$ll" && -n "$rl" ]]; then printf '%s  %s\n' "$(rpad "$ll" "$CARD_W")" "$rl"
    elif [[ -n "$ll" ]];              then printf '%s\n' "$ll"
    elif [[ -n "$rl" ]];              then printf '%*s  %s\n' "$CARD_W" '' "$rl"; fi
  done
  rm -f "$lf" "$rf"
}

# ── Render ────────────────────────────────────────────────────
[[ $TTY -eq 1 ]] && clear
printf '\n'
render_banner
printf '\n'
if [[ $TWO_COL -eq 1 ]]; then
  join_cards render_card_system  render_card_memory;    printf '\n'
  join_cards render_card_cpu     render_card_network;   printf '\n'
  join_cards render_card_storage render_card_benchmark; printf '\n'
  join_cards render_card_runtime render_card_security
else
  render_card_system;    printf '\n'; render_card_cpu;       printf '\n'
  render_card_memory;    printf '\n'; render_card_network;   printf '\n'
  render_card_storage;   printf '\n'; render_card_benchmark; printf '\n'
  render_card_runtime;   printf '\n'; render_card_security
fi
printf '\n'
render_footer
printf '\n'
