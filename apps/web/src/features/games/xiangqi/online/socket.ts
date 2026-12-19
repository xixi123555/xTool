/**
 * 在线对弈的 socket 连接：与 HTTP 接口同源，鉴权靠账号中心 BFF 的 HttpOnly 会话 Cookie。
 */
import { io, type Socket } from 'socket.io-client';

import { API_BASE_URL } from '../../../../shared/lib/http';

/**
 * socket.io 的路径跟着接口前缀走：
 * 开发环境接口在 /api，所以是 /api/socket.io；生产接口在 /server/api，nginx 转发后同样是 /api/socket.io。
 */
export function chessSocketPath(): string {
  const pathname = new URL(API_BASE_URL, window.location.origin).pathname.replace(/\/+$/, '');
  return `${pathname}/socket.io`;
}

export function connectChessSocket(): Socket {
  return io(window.location.origin, {
    withCredentials: true,
    path: chessSocketPath(),
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 800,
    reconnectionDelayMax: 5000,
  });
}
