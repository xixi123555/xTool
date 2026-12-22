/**
 * Express 服务器入口
 */
import http from 'node:http';
import express, { Request, Response, NextFunction } from 'express';
import { Server as SocketServer } from 'socket.io';
import cors from 'cors';
import dotenv from 'dotenv';
import { initDatabase } from './config/database.js';
import { auth } from './auth/client.js';
import authRoutes from './routes/auth.js';
import appKeyRoutes from './routes/appKey.js';
import appSettingRoutes from './routes/appSetting.js';
import todoRoutes from './routes/todo.js';
import bookkeepingRoutes from './routes/bookkeeping.js';
import videoToGifRoutes from './routes/videoToGif.js';
import mcpKeyRoutes from './routes/mcpKey.js';
import claudeCodeRoutes from './routes/claudeCode.js';
import stockRoutes from './routes/stock.js';
import xiangqiRoutes from './routes/xiangqi.js';
import xiangqiOnlineRoutes from './routes/xiangqiOnline.js';
import appDownloadRoutes from './routes/apps.js';
import { attachXiangqiRealtime } from './games/xiangqi/realtime.js';
import { restoreMatches } from './games/xiangqi/store.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5198;

// 中间件
// SDK 的 /auth/* 路由自带 body/cookie 解析，必须先于全局 body parser 挂载。
app.use(auth.router);
app.use(cors());
// 头像以 base64 提交，放宽 JSON 体积上限
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));

// 健康检查
app.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', message: 'Server is running' });
});

// 路由
app.use('/api/auth', authRoutes);
app.use('/api/appkey', appKeyRoutes);
app.use('/api/appsetting', appSettingRoutes);
app.use('/api/todo', todoRoutes);
app.use('/api/bookkeeping', bookkeepingRoutes);
app.use('/api/video-to-gif', videoToGifRoutes);
app.use('/api/mcpkey', mcpKeyRoutes);
app.use('/api/claude-code', claudeCodeRoutes);
app.use('/api/stock', stockRoutes);
app.use('/api/chess', xiangqiRoutes);
app.use('/api/chess/online', xiangqiOnlineRoutes);
app.use('/api/apps', appDownloadRoutes);

// 错误处理
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('服务器错误:', err);
  res.status(500).json({ error: '服务器内部错误' });
});

// 启动服务器
async function startServer(): Promise<void> {
  try {
    // 初始化数据库
    await initDatabase();

    // 在线对弈要 WebSocket，所以自己建 http server 再挂 socket.io
    const server = http.createServer(app);
    const io = new SocketServer(server, {
      path: '/api/socket.io',
      cors: { origin: true, credentials: true },
    });
    attachXiangqiRealtime(io);

    // 进程重启后把还在下的对局捡回来
    await restoreMatches();

    server.listen(PORT, () => {
      console.log(`服务器运行在 http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error('服务器启动失败:', error);
    process.exit(1);
  }
}

startServer();
