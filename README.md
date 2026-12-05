# 林间按摩 · 记账

一本没有账号的店账。记每笔上钟：来源（美团、抖音、小红书，默认美团）、技师、项目、费用。费用一半给技师，不算店铺收入；另一半才是收入。项目按团购价目，价格从高到低，可以改。记支出：刷单、房租、水电、物料。按天、周、月、年看收入、支出和结余。中间的日期可以直接选，也可以用上一段、下一段翻。周和月列出每一天，年列出每一个月。技师上钟在单独一页，可以选看全部或其中一位，按日、周、月、年看拿到的一半。每一笔按时间从近到远排列，写明项目、价格和日期。年先按月汇总。一周从周一开始。

结余 = 收入 − 支出。记错了可以改，也可以删。

账按北京时间切日。技师和项目在「设置」里增删。项目的名字和参考价都可以改，不影响已经记下的账。停用后不再出现在新的上钟里，这一行和已经记下的项目名字都还在。参考价是记账时带出的费用。

## 技术

Next.js 15（页面和接口在一个服务里）、Hono、Postgres。不依赖任何云平台。

- 本机开发：没有设置 `DATABASE_URL` 时，用内置的 PGlite，账存在 `server/data/pglite`，不用装数据库。
- 生产：必须设置 `DATABASE_URL`，指向一个 Postgres。没设置时服务会报错，不会悄悄写到本地文件。

## 本机运行

需要 Node 22 或更新。

```bash
npm install
npm test
npm run dev
```

打开 http://127.0.0.1:5173 。

## 自己部署

没有登录，也没有口令。**任何拿到地址的人都能看账和改账。** 如果不想公开，请放在内网、VPN 或反向代理的访问控制后面。

### 用 Docker Compose（带数据库）

```bash
cp .env.example .env        # 改掉 POSTGRES_PASSWORD
docker compose up -d --build
```

打开 http://服务器地址:3000 。端口用 `.env` 里的 `PORT` 改。账存在名为 `books-data` 的数据卷里。每次启动会先跑数据库迁移，再起服务。

### 只用 Docker，数据库在别处

```bash
docker build -t massage-books .
docker run -d --name massage-books -p 3000:3000 \
  -e DATABASE_URL='postgres://用户:密码@主机:5432/库名' \
  massage-books
```

如果数据库要求 SSL，在连接串后面加 `?sslmode=require`。

### 不用 Docker

```bash
npm ci
npm run build
DATABASE_URL='postgres://用户:密码@主机:5432/库名' npm run migrate
DATABASE_URL='postgres://用户:密码@主机:5432/库名' PORT=3000 npm start
```

### 说明

- 迁移在 `migrations/`，是只增不删的 SQL，`npm run migrate` 可以重复跑。
- 服务启动时还会补上默认的三位技师和价目，已有的不会被改。
- 线上是一份新账，本机 `server/data` 里的账不会带过去，也不会被打进镜像。
- 健康检查：`GET /api/health`。
- 时间一律按北京时间，和服务器时区无关。

## 这一版没有做

房间状态、预约、支付方式拆分、会员储值、导出表格、多店。技师分成固定是费用的一半。
