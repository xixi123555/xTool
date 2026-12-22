/**
 * xTool Server HTTP API 封装
 * 远端 MCP 模式下，每次调用根据请求级 Bearer 或环境变量后备 Token 组装 Authorization
 */
import axios, { AxiosInstance, AxiosError, InternalAxiosRequestConfig } from 'axios';
import { config, hasEnvToken, getEnvFallbackToken } from '../config.js';
import { getRequestBearer } from '../requestContext.js';
import { logger } from '../logger.js';

function getEffectiveToken(): string {
  return getRequestBearer() || getEnvFallbackToken();
}

function createClient(token: string, baseURL: string): AxiosInstance {
  const client = axios.create({
    baseURL,
    timeout: 30000,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });

  client.interceptors.request.use((req: InternalAxiosRequestConfig) => {
    const method = (req.method ?? 'GET').toUpperCase();
    const path = req.url ?? '';
    logger.apiRequest(method, path, req.data);
    return req;
  });

  client.interceptors.response.use(
    (res) => {
      const method = (res.config.method ?? 'get').toUpperCase();
      const path = res.config.url ?? '';
      const summary =
        typeof res.data === 'object'
          ? JSON.stringify(res.data).slice(0, 300)
          : String(res.data).slice(0, 300);
      logger.apiResponse(method, path, res.status, summary);
      return res;
    },
    (err: AxiosError<{ error?: string; message?: string }>) => {
      const method = (err.config?.method ?? 'unknown').toUpperCase();
      const path = err.config?.url ?? '';
      logger.apiError(method, path, err);
      const data = err.response?.data;
      const msg = data?.error ?? data?.message ?? err.message ?? '请求失败';
      const status = err.response?.status;
      const readable = status ? `[${status}] ${msg}` : msg;
      return Promise.reject(new Error(readable));
    },
  );

  return client;
}

/** 获取当次调用有效的 Axios 客户端（每次基于 effective token 创建，避免跨请求串 token） */
function getClient(baseURL = config.apiBaseUrl): AxiosInstance {
  const token = getEffectiveToken();
  return createClient(token, baseURL);
}

/** 检查是否有有效认证（请求级 Bearer 或 env 后备），无则抛出可读错误 */
export function requireAuth(): void {
  const token = getEffectiveToken();
  if (!token) {
    throw new Error(
      '未提供认证信息：请在请求头中携带 mcp-key 或 Bearer <mcp_key>，或在环境变量中配置 XTOOL_MCP_KEY',
    );
  }
}

/** 是否有有效认证（请求级或 env） */
export function hasEffectiveAuth(): boolean {
  return Boolean(getEffectiveToken());
}

/** 环境变量层面是否有后备 token（供启动日志等使用） */
export { hasEnvToken };

export async function apiGet<T = unknown>(path: string): Promise<T> {
  const { data } = await getClient().get<T>(path);
  return data;
}

export async function apiPost<T = unknown>(path: string, body?: unknown): Promise<T> {
  const { data } = await getClient().post<T>(path, body);
  return data;
}

export async function apiPut<T = unknown>(path: string, body?: unknown): Promise<T> {
  const { data } = await getClient().put<T>(path, body);
  return data;
}

export async function apiDel<T = unknown>(path: string): Promise<T> {
  const { data } = await getClient().delete<T>(path);
  return data;
}

/**
 * 以 multipart/form-data 发送请求（上传图标或安装包）。
 * 不使用 axios 的 JSON 默认 Content-Type，由 fetch 自动生成带 boundary 的请求头。
 */
export async function apiSendForm<T = unknown>(
  method: 'POST' | 'PUT',
  path: string,
  form: FormData,
): Promise<T> {
  requireAuth();
  const token = getEffectiveToken();
  const url = `${config.apiBaseUrl}${path.startsWith('/') ? path : `/${path}`}`;
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  logger.info(`[API] ${method} ${path} (multipart)`, { fields: [...form.keys()] });
  try {
    const response = await fetch(url, { method, headers, body: form });
    const text = await response.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!response.ok) {
      const serverError =
        data && typeof data === 'object' && 'error' in data
          ? String((data as { error?: unknown }).error ?? '')
          : '';
      throw new Error(`[${response.status}] ${serverError || text.slice(0, 300) || '请求失败'}`);
    }
    logger.apiResponse(method, path, response.status);
    return data as T;
  } catch (error) {
    logger.apiError(method, path, error);
    throw error;
  }
}

export async function chatApiGet<T = unknown>(path: string): Promise<T> {
  const { data } = await getClient(config.chatApiBaseUrl).get<T>(path);
  return data;
}

export async function chatApiPost<T = unknown>(path: string, body?: unknown): Promise<T> {
  const { data } = await getClient(config.chatApiBaseUrl).post<T>(path, body);
  return data;
}
