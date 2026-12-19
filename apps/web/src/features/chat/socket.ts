import { io, type Socket } from 'socket.io-client';

import type { ChatMessage } from './api';

// io('/chatServer') 会被 socket.io 当成命名空间（实际连到根 /socket.io）；
// 同源部署要显式给 path。配置了 VITE_CHAT_SOCKET_URL（如 http://localhost:5298）时走它自己的 /socket.io。
const CHAT_SOCKET_URL = import.meta.env.VITE_CHAT_SOCKET_URL ?? window.location.origin;
const CHAT_SOCKET_PATH = import.meta.env.VITE_CHAT_SOCKET_URL
  ? '/socket.io'
  : '/chatServer/socket.io';

let socket: Socket | null = null;

type MessageHandler = (message: ChatMessage) => void;
type CountHandler = (data: { count: number }) => void;
type ErrorHandler = (data: { message: string }) => void;
type ConnectionHandler = (connected: boolean) => void;

const handlers = {
  message: new Set<MessageHandler>(),
  count: new Set<CountHandler>(),
  error: new Set<ErrorHandler>(),
  connection: new Set<ConnectionHandler>(),
};

function notifyConnection(connected: boolean): void {
  handlers.connection.forEach((handler) => handler(connected));
}

export function connectChat(): Socket {
  if (socket?.connected) return socket;
  socket?.disconnect();

  socket = io(CHAT_SOCKET_URL, {
    path: CHAT_SOCKET_PATH,
    // 同源握手会自动带上账号中心 BFF 的 HttpOnly 会话 Cookie
    withCredentials: true,
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 2000,
    reconnectionDelayMax: 10_000,
  });

  socket.on('connect', () => notifyConnection(true));
  socket.on('disconnect', () => notifyConnection(false));
  socket.on('connect_error', () => notifyConnection(false));
  socket.on('chat:new_message', (message: ChatMessage) => {
    handlers.message.forEach((handler) => handler(message));
  });
  socket.on('chat:online_count', (data: { count: number }) => {
    handlers.count.forEach((handler) => handler(data));
  });
  socket.on('chat:error', (data: { message: string }) => {
    handlers.error.forEach((handler) => handler(data));
  });

  return socket;
}

export function disconnectChat(): void {
  socket?.disconnect();
  socket = null;
}

export function onNewMessage(handler: MessageHandler): () => void {
  handlers.message.add(handler);
  return () => handlers.message.delete(handler);
}

export function onOnlineCount(handler: CountHandler): () => void {
  handlers.count.add(handler);
  return () => handlers.count.delete(handler);
}

export function onChatError(handler: ErrorHandler): () => void {
  handlers.error.add(handler);
  return () => handlers.error.delete(handler);
}

export function onConnectionChange(handler: ConnectionHandler): () => void {
  handlers.connection.add(handler);
  return () => handlers.connection.delete(handler);
}
