/**
 * 应用下载页的纯展示逻辑：安装包分组、架构与体积文案。
 */
import { APP_DOWNLOAD_PLATFORMS, type AppDownloadPlatform, type AppInstaller } from '@xtool/shared';

export interface InstallerGroup {
  platform: AppDownloadPlatform;
  items: AppInstaller[];
}

/**
 * 按固定的系统顺序分组，只返回确实有安装包的系统。
 * 同一系统内先展示最近上传的版本，同时间按格式名称排序，保证展示稳定。
 */
export function groupInstallersByPlatform(packages: AppInstaller[]): InstallerGroup[] {
  const byPlatform = new Map<AppDownloadPlatform, AppInstaller[]>();
  for (const pkg of packages) {
    const list = byPlatform.get(pkg.platform) ?? [];
    list.push(pkg);
    byPlatform.set(pkg.platform, list);
  }
  return APP_DOWNLOAD_PLATFORMS.flatMap((platform) => {
    const items = byPlatform.get(platform);
    if (!items || items.length === 0) return [];
    const sorted = [...items].sort((a, b) => {
      const timeDiff = Date.parse(b.created_at) - Date.parse(a.created_at);
      if (Number.isFinite(timeDiff) && timeDiff !== 0) return timeDiff;
      return a.format.localeCompare(b.format) || a.id - b.id;
    });
    return [{ platform, items: sorted }];
  });
}

/** 把常见的架构别名转成用户容易理解的简短文案 */
export function architectureLabel(arch: string, platform: AppDownloadPlatform): string {
  const key = arch.trim().toLowerCase();
  if (!key) return '';
  if (platform === 'macos') {
    if (['arm64', 'aarch64', 'apple-silicon'].includes(key)) return 'Apple 芯片';
    if (['x64', 'x86_64', 'amd64', 'intel'].includes(key)) return 'Intel';
  }
  if (['x64', 'x86_64', 'amd64'].includes(key)) return 'x64';
  if (['arm64', 'aarch64'].includes(key)) return 'arm64';
  return arch.trim();
}

/** 二进制体积转成简洁易读的文案（KB / MB / GB） */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    const mb = bytes / 1024 / 1024;
    return `${mb >= 100 ? Math.round(mb) : mb.toFixed(1).replace(/\.0$/, '')} MB`;
  }
  const gb = bytes / 1024 / 1024 / 1024;
  return `${gb.toFixed(2).replace(/\.?0+$/, '')} GB`;
}
