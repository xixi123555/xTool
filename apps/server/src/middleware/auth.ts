/**
 * 认证中间件。
 *
 * 浏览器请求用账号中心 BFF 的服务端会话 Cookie 鉴权（不再接受本地签发的 JWT）；
 * MCP 调用仍可用各用户的 MCP Key（Authorization: Bearer <mcp_key>）。
 */
import { Response, NextFunction } from 'express';
import { auth, hasXtoolAccess } from '../auth/client.js';
import { User } from '../models/User.js';
import { McpKey } from '../models/McpKey.js';
import { AuthenticatedRequest } from '../types/index.js';

export const authenticate = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void | Response> => {
  try {
    const session = auth.getSession(req);
    if (session) {
      if (!hasXtoolAccess(session)) {
        return res.status(403).json({ error: 'forbidden', message: '没有权限' });
      }
      const user = (await User.findById(session.sub)) ?? (await User.ensureFromAuth(session.user));
      req.user = user;
      next();
      return;
    }

    // MCP 客户端没有浏览器 Cookie，仍按 MCP Key 识别用户
    const token = req.headers.authorization?.replace('Bearer ', '');
    if (token) {
      const mcpUser = await McpKey.getUserByMcpKey(token);
      if (mcpUser) {
        req.user = mcpUser;
        next();
        return;
      }
    }

    return res.status(401).json({ error: 'login_required', message: '需要登录' });
  } catch (error) {
    console.error('认证失败:', error);
    return res.status(401).json({ error: '无效的认证令牌' });
  }
};
