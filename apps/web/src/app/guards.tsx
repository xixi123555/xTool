import { useEffect } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';

import { saveLoginRedirect } from '../shared/lib/redirect';
import { useAuthStore } from '../shared/store/auth';

export function RequireAuth() {
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  const location = useLocation();
  const authenticated = Boolean(user && token);

  useEffect(() => {
    if (!authenticated) {
      saveLoginRedirect(`${location.pathname}${location.search}${location.hash}`);
    }
  }, [authenticated, location]);

  if (!authenticated) return <Navigate to="/login" replace />;
  return <Outlet />;
}

export function PublicOnly() {
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  if (user && token) return <Navigate to="/bookkeeping" replace />;
  return <Outlet />;
}

/** 只有白名单账号能进记账：没权限的账号直接送去待办，页面和接口都不给数据 */
export function RequireBookkeeping() {
  const user = useAuthStore((state) => state.user);
  if (user && user.permissions?.bookkeeping === false) return <Navigate to="/todo" replace />;
  return <Outlet />;
}

/** 首页跳转：有记账权限进记账，否则进待办 */
export function HomeRedirect() {
  const user = useAuthStore((state) => state.user);
  const to = user?.permissions?.bookkeeping === false ? '/todo' : '/bookkeeping';
  return <Navigate to={to} replace />;
}

/** 需要正式账号的页面（翻译、网页阅读等） */
export function RequireMember() {
  const user = useAuthStore((state) => state.user);
  if (user?.user_type === 'guest') return <Navigate to="/tools" replace />;
  return <Outlet />;
}
