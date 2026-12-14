# xTool

xTool 是一个纯 Web 的个人效率工作台：记账、待办、聊天室、知识库、智能体编排、中国象棋与一组常用小工具。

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
JWT_SECRET=change_me
SMTP_HOST=smtp.qq.com
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
MAIRUI_LICENSE=
ANTHROPIC_API_KEY=
```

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

### 静态站点与反向代理

Web 默认按以下路径请求后端（见 `apps/web/src/shared/lib/http.ts` 与 `features/chat/api.ts`）：

| 前端路径        | 转发到                                        |
| --------------- | --------------------------------------------- |
| `/server/api/*` | `http://127.0.0.1:5198/api/*`                 |
| `/chatServer/*` | `http://127.0.0.1:5298/*`（需支持 WebSocket） |

Nginx 示例：

```nginx
location /server/api/ {
  proxy_pass http://127.0.0.1:5198/api/;
  proxy_set_header Host $host;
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

> React 使用 BrowserRouter，静态站点必须把未知路径回退到 `index.html`。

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

## 记账模块

- **自动设备检测**：`useIsMobile()` 基于 `matchMedia('(max-width: 767px)')`，首帧即确定视图，不闪屏。
- **PC 视图**：月份汇总、筛选/搜索、记录列表与右侧固定「记一笔」表单。
- **移动端视图**：紧凑汇总卡、横向筛选、记录卡片、底部安全区与悬浮「+」按钮，表单使用底部抽屉。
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

- 没权限的账号：侧边栏 / 手机底栏不显示「记账」，直接访问 `/bookkeeping` 会跳到待办，接口返回 403，拿不到账本数据。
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
