#!/bin/zsh
# Axono.app 的后台脚本：启动、复用、停止查看器服务，记住最近打开的项目。
#   launch.sh start <项目文件夹>   启动（已在运行就复用），输出网址
#   launch.sh recent               最近打开的项目，一行一个，最新的在前
#   launch.sh stopall              停止 Axono.app 启动的全部服务
# 优先用全局命令 axono（pnpm add -g），没有就用 npx -y @robin_z/axono。
set -u

STATE="$HOME/Library/Application Support/Axono"
RUN="$STATE/run"
RECENT="$STATE/recent.txt"
LOGS="$HOME/Library/Logs/Axono"
mkdir -p "$RUN" "$LOGS"
touch "$RECENT"

# 应用从 Finder 启动时没有终端的环境变量：手动载入 nvm 和 pnpm 的全局命令
export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh" >/dev/null 2>&1
export PNPM_HOME="${PNPM_HOME:-$HOME/Library/pnpm}"
export PATH="$PNPM_HOME/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"

axono_cmd() {
  if command -v axono >/dev/null 2>&1; then axono "$@"; else npx -y @robin_z/axono "$@"; fi
}

# 当前 axono 构建的版本戳：dist 里最新文件的修改时间（全局命令链接到源码时，pnpm build 之后会变）
build_stamp() {
  local cli="" shim rel
  if command -v axono >/dev/null 2>&1; then
    shim=$(command -v axono)
    # pnpm 的启动脚本写的是相对路径："$basedir_abs/../global/.../dist/cli.js"
    rel=$(grep -o '/\.\./global/[^"]*dist/cli\.js' "$shim" | head -1)
    [ -n "$rel" ] && cli="${shim:h}${rel}"
    cli=${cli:A}
  fi
  if [ -z "$cli" ] || [ ! -f "$cli" ]; then print npx; return; fi
  find "${cli:h}" -type f -print0 | xargs -0 stat -f %m | sort -n | tail -1
}

key_of() { print -rn -- "$1" | shasum | cut -c1-12; }

alive() { [ -n "$1" ] && kill -0 "$1" 2>/dev/null; }

port_free() { ! nc -z 127.0.0.1 "$1" >/dev/null 2>&1; }

remember() {
  local dir="$1" tmp="$RECENT.tmp"
  { print -r -- "$dir"; grep -vxF -- "$dir" "$RECENT" | while IFS= read -r line; do [ -d "$line" ] && print -r -- "$line"; done; } | head -8 >"$tmp"
  mv "$tmp" "$RECENT"
}

start() {
  local dir="${1:A}"
  if [ ! -f "$dir/axono.yaml" ] && [ ! -f "$dir/partscope.yaml" ]; then
    print -u2 "NOT_A_PROJECT"
    return 2
  fi
  local key; key=$(key_of "$dir")
  local pidf="$RUN/$key.pid" portf="$RUN/$key.port" verf="$RUN/$key.ver"
  local stamp; stamp=$(build_stamp)
  if [ -f "$pidf" ] && alive "$(cat "$pidf")"; then
    if [ "$(cat "$verf" 2>/dev/null)" = "$stamp" ]; then
      remember "$dir"
      print "http://localhost:$(cat "$portf")/"
      return 0
    fi
    # Axono 更新过：停掉旧服务再启动新的
    stop_one "$pidf"
  fi
  local port=4173
  while ! port_free $port; do port=$((port + 1)); done
  local log="$LOGS/$key.log"
  print -r -- "== $(date) $dir" >"$log"
  axono_cmd view "$dir" --port $port --no-open >>"$log" 2>&1 &!
  local pid=$!
  print $pid >"$pidf"; print $port >"$portf"; print -r -- "$stamp" >"$verf"
  # 等服务就绪（npx 第一次要下载，最多等 60 秒）
  local i
  for i in {1..240}; do
    if curl -sf "http://127.0.0.1:$port/data/index.json" >/dev/null 2>&1; then
      remember "$dir"
      print "http://localhost:$port/"
      return 0
    fi
    alive $pid || break
    sleep 0.25
  done
  print -u2 "START_FAILED $log"
  kill $pid 2>/dev/null
  rm -f "$pidf" "$portf"
  return 1
}

stop_one() {
  local f="$1" pid
  pid=$(cat "$f")
  # axono 是 node 进程；先杀它的子进程（npx 的情况），再杀它本身
  if alive "$pid"; then
    pkill -TERM -P "$pid" 2>/dev/null
    kill -INT "$pid" 2>/dev/null
    local i
    for i in {1..20}; do alive "$pid" || break; sleep 0.1; done
  fi
  rm -f -- "$f" "${f%.pid}.port" "${f%.pid}.ver"
}

stopall() {
  local f
  for f in "$RUN"/*.pid(N); do stop_one "$f"; done
}

case "${1:-}" in
  start) start "${2:?项目文件夹}" ;;
  recent) cat "$RECENT" ;;
  stopall) stopall ;;
  *) print -u2 "usage: launch.sh start <dir> | recent | stopall"; exit 64 ;;
esac
