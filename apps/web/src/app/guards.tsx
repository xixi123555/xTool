import { useEffect } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';

import { goToLogin, isGuest, signOut, useAuthStore } from '../shared/store/auth';
import { PageLoading } from '../shared/ui/Page';

/**
 * 未登录时整页跳到 /auth/login?returnTo=<当前地址>，由账号中心完成登录后原路返回。
 * 这里不能用前端路由跳转：/auth/* 是后端 SDK 路由，需要浏览器真正发起请求。
 */
export function RequireAuth() {
  const user = useAuthStore((state) => state.user);
  const forbidden = useAuthStore((state) => state.forbidden);
  const ready = useAuthStore((state) => state.ready);
  const location = useLocation();
  const target = `${location.pathname}${location.search}${location.hash}`;

  useEffect(() => {
    if (ready && !user && !forbidden) goToLogin(target);
  }, [ready, user, forbidden, target]);

  if (ready && !user && forbidden) return <NoAccess />;
  if (!ready || !user) return <PageLoading />;
  return <Outlet />;
}

/** 账号中心登录成功但没有被授予 xTool 访问角色时的提示页 */
function NoAccess() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-canvas p-6">
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-8 text-center shadow-card">
        <h1 className="text-xl font-semibold text-fg">这个账号还没有 xTool 的访问权限</h1>
        <p className="mt-3 text-sm leading-6 text-subtle">
          请换一个已开通权限的账号登录，或联系管理员。
        </p>
        <div className="mt-6 flex justify-center">
          <button type="button" className="btn-primary" onClick={() => signOut()}>
            换一个账号
          </button>
        </div>
      </div>
    </div>
  );
}

/** 旧 /login 书签：统一去账号中心登录，登录后回首页 */
export function LoginRedirect() {
  const forbidden = useAuthStore((state) => state.forbidden);
  const ready = useAuthStore((state) => state.ready);
  useEffect(() => {
    if (ready && !forbidden) goToLogin('/');
  }, [ready, forbidden]);
  if (forbidden) return <NoAccess />;
  return <PageLoading />;
}

/** 只有白名单账号能进记账：没权限的账号直接送去待办，页面和接口都不给数据 */
export function RequireBookkeeping() {
  const user = useAuthStore((state) => state.user);
  if (user && (isGuest(user) || user.permissions?.bookkeeping === false)) {
    return <Navigate to="/todo" replace />;
  }
  return <Outlet />;
}

/** 首页跳转：有记账权限进记账，否则进待办 */
export function HomeRedirect() {
  const user = useAuthStore((state) => state.user);
  const to = isGuest(user) || user?.permissions?.bookkeeping === false ? '/todo' : '/bookkeeping';
  return <Navigate to={to} replace />;
}

/** 需要正式账号的页面（翻译、网页阅读等） */
export function RequireMember() {
  const user = useAuthStore((state) => state.user);
  if (user?.user_type === 'guest') return <Navigate to="/tools" replace />;
  return <Outlet />;
}
