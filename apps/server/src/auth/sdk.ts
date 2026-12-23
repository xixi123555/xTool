/**
 * 从独立用户系统仓库（packages/auth-sdk/src/index.ts）整体拷入的 BFF SDK。
 * 它实现 OIDC 授权码 + PKCE、服务端会话、退出、back-channel logout 与内部会话撤销钩子；
 * 保持与账号中心契约一致，除这里的中文注释外不要顺手改写实现。
 */
import crypto from 'node:crypto';
import express, {
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
  type Router,
} from 'express';
import cookieParser from 'cookie-parser';
import {
  ClientSecretBasic,
  allowInsecureRequests,
  authorizationCodeGrant,
  buildAuthorizationUrl,
  buildEndSessionUrl,
  calculatePKCECodeChallenge,
  discovery,
  randomPKCECodeVerifier,
  randomState,
  type Configuration,
} from 'openid-client';
import { createRemoteJWKSet, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';

export interface AuthUser {
  sub: string;
  username: string;
  nickname: string;
  avatar: string;
  email?: string;
  emailVerified?: boolean;
  roles: string[];
}

export interface AuthSession {
  sub: string;
  sid: string | null;
  idToken: string;
  claims: JWTPayload;
  user: AuthUser;
  createdAt: number;
  expiresAt: number;
}

export interface AuthClientOptions {
  issuer: string;
  authCenterUrl: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  postLogoutRedirectUri: string;
  scope?: string;
  resource?: string;
  apiAudience?: string;
  cookiePrefix: string;
  cookieSecret: string;
  internalHookSecret: string;
  sessionTtlMs?: number;
  appName?: string;
}

export interface AuthClient {
  router: Router;
  getSession(req: Request): AuthSession | undefined;
  optionalUser: RequestHandler;
  requirePageAuth(requiredRoles?: string[]): RequestHandler;
  requireApiAuth(requiredRoles?: string[]): RequestHandler;
  sessionCookieName: string;
  revokeUserSessions(sub: string): number;
}

interface PendingAuthorization {
  state: string;
  nonce: string;
  codeVerifier: string;
  returnTo: string;
  resource: string | null;
  createdAt: number;
}

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

function randomBase64Url(bytes = 24): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

function hasControlCharacters(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

export function safeReturnTo(raw: unknown, fallback = '/'): string {
  if (typeof raw !== 'string') return fallback;
  const value = raw.trim();
  if (!value || value.length > 2000) return fallback;
  if (!value.startsWith('/') || value.startsWith('//')) return fallback;
  if (value.includes('\\') || hasControlCharacters(value)) return fallback;
  if (/^\/%2f/i.test(value) || /^\/%5c/i.test(value)) return fallback;
  return value;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function errorPage(title: string, message: string, homeHref: string): string {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title><style>body{font-family:system-ui,sans-serif;background:#f4f6fa;color:#172033;margin:0;min-height:100vh;display:grid;place-items:center;padding:24px}main{max-width:520px;background:#fff;border:1px solid #dfe4ec;border-radius:14px;padding:32px;box-shadow:0 14px 40px rgba(23,32,51,.07)}h1{margin-top:0;font-size:24px}p{color:#667085;line-height:1.6}a{color:#3056d3;text-underline-offset:3px}</style></head><body><main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p><p><a href="${escapeHtml(homeHref)}">返回应用</a></p></main></body></html>`;
}

function resolveAvatar(raw: unknown, issuer: string): string {
  if (typeof raw !== 'string' || raw.length === 0) return '';
  if (raw.startsWith('https://') || raw.startsWith('http://')) return raw;
  if (raw.startsWith('/')) {
    try {
      return new URL(raw, new URL(issuer).origin).href;
    } catch {
      return raw;
    }
  }
  return '';
}

/**
 * Small BFF helper: OIDC Authorization Code + PKCE, server-side session, logout and
 * back-channel logout. The app never handles provider tokens in the browser.
 */
export function createAuthClient(options: AuthClientOptions): AuthClient {
  const router = express.Router();
  const prefix = options.cookiePrefix.replace(/[^a-z0-9_-]/gi, '-');
  const pendingCookieName = `${prefix}_oidc`;
  const sessionCookieName = `${prefix}_sid`;
  const secureCookies = options.redirectUri.startsWith('https://');
  const sessionTtlMs = options.sessionTtlMs ?? 8 * 60 * 60 * 1000;
  const sessions = new Map<string, AuthSession>();
  const backchannelPath = '/auth/backchannel-logout';

  let discoveryPromise: Promise<{ config: Configuration; jwks: JWTVerifyGetKey }> | undefined;

  const getOidc = () => {
    if (!discoveryPromise) {
      discoveryPromise = (async () => {
        const issuer = new URL(options.issuer);
        const execute = issuer.protocol === 'http:' ? [allowInsecureRequests] : [];
        const config = await discovery(
          issuer,
          options.clientId,
          options.clientSecret,
          ClientSecretBasic(options.clientSecret),
          { execute, timeout: 5 },
        );
        const jwksUri = config.serverMetadata().jwks_uri;
        if (!jwksUri) throw new Error('Authorization server did not publish jwks_uri');
        return { config, jwks: createRemoteJWKSet(new URL(jwksUri)) };
      })().catch((error) => {
        discoveryPromise = undefined;
        throw error;
      });
    }
    return discoveryPromise;
  };

  const clearSession = (req: Request, res: Response): AuthSession | undefined => {
    const id = req.signedCookies?.[sessionCookieName];
    if (typeof id !== 'string') return undefined;
    const existing = sessions.get(id);
    sessions.delete(id);
    res.clearCookie(sessionCookieName, { path: '/' });
    return existing;
  };

  const toSession = (
    claims: JWTPayload,
    accessPayload: JWTPayload | undefined,
    idToken: string,
  ): AuthSession => {
    const allowedPrefix = `${options.clientId}.`;
    const rawRoles = accessPayload?.roles;
    let roles: string[] = Array.isArray(rawRoles)
      ? rawRoles
          .filter((role): role is string => typeof role === 'string')
          .filter((role) => role.startsWith(allowedPrefix))
      : [];
    if (roles.length === 0) {
      // Keycloak 默认的 resource_access 结构作为后备；稳定契约仍优先取 roles。
      const resourceAccess = accessPayload?.resource_access as
        Record<string, { roles?: unknown }> | undefined;
      const keycloakRoles = resourceAccess?.[options.clientId]?.roles;
      if (Array.isArray(keycloakRoles)) {
        roles = keycloakRoles
          .filter((role): role is string => typeof role === 'string')
          .map((role) => (role.startsWith(allowedPrefix) ? role : `${allowedPrefix}${role}`));
      }
    }
    const nickname = typeof claims.nickname === 'string' ? claims.nickname : '';
    const username = typeof claims.preferred_username === 'string' ? claims.preferred_username : '';
    const user: AuthUser = {
      sub: String(claims.sub ?? ''),
      username,
      nickname: nickname || username,
      avatar: resolveAvatar(claims.picture, options.issuer),
      ...(typeof claims.email === 'string' ? { email: claims.email } : {}),
      ...(typeof claims.email_verified === 'boolean'
        ? { emailVerified: claims.email_verified }
        : {}),
      roles,
    };
    return {
      sub: user.sub,
      sid: typeof claims.sid === 'string' ? claims.sid : null,
      idToken,
      claims,
      user,
      createdAt: Date.now(),
      expiresAt: Date.now() + sessionTtlMs,
    };
  };

  const getSession = (req: Request): AuthSession | undefined => {
    const id = req.signedCookies?.[sessionCookieName];
    if (typeof id !== 'string') return undefined;
    const current = sessions.get(id);
    if (!current) return undefined;
    if (current.expiresAt <= Date.now()) {
      sessions.delete(id);
      return undefined;
    }
    return current;
  };

  const revokeUserSessions = (sub: string): number => {
    let revoked = 0;
    for (const [key, session] of sessions) {
      if (session.sub !== sub) continue;
      sessions.delete(key);
      revoked += 1;
    }
    return revoked;
  };

  const redirectToLogin = (_req: Request, res: Response, returnTo: string) => {
    res.redirect(302, `/auth/login?returnTo=${encodeURIComponent(returnTo)}`);
  };

  router.use(cookieParser(options.cookieSecret));

  // Keycloak 管理员的“退出全部会话 / 重置密码”不会向应用发标准的 back-channel
  // logout 事件。账号中心在结束 IdP 会话后，用 HMAC 签名调用这个内部钩子撤销
  // 各应用 BFF 中的旧会话；共享密钥只在服务端之间使用。
  router.post(
    '/auth/revoke-sessions',
    express.json({ limit: '8kb' }),
    (req: Request, res: Response) => {
      const body = (req.body ?? {}) as { sub?: unknown; ts?: unknown };
      const sub = typeof body.sub === 'string' ? body.sub : '';
      const ts = Number(body.ts);
      const supplied = req.get('x-internal-signature') ?? '';
      if (!sub || !Number.isFinite(ts) || Math.abs(Date.now() - ts) > 60_000) {
        res.status(403).json({ error: 'invalid_request' });
        return;
      }
      const expected = crypto
        .createHmac('sha256', options.internalHookSecret)
        .update(`${sub}.${ts}`)
        .digest('hex');
      const expectedBuffer = Buffer.from(expected);
      const suppliedBuffer = Buffer.from(supplied);
      if (
        expectedBuffer.length !== suppliedBuffer.length ||
        !crypto.timingSafeEqual(expectedBuffer, suppliedBuffer)
      ) {
        res.status(403).json({ error: 'invalid_signature' });
        return;
      }
      res.json({ ok: true, revoked: revokeUserSessions(sub) });
    },
  );

  router.get('/auth/login', async (req: Request, res: Response) => {
    try {
      const { config } = await getOidc();
      const returnTo = safeReturnTo(req.query.returnTo, '/');
      const state = randomState();
      const nonce = randomBase64Url(24);
      const codeVerifier = randomPKCECodeVerifier();
      const codeChallenge = await calculatePKCECodeChallenge(codeVerifier);
      const pending: PendingAuthorization = {
        state,
        nonce,
        codeVerifier,
        returnTo,
        resource: options.resource ?? null,
        createdAt: Date.now(),
      };
      res.cookie(pendingCookieName, Buffer.from(JSON.stringify(pending)).toString('base64url'), {
        httpOnly: true,
        sameSite: 'lax',
        secure: secureCookies,
        signed: true,
        path: '/',
        maxAge: 10 * 60 * 1000,
      });
      const parameters: Record<string, string> = {
        redirect_uri: options.redirectUri,
        scope: options.scope ?? 'openid profile email',
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
        state,
        nonce,
      };
      if (options.resource) parameters.resource = options.resource;
      if (req.query.prompt === 'login') parameters.prompt = 'login';
      const url = buildAuthorizationUrl(config, parameters);
      // 统一登录页由账号中心的体验层提供；授权码流程本身仍由 Keycloak 完成。
      // 账号中心可能挂在子路径（例如 /user），不能把地址写死成站点根下的 /login。
      const loginPage = new URL(`${options.authCenterUrl.replace(/\/+$/, '')}/login`);
      loginPage.searchParams.set('continue', url.href);
      res.redirect(302, loginPage.href);
    } catch (error) {
      console.error('OIDC discovery/login start failed:', (error as Error).message);
      res
        .status(503)
        .type('html')
        .send(
          errorPage(
            '登录服务暂时不可用',
            '当前无法连接到账号中心，请稍后重试。你仍可返回应用继续使用免登录功能。',
            '/',
          ),
        );
    }
  });

  router.get('/auth/callback', async (req: Request, res: Response) => {
    const rawPending = req.signedCookies?.[pendingCookieName];
    res.clearCookie(pendingCookieName, { path: '/' });
    let pending: PendingAuthorization | undefined;
    try {
      pending = rawPending
        ? (JSON.parse(
            Buffer.from(rawPending, 'base64url').toString('utf8'),
          ) as PendingAuthorization)
        : undefined;
    } catch {
      pending = undefined;
    }
    if (!pending || Date.now() - pending.createdAt > 15 * 60 * 1000) {
      res
        .status(400)
        .type('html')
        .send(errorPage('登录请求已失效', '请返回应用重新点击登录。', '/'));
      return;
    }
    try {
      const { config, jwks } = await getOidc();
      // Keep the registered redirect URI when the BFF is mounted under a path prefix
      // (for example /crm behind a reverse proxy). A leading-slash request path would
      // otherwise be resolved against the origin and drop that prefix.
      const currentUrl = new URL(options.redirectUri);
      currentUrl.search = new URL(req.originalUrl, options.redirectUri).search;
      const tokens = await authorizationCodeGrant(
        config,
        currentUrl,
        {
          pkceCodeVerifier: pending.codeVerifier,
          expectedState: pending.state,
          expectedNonce: pending.nonce,
          idTokenExpected: true,
        },
        pending.resource ? { resource: pending.resource } : undefined,
      );
      const claims = tokens.claims();
      if (!claims || typeof claims.sub !== 'string') throw new Error('No verified ID Token claims');
      let accessPayload: JWTPayload | undefined;
      if (options.apiAudience) {
        if (!tokens.access_token)
          throw new Error('Authorization server did not return an access token');
        const verified = await jwtVerify(tokens.access_token, jwks, {
          issuer: options.issuer,
          audience: options.apiAudience,
        });
        accessPayload = verified.payload;
      }
      const session = toSession(claims, accessPayload, tokens.id_token ?? '');
      const sessionId = randomBase64Url(32);
      sessions.set(sessionId, session);
      res.cookie(sessionCookieName, sessionId, {
        httpOnly: true,
        sameSite: 'lax',
        secure: secureCookies,
        signed: true,
        path: '/',
        maxAge: sessionTtlMs,
      });
      res.redirect(303, pending.returnTo);
    } catch (error) {
      const detail = error as Error & {
        cause?: { error?: string; error_description?: string; status?: number; message?: string };
      };
      console.error(
        'OIDC callback failed:',
        detail.message,
        detail.cause?.status ?? '',
        detail.cause?.error ?? '',
        detail.cause?.error_description ?? detail.cause?.message ?? '',
      );
      res
        .status(400)
        .type('html')
        .send(errorPage('登录未完成', '无法校验本次登录回调。请返回应用后重新点击登录。', '/'));
    }
  });

  router.post(
    '/auth/logout',
    express.urlencoded({ extended: false }),
    async (req: Request, res: Response) => {
      const existing = clearSession(req, res);
      if (!existing) {
        res.redirect(303, options.postLogoutRedirectUri);
        return;
      }
      try {
        const { config } = await getOidc();
        const url = buildEndSessionUrl(config, {
          id_token_hint: existing.idToken,
          post_logout_redirect_uri: options.postLogoutRedirectUri,
        });
        res.redirect(303, url.href);
      } catch (error) {
        console.error('OIDC logout failed:', (error as Error).message);
        res.redirect(303, options.postLogoutRedirectUri);
      }
    },
  );

  router.post(
    backchannelPath,
    express.urlencoded({ extended: false }),
    async (req: Request, res: Response) => {
      const logoutToken = (req.body as { logout_token?: unknown } | undefined)?.logout_token;
      if (typeof logoutToken !== 'string') {
        res.status(400).json({ error: 'invalid_request' });
        return;
      }
      try {
        const { jwks } = await getOidc();
        const verified = await jwtVerify(logoutToken, jwks, {
          issuer: options.issuer,
          audience: options.clientId,
        });
        const payload = verified.payload;
        const events = payload.events as Record<string, unknown> | undefined;
        if (
          !events ||
          !Object.hasOwn(events, 'http://schemas.openid.net/event/backchannel-logout')
        ) {
          throw new Error('Missing backchannel logout event');
        }
        const sid = typeof payload.sid === 'string' ? payload.sid : undefined;
        const sub = typeof payload.sub === 'string' ? payload.sub : undefined;
        if (!sid && !sub) throw new Error('Missing sid and sub');
        for (const [key, session] of sessions) {
          if ((sid && session.sid === sid) || (sub && session.sub === sub)) {
            sessions.delete(key);
          }
        }
        res.status(200).set('Cache-Control', 'no-store').end();
      } catch (error) {
        console.error('Back-channel logout rejected:', (error as Error).message);
        res.status(400).json({ error: 'invalid_request' });
      }
    },
  );

  const optionalUser: RequestHandler = (req, _res, next) => {
    (req as Request & { authSession?: AuthSession }).authSession = getSession(req);
    next();
  };

  const requirePageAuth =
    (requiredRoles: string[] = []): RequestHandler =>
    (req: Request, res: Response, next: NextFunction) => {
      const session = getSession(req);
      if (!session) {
        redirectToLogin(req, res, safeReturnTo(req.originalUrl, '/'));
        return;
      }
      if (
        requiredRoles.length > 0 &&
        !requiredRoles.every((role) => session.user.roles.includes(role))
      ) {
        res
          .status(403)
          .type('html')
          .send(
            errorPage(
              '没有访问权限',
              `当前账号没有访问这个页面所需的权限。${options.appName ? `请检查你在「${options.appName}」中的角色。` : ''}`,
              '/',
            ),
          );
        return;
      }
      (req as Request & { authSession?: AuthSession }).authSession = session;
      next();
    };

  const requireApiAuth =
    (requiredRoles: string[] = []): RequestHandler =>
    (req: Request, res: Response, next: NextFunction) => {
      const session = getSession(req);
      if (!session) {
        res.status(401).json({ error: 'login_required', message: '需要登录' });
        return;
      }
      if (
        requiredRoles.length > 0 &&
        !requiredRoles.every((role) => session.user.roles.includes(role))
      ) {
        res.status(403).json({ error: 'forbidden', message: '没有权限' });
        return;
      }
      (req as Request & { authSession?: AuthSession }).authSession = session;
      next();
    };

  return {
    router,
    getSession,
    optionalUser,
    requirePageAuth,
    requireApiAuth,
    sessionCookieName,
    revokeUserSessions,
  };
}

export function secondsSinceEpoch(): number {
  return nowSeconds();
}
