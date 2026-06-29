#!/usr/bin/env bash
#
# install.sh — 部署并启动 xiaohongshu-mcp 服务。
#
# 用法:
#   ./scripts/install.sh                # 自动选择方式（有 docker 用 docker，否则下载二进制）
#   ./scripts/install.sh docker         # 使用 Docker Compose 启动
#   ./scripts/install.sh binary         # 下载预编译二进制并启动
#   ./scripts/install.sh status         # 检查服务是否在运行
#
# 服务默认监听 http://localhost:18060/mcp
# 项目仓库: https://github.com/xpzouying/xiaohongshu-mcp

set -euo pipefail

REPO="xpzouying/xiaohongshu-mcp"
MCP_URL="http://localhost:18060/mcp"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BIN_DIR="${ROOT_DIR}/bin"

log()  { printf '\033[0;36m[xhs-mcp]\033[0m %s\n' "$*"; }
warn() { printf '\033[0;33m[xhs-mcp]\033[0m %s\n' "$*" >&2; }
err()  { printf '\033[0;31m[xhs-mcp]\033[0m %s\n' "$*" >&2; }

is_running() {
  # MCP 端点只接受 POST，GET 返回 405 也代表服务存活
  curl -so /dev/null --max-time 5 "${MCP_URL}" 2>/dev/null
}

cmd_status() {
  if is_running; then
    log "服务正在运行: ${MCP_URL}"
    return 0
  fi
  warn "服务未运行（${MCP_URL} 无法连接）"
  return 1
}

detect_platform() {
  local os arch
  os="$(uname -s | tr '[:upper:]' '[:lower:]')"
  arch="$(uname -m)"
  case "${os}" in
    linux)  os="linux" ;;
    darwin) os="darwin" ;;
    *) err "暂不支持的系统: ${os}（请使用 docker 方式或手动下载）"; exit 1 ;;
  esac
  case "${arch}" in
    x86_64|amd64) arch="amd64" ;;
    arm64|aarch64) arch="arm64" ;;
    *) err "暂不支持的架构: ${arch}"; exit 1 ;;
  esac
  echo "${os}-${arch}"
}

install_docker() {
  if ! command -v docker >/dev/null 2>&1; then
    err "未检测到 docker，请先安装 Docker，或改用: ./scripts/install.sh binary"
    exit 1
  fi
  log "使用 Docker Compose 启动服务..."
  ( cd "${ROOT_DIR}/docker" && docker compose up -d )
  log "已启动。查看日志: cd docker && docker compose logs -f"
}

install_binary() {
  local platform asset url
  platform="$(detect_platform)"
  asset="xiaohongshu-mcp-${platform}"
  [ "${platform%-*}" = "darwin" ] || [ "${platform%-*}" = "linux" ] || true

  log "查询最新 release 中的 ${asset} ..."
  url="$(curl -s "https://api.github.com/repos/${REPO}/releases/latest" \
        | grep -o "https://[^\"]*${asset}[^\"]*" | head -n1 || true)"
  if [ -z "${url}" ]; then
    err "未能在最新 release 中找到 ${asset}。"
    err "请手动到 https://github.com/${REPO}/releases/latest 下载。"
    exit 1
  fi

  mkdir -p "${BIN_DIR}"
  log "下载 ${url}"
  curl -fL "${url}" -o "${BIN_DIR}/${asset}"
  chmod +x "${BIN_DIR}/${asset}"

  log "首次运行会自动下载无头浏览器（约 150MB），请保持网络畅通。"
  log "前台启动服务（Ctrl-C 退出；如需后台运行请自行 nohup/systemd 管理）:"
  log "  ${BIN_DIR}/${asset}"
  exec "${BIN_DIR}/${asset}"
}

main() {
  local mode="${1:-auto}"
  case "${mode}" in
    status) cmd_status ;;
    docker) install_docker ;;
    binary) install_binary ;;
    auto)
      if is_running; then
        log "服务已在运行: ${MCP_URL}，无需重复部署。"
        exit 0
      fi
      if command -v docker >/dev/null 2>&1; then
        install_docker
      else
        warn "未检测到 docker，回退到二进制方式。"
        install_binary
      fi
      ;;
    *) err "未知参数: ${mode}（可用: docker | binary | status）"; exit 1 ;;
  esac

  if [ "${mode}" != "binary" ] && [ "${mode}" != "status" ]; then
    log "等待服务就绪..."
    for _ in $(seq 1 20); do
      if is_running; then
        log "服务就绪: ${MCP_URL}"
        log "下一步: 在 AI 客户端中重启会话，调用 check_login_status，然后用 /xhs-login 扫码登录。"
        exit 0
      fi
      sleep 1
    done
    warn "等待超时，请用 './scripts/install.sh status' 或查看容器日志排查。"
  fi
}

main "$@"
