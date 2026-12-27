/**
 * 应用下载页的纯展示逻辑：安装包分组、架构与体积文案。
 */
import { APP_DOWNLOAD_PLATFORMS, type AppDownloadPlatform, type AppInstaller } from '@xtool/shared';

export interface InstallerGroup {
  platform: AppDownloadPlatform;
  items: AppInstaller[];
}

export interface InstallerVersionSplit {
  latest: InstallerGroup[];
  history: InstallerGroup[];
}

/**
 * 按固定的系统顺序分组，只返回确实有安装包的系统。
 * 同一系统内按上传时间倒序，同时间按格式名称排序，保证展示稳定。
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

interface ParsedVersion {
  core: string[];
  prerelease: string[];
}

/** 把版本号拆成「主版本段」与「预发布段」，构建元数据（+ 后面的内容）不参与比较 */
function parseVersion(version: string): ParsedVersion {
  const withoutBuild = version.split('+')[0] ?? '';
  const prereleaseAt = withoutBuild.indexOf('-');
  const core = prereleaseAt >= 0 ? withoutBuild.slice(0, prereleaseAt) : withoutBuild;
  const prerelease = prereleaseAt >= 0 ? withoutBuild.slice(prereleaseAt + 1) : '';
  return {
    core: core.split('.'),
    prerelease: prerelease ? prerelease.split('.') : [],
  };
}

function compareVersionIdentifier(left: string, right: string): number {
  const leftIsNumber = /^\d+$/.test(left);
  const rightIsNumber = /^\d+$/.test(right);
  if (leftIsNumber && rightIsNumber) return Number(left) - Number(right);
  if (leftIsNumber !== rightIsNumber) return leftIsNumber ? -1 : 1;
  return left.localeCompare(right);
}

/**
 * 按 semver 的优先级比较版本号：数字段逐段比较，正式版高于同号预发布版。
 * 非标准版本号也能得到稳定顺序，不会因为上传时间不同而把旧版当最新版。
 */
export function compareVersions(left: string, right: string): number {
  const leftVersion = parseVersion(left);
  const rightVersion = parseVersion(right);
  const coreLength = Math.max(leftVersion.core.length, rightVersion.core.length);
  for (let index = 0; index < coreLength; index += 1) {
    const diff = compareVersionIdentifier(
      leftVersion.core[index] ?? '0',
      rightVersion.core[index] ?? '0',
    );
    if (diff !== 0) return Math.sign(diff);
  }

  if (leftVersion.prerelease.length === 0 || rightVersion.prerelease.length === 0) {
    return Math.sign(rightVersion.prerelease.length - leftVersion.prerelease.length);
  }
  const prereleaseLength = Math.max(leftVersion.prerelease.length, rightVersion.prerelease.length);
  for (let index = 0; index < prereleaseLength; index += 1) {
    const leftPart = leftVersion.prerelease[index];
    const rightPart = rightVersion.prerelease[index];
    if (leftPart === undefined) return -1;
    if (rightPart === undefined) return 1;
    const diff = compareVersionIdentifier(leftPart, rightPart);
    if (diff !== 0) return Math.sign(diff);
  }
  return 0;
}

/**
 * 每个系统只保留最新版本（同一版本的多个格式/架构全部保留），
 * 其余安装包进入历史版本。各系统独立判断最新版，某平台更新慢也不会被隐藏。
 */
export function splitInstallersByLatest(packages: AppInstaller[]): InstallerVersionSplit {
  const latest: InstallerGroup[] = [];
  const history: InstallerGroup[] = [];

  for (const group of groupInstallersByPlatform(packages)) {
    let latestVersion = group.items[0]?.version ?? '';
    for (const item of group.items) {
      if (compareVersions(item.version, latestVersion) > 0) latestVersion = item.version;
    }
    const latestItems = group.items.filter(
      (item) => compareVersions(item.version, latestVersion) === 0,
    );
    const historyItems = group.items.filter(
      (item) => compareVersions(item.version, latestVersion) !== 0,
    );
    latest.push({ platform: group.platform, items: latestItems });
    if (historyItems.length > 0) {
      history.push({ platform: group.platform, items: historyItems });
    }
  }

  return { latest, history };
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
