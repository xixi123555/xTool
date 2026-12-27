/**
 * 账号中心（独立用户系统）的 BFF 客户端。
 *
 * 登录、注册、找回密码、SSO 与退出全部由账号中心 + Keycloak 完成；
 * xTool 只保存服务端会话，浏览器拿到的是 HttpOnly 的签名 Cookie。
 * 业务数据的用户外键统一使用 Keycloak 的 sub（见 users.id）。
 */
import 'dotenv/config';
import cookieParser from 'cookie-parser';
import type { Request, Response } from 'express';

import { createAuthClient, type AuthSession } from './sdk.js';
import { xtoolUserTypeFromRoles, type XtoolUserType } from './roles.js';

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`缺少环境变量 ${name}：xTool 已接入独立用户系统，请按 README 配置账号中心参数`);
  }
  return value;
}

export const XTOOL_CLIENT_ID = process.env.XTOOL_CLIENT_ID?.trim() || 'xtool-web';
/** 账号中心里 xTool 应用的角色；只有被显式授予该角色的账号才能使用 xTool */
export const XTOOL_MEMBER_ROLE = `${XTOOL_CLIENT_ID}.member`;
/** 账号中心“路人身份登录”授予的受限角色 */
export const XTOOL_GUEST_ROLE = `${XTOOL_CLIENT_ID}.guest`;
export const XTOOL_WEB_URL = requiredEnv('XTOOL_WEB_URL').replace(/\/+$/, '');
export const AUTH_CENTER_URL = requiredEnv('AUTH_CENTER_URL').replace(/\/+$/, '');
export const XTOOL_COOKIE_SECRET = requiredEnv('XTOOL_COOKIE_SECRET');

export const auth = createAuthClient({
  issuer: requiredEnv('OIDC_ISSUER'),
  authCenterUrl: AUTH_CENTER_URL,
  clientId: XTOOL_CLIENT_ID,
  clientSecret: requiredEnv('XTOOL_CLIENT_SECRET'),
  redirectUri: `${XTOOL_WEB_URL}/auth/callback`,
  postLogoutRedirectUri: `${AUTH_CENTER_URL}/logged-out?app=${XTOOL_CLIENT_ID}`,
  scope: 'openid profile email',
  apiAudience: process.env.XTOOL_API_AUDIENCE?.trim() || 'xtool-api',
  cookiePrefix: 'xtool',
  cookieSecret: XTOOL_COOKIE_SECRET,
  internalHookSecret: requiredEnv('INTERNAL_HOOK_SECRET'),
  sessionTtlMs: Number(process.env.XTOOL_SESSION_TTL_MS ?? 7 * 24 * 60 * 60 * 1000),
  appName: 'xTool',
});

const parseCookies = cookieParser(XTOOL_COOKIE_SECRET);

/**
 * socket.io 握手没有经过 Express 中间件，这里用同一份签名密钥解析 Cookie。
 * 只做解析和验签，会话是否存在仍由 SDK 的内存会话表判定。
 */
export function getSessionFromCookieHeader(
  cookieHeader: string | undefined,
): AuthSession | undefined {
  if (!cookieHeader) return undefined;
  const request = { headers: { cookie: cookieHeader } } as unknown as Request;
  parseCookies(request, {} as Response, () => undefined);
  return auth.getSession(request);
}

/**
 * 当前会话在 xTool 的身份：正式成员优先于路人角色。
 * 一个账号同时有 member 和 guest 角色时按正常用户处理；都没有则无权进入 xTool。
 */
export function xtoolUserType(session: AuthSession | undefined): XtoolUserType | null {
  if (!session) return null;
  return xtoolUserTypeFromRoles(session.user.roles, XTOOL_CLIENT_ID);
}

/** 登录成功且拥有 xTool 成员或路人角色，才允许进入业务接口 */
export function hasXtoolAccess(session: AuthSession | undefined): boolean {
  return xtoolUserType(session) !== null;
}
