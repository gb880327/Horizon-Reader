#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Horizon Reader 一键安装与部署脚本 (Debian / Ubuntu / altare.gg Sandbox)
#
# 可通过环境变量覆盖默认配置：
#   APP_NAME="horizon-reader"
#   PORT="3000"
#   HORIZON_SUMMARIES_DIR="/root/Horizon/data/summaries/"
#   APP_DIR="/opt/horizon-reader"       # 仅在传入 REPO_URL 且当前不在项目目录时生效
#   REPO_URL=""                         # 可选：Git 仓库地址，用于自动拉取代码
#
# 使用示例：
#   chmod +x deploy.sh
#   HORIZON_SUMMARIES_DIR=/root/Horizon/data/summaries/ PORT=3000 ./deploy.sh
# ==============================================================================

APP_NAME="${APP_NAME:-horizon-reader}"
APP_PORT="${PORT:-3000}"
HORIZON_SUMMARIES_DIR="${HORIZON_SUMMARIES_DIR:-/root/Horizon/data/summaries/}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="${APP_DIR:-$SCRIPT_DIR}"
REPO_URL="${REPO_URL:-}"
REQUIRED_NODE_MAJOR=22

# 若当前为非 root 用户且存在 sudo，则自动使用 sudo 执行系统安装命令
SUDO=""
if [ "$(id -u)" -ne 0 ]; then
  if command -v sudo >/dev/null 2>&1; then
    SUDO="sudo"
  else
    echo "错误：当前不是 root 用户，且未安装 sudo，无法安装系统依赖。" >&2
    exit 1
  fi
fi

log() {
  printf '\n\033[1;34m[Horizon 部署]\033[0m %s\n' "$1"
}

warn() {
  printf '\033[1;33m[提示]\033[0m %s\n' "$1"
}

# 1. 检查系统并安装基础依赖
if ! command -v apt-get >/dev/null 2>&1; then
  echo "错误：此脚本目前仅适用于 Debian/Ubuntu 系统（如 altare.gg Sandbox）。" >&2
  exit 1
fi

log "检查并安装基础依赖 (curl, ca-certificates, gnupg, git)..."
$SUDO apt-get update -y
$SUDO apt-get install -y curl ca-certificates gnupg git

# 2. 安装或升级 Node.js 22 LTS
install_node() {
  log "正在安装 Node.js ${REQUIRED_NODE_MAJOR} LTS..."
  $SUDO mkdir -p /etc/apt/keyrings
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key \
    | $SUDO gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_${REQUIRED_NODE_MAJOR}.x nodistro main" \
    | $SUDO tee /etc/apt/sources.list.d/nodesource.list >/dev/null
  $SUDO apt-get update -y
  $SUDO apt-get install -y nodejs
}

if command -v node >/dev/null 2>&1; then
  CURRENT_NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
  if [ "$CURRENT_NODE_MAJOR" -lt "$REQUIRED_NODE_MAJOR" ]; then
    warn "检测到当前 Node.js 版本为 v$(node -v | sed 's/^v//')，低于要求的 v${REQUIRED_NODE_MAJOR}，准备升级..."
    install_node
  else
    log "已安装兼容的 Node.js: $(node -v)"
  fi
else
  install_node
fi

# 3. 安装 PM2
if ! command -v pm2 >/dev/null 2>&1; then
  log "正在全局安装 PM2..."
  $SUDO npm install -g pm2
else
  log "已安装 PM2: v$(pm2 -v)"
fi

# 4. 可选：从 Git 仓库拉取项目代码
if [ -n "$REPO_URL" ] && [ ! -f "$APP_DIR/package.json" ]; then
  log "正在从 Git 仓库克隆项目到 ${APP_DIR}..."
  $SUDO mkdir -p "$(dirname "$APP_DIR")"
  git clone -- "$REPO_URL" "$APP_DIR"
fi

if [ ! -f "$APP_DIR/package.json" ]; then
  echo "错误：在 ${APP_DIR} 中未找到 package.json。请在项目根目录运行此脚本，或通过 REPO_URL 指定仓库地址。" >&2
  exit 1
fi

cd "$APP_DIR"

# 5. 检查摘要目录（不存在仅提示，不中断部署）
if [ ! -d "$HORIZON_SUMMARIES_DIR" ]; then
  warn "未检测到摘要目录：${HORIZON_SUMMARIES_DIR}"
  warn "服务仍会正常启动；请确认 Horizon 已生成该目录，或在启动前通过 HORIZON_SUMMARIES_DIR 指定正确路径。"
fi

# 6. 安装项目依赖并编译前端
log "正在安装项目依赖 (npm install)..."
npm install --no-audit --no-fund

log "正在编译前端资源 (npm run build)..."
npm run build

if [ ! -f "$APP_DIR/dist/index.html" ]; then
  echo "错误：编译后未找到 dist/index.html，请检查构建输出。" >&2
  exit 1
fi

# 7. 启动或平滑重载 PM2 服务
log "正在通过 PM2 启动/重载 ${APP_NAME} (端口: ${APP_PORT}, 摘要目录: ${HORIZON_SUMMARIES_DIR})..."
export APP_NAME="$APP_NAME"
export PORT="$APP_PORT"
export HORIZON_SUMMARIES_DIR="$HORIZON_SUMMARIES_DIR"

if [ -f "$APP_DIR/ecosystem.config.cjs" ]; then
  pm2 startOrReload "$APP_DIR/ecosystem.config.cjs" --update-env
else
  NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
  NODE_MINOR="$(node -p "process.versions.node.split('.')[1]")"
  NODE_ARGS=""
  if [ "$NODE_MAJOR" -eq 22 ] && [ "$NODE_MINOR" -lt 18 ]; then
    NODE_ARGS="--experimental-strip-types"
  fi
  if pm2 describe "$APP_NAME" >/dev/null 2>&1; then
    NODE_ENV=production PORT="$APP_PORT" HORIZON_SUMMARIES_DIR="$HORIZON_SUMMARIES_DIR" \
      pm2 restart "$APP_NAME" --update-env
  else
    NODE_ENV=production PORT="$APP_PORT" HORIZON_SUMMARIES_DIR="$HORIZON_SUMMARIES_DIR" \
      pm2 start "$APP_DIR/server.ts" --name "$APP_NAME" --interpreter node \
      ${NODE_ARGS:+--node-args="$NODE_ARGS"}
  fi
fi

pm2 save

# 8. 尝试配置开机自启（在无 systemd 的容器中失败也不会中断）
if command -v systemctl >/dev/null 2>&1 && [ -d /run/systemd/system ]; then
  log "正在配置 PM2 开机自启..."
  pm2 startup systemd -u "$(whoami)" --hp "$HOME" >/dev/null 2>&1 || true
fi

log "部署完成！"
cat <<EOF

  应用名称: ${APP_NAME}
  监听地址: http://0.0.0.0:${APP_PORT}
  摘要目录: ${HORIZON_SUMMARIES_DIR}

  常用运维命令:
    pm2 status                     查看运行状态
    pm2 logs ${APP_NAME}           查看实时日志
    pm2 restart ${APP_NAME}        重启服务
    pm2 stop ${APP_NAME}           停止服务

  更新配置示例:
    HORIZON_SUMMARIES_DIR=/新路径/ PORT=3000 ./deploy.sh

EOF
