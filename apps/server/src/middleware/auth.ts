/**
 * 认证中间件。
 *
 * 浏览器请求用账号中心 BFF 的服务端会话 Cookie 鉴权（不再接受本地签发的 JWT）；
 * MCP 调用仍可用各用户的 MCP Key（Authorization: Bearer <mcp_key>）。
 */
import { Request, Response, NextFunction } from 'express';
import { auth, xtoolUserType } from '../auth/client.js';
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
      const userType = xtoolUserType(session);
      if (!userType) {
        return res.status(403).json({ error: 'forbidden', message: '没有权限' });
      }
      const user = await User.ensureFromAuth(session.user, userType);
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

/** 需要正式账号的接口：路人身份即使绕过前端直接请求，也拿不到这些数据。 */
export const denyGuest = (req: Request, res: Response, next: NextFunction): void => {
  const user = (req as AuthenticatedRequest).user;
  if (user?.user_type === 'guest') {
    res.status(403).json({ error: 'forbidden', message: '路人身份不能使用这个功能' });
    return;
  }
  next();
};
