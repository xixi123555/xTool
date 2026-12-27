import { ChevronDown, ChevronUp, Download, MousePointer2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import {
  APP_DOWNLOAD_PLATFORM_LABELS,
  type AppInstaller,
  type AppDownloadPlatform,
  type DownloadableApp,
} from '@xtool/shared';

import { appIconUrl, appPackageDownloadUrl } from './api';
import {
  architectureLabel,
  formatFileSize,
  splitInstallersByLatest,
  type InstallerGroup,
} from './appDownload';
import { PlatformIcon } from './PlatformIcon';

const PLATFORM_TONES: Record<AppDownloadPlatform, string> = {
  windows: 'bg-accent-soft text-accent',
  macos: 'bg-muted text-fg',
  android: 'bg-success-soft text-success',
  ios: 'bg-warning-soft text-warning',
};

function InstallerGroupBlock({
  app,
  group,
  className,
  onDownload,
}: {
  app: DownloadableApp;
  group: InstallerGroup;
  className?: string;
  onDownload: () => void;
}) {
  return (
    <div className={className}>
      <div className="flex items-center gap-2 px-3 pb-1 pt-1.5">
        <span
          className={`flex h-6 w-6 items-center justify-center rounded-lg ${PLATFORM_TONES[group.platform]}`}
        >
          <PlatformIcon platform={group.platform} className="h-3.5 w-3.5" />
        </span>
        <span className="text-xs font-semibold text-fg">
          {APP_DOWNLOAD_PLATFORM_LABELS[group.platform]}
        </span>
      </div>
      {group.items.map((pkg: AppInstaller) => {
        const arch = architectureLabel(pkg.arch, pkg.platform);
        const meta = [`v${pkg.version}`, arch].filter(Boolean).join(' · ');
        return (
          <a
            key={pkg.id}
            role="menuitem"
            href={appPackageDownloadUrl(app.id, pkg.id)}
            download={pkg.filename}
            aria-label={`下载 ${app.name} ${APP_DOWNLOAD_PLATFORM_LABELS[group.platform]} ${pkg.format} ${meta}`}
            className="group/pkg flex items-center gap-3 rounded-xl px-3 py-2 transition hover:bg-accent-soft focus-visible:bg-accent-soft focus-visible:outline-none"
            onClick={onDownload}
          >
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline gap-2">
                <span className="text-sm font-semibold text-fg">{pkg.format}</span>
                <span className="truncate text-xs text-subtle">{meta}</span>
              </span>
              <span className="mt-0.5 block truncate text-[11px] text-subtle" title={pkg.filename}>
                {formatFileSize(pkg.file_size)} · {pkg.filename}
              </span>
            </span>
            <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-muted text-subtle transition group-hover/pkg:bg-accent group-hover/pkg:text-accent-fg">
              <Download className="h-4 w-4" aria-hidden="true" />
            </span>
          </a>
        );
      })}
    </div>
  );
}

/** 单个应用的展示卡片：图标既是封面也是安装包选择入口 */
export function AppCard({ app }: { app: DownloadableApp }) {
  const [open, setOpen] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [iconFailed, setIconFailed] = useState(false);
  const rootRef = useRef<HTMLElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const openedByKeyboard = useRef(false);
  const reopenBlocked = useRef(false);
  const lastPointerType = useRef<string | null>(null);
  const panelId = useId();
  const historyId = useId();

  const { latest: latestGroups, history: historyGroups } = splitInstallersByLatest(app.packages);
  const hasPackages = latestGroups.length > 0;
  const iconUrl = appIconUrl(app);
  const showImage = Boolean(iconUrl) && !iconFailed;
  const initial = Array.from(app.name.trim())[0]?.toUpperCase() ?? '?';

  useEffect(() => {
    setIconFailed(false);
  }, [app.icon_version]);

  // 面板关闭后再次打开时回到「只显示最新版」，不残留上次展开的历史列表
  useEffect(() => {
    if (!open) setShowHistory(false);
  }, [open]);

  // 点按/点击选择面板之外的地方时收起
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        openedByKeyboard.current = false;
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  return (
    <article
      ref={rootRef}
      className="card relative"
      onMouseLeave={() => {
        if (!openedByKeyboard.current) setOpen(false);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          openedByKeyboard.current = false;
          setOpen(false);
        }
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        const active = document.activeElement;
        const shouldRefocus =
          active instanceof HTMLElement &&
          active !== buttonRef.current &&
          Boolean(rootRef.current?.contains(active));
        openedByKeyboard.current = false;
        setOpen(false);
        if (shouldRefocus) {
          reopenBlocked.current = true;
          buttonRef.current?.focus({ preventScroll: true });
        }
      }}
    >
      {/* 装饰层单独裁切，卡片本身不裁切，安装包面板才能完整浮出 */}
      <div
        className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl"
        aria-hidden="true"
      >
        <div className="absolute -right-16 -top-24 h-64 w-64 rounded-full bg-accent-soft opacity-70 blur-2xl" />
        <div className="absolute -bottom-28 right-1/4 h-48 w-48 rounded-full bg-muted opacity-60 blur-2xl" />
      </div>

      <div className="relative flex items-start gap-4 p-4 sm:gap-5 md:gap-7 md:p-7">
        <div className="relative z-20 flex w-20 flex-shrink-0 flex-col items-center md:w-24">
          {hasPackages ? (
            <button
              ref={buttonRef}
              type="button"
              aria-label={`查看 ${app.name} 的安装包`}
              aria-haspopup="true"
              aria-expanded={open}
              aria-controls={open ? panelId : undefined}
              className={`group flex h-20 w-20 items-center justify-center overflow-hidden rounded-2xl border border-line shadow-card transition duration-200 hover:-translate-y-0.5 hover:border-accent/60 hover:shadow-pop focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface md:h-24 md:w-24 ${
                showImage ? 'bg-white' : 'bg-gradient-to-br from-accent-soft to-muted'
              }`}
              onMouseEnter={() => {
                if (hasPackages) setOpen(true);
              }}
              onPointerDown={(event) => {
                lastPointerType.current = event.pointerType;
              }}
              onFocus={(event) => {
                if (reopenBlocked.current) {
                  reopenBlocked.current = false;
                  return;
                }
                if (event.currentTarget.matches(':focus-visible')) {
                  openedByKeyboard.current = true;
                  setOpen(true);
                }
              }}
              onClick={(event) => {
                if (event.detail === 0 || lastPointerType.current === 'mouse') {
                  // 鼠标点击不把已经展开的面板关掉；键盘激活也保持展开
                  openedByKeyboard.current = false;
                  setOpen(true);
                } else {
                  // 触屏没有 hover：点一下图标切换面板
                  openedByKeyboard.current = false;
                  setOpen((value) => !value);
                }
                lastPointerType.current = null;
              }}
            >
              {showImage ? (
                <img
                  src={iconUrl ?? undefined}
                  alt=""
                  className="h-full w-full object-contain"
                  draggable={false}
                  onError={() => setIconFailed(true)}
                />
              ) : (
                <span
                  className="select-none text-3xl font-semibold tracking-tight text-accent md:text-4xl"
                  aria-hidden="true"
                >
                  {initial}
                </span>
              )}
            </button>
          ) : (
            <div
              className={`flex h-20 w-20 items-center justify-center overflow-hidden rounded-2xl border border-line opacity-80 md:h-24 md:w-24 ${
                showImage ? 'bg-white' : 'bg-gradient-to-br from-accent-soft to-muted'
              }`}
            >
              {showImage ? (
                <img
                  src={iconUrl ?? undefined}
                  alt={`${app.name} 图标`}
                  className="h-full w-full object-contain"
                  onError={() => setIconFailed(true)}
                />
              ) : (
                <span className="select-none text-3xl font-semibold tracking-tight text-accent md:text-4xl">
                  {initial}
                </span>
              )}
            </div>
          )}

          {hasPackages ? (
            <span className="mt-2.5 inline-flex items-center gap-1 whitespace-nowrap text-[11px] text-subtle">
              <MousePointer2 className="h-3 w-3 flex-shrink-0" aria-hidden="true" />
              <span className="md:hidden">点按图标选择</span>
              <span className="hidden md:inline">移到图标上选择</span>
            </span>
          ) : (
            <span className="mt-2.5 whitespace-nowrap text-[11px] text-subtle">安装包准备中</span>
          )}

          {open && hasPackages && (
            <div className="absolute left-0 top-full z-30 w-[min(19rem,calc(100vw-4.25rem))] pt-3 md:left-full md:top-0 md:w-[22rem] md:pl-4 md:pt-0">
              <div
                id={panelId}
                role="menu"
                aria-label={`${app.name} 的安装包`}
                className="max-h-[70vh] overflow-y-auto rounded-2xl border border-line bg-surface p-2 shadow-pop"
              >
                <p className="px-3 pb-1 pt-1 text-[11px] font-medium tracking-wide text-subtle">
                  选择要下载的安装包
                </p>
                {latestGroups.map((group, index) => (
                  <InstallerGroupBlock
                    key={group.platform}
                    app={app}
                    group={group}
                    className={index > 0 ? 'mt-1 border-t border-line pt-1' : ''}
                    onDownload={() => {
                      openedByKeyboard.current = false;
                      setOpen(false);
                    }}
                  />
                ))}
                {historyGroups.length > 0 && (
                  <div className="mt-1 border-t border-line pt-1">
                    <button
                      type="button"
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium text-subtle transition hover:bg-accent-soft hover:text-accent focus-visible:bg-accent-soft focus-visible:outline-none"
                      aria-expanded={showHistory}
                      aria-controls={showHistory ? historyId : undefined}
                      onClick={() => setShowHistory((visible) => !visible)}
                    >
                      {showHistory ? '收起历史版本' : '查看历史版本'}
                      {showHistory ? (
                        <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                    {showHistory && (
                      <div id={historyId} className="mt-1 border-t border-line pt-1">
                        {historyGroups.map((group, index) => (
                          <InstallerGroupBlock
                            key={group.platform}
                            app={app}
                            group={group}
                            className={index > 0 ? 'mt-1 border-t border-line pt-1' : ''}
                            onDownload={() => {
                              openedByKeyboard.current = false;
                              setOpen(false);
                            }}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 pt-0.5 md:pt-1">
          <h2 className="text-lg font-semibold tracking-tight text-fg md:text-xl">{app.name}</h2>
          <p className="mt-2 max-w-3xl whitespace-pre-line break-words text-sm leading-6 text-subtle md:leading-7">
            {app.description}
          </p>
          {hasPackages && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {latestGroups.map((group) => (
                <span
                  key={group.platform}
                  className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/80 px-2.5 py-1 text-xs font-medium text-fg"
                >
                  <PlatformIcon platform={group.platform} className="h-3.5 w-3.5 flex-shrink-0" />
                  {APP_DOWNLOAD_PLATFORM_LABELS[group.platform]}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
