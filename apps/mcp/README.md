# xTool MCP Server

xTool 的 MCP (Model Context Protocol) 服务，通过 **Streamable HTTP** 对外提供可远程访问的 MCP 端点，让 AI 客户端（Cursor、Claude Desktop 等）能够调用 xTool 的记账、待办、网页阅读等功能。

## 环境要求

- Node.js >= 20.19
- 已运行的 xTool Server（默认 `http://localhost:5198`）
- 已运行的 chat-server（默认 `http://localhost:5298`，聊天工具需要）

## 安装

```bash
pnpm install
pnpm --filter @xtool/mcp build
```

## 配置

复制 `.env.example` 为 `.env` 并填入配置：

```env
# xTool Server 地址
XTOOL_SERVER_URL=http://localhost:5198

# 聊天服务地址（chat/send_message、chat/list_messages 使用）
XTOOL_CHAT_SERVER_URL=http://localhost:5298

# MCP HTTP 服务端口（必填）
MCP_HTTP_PORT=5197

# MCP HTTP 监听地址（默认 0.0.0.0）
MCP_HTTP_HOST=0.0.0.0

# MCP HTTP 路由路径（默认 /mcp）
MCP_HTTP_PATH=/mcp

# 允许的 Host 列表（逗号分隔，公网部署时建议设置）
# MCP_ALLOWED_HOSTS=mcp.example.com,localhost

# MCP Key（推荐，可选后备，不配置时依赖请求头）
XTOOL_MCP_KEY=<你的 mcp_key>

# Dify API Key（可选，网页阅读器专用）
DIFY_API_KEY=
```

### 获取 MCP Key

1. 用账号中心登录 xTool
2. 打开设置 -> MCP Key
3. 点击生成并立即复制（明文只显示一次）

## 启动

```bash
# 开发模式（自动重新编译）
pnpm --filter @xtool/mcp dev

# 生产模式
pnpm --filter @xtool/mcp build
pnpm --filter @xtool/mcp start
```

启动后 MCP 端点可通过 `http://<host>:<port>/mcp` 访问。

## 工具列表

| 工具名称                    | 描述                     |
| --------------------------- | ------------------------ |
| `bookkeeping/add_expense`   | 记一笔支出               |
| `bookkeeping/add_income`    | 记一笔收入               |
| `bookkeeping/list_records`  | 列出记账记录             |
| `bookkeeping/list_purposes` | 列出用途标签             |
| `todo/list_cards`           | 列出待办卡片             |
| `todo/create_card`          | 创建待办卡片             |
| `todo/create_item`          | 在卡片下创建待办项       |
| `todo/update_item`          | 更新待办项（含完成状态） |
| `web/read_page`             | 读取网页正文内容         |
| `chat/send_message`         | 在聊天室发送文本消息     |
| `chat/list_messages`        | 查询聊天室历史消息       |
| `app_download/list_apps`    | 查看应用及其安装包       |
| `app_download/create_app`   | 新建应用并可上传图标     |
| `app_download/update_app`   | 更新应用介绍或图标       |
| `app_download/add_package`  | 上传指定系统的安装包     |

> 所有需要认证的操作（记账、待办、网页阅读、聊天）支持两种携带方式：`Authorization: Bearer <token>` 或 `mcp-key: <mcp_key>`。

### 应用下载工具

`app_download/*` 调用业务 API 的 `/api/apps` 接口，管理以下载页展示的应用与安装包：

- `create_app`：传 `name`、`description`，可用 `icon_path`（本机路径）或 `icon_base64` 上传图标；同名应用会返回 409。
- `update_app`：传 `app_id`，至少提供 `description`、`icon_path`、`icon_base64` 之一。替换图标后旧图标会被清理；应用名称不可修改。
- `add_package`：传 `app_id`、`platform`（`windows` / `macos` / `android` / `ios`）、`version`，可选 `arch` 与 `filename`；用 `file_path`（本机文件）或 `file_base64` 提供安装包，base64 方式必须带 `filename`。
- 服务端按文件 SHA-256 去重；只允许与系统匹配的后缀：Windows `exe` / `msi` / `msix` / `appx` / `zip`，macOS `dmg` / `pkg` / `zip`，Android `apk` / `aab`，iOS `ipa`。
- 图标上限 2 MB，安装包上限 300 MB。MCP HTTP 已为较大的安装包放宽 JSON 请求体上限。

## Cursor 配置

在 Cursor 的 MCP 设置中添加（Settings -> MCP -> Edit Config）：

```json
{
  "mcpServers": {
    "xtool": {
      "url": "http://localhost:5197/mcp",
      "headers": {
        "mcp-key": "<你的 mcp_key>"
      }
    }
  }
}
```

远程部署时将 `localhost:5197` 替换为你的服务器地址。

## 部署

### 生产环境建议

1. 使用 PM2 或 systemd 管理进程：

```bash
pm2 start dist/index.js --name xtool-mcp
```

2. 使用 Nginx/Caddy 做 HTTPS 反代：

```nginx
server {
    listen 443 ssl;
    server_name mcp.example.com;

    location /mcp {
        proxy_pass http://127.0.0.1:5197;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_buffering off;
        proxy_cache off;
    }
}
```

3. 配置环境变量 `MCP_ALLOWED_HOSTS=mcp.example.com` 以启用 Host 头校验。

### 安全注意事项

- **务必使用 HTTPS**：Bearer token 在 HTTP 明文传输中会被窃听。
- **限制访问来源**：通过 `MCP_ALLOWED_HOSTS` 和反代层防火墙限制。
- **Token 管理**：定期轮换 mcp_key，不再使用的及时删除。

## 健康检查

```bash
curl http://localhost:5197/health
# {"status":"ok","sessions":0}
```

## 日志

日志输出到 stderr，记录内容包括：

- **启动信息**：Server URL、端口、认证状态
- **工具调用**：工具名、入参、返回结果
- **API 请求**：HTTP 方法、路径、请求体
- **API 响应**：状态码、结果摘要

## 开发

```bash
pnpm --filter @xtool/mcp dev   # 监听并自动重新编译
pnpm --filter @xtool/mcp build # 构建
```
