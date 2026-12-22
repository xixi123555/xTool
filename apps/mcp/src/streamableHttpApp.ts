/**
 * Streamable HTTP MCP Express 应用
 * POST / GET / DELETE 三端点，按 session 维护 transport，支持 Bearer 鉴权
 */
import express, { Request, Response, NextFunction } from 'express';
import { randomUUID } from 'node:crypto';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { InMemoryEventStore } from '@modelcontextprotocol/sdk/examples/shared/inMemoryEventStore.js';
import {
  hostHeaderValidation,
  localhostHostValidation,
} from '@modelcontextprotocol/sdk/server/middleware/hostHeaderValidation.js';
import { config } from './config.js';
import { logger } from './logger.js';
import { createAppMcpServer } from './mcpServerFactory.js';
import { runWithBearer } from './requestContext.js';
import { getEnvFallbackToken } from './config.js';

const transports: Record<string, StreamableHTTPServerTransport> = {};

function extractBearer(req: Request): string | undefined {
  const auth = req.headers.authorization;
  if (auth?.startsWith('Bearer ')) return auth.slice(7).trim();
  return undefined;
}

function extractMcpKey(req: Request): string | undefined {
  const mcpKey = req.headers['mcp-key'];
  const xMcpKey = req.headers['x-mcp-key'];
  const value =
    (Array.isArray(mcpKey) ? mcpKey[0] : mcpKey) || (Array.isArray(xMcpKey) ? xMcpKey[0] : xMcpKey);
  return value?.trim() || undefined;
}

function extractAuthToken(req: Request): string | undefined {
  // 显式 mcp-key 优先，确保可准确绑定到 MCP Key 对应用户
  return extractMcpKey(req) || extractBearer(req) || getEnvFallbackToken();
}

/** Bearer 认证中间件：必须提供有效 token（或 env 后备） */
function requireBearerMiddleware(req: Request, res: Response, next: NextFunction): void {
  const token = extractAuthToken(req);
  if (!token) {
    res.status(401).json({
      jsonrpc: '2.0',
      error: {
        code: -32001,
        message: 'Unauthorized: token required (Authorization Bearer or mcp-key)',
      },
      id: null,
    });
    return;
  }
  next();
}

async function handlePost(req: Request, res: Response): Promise<void> {
  const bearerToken = extractAuthToken(req);
  const sessionId = req.headers['mcp-session-id'] as string | undefined;

  try {
    let transport: StreamableHTTPServerTransport;

    if (sessionId && transports[sessionId]) {
      transport = transports[sessionId];
    } else if (!sessionId && isInitializeRequest(req.body)) {
      const eventStore = new InMemoryEventStore();
      transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        eventStore,
        onsessioninitialized: (sid: string) => {
          logger.info(`会话已建立: ${sid}`);
          transports[sid] = transport;
        },
      });

      transport.onclose = () => {
        const sid = transport.sessionId;
        if (sid && transports[sid]) {
          logger.info(`会话关闭: ${sid}`);
          delete transports[sid];
        }
      };

      const server = createAppMcpServer();
      await server.connect(transport);

      await runWithBearer(bearerToken || '', () => transport.handleRequest(req, res, req.body));
      return;
    } else {
      res.status(400).json({
        jsonrpc: '2.0',
        error: { code: -32000, message: 'Bad Request: No valid session ID provided' },
        id: null,
      });
      return;
    }

    await runWithBearer(bearerToken || '', () => transport.handleRequest(req, res, req.body));
  } catch (error) {
    logger.error('处理 MCP POST 请求失败', error);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: { code: -32603, message: 'Internal server error' },
        id: null,
      });
    }
  }
}

async function handleGet(req: Request, res: Response): Promise<void> {
  const bearerToken = extractAuthToken(req);
  const sessionId = req.headers['mcp-session-id'] as string | undefined;
  if (!sessionId || !transports[sessionId]) {
    res.status(400).send('Invalid or missing session ID');
    return;
  }
  const transport = transports[sessionId];
  await runWithBearer(bearerToken || '', () => transport.handleRequest(req, res));
}

async function handleDelete(req: Request, res: Response): Promise<void> {
  const bearerToken = extractAuthToken(req);
  const sessionId = req.headers['mcp-session-id'] as string | undefined;
  if (!sessionId || !transports[sessionId]) {
    res.status(400).send('Invalid or missing session ID');
    return;
  }
  try {
    const transport = transports[sessionId];
    await runWithBearer(bearerToken || '', () => transport.handleRequest(req, res));
  } catch (error) {
    logger.error('处理会话终止请求失败', error);
    if (!res.headersSent) {
      res.status(500).send('Error processing session termination');
    }
  }
}

export function createStreamableHttpApp() {
  const host = config.httpHost;
  const app = express();
  // 与 SDK 的 createMcpExpressApp 保持一致的 Host 校验，但不使用它默认的 100kb JSON 解析器
  if (config.allowedHosts && config.allowedHosts.length > 0) {
    app.use(hostHeaderValidation(config.allowedHosts));
  } else if (['127.0.0.1', 'localhost', '::1'].includes(host)) {
    app.use(localhostHostValidation());
  } else {
    logger.info('MCP 监听非本机地址且未配置 MCP_ALLOWED_HOSTS，请确认反向代理已校验 Host');
  }

  const path = config.httpPath;
  // JSON 解析放在鉴权之后，未认证请求无法触发大请求体分配。
  // 单独放宽此路由的上限，以免 base64 编码后的安装包被默认的 100kb 拒绝。
  app.post(
    path,
    requireBearerMiddleware,
    express.json({ limit: `${config.maxJsonBodyMb}mb` }),
    handlePost,
  );
  app.get(path, requireBearerMiddleware, handleGet);
  app.delete(path, requireBearerMiddleware, handleDelete);

  app.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', sessions: Object.keys(transports).length });
  });

  // 解析错误（如请求体超过上限）也按 JSON-RPC 错误返回，便于 MCP 客户端展示原因
  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const err = error as { status?: number; type?: string; message?: string };
    const status = typeof err?.status === 'number' ? err.status : 500;
    let message = 'Internal server error';
    if (err?.type === 'entity.too.large') {
      message = `Request body too large: MCP_JSON_BODY_LIMIT is ${config.maxJsonBodyMb} MB (base64 expands files by about 4/3)`;
    } else if (status === 400) {
      message = 'Bad Request: invalid JSON body';
    }
    logger.error('处理 MCP 请求解析失败', { status, type: err?.type, message: err?.message });
    if (!res.headersSent) {
      res.status(status).json({
        jsonrpc: '2.0',
        error: { code: -32600, message },
        id: null,
      });
    }
  });

  return app;
}

/** 优雅关闭所有活跃 transport */
export async function shutdownAllTransports(): Promise<void> {
  for (const sessionId of Object.keys(transports)) {
    try {
      logger.info(`关闭会话 transport: ${sessionId}`);
      await transports[sessionId].close();
      delete transports[sessionId];
    } catch (error) {
      logger.error(`关闭 transport 失败 (${sessionId})`, error);
    }
  }
}
