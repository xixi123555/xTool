import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';

import { AppLayout } from '../shared/layout/AppLayout';
import { PageLoading } from '../shared/ui/Page';
import {
  HomeRedirect,
  LoginRedirect,
  RequireAuth,
  RequireBookkeeping,
  RequireMember,
} from './guards';

const BookkeepingPage = lazy(() =>
  import('../features/bookkeeping/BookkeepingPage').then((module) => ({
    default: module.BookkeepingPage,
  })),
);
const TodoPage = lazy(() =>
  import('../features/todo/TodoPage').then((module) => ({ default: module.TodoPage })),
);
const ToolsPage = lazy(() =>
  import('../features/tools/ToolsPage').then((module) => ({ default: module.ToolsPage })),
);
const AppDownloadPage = lazy(() =>
  import('../features/apps/AppDownloadPage').then((module) => ({
    default: module.AppDownloadPage,
  })),
);
const JsonPage = lazy(() =>
  import('../features/tools/json/JsonPage').then((module) => ({ default: module.JsonPage })),
);
const DiffPage = lazy(() =>
  import('../features/tools/diff/DiffPage').then((module) => ({ default: module.DiffPage })),
);
const TranslatePage = lazy(() =>
  import('../features/tools/translate/TranslatePage').then((module) => ({
    default: module.TranslatePage,
  })),
);
const ReaderPage = lazy(() =>
  import('../features/tools/reader/ReaderPage').then((module) => ({ default: module.ReaderPage })),
);
const VideoPage = lazy(() =>
  import('../features/tools/video/VideoPage').then((module) => ({ default: module.VideoPage })),
);
const StockPage = lazy(() =>
  import('../features/tools/stock/StockPage').then((module) => ({ default: module.StockPage })),
);
const CodePage = lazy(() =>
  import('../features/code-assistant/CodePage').then((module) => ({ default: module.CodePage })),
);
const XiangqiPage = lazy(() =>
  import('../features/games/xiangqi/XiangqiPage').then((module) => ({
    default: module.XiangqiPage,
  })),
);
const XiangqiOnlinePage = lazy(() =>
  import('../features/games/xiangqi/XiangqiOnlinePage').then((module) => ({
    default: module.XiangqiOnlinePage,
  })),
);
const SettingsPage = lazy(() =>
  import('../features/settings/SettingsPage').then((module) => ({ default: module.SettingsPage })),
);

export function AppRouter() {
  return (
    <Suspense fallback={<PageLoading />}>
      <Routes>
        <Route path="/login" element={<LoginRedirect />} />

        <Route element={<RequireAuth />}>
          <Route element={<AppLayout />}>
            <Route index element={<HomeRedirect />} />
            <Route element={<RequireBookkeeping />}>
              <Route path="/bookkeeping" element={<BookkeepingPage />} />
            </Route>
            <Route path="/todo" element={<TodoPage />} />

            <Route path="/ai/code" element={<CodePage />} />

            <Route path="/tools" element={<ToolsPage />} />
            <Route path="/apps" element={<AppDownloadPage />} />
            <Route path="/tools/json" element={<JsonPage />} />
            <Route path="/tools/diff" element={<DiffPage />} />
            <Route path="/tools/video" element={<VideoPage />} />
            <Route path="/tools/stock" element={<StockPage />} />
            <Route path="/games/xiangqi" element={<XiangqiPage />} />
            <Route path="/games/xiangqi/online" element={<XiangqiOnlinePage />} />

            <Route element={<RequireMember />}>
              <Route path="/tools/translate" element={<TranslatePage />} />
              <Route path="/tools/reader" element={<ReaderPage />} />
            </Route>

            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<HomeRedirect />} />
          </Route>
        </Route>
      </Routes>
    </Suspense>
  );
}
