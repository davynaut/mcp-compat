#!/usr/bin/env bash
# Noninteractive commands run in the captured PTY. Pauses only separate commands.
set -euo pipefail
out=$1
shift
screen() {
  sleep 0.25
  ffmpeg -hide_banner -loglevel error -y -f x11grab -draw_mouse 0 -video_size 1920x1080 \
    -i "$DISPLAY" -frames:v 1 -threads 1 "$out/$1.png"
}
show() {
  printf '\033[1;34m$\033[0m %s\n' "$*"
  "$@" </dev/null
}
mode() {
  printf "\033[1;34m$\033[0m stat -c '%%A  %%a  %%n' bundle/server/azmcp\n"
  stat -c '%A  %a  %n' bundle/server/azmcp
}
host=$(. /etc/os-release && printf '%s  %s' "$PRETTY_NAME" "$(uname -m)")
for version in "$@"; do
  cd "$version"
  sha256sum --check --status launcher.sha256
  test "$(stat -c %a bundle/server/azmcp)" = 644
  printf '\033[2J\033[H\033[1mAzure MCP Server  %s\033[0m    \033[90m%s    %s UTC\033[0m\n' \
    "$version" "$host" "$(date -u '+%Y-%m-%d %T')"
  rc=0
  printf '\n'
  sleep 0.5
  show mcp-compat check Azure.Mcp.Server-linux-x64.mcpb --interactive || rc=$?
  test "$rc" = 1
  sleep 3
  printf '\n'
  mode
  sleep 1
  printf '\n\033[1;34m$\033[0m ./bundle/server/azmcp server start\n'
  rc=0
  bash -c './bundle/server/azmcp server start' </dev/null || rc=$?
  test "$rc" = 126
  screen "$version-failure"
  sleep 2.5
  printf '\n'
  show chmod u+x bundle/server/azmcp
  mode
  test "$(stat -c %a bundle/server/azmcp)" = 744
  show sha256sum --check launcher.sha256
  sleep 2.5
  printf '\n'
  show mcp-compat check bundle --run --timeout 45000 --interactive
  screen "$version-retry"
  sleep 4
  cd ..
done
printf '\033[2J\033[H\033[1mAzure MCP Server  /  Linux x64\033[0m    \033[90m%s\033[0m\n\n' "$host"
printf '\033[1;34m$\033[0m python3 summary.py linux.json\n\n'
cp "$(dirname "$0")/summary.py" "$out/linux.json" .
python3 summary.py linux.json
screen azure-results
sleep 4
