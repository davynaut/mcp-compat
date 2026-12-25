#!/usr/bin/env bash
# Record the actual commands, with pauses to read the results.
set -euo pipefail
out=$1
shift
script_dir=$(dirname "$0")
host=$(. /etc/os-release && printf '%s  /  %s' "$PRETTY_NAME" "$(uname -m)")
version_cli=$(mcp-compat --version)
reset=$'\033[0m'
blue=$'\033[1;34m'
white=$'\033[1m'
dim=$'\033[90m'
green=$'\033[1;32m'
red=$'\033[1;31m'
rule=$(printf '─%.0s' {1..110})
screen() {
  sleep 0.3
  ffmpeg -hide_banner -loglevel error -nostdin -y -f x11grab -draw_mouse 0 -video_size 1920x1080 \
    -i "$DISPLAY" -frames:v 1 -threads 1 "$out/$1.png"
}
header() {
  printf '\033[2J\033[H\033[?25l'
  printf '%s[✓] MCP COMPAT%s   %s%-65s%s%27s\n' "$blue" "$reset" "$white" "$1" "$reset" "$2"
  printf '\033[38;5;239m%s%s\n\n' "$rule" "$reset"
}
prompt() {
  printf '%s$%s ' "$blue" "$reset"
  local cmd="$1"
  for ((i=0; i<${#cmd}; i+=2)); do
    printf '%s' "${cmd:i:2}"
    sleep 0.025
  done
  printf '\n'
}
run() {
  prompt "$*"
  "$@" </dev/null
}
mode() {
  prompt "stat -c '%A  %a  %n' bundle/server/azmcp"
  stat -c '%A  %a  %n' bundle/server/azmcp
}

for version in "$@"; do
  cd "$version"
  sha256sum --check --status launcher.sha256
  test "$(stat -c %a bundle/server/azmcp)" = 644
  header "Azure MCP Server  $version " "$host"
  printf '%s01   Before repair%s\n\n' "$white" "$reset"
  printf '%sFresh extraction of Azure.Mcp.Server-linux-x64.mcpb%s\n\n' "$dim" "$reset"
  mode
  sleep 0.6
  printf '\n'
  prompt './bundle/server/azmcp server start'
  rc=0
  printf '%s' "$red"
  bash -c './bundle/server/azmcp server start' </dev/null || rc=$?
  printf '%s' "$reset"
  test "$rc" = 126
  sleep 0.6
  printf '\n%sThe owner can read and write this launcher, but cannot execute it.%s\n' "$dim" "$reset"
  printf '\n\033[38;5;239m%s%s\n\n' "$rule" "$reset"
  printf '%sNext   %sRestore owner execute permission, then test a real Azure tool.\n\n' "$blue" "$reset"
  printf '%s       Tool      %sget_azure_bestpractices\n' "$dim" "$reset"
  printf '%s       Request   %sGeneral Azure SDK coding guidance\n' "$dim" "$reset"
  printf '%s       Expect    %sThe response contains "prefer managed identity".\n' "$dim" "$reset"
  screen "$version-before"
  sleep 3.7
  header "Azure MCP  $version   /   $version_cli" "$host"
  printf '%s02   Repair the launcher and verify a tool response%s\n\n' "$white" "$reset"
  run mcp-compat check bundle --fix --run --tool-tests azure.tests.json --timeout 45000
  test "$(stat -c %a bundle/server/azmcp)" = 744
  sleep 1
  printf '\n'
  mode
  printf '\n'
  run sha256sum --check launcher.sha256
  printf '\n%sVerified%s   The launcher is executable. Its contents are unchanged.\n' "$green" "$reset"
  screen "$version-after"
  sleep 4
  cd ..
done

header "Azure MCP   /   Verification results" "$version_cli"
python3 "$script_dir/demo_results.py" "$out/verified.json"
screen azure-results
sleep 5
