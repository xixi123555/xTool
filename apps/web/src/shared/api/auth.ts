import type { UserSummary } from '@xtool/shared';

import { get } from '../lib/http';

/** 账号中心地址，用于个人信息里的“在账号中心管理”入口 */
export const ACCOUNT_CENTER_URL =
  import.meta.env.VITE_ACCOUNT_CENTER_URL ?? 'https://www.tthh.top/user';

export interface CurrentUserResponse {
  success: boolean;
  user: UserSummary | null;
  /** 已登录账号中心，但该账号没有 xTool 的访问角色 */
  forbidden?: boolean;
}

/** 当前登录用户由服务端会话 Cookie 决定；未登录时 user 为 null */
export function getCurrentUser(): Promise<CurrentUserResponse> {
  return get<CurrentUserResponse>('/auth/me');
}
