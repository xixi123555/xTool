/**
 * 应用下载页的数据请求与资源地址。
 * 图标与下载链接直接走服务端公开接口，下载由浏览器原生处理。
 */
import type { DownloadableApp } from '@xtool/shared';

import { API_BASE_URL, get } from '../../shared/lib/http';

interface AppsResponse {
  success: boolean;
  apps: DownloadableApp[];
}

export async function fetchDownloadableApps(): Promise<DownloadableApp[]> {
  const data = await get<AppsResponse>('/apps');
  return Array.isArray(data.apps) ? data.apps : [];
}

/** 图标地址带上图标文件名版本，更换图标后不会命中旧缓存 */
export function appIconUrl(app: DownloadableApp): string | null {
  if (!app.icon_version) return null;
  return `${API_BASE_URL}/apps/${app.id}/icon?v=${encodeURIComponent(app.icon_version)}`;
}

export function appPackageDownloadUrl(appId: number, packageId: number): string {
  return `${API_BASE_URL}/apps/${appId}/packages/${packageId}/download`;
}
