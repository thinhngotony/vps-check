#!/usr/bin/env bash
# VPS Health Check v5: Compact Dashboard
set -eo pipefail

# ── Terminal ──────────────────────────────────────────────────
TTY=0; [[ -t 1 ]] && TTY=1

if [[ $TTY -eq 1 ]]; then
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

# ── Unicode symbols (must use $'...' to embed bytes in variables) ──
ELLIPSIS=$'\xe2\x80\xa6'  # …  ellipsis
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
TTEE=$'\xe2\x94\xac'      # ┬  top tee
XTEE=$'\xe2\x94\xbc'      # ┼  crossing
BTEE=$'\xe2\x94\xb4'      # ┴  bottom tee
VBAR=$'\xe2\x94\x82'      # │  vertical bar
DIAMOND=$'\xc2\xbb'       # »  right double-angle
BAR_FULL=$'\xe2\x96\x93'  # ▓  dark block
BAR_EMPTY=$'\xe2\x96\x91' # ░  light block
RARROW=$'\xe2\x96\xb8'    # ▸  right arrow
SPINNER=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')

# ── Layout ────────────────────────────────────────────────────
COLS=${COLUMNS:-$(tput cols 2>/dev/null || echo 110)}
W=$(( COLS > 120 ? 120 : COLS )); (( W < 68 )) && W=68
LEFT_W=$(( (W - 3) / 2 ))
RIGHT_W=$(( W - 3 - LEFT_W ))
BAR_W=$(( W >= 100 ? 14 : 8 ))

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
bar() {
  local pct=$1 w=${2:-$BAR_W}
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
    SW=$(sysctl -n vm.swapusage 2>/dev/null | awk '{gsub(/M/,"",$6); printf "%.1f",$6/1024}' || echo "0")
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
    SW=$(swapinfo -k 2>/dev/null | awk 'NR==2{printf "%.1f",$2/1024/1024}' || echo "0")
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
else                      VERDICT=fail; VERDICT_MSG="CPU too old: Bun, Redis 7+, MongoDB 5+ will not work"; fi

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
CACHE_DROPPED=0
if [[ "$OSTYPE_SYS" == "Linux" ]]; then
  [[ $TTY -eq 1 ]] && printf '\n  %s%s Disk benchmark - 512 MB write/read + 4K IOPS%s\n' "$DGRY" "$RARROW" "$RST"
  (LC_ALL=C dd if=/dev/zero of="$TMPF" bs=1M count=512 conv=fdatasync 2>&1 | tail -1 > /tmp/.vps_w) &
  spin $! "Writing 512 MB ..."
  WR=$(cat /tmp/.vps_w 2>/dev/null); rm -f /tmp/.vps_w
  WS=$(echo "$WR" | awk '{v=$(NF-1); u=$NF; gsub(/[()]/,"",u); printf "%s %s",v,u}')
  sync
  if [[ $EUID -eq 0 ]] && printf '3\n' 2>/dev/null > /proc/sys/vm/drop_caches; then
    CACHE_DROPPED=1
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

# ── Compact dashboard ─────────────────────────────────────────
render_dashboard() {
  local isa2_s isa3_s net_s v6_s docker_s aa_s verdict_col vuln_col
  local flags_line v6_line docker_line aa_line swap_line cache_note memory_summary google_label verdict_message

  [[ $V2 -eq 1 ]]       && isa2_s=ok   || isa2_s=fail
  [[ $V3 -eq 1 ]]       && isa3_s=ok   || isa3_s=fail
  [[ "$PIP" != "N/A" ]] && net_s=ok    || net_s=fail
  [[ $V6 -eq 1 ]]       && v6_s=ok     || { [[ $V6H -eq 1 ]] && v6_s=warn || v6_s=na; }
  [[ "$DV" != "none" ]] && docker_s=ok || docker_s=na
  [[ $AA -eq 1 ]]       && aa_s=ok     || aa_s=warn

  case "$VERDICT" in
    ok)   verdict_col="$GRN" ;;
    fail) verdict_col="$RED" ;;
    *)    verdict_col="$YLW" ;;
  esac
  if [[ $V3 -eq 1 && -z "$MISSING" ]]; then
    flags_line="${GRN}${CHECK}${RST} ${LGRY}All required ISA flags present${RST}"
  elif [[ -n "$MISSING" ]]; then
    flags_line="${YLW}Missing${RST} ${MISSING}"
  else
    flags_line="${DGRY}ISA flags unavailable${RST}"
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
  if [[ $AA -eq 1 ]]; then aa_line="${GRN}${CHECK}${RST} enabled"
  else aa_line="${YLW}${WARN_S}${RST} off"; fi
  [[ $VLNS -eq 0 ]] && vuln_col="$GRN" || vuln_col="$YLW"
  if [[ "$SW" != "0" && "$SW" != "0.0" ]]; then swap_line="${LGRY}${SW} GB${RST}"
  else swap_line="${DGRY}-${RST}"; fi
  if [[ "$OSTYPE_SYS" == "Linux" ]]; then
    [[ $CACHE_DROPPED -eq 1 ]] && cache_note="cache dropped" || cache_note="may be cached"
  else
    cache_note="not benchmarked"
  fi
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

  frame_top "VPS HEALTH CHECK"
  frame_spread "${BLD}${WHT}${HOST}${RST}  ${LGRY}${OS}${RST}  ${MGRY}${VIRT}${RST}  ${MGRY}${CORES} cores${RST}" "${DGRY}${NOW}${RST}"
  frame_line "$(badge "$VERDICT")  ${verdict_col}${verdict_message}${RST}"

  split_heading "SYSTEM" "MEMORY" "$TTEE"
  split_line "${MGRY}CPU${RST}  ${LGRY}${CPU}${RST}" "$memory_summary"
  split_line "${MGRY}Arch${RST} ${WHT}${ARCH}${RST}  ${MGRY}Cores${RST} ${WHT}${CORES}${RST}  ${MGRY}Virt${RST} ${LGRY}${VIRT}${RST}" \
    "${MGRY}Used${RST}  $(bar "$MPCT")"
  split_line "${MGRY}Kernel${RST}  ${DGRY}${KERN}${RST}" "${MGRY}Swap${RST}  $swap_line"

  split_heading "CPU / ISA" "NETWORK"
  split_line "$(chip "ISA-v2" "$isa2_s")  $(chip "ISA-v3" "$isa3_s")" \
    "${MGRY}${IFACE}${RST}  ${MGRY}IPv4${RST} ${WHT}${PIP}${RST}"
  split_line "$flags_line" \
    "${MGRY}IPv6${RST} $v6_line  ${MGRY}CF${RST} ${WHT}${L1}ms${RST}  ${MGRY}${google_label}${RST} ${WHT}${L8}ms${RST}"

  split_heading "STORAGE" "DISK BENCHMARK"
  split_line "${WHT}${DS}${RST} ${DGRY}${DT}${RST}  ${MGRY}Free${RST} ${GRN}${DFREE}${RST}" \
    "${MGRY}Write${RST} ${WHT}${WS}${RST}  ${MGRY}Read${RST} ${WHT}${RS}${RST}"
  split_line "${MGRY}Used${RST}  $(bar "$DP")" \
    "${MGRY}4K IOPS${RST} ${WHT}${IOPS}${RST}  ${DGRY}${cache_note}${RST}"

  split_heading "RUNTIME" "SECURITY"
  split_line "${MGRY}Docker${RST} $docker_line" \
    "${MGRY}CPU vulns${RST} ${vuln_col}${VLNS}${RST}  ${MGRY}AppArmor${RST} $aa_line"
  frame_bottom

  printf '  %s  %s  %s  %s  %s  %s\n' \
    "$(chip "ISA-v2" "$isa2_s")" "$(chip "ISA-v3" "$isa3_s")" \
    "$(chip "Network" "$net_s")" "$(chip "IPv6" "$v6_s")" \
    "$(chip "Docker" "$docker_s")" "$(chip "AppArmor" "$aa_s")"
}

# ── Render ────────────────────────────────────────────────────
[[ $TTY -eq 1 ]] && clear
render_dashboard
