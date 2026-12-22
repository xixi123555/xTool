/**
 * 系统标识图标：不引入额外依赖，用内联 SVG 保证四个平台在任何环境下都能稳定显示。
 */
import type { AppDownloadPlatform } from '@xtool/shared';

interface PlatformIconProps {
  platform: AppDownloadPlatform;
  className?: string;
}

export function PlatformIcon({ platform, className }: PlatformIconProps) {
  if (platform === 'windows') {
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
        <path d="M3 5.4 10.5 4.35v7H3V5.4Zm8.7-1.22L21 2.8v8.55h-9.3V4.18ZM3 12.65h7.5v7L3 18.5v-5.85Zm8.7 0H21v8.55l-9.3-1.38v-7.17Z" />
      </svg>
    );
  }
  if (platform === 'macos') {
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
        <path d="M16.37 12.65c-.02-2.2 1.8-3.26 1.88-3.31a4.05 4.05 0 0 0-3.19-1.73c-1.34-.14-2.64.8-3.33.8-.69 0-1.76-.78-2.9-.76a4.28 4.28 0 0 0-3.6 2.2c-1.54 2.67-.4 6.62 1.1 8.79.73 1.06 1.6 2.25 2.75 2.2 1.11-.04 1.53-.72 2.87-.72 1.33 0 1.72.72 2.89.7 1.19-.02 1.95-1.08 2.68-2.14a8.8 8.8 0 0 0 1.21-2.49 4.02 4.02 0 0 1-2.36-3.54ZM14.14 5.9a4.03 4.03 0 0 0 .92-2.9 4.1 4.1 0 0 0-2.66 1.38 3.85 3.85 0 0 0-.95 2.8 3.39 3.39 0 0 0 2.69-1.28Z" />
      </svg>
    );
  }
  if (platform === 'android') {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={className}
      >
        <path d="M5.5 10.5a6.5 6.5 0 0 1 13 0v4.2a1.8 1.8 0 0 1-1.8 1.8H7.3a1.8 1.8 0 0 1-1.8-1.8v-4.2Z" />
        <path d="m7.3 5.3-1.1-1.8M16.7 5.3l1.1-1.8" />
        <circle cx="8.9" cy="9.2" r="0.9" fill="currentColor" stroke="none" />
        <circle cx="15.1" cy="9.2" r="0.9" fill="currentColor" stroke="none" />
        <path d="M8.3 16.5v3.2M15.7 16.5v3.2" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <rect x="6.5" y="2.5" width="11" height="19" rx="2.6" />
      <path d="M10.3 5.1h3.4" />
      <circle cx="12" cy="18.2" r="0.8" fill="currentColor" stroke="none" />
    </svg>
  );
}
