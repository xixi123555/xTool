import { Outlet } from 'react-router-dom';

import { useAppFreshness } from '../hooks/useAppFreshness';
import { MobileTabBar, MobileTopBar } from './MobileTabBar';
import { Sidebar } from './Sidebar';

export function AppLayout() {
  const stale = useAppFreshness();
  return (
    <div className="flex h-[100dvh] overflow-hidden bg-canvas">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileTopBar />
        <main className="min-h-0 flex-1 overflow-hidden">
          <Outlet />
        </main>
        <MobileTabBar />
      </div>

      {stale && (
        <button
          type="button"
          className="btn-primary fixed bottom-20 right-4 z-50 shadow-pop"
          onClick={() => window.location.reload()}
        >
          页面已更新，点此刷新
        </button>
      )}
    </div>
  );
}
