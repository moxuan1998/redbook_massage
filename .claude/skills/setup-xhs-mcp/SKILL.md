---
name: setup-xhs-mcp
description: |
  安装部署 xiaohongshu-mcp 服务并配置 MCP 连接，引导用户从零完成到可用的全流程。
  当用户第一次使用小红书功能、提到安装/部署/配置小红书、环境搭建、MCP 服务连接失败，或 check_login_status 等 MCP 工具不可用时使用。
---

项目仓库：https://github.com/xpzouying/xiaohongshu-mcp

`xiaohongshu-mcp` 是一个基于浏览器自动化的本地服务，默认监听 `http://localhost:18060/mcp`，通过标准 MCP（Streamable HTTP）暴露工具给 AI 客户端。

## 执行流程

### 1. 检测服务状态

检查 `xiaohongshu-mcp` 是否已在运行。注意：MCP 端点只接受 POST，GET 会返回 405，因此不能用 `curl -f` 判断是否“成功”。

```bash
curl -so /dev/null http://localhost:18060/mcp && echo "running" || echo "not running"
```

- 已运行 → 记录地址 `http://localhost:18060/mcp`，跳到步骤 3。
- 未运行 → 询问用户：服务是否部署在其他地址/端口？
  - 提供了地址 → 验证可达后跳到步骤 3。
  - 未部署 → 进入步骤 2。

### 2. 部署服务

确认操作系统（macOS / Linux / Windows）以及是否安装了 Docker。本仓库提供了 `scripts/install.sh` 与 `docker/docker-compose.yml`，可优先使用。

#### 方式一：Docker Compose（推荐）

Docker 镜像内置 Chrome 和中文字体，无需额外配置。

```bash
# 使用本仓库提供的 compose 文件
cd docker && docker compose up -d && docker compose logs -f

# 或直接拉取官方 compose 文件
wget https://raw.githubusercontent.com/xpzouying/xiaohongshu-mcp/main/docker/docker-compose.yml
docker compose up -d
```

镜像源：
- Docker Hub（默认）：`xpzouying/xiaohongshu-mcp`
- 阿里云（国内加速）：`crpi-hocnvtkomt7w9v8t.cn-beijing.personal.cr.aliyuncs.com/xpzouying/xiaohongshu-mcp`

切换方法：编辑 `docker-compose.yml`，注释默认 image 行，取消注释阿里云 image 行。

数据持久化：
- `./data` — cookies 登录状态
- `./images` — 发布图片时的本地挂载目录

#### 方式二：下载预编译二进制

从 GitHub Releases 下载对应平台的主程序和登录工具：https://github.com/xpzouying/xiaohongshu-mcp/releases/latest

```bash
# 列出最新 release 的下载链接
curl -s https://api.github.com/repos/xpzouying/xiaohongshu-mcp/releases/latest | grep browser_download_url

# Linux x64 示例
chmod +x xiaohongshu-mcp-linux-amd64
./xiaohongshu-mcp-linux-amd64            # 默认无头模式
./xiaohongshu-mcp-linux-amd64 -headless=false   # 有界面模式
```

注意：首次运行会自动下载无头浏览器（约 150MB）；也可本机自备 Chrome/Chromium。本仓库 `scripts/install.sh` 可自动识别平台并下载二进制。

#### 方式三：源码编译

仅适合 Go 开发者，参考项目仓库 README。需要设置 `GOPROXY` 国内代理。

部署完成后用 `curl` 确认服务已启动，然后进入步骤 3。

### 3. 检测 MCP 连接配置

检查当前客户端是否已配置 `xiaohongshu` MCP 连接：

- **Cursor**：项目级 `.cursor/mcp.json` 或全局 `~/.cursor/mcp.json` 中的 `mcpServers.xiaohongshu`。
- **Claude Code**：项目级 `.mcp.json` 或 `~/.claude/settings.json` 中的 `mcpServers.xiaohongshu`。
- **VSCode**：`.vscode/mcp.json` 中的 `servers.xiaohongshu`。

本仓库已内置上述配置文件，默认地址 `http://localhost:18060/mcp`。

- 已配置且地址正确 → 跳到步骤 5。
- 已配置但地址不匹配 → 修正地址。
- 未配置 → 进入步骤 4。

### 4. 配置 MCP 连接

确认连接地址（默认 `http://localhost:18060/mcp`，若步骤 1 已确认其他可达地址则用该地址）和客户端类型，写入对应配置文件：

**Cursor**（`.cursor/mcp.json`）：

```json
{
  "mcpServers": {
    "xiaohongshu": { "url": "http://localhost:18060/mcp" }
  }
}
```

**Claude Code**：

```bash
claude mcp add --transport http xiaohongshu http://localhost:18060/mcp
claude mcp list
```

或写入项目级 `.mcp.json` / 全局 `~/.claude/settings.json` 的 `mcpServers`。

**VSCode**（`.vscode/mcp.json`）：

```json
{
  "servers": {
    "xiaohongshu": { "url": "http://localhost:18060/mcp", "type": "http" }
  }
}
```

**其他 HTTP MCP 客户端**：告知用户服务地址，让其按客户端文档配置。

### 5. 验证与提示

1. **提示用户重启当前会话/客户端** —— MCP 配置变更后通常需要重启才能加载新工具。
2. 重启后调用 `check_login_status` 验证连接是否正常。
3. 验证成功 → 引导用户运行 `/xhs-login` 完成扫码登录。

## 环境变量（可选）

- `XHS_PROXY` — HTTP/HTTPS/SOCKS5 代理地址，日志中会自动隐藏认证信息。
- `ROD_BROWSER_BIN` — 自定义 Chromium 路径。

## 失败处理

| 场景 | 处理 |
|---|---|
| Docker 未安装 | 建议安装 Docker，或改用二进制方式 |
| 国内拉取镜像慢 | 切换到阿里云镜像源 |
| 端口 18060 被占用 | 检查已有进程，或更换端口（同步更新 MCP 配置地址） |
| 二进制方式缺少 Chrome | 等待自动下载无头浏览器，或安装 Chrome/改用 Docker |
| 配置写入后工具仍不可用 | 提示重启客户端会话 |
| Docker 环境内连接 localhost 失败 | 使用 `http://host.docker.internal:18060/mcp` |
| 非 Docker 环境 localhost 不通 | 使用本机 IPv4 地址访问 |
