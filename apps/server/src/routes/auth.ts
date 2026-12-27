/**
 * 当前用户信息。
 *
 * 登录、注册、忘记密码、重设密码、退出都由独立用户系统提供：
 * 浏览器先访问 /auth/login（SDK 路由），回调后在服务端建立会话。
 * 这里只读取该会话并返回业务前端需要的用户资料。
 */
import express, { Request, Response } from 'express';
import { auth, xtoolUserType } from '../auth/client.js';
import { toPublicUser } from '../config/permissions.js';
import { User } from '../models/User.js';

const router = express.Router();

router.get('/me', async (req: Request, res: Response): Promise<void> => {
  try {
    const session = auth.getSession(req);
    if (!session) {
      res.json({ success: true, user: null });
      return;
    }
    const userType = xtoolUserType(session);
    if (!userType) {
      res.json({ success: true, user: null, forbidden: true });
      return;
    }
    const user = await User.ensureFromAuth(session.user, userType);
    res.json({ success: true, user: toPublicUser(user) });
  } catch (error) {
    console.error('获取当前用户失败:', error);
    res.status(500).json({ error: '获取用户信息失败' });
  }
});

export default router;
