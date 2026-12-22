/**
 * 应用下载：前后端与 MCP 共用的平台定义和数据结构。
 */

export const APP_DOWNLOAD_PLATFORMS = ['windows', 'macos', 'android', 'ios'] as const;

export type AppDownloadPlatform = (typeof APP_DOWNLOAD_PLATFORMS)[number];

export const APP_DOWNLOAD_PLATFORM_LABELS: Record<AppDownloadPlatform, string> = {
  windows: 'Windows',
  macos: 'macOS',
  android: 'Android',
  ios: 'iOS',
};

/** 应用图标大小上限：2 MB */
export const APP_ICON_MAX_BYTES = 2 * 1024 * 1024;

/** 单个安装包大小上限：300 MB */
export const APP_PACKAGE_MAX_BYTES = 300 * 1024 * 1024;

/** 应用图标允许的 MIME 类型（只接受浏览器可直接展示的位图） */
export const APP_ICON_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

export type AppIconMimeType = (typeof APP_ICON_MIME_TYPES)[number];

/** 每个平台允许的安装包后缀，避免把不匹配的包挂到错误的系统下 */
export const APP_PACKAGE_EXTENSIONS: Record<AppDownloadPlatform, readonly string[]> = {
  windows: ['.exe', '.msi', '.msix', '.appx', '.zip'],
  macos: ['.dmg', '.pkg', '.zip'],
  android: ['.apk', '.aab'],
  ios: ['.ipa'],
};

export interface AppInstaller {
  id: number;
  platform: AppDownloadPlatform;
  version: string;
  /** 架构标识，如 x64、arm64；未提供时为空字符串 */
  arch: string;
  /** 下载时的原始文件名 */
  filename: string;
  /** 安装包格式，如 EXE、MSI、DMG */
  format: string;
  file_size: number;
  sha256: string;
  created_at: string;
}

export interface DownloadableApp {
  id: number;
  name: string;
  description: string;
  /** 图标版本号（用于刷新缓存）；没有图标时为 null */
  icon_version: string | null;
  packages: AppInstaller[];
  created_at: string;
  updated_at: string;
}

export function isAppDownloadPlatform(value: unknown): value is AppDownloadPlatform {
  return typeof value === 'string' && (APP_DOWNLOAD_PLATFORMS as readonly string[]).includes(value);
}
