import { PackageOpen, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { DownloadableApp } from '@xtool/shared';

import { errorMessage } from '../../shared/lib/http';
import { EmptyState, Page, PageHeader, Spinner } from '../../shared/ui/Page';

import { AppCard } from './AppCard';
import { fetchDownloadableApps } from './api';

export function AppDownloadPage() {
  const [apps, setApps] = useState<DownloadableApp[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setApps(await fetchDownloadableApps());
    } catch (err) {
      setError(errorMessage(err, '应用列表加载失败，请稍后重试'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Page>
      <PageHeader title="应用下载" description="选择适合你设备的应用，下载并安装。" />

      {loading && (
        <div className="card">
          <Spinner className="py-20" />
        </div>
      )}

      {!loading && error && (
        <div className="card p-4 md:p-6">
          <EmptyState
            icon={<PackageOpen className="h-8 w-8" />}
            title="应用列表没有加载成功"
            description={error}
            action={
              <button type="button" className="btn btn-secondary" onClick={() => void load()}>
                <RefreshCw className="h-4 w-4" />
                重新加载
              </button>
            }
          />
        </div>
      )}

      {!loading && !error && apps.length === 0 && (
        <div className="card p-4 md:p-6">
          <EmptyState
            icon={<PackageOpen className="h-8 w-8" />}
            title="还没有可下载的应用"
            description="应用上架后会出现在这里。"
          />
        </div>
      )}

      {!loading && !error && apps.length > 0 && (
        <div className="space-y-4">
          {apps.map((app) => (
            <AppCard key={app.id} app={app} />
          ))}
        </div>
      )}
    </Page>
  );
}
