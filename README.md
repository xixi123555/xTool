# xTool

xTool 是一个纯 Web 的个人效率工作台：记账、待办、聊天室、知识库、智能体编排、中国象棋、应用下载与一组常用小工具。

项目已移除 Electron 桌面端，不再依赖 IPC、剪贴板历史、截图历史与全局快捷键；浏览器访问即可使用，所有页面均为 React。

## 技术栈

| 层                | 选型                                                        |
| ----------------- | ----------------------------------------------------------- |
| 包管理 / Monorepo | pnpm workspace                                              |
| Web               | React 18 + TypeScript + Vite + Tailwind CSS + Zustand       |
| 业务 API          | Node.js + Express + MySQL                                   |
| 实时聊天          | Python FastAPI + Socket.IO                                  |
| MCP               | TypeScript + `@modelcontextprotocol/sdk`（Streamable HTTP） |
| 质量              | ESLint 9 + Prettier + Vitest + `tsc --noEmit`               |

## 目录结构

```text
.
├─ apps/
│  ├─ web/                 # React Web 应用
│  │  └─ src/
│  │     ├─ app/           # 路由、守卫、主题副作用
│  │     ├─ features/      # 按领域拆分的页面（记账、待办、工具、游戏、聊天、设置）
│  │     └─ shared/        # 设计令牌、UI 组件、hooks、HTTP、store
│  ├─ server/              # Express 业务服务
│  └─ mcp/                 # MCP Streamable HTTP 服务
├─ packages/shared/        # 前后端共享的领域类型与常量
├─ chat-server/            # Python 实时聊天服务
├─ ai/                     # 个人 AI 实验代码，不参与 Web 构建
├─ pnpm-workspace.yaml
└─ ecosystem.config.cjs    # pm2 生产进程配置
```

## 环境要求

- Node.js >= 20.19
- pnpm 10（`corepack enable` 后会自动使用 `packageManager` 指定的版本）
- MySQL 8+
- Python 3.11+（仅聊天室 / 知识库需要）

## 安装与开发

```bash
pnpm install

# 启动 Web + 业务 API + MCP
pnpm dev

# 或分别启动
pnpm dev:web      # http://localhost:5199
pnpm dev:server   # http://localhost:5198
pnpm dev:mcp      # http://localhost:5197/mcp
pnpm start:chat-server  # http://localhost:5298
```

Web 开发服务器通过 Vite 代理访问后端：

- `/api` → `http://localhost:5198`
- `/chatServer` → `http://localhost:5298`（含 WebSocket）

## 环境变量

仓库不再提交任何真实 `.env` 或 `.mcp.json`。请复制示例文件后填写：

```bash
cp apps/server/.env.example apps/server/.env
cp apps/mcp/.env.example apps/mcp/.env
cp .mcp.json.example .mcp.json   # 可选：Cursor MCP 配置
```

业务服务常用变量：

```env
PORT=5198
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=
DB_NAME=xtool_db

# 独立用户系统（账号中心 + Keycloak），详见「独立用户系统（账号中心）」
OIDC_ISSUER=https://www.tthh.top/kc/realms/user-center
AUTH_CENTER_URL=https://www.tthh.top/user
XTOOL_WEB_URL=https://tthh.top
XTOOL_CLIENT_ID=xtool-web
XTOOL_CLIENT_SECRET=
XTOOL_API_AUDIENCE=xtool-api
XTOOL_COOKIE_SECRET=
INTERNAL_HOOK_SECRET=
XTOOL_SESSION_TTL_MS=604800000
BOOKKEEPING_ALLOWED_USERS=

MAIRUI_LICENSE=
ANTHROPIC_API_KEY=
```

## 独立用户系统（账号中心）

xTool 不再维护本地密码、注册、邮箱验证码与自签 JWT：

- 账号中心只在 `https://www.tthh.top/user/` 前缀下提供（`tthh.top/user` 会 308 跳到这里）；`tthh.top`、`www.tthh.top`（301 到 `tthh.top`）和 IP 根入口都进入 xTool。
- 登录、注册、忘记密码、重设密码都在账号中心（生产 `https://www.tthh.top/user`）完成；xTool 只保留登录入口，整页跳到自己的 `/auth/login?returnTo=<站内原路径>`，登录成功原路返回。
- `apps/server/src/auth/sdk.ts` 是账号中心 auth-sdk 的拷贝：OIDC 授权码 + PKCE、服务端内存会话（HttpOnly 签名 Cookie `xtool_sid`）、退出、back-channel logout、`/auth/revoke-sessions` 都由它提供。
- 浏览器不再把任何 Token 存进 localStorage；`GET /api/auth/me` 读取服务端会话并返回用户资料。页面守卫与接口守卫都只认服务端会话。
- 业务数据的用户外键统一使用 Keycloak `sub`：`users.id` 就是 sub，所有 `user_id` / `red_user_id` / `black_user_id` 列都是 `VARCHAR(64)`。`users` 只保留展示资料镜像（昵称、邮箱、头像来自 Token 声明，登录后同步），不存密码。
- xTool 在账号中心 `config/apps.yml` 登记为 `xtool-web`（apiAudience `xtool-api`）；只有被授予 `xtool-web.member` Client Role 的账号才能使用，`defaultRoles: []`（新注册账号默认没有 xTool 权限）。授权/撤销用账号中心的 `pnpm grant-role <用户名或邮箱> xtool-web member [--revoke]`，改完需要重新登录。
- 环境变量见 `apps/server/.env.example`：`OIDC_ISSUER`、`AUTH_CENTER_URL`、`XTOOL_WEB_URL`、`XTOOL_CLIENT_ID`、`XTOOL_CLIENT_SECRET`、`XTOOL_API_AUDIENCE`、`XTOOL_COOKIE_SECRET`（xTool BFF 自己的 Cookie 签名密钥）、`INTERNAL_HOOK_SECRET`（与账号中心相同）、`XTOOL_SESSION_TTL_MS`。
- chat-server 的浏览器请求把 Cookie 原样交给 xTool Server 的 `/api/auth/me` 校验（`PY_CHAT_AUTH_ME_URL`，默认 `http://127.0.0.1:5198/api/auth/me`）；MCP 仍用 MCP Key。`PY_CHAT_AGENT_USER_ID` 需配置为有效的 `users.id`（Keycloak sub）。旧的 `JWT_SECRET` 与 `XTOOL_JWT_TOKEN` 不再参与认证。
- `BOOKKEEPING_ALLOWED_USERS` 里写用户名或 Keycloak sub（用户系统切换后不再用旧数字 id）。当前生产只有两个 sub 在名单里。

### 路人身份登录

- 账号中心统一登录页为 `xtool-web`（`config/apps.yml` 中 `allowGuest: true`，并声明 `guest` 角色）显示「路人身份登录」：点一下即可，不用输入账号密码。已有正式账号的 SSO 会话时仍直接按正常用户登录；`xtool-web.member` 优先于 `xtool-web.guest`。
- 每次路人登录由账号中心在 Keycloak 创建一个独立的 `guest_<随机>` 账号（显示名「路人XXXX」、独立 `sub`），只授予 `xtool-web.guest` 角色，不授予 `member`，也不写入账号中心的「最近账号」。xTool 的 `xtoolUserType()` 按 Token 的 `roles` 识别 `guest`，`User.ensureFromAuth()` 把 `users.user_type` 记为 `guest`（已有账号角色变化会同步）。
- 路人可用：待办、聊天室（不含 `/bot` 引用回答，也不返回历史消息里的知识库来源）、代码助手、中国象棋（含在线对弈的大厅、建房、进房与 socket 连接）、全部工具里的 JSON/文本对比/视频转 GIF/股票、应用下载只读、设置里的个人/外观。
- 路人不可用（菜单/路由隐藏 + 服务端拒绝）：记账（`canUseBookkeeping` 对 guest 永远 false，即使白名单为空；接口 403、访问 `/bookkeeping` 跳 `/todo`）、AI 服务密钥（`/api/appkey/*` 403）、MCP Key（`/api/mcpkey/*` 403）、知识库（chat-server `/api/chat/kb/*` 403）、智能体编排（chat-server `/api/orchestration/*` 403）、翻译、网页阅读（`RequireMember` 跳 `/tools`）、应用上传/修改（原有 guest 检查继续有效）。
- 路人账号是真实 Keycloak 用户，当前没有自动过期/清理；需要时按 `guest_` 用户名在 Keycloak Admin Console 清理。决策见账号中心仓库的 `docs/adr/0003-guest-identity-login.md`。

从旧用户系统迁到 Keycloak 时执行了 `apps/server/migrations/20261219_keycloak_user_ids.sql`：只保留
`爸爸会摸鱼`（旧 id 1 → `ef49c2c3-5637-427b-870f-dc31ae8fe6d3`）与
`放生了句句`（旧 id 7 → `dcb193f4-fbc1-4e6f-883d-bfc35f7c0864`）两个账号及其业务数据，
其余旧用户与数据全部删除；记账等业务记录的主键与字段（含 `updated_at`）保持不变，只改挂 `user_id`。

## 构建

```bash
pnpm build
```

构建产物：

- `apps/web/dist`：静态站点
- `apps/server/dist`：业务 API
- `apps/mcp/dist`：MCP 服务
- `packages/shared/dist`：共享类型

## 生产部署

> **这台 1.6GB 内存的服务器不要在线上执行 `pnpm build`**：账号中心 Keycloak 常驻约 550MB，服务器构建会把整机拖到内存耗尽而假死（2026-12-19 实测，只能重启）。发布时在本机构建验证，同步 `apps/web/dist` 到 `/var/www/html/xTool/`，必要时同步各包 `dist`，然后 `pm2 startOrReload ecosystem.config.cjs --update-env && pm2 save`；详见部署 skill 的说明。

### 静态站点与反向代理

Web 默认按以下路径请求后端（见 `apps/web/src/shared/lib/http.ts` 与 `features/chat/api.ts`）：

| 前端路径        | 转发到                                        |
| --------------- | --------------------------------------------- |
| `/server/api/*` | `http://127.0.0.1:5198/api/*`                 |
| `/auth/*`       | `http://127.0.0.1:5198/auth/*`（保持原路径）  |
| `/chatServer/*` | `http://127.0.0.1:5298/*`（需支持 WebSocket） |

Nginx 示例：

```nginx
location /server/api/ {
  proxy_pass http://127.0.0.1:5198/api/;
  proxy_set_header Host $host;
}

# 账号中心 BFF 的登录/回调/退出/back-channel logout/会话撤销路由，必须保持 /auth 原路径
location /auth/ {
  proxy_pass http://127.0.0.1:5198;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-Proto $scheme;
}

location /chatServer/ {
  proxy_pass http://127.0.0.1:5298/;
  proxy_http_version 1.1;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection "upgrade";
  proxy_set_header Host $host;
}

location / {
  root /var/www/html/xTool;
  try_files $uri $uri/ /index.html;
}
```

> React 使用 BrowserRouter，静态站点必须把未知路径回退到 `index.html`，但 `/auth/*` 必须优先代理到 xTool Server（否则会被 SPA 回退吃掉）。生产入口是 `https://tthh.top`；HTTP 请求会 301 到 HTTPS，因为 OIDC 的会话 Cookie 只在 HTTPS 下发。

### pm2

```bash
pnpm build
pm2 start ecosystem.config.cjs
```

### 发布 Skill

生产服务器（`39.105.137.213`）的发布、巡检、重启、日志与回滚由项目内 skill 管理：

```bash
bash .dsh/skills/xtool-deploy/bin/xtool-deploy status
bash .dsh/skills/xtool-deploy/bin/xtool-deploy deploy
bash .dsh/skills/xtool-deploy/bin/xtool-deploy health
bash .dsh/skills/xtool-deploy/bin/xtool-deploy logs server --lines 100
bash .dsh/skills/xtool-deploy/bin/xtool-deploy rollback
```

凭据只保存在本机 `~/.config/xtool/deploy.env`（权限 600），不进入仓库；
变量说明与发布规则见 [skill 文档](.dsh/skills/xtool-deploy/SKILL.md)。

## 应用下载

- 侧栏「工具链 → 应用下载」进入 `/apps`，工具索引也有入口。每张卡片展示应用图标、名称和介绍。
- 桌面端鼠标移入图标、移动端点按图标后展开安装包选择层，只显示已上传安装包的系统（Windows / macOS / Android / iOS）；每个系统只展示最新版本，同版本的多个格式/架构都会保留，点「查看历史版本」可展开旧版本安装包。每个安装包标注格式、版本、架构和大小，点击即可下载。
- 安装包由 MCP 的 `app_download/*` 工具上传；服务端校验系统与文件后缀、按文件内容 SHA-256 去重并保存文件。管理接口要求登录，列表、图标与下载公开。
- 图标与安装包保存在 `apps/server/uploads/app-downloads/`，不进入版本库。

## 记账模块

- **自动设备检测**：`useIsMobile()` 基于 `matchMedia('(max-width: 767px)')`，首帧即确定视图，不闪屏。
- **PC 视图**：月份汇总、筛选/搜索、记录列表与右侧固定「记一笔」表单。
- **移动端视图**：紧凑汇总卡、横向筛选、记录卡片、底部安全区与悬浮「+」按钮，表单使用底部抽屉。
- **修改记录**：每条记录都有「修改」入口，PC 为居中弹窗、移动端为底部抽屉，可改支出/收入、金额、用途与备注。白名单成员共同维护账本，可修改任何人的记录；删除仍仅限创建者，已有附件仍在记录的附件入口查看或删除。
- **筛选合计**：选中类型、用途或填写搜索词后，筛选区显示当前结果笔数及支出、收入合计；顶部汇总卡仍按所选时间范围统计整体收支。
- **共用数据层**：API、筛选/分组/汇总逻辑、用途管理、附件预览在两端复用；单元测试覆盖筛选、分组、金额格式化与跨年月份。

## 页面

| 路径                                                                                         | 说明                                 |
| -------------------------------------------------------------------------------------------- | ------------------------------------ |
| `/bookkeeping`                                                                               | 记账（PC / 移动端自动切换）          |
| `/todo`                                                                                      | 待办卡片与待办项                     |
| `/ai/chat`                                                                                   | 聊天室                               |
| `/ai/knowledge`                                                                              | 知识库上传                           |
| `/ai/orchestrator`                                                                           | 智能体流程编排                       |
| `/ai/code`                                                                                   | 代码助手                             |
| `/tools`                                                                                     | 工具索引                             |
| `/tools/json` `/tools/diff` `/tools/translate` `/tools/reader` `/tools/video` `/tools/stock` | 具体工具                             |
| `/apps`                                                                                      | 应用下载（按系统选择安装包）         |
| `/games/xiangqi`                                                                             | 中国象棋（双人对弈 / 人机对弈）      |
| `/settings`                                                                                  | 个人信息、外观、AI 服务密钥、MCP Key |

## 中国象棋

- 页面只显示棋盘，对局状态、设置与棋谱收在右上角「对局设置」抽屉里；棋盘下方有悔棋按钮。
- 选中棋子后棋盘标注所有合法落点，吃子位置用红圈、空位用圆点；支持悔棋、棋谱与对局结束提示。
- 上一步用虚线圆环标出起点、箭头指向落点，棋盘下方同步显示上一步的着法。
- 棋子统一用繁体字；文字朝向各自的对弈者：红方正向、黑方转 180°，两方都面朝楚河汉界。
- 棋盘默认是 three.js 画的立体棋盘：木板有厚度、棋子是车出来的圆饼、带实时光影与接触阴影，斜俯视看得出来纵深；走子时一只小狗驮着棋子跑过去，速度在对局设置里用 0–100 的滑杆调（50 是基准）；勾上「每格用时相同」后走两格的时长是走一格的两倍，不勾则每一手固定时长。棋子落到目标格之前，双方都不能走下一步（人机对弈时 AI 也会等）。吃子时被吃的棋子会留在原地，等吃子的棋子落地后再飞向吃子一方的战果托盘、缩小落进去（托盘里等它落地才出现），原地扩散一圈标出吃子的位置。对局设置里可以切回平面棋盘（棋子快速飞到落点），浏览器建不出 WebGL 时也会自动用平面棋盘。
- 上一步的起点与落点用圆环标出，中间有箭头指向落点。
- 吃掉的棋子摆在吃子一方的名牌旁（横向全屏时竖排在棋盘两侧），按子力从大到小归类。
- 点「全屏」铺满视口并盖住左侧菜单，棋盘长边顺着页面较长的一边：横向时整体旋转 90°，楚河汉界变成竖向。
- 走子音效与语音提示默认开启，对局背景音默认关闭，都在对局设置里切换。走子声和背景音由 Web Audio 实时合成，不依赖音频文件；将军与吃子的语音用浏览器自带的语音合成，没有中文音色时不播报。
- 人机对弈的低 / 中 / 高难度对应不同搜索深度，引擎在 Web Worker 里计算，不阻塞界面。
- 配置 DeepSeek 密钥后，由大模型从引擎候选着法中选择一手；服务端已有 `ANTHROPIC_API_KEY` 时也可直接用 Claude 应战。未配置或调用失败时自动回退到本地引擎。

## 在线对弈

- 入口：`/games/xiangqi/online`（本机对弈页头的「在线对弈」按钮），也可以直接打开形如 `/games/xiangqi/online?room=ABC123` 的邀请链接进房。
- 建房的人执红；把 6 位房间码或邀请链接发给对手，对方进来即开局。没有时钟，不限时。
- 走子由服务端判定合法性并广播：非法手、不是自己回合、终局后的手都会被拒；双方的棋盘、3D 动画、战果托盘与本机对弈完全一致。
- 悔棋要对方同意：一方请求、另一方在面板里同意或拒绝，同意后按请求方视角退回（对方已经落子就退两手）。和棋同理，认输需要确认。
- 终局后点「再来一局」就在当前房间清盘重开（房间码、座位、`?match=` 都不变），任一方点下两边一起复位，不需要再传房间码。
- 终局提示只占棋盘中间一小块半透明卡片，不压暗、不模糊整盘，能看清最后的局面再点「再来一局」。
- 断线：对方会看到「对方掉线」，90 秒内重连回来接着下，超时判负；刷新页面会按 `?match=` 自动续上。
- 规则内核放在 `packages/shared/src/xiangqi`，前后端共用同一份实现；对局落库到 MySQL 的 `xiangqi_matches`，服务重启后能恢复进行中的对局。

## 记账可见范围

记账默认**只对白名单账号开放**：服务端读 `BOOKKEEPING_ALLOWED_USERS`（逗号分隔，支持用户名或用户 id，忽略大小写）。

- 没权限的账号：侧边栏 / 手机底栏不显示「记账」，直接访问 `/bookkeeping` 会跳到待办，接口返回 403，拿不到账本数据。**路人身份一律没有记账权限**（即使 `BOOKKEEPING_ALLOWED_USERS` 为空）。
- 留空表示不限制（本地开发默认全开）。
- 生产当前配置：`BOOKKEEPING_ALLOWED_USERS=1,7`（「爸爸会摸鱼」「放生了句句」两个账号）。

## 第三方素材

- `apps/web/src/features/games/xiangqi/three/fox.glb`：走子的小狗，取自 [KhronosGroup/glTF-Sample-Assets](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/Fox) 的 Fox 示例。模型 PixelMannen（CC0）；骨骼与动画 tomkranis（CC-BY 4.0）；glTF 转换 @AsoboStudio / @scurest（CC-BY 4.0）。

## 工程化命令

```bash
pnpm lint         # ESLint
pnpm format       # Prettier 写入
pnpm format:check # Prettier 校验
pnpm typecheck    # 所有 workspace 的 tsc --noEmit
pnpm test         # Vitest
pnpm verify       # 格式 + lint + 类型 + 测试 + 构建
```

## 已移除的桌面能力

- Electron 主进程 / preload / electron-builder 打包
- 剪贴板历史与剪贴板监听
- 截图历史、截图编辑器、拖拽截图
- 登录历史（原 IPC 存储）
- 全局快捷键与相关设置页面
- 本地数据 / 在线数据双模式（待办统一走服务端）

## 相关文档

- [业务 API](apps/server/README.md)
- [MCP 服务](apps/mcp/README.md)
- [聊天服务](chat-server/README.md)
