/**
 * xTool MCP 配置 - 从环境变量加载
 */
import dotenv from 'dotenv';

dotenv.config();

const getEnv = (key: string, defaultValue?: string): string => {
  const val = process.env[key] ?? defaultValue;
  return (val || '').trim();
};

function readMaxBodyMb(): number {
  const parsed = Number(getEnv('MCP_MAX_BODY_MB', '420'));
  if (!Number.isFinite(parsed)) return 420;
  return Math.min(500, Math.max(1, parsed));
}

export const config = {
  /** xTool Server 基础 URL，如 http://localhost:5198 */
  serverUrl: getEnv('XTOOL_SERVER_URL', 'http://localhost:5198'),

  /** 聊天服务地址（Python chat-server） */
  chatServerUrl: getEnv('XTOOL_CHAT_SERVER_URL', 'http://localhost:5298'),

  /** API 基础路径（Server 路由挂载在 /api 下） */
  get apiBaseUrl(): string {
    const base = this.serverUrl.replace(/\/$/, '');
    return base.endsWith('/api') ? base : `${base}/api`;
  },

  /** 聊天 API 基础路径 */
  get chatApiBaseUrl(): string {
    const base = this.chatServerUrl.replace(/\/$/, '');
    return base.endsWith('/api') ? base : `${base}/api`;
  },

  /** MCP Key（推荐，作为后备默认认证） */
  mcpKey: getEnv('XTOOL_MCP_KEY'),

  /** Dify API Key，网页阅读器专用（可选） */
  difyApiKey: getEnv('DIFY_API_KEY'),

  /** HTTP 服务端口 */
  httpPort: Number(getEnv('MCP_HTTP_PORT', '5197')) || 5197,

  /** HTTP 监听地址 */
  httpHost: getEnv('MCP_HTTP_HOST', '127.0.0.1'),

  /** MCP 路由路径 */
  httpPath: getEnv('MCP_HTTP_PATH', '/mcp') || '/mcp',

  /** 允许的 Host 列表（公网反代安全） */
  allowedHosts: getEnv('MCP_ALLOWED_HOSTS')
    ? getEnv('MCP_ALLOWED_HOSTS')
        .split(',')
        .map((h) => h.trim())
        .filter(Boolean)
    : undefined,

  /**
   * MCP JSON 请求体上限（MB）。上传安装包以 base64 放在 JSON 里，体积约为原文件的 4/3；
   * 默认 420 MB 可容纳单个 300 MB 的安装包。只放宽 MCP 的解析上限，不影响 xTool Server。
   */
  maxJsonBodyMb: readMaxBodyMb(),
};

/** 获取环境变量后备 token（只接受 MCP Key；旧的本地 JWT 已随用户系统切换废弃） */
export function getEnvFallbackToken(): string {
  return config.mcpKey;
}

/** 环境变量是否配置了 MCP Key */
export function hasEnvMcpKey(): boolean {
  return Boolean(config.mcpKey);
}

/** 环境变量是否配置了 xTool 后备 Token */
export function hasEnvToken(): boolean {
  return Boolean(getEnvFallbackToken());
}

/** 环境变量是否配置了 Dify Key */
export function hasEnvDifyKey(): boolean {
  return Boolean(config.difyApiKey);
}
