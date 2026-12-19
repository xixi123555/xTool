import type { UserSummary } from '@xtool/shared';
import { create } from 'zustand';

import { getCurrentUser } from '../api/auth';

/**
 * 登录态只保存在服务端会话里（HttpOnly Cookie），前端不存任何 Token。
 * 进入应用时向 /api/auth/me 查询当前用户；未登录就整页去账号中心统一登录。
 */
interface AuthState {
  user: UserSummary | null;
  /** 登录了账号中心但没有 xTool 权限 */
  forbidden: boolean;
  /** 首次会话查询完成前保持 false，避免把已登录用户误送去登录 */
  ready: boolean;
  loadSession: () => Promise<void>;
  setUser: (user: UserSummary | null) => void;
}

/** 清理旧版本留在浏览器里的本地登录信息，避免继续被脚本读到 */
function clearLegacyStorage(): void {
  try {
    localStorage.removeItem('xtool_token');
    localStorage.removeItem('xtool_user');
    localStorage.removeItem('xtool_remember_password');
    sessionStorage.removeItem('xtool_login_redirect');
  } catch {
    // 隐私模式下存储不可用不影响登录
  }
}

let loading: Promise<void> | null = null;

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  forbidden: false,
  ready: false,
  loadSession: () => {
    if (loading) return loading;
    clearLegacyStorage();
    loading = getCurrentUser()
      .then((result) =>
        set({ user: result.user ?? null, forbidden: Boolean(result.forbidden), ready: true }),
      )
      .catch(() => set({ user: null, ready: true }))
      .finally(() => {
        loading = null;
      });
    return loading;
  },
  setUser: (user) => set({ user }),
}));

export function isGuest(user: UserSummary | null): boolean {
  return user?.user_type === 'guest';
}

/** 整页跳到自己的 /auth/login（SDK 路由），再进账号中心统一登录页 */
export function goToLogin(returnTo?: string): void {
  const target =
    returnTo ?? `${window.location.pathname}${window.location.search}${window.location.hash}`;
  window.location.assign(`/auth/login?returnTo=${encodeURIComponent(target)}`);
}

/** 退出必须走 SDK 的 POST /auth/logout，结束账号中心 SSO 会话 */
export function signOut(): void {
  const form = document.createElement('form');
  form.method = 'post';
  form.action = '/auth/logout';
  document.body.appendChild(form);
  form.submit();
}
