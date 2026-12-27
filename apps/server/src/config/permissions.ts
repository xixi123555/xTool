/**
 * 功能可见性白名单。
 *
 * 记账只开放给指定账号：名单从 BOOKKEEPING_ALLOWED_USERS 读取，
 * 逗号分隔，支持用户名或用户 id（Keycloak sub，忽略大小写）；留空表示不限制。
 * 用户系统切换后生产名单使用两个 Keycloak sub，不再使用旧的数字 id。
 */
import type { UserSummary } from '@xtool/shared';

interface Identity {
  id: string;
  username: string;
  user_type?: string;
}

function parseList(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

/** 允许使用记账的账号（用户名或 id） */
export function bookkeepingAllowedUsers(): string[] {
  return parseList(process.env.BOOKKEEPING_ALLOWED_USERS);
}

/** 这个账号能不能用记账：路人身份一律不能用；白名单为空时其余账号不限制 */
export function canUseBookkeeping(user: Identity | null | undefined): boolean {
  if (!user) return false;
  if (user.user_type === 'guest') return false;
  const allowed = bookkeepingAllowedUsers();
  if (allowed.length === 0) return true;
  return allowed.includes(String(user.id)) || allowed.includes(user.username.toLowerCase());
}

/** 下发给前端的用户信息：带上功能权限，前端据此隐藏菜单和路由 */
export function toPublicUser(user: {
  id: string;
  username: string;
  email?: string | null;
  avatar?: string | null;
  user_type: string;
}): UserSummary {
  return {
    id: user.id,
    username: user.username,
    email: user.email ?? null,
    avatar: user.avatar ?? null,
    user_type: user.user_type as UserSummary['user_type'],
    permissions: { bookkeeping: canUseBookkeeping(user) },
  };
}
