# redbook_massage

小红书（RED / XHS）自动化工作区：内置 **MCP 服务配置** 与一套 **Agent Skills**，让支持 MCP 的 AI 客户端（Cursor / Claude Code / VSCode 等）可以直接登录、发布、搜索、浏览、互动、查看主页和做内容策划。

底层能力由开源项目 [xpzouying/xiaohongshu-mcp](https://github.com/xpzouying/xiaohongshu-mcp) 提供（基于浏览器自动化，默认监听 `http://localhost:18060/mcp`）。本仓库负责把 **MCP 连接配置** 和 **技能（Skills）** 一次性装好。

## 目录结构

```
.
├── .cursor/mcp.json                 # Cursor 的 MCP 连接配置
├── .mcp.json                        # Claude Code 的 MCP 连接配置
├── .vscode/mcp.json                 # VSCode 的 MCP 连接配置
├── .claude/skills/                  # Agent Skills（Cursor 与 Claude Code 均自动发现）
│   ├── xiaohongshu/                 # 总入口：前置检查 + 意图路由
│   ├── setup-xhs-mcp/               # 安装部署 MCP 服务
│   ├── xhs-login/                   # 扫码登录 / 切换账号
│   ├── post-to-xhs/                 # 发布图文 / 视频笔记
│   ├── xhs-search/                  # 搜索笔记
│   ├── xhs-explore/                 # 浏览推荐流 / 笔记详情
│   ├── xhs-interact/                # 点赞 / 收藏 / 评论 / 回复
│   ├── xhs-profile/                 # 查看用户主页
│   └── xhs-content-plan/            # 内容策划与竞品分析
├── docker/docker-compose.yml        # 一键启动 xiaohongshu-mcp 服务
└── scripts/install.sh               # 部署脚本（docker / 二进制）
```

## 快速开始

### 1. 启动 MCP 服务

需要先在本机跑起来 `xiaohongshu-mcp` 服务。任选其一：

```bash
# 方式一：脚本自动部署（有 Docker 用 Docker，否则下载二进制）
./scripts/install.sh

# 方式二：直接用 Docker Compose
cd docker && docker compose up -d && docker compose logs -f

# 检查服务状态
./scripts/install.sh status
```

服务就绪后可访问 `http://localhost:18060/mcp`。

> Docker 镜像内置 Chrome 和中文字体，无需额外配置；国内拉取缓慢可在 `docker/docker-compose.yml` 中切换到阿里云镜像源。

### 2. 让客户端连接 MCP

本仓库已内置各客户端配置（默认地址 `http://localhost:18060/mcp`）：

- **Cursor** → `.cursor/mcp.json`
- **Claude Code** → `.mcp.json`（或 `claude mcp add --transport http xiaohongshu http://localhost:18060/mcp`）
- **VSCode** → `.vscode/mcp.json`

修改配置后 **重启客户端会话** 才能加载 MCP 工具。

### 3. 登录并使用

Skills 已放在 `.claude/skills/`，Cursor 与 Claude Code 都会自动发现。打开本仓库后即可用自然语言或斜杠命令触发：

```
/setup-xhs-mcp     # 首次：检测/部署服务、写入连接配置
/xhs-login         # 扫码登录小红书
/xhs-search 美食探店
/xhs-explore       # 刷推荐、看详情和评论
/post-to-xhs       # 发布图文 / 视频笔记
/xhs-interact      # 点赞 / 收藏 / 评论
/xhs-profile       # 查看某个博主主页
/xhs-content-plan  # 选题 / 竞品 / 爆款分析
```

也可以直接说人话，例如「帮我搜一下小红书上关于露营的爆款笔记」「把这三张图发到小红书，标题叫……」，总入口 skill 会自动路由到对应能力。

## MCP 工具一览

| MCP 工具 | 类型 | 说明 |
|---|---|---|
| `check_login_status` | 只读 | 检查登录状态 |
| `get_login_qrcode` | 只读 | 获取登录二维码 |
| `delete_cookies` | 危险 | 删除 cookies 重置登录 |
| `publish_content` | 危险 | 发布图文笔记 |
| `publish_with_video` | 危险 | 发布视频笔记 |
| `list_feeds` | 只读 | 获取首页推荐流 |
| `search_feeds` | 只读 | 搜索笔记（支持多维筛选） |
| `get_feed_detail` | 只读 | 获取笔记详情和评论 |
| `user_profile` | 只读 | 获取用户主页 |
| `like_feed` | 危险 | 点赞 / 取消点赞 |
| `favorite_feed` | 危险 | 收藏 / 取消收藏 |
| `post_comment_to_feed` | 危险 | 发表评论 |
| `reply_comment_in_feed` | 危险 | 回复评论 |

## 使用须知

- **登录限制**：小红书同一账号不允许在多个网页端同时登录；登录本 MCP 后请勿在其他网页端登录该账号，否则会被踢下线。可用手机 App 查看账号信息。
- **内容规则**：标题 ≤ 20 字，正文 ≤ 1000 字，图文笔记至少 1 张图（不支持纯文本笔记）。
- **合规**：本项目仅用于学习与个人效率，请遵守小红书社区规范与相关法律法规，不要用于引流、纯搬运等违规行为。
- **风控**：新号建议先完成实名认证；发帖、互动请控制频率。

## 致谢与许可

- MCP 服务：[xpzouying/xiaohongshu-mcp](https://github.com/xpzouying/xiaohongshu-mcp)（MCP for xiaohongshu.com）。
- Skills 设计参考：[autoclaw-cc/xiaohongshu-mcp-skills](https://github.com/autoclaw-cc/xiaohongshu-mcp-skills)（MIT）。
- 本仓库的 Skills 兼容 [Agent Skills 开放标准](https://agentskills.io)。

详见 [NOTICE](./NOTICE)。
