/**
 * 页面新鲜度：部署之后，还开着的旧标签页会一直跑老的 JS，
 * 用户很容易拿两三天前的代码去排查“新问题”。
 *
 * 这里定时（以及切回页面时）拉一次入口 HTML，对比入口脚本名有没有变；
 * 变了就提示刷新，不自动打断正在做的事。
 */
import { useEffect, useState } from 'react';

/** 当前页面加载的入口脚本地址，形如 http://host/assets/index-xxxx.js */
function currentEntry(): string {
  const script = document.querySelector<HTMLScriptElement>(
    'script[type="module"][src*="/assets/"]',
  );
  return script?.src ?? '';
}

/** 每 5 分钟、以及每次切回页面时看一眼有没有新版本 */
const CHECK_INTERVAL_MS = 5 * 60 * 1000;

export function useAppFreshness(): boolean {
  const [stale, setStale] = useState(false);

  useEffect(() => {
    if (!import.meta.env.PROD) return;
    const entry = currentEntry();
    if (!entry) return;
    let stopped = false;

    const check = async () => {
      try {
        const html = await fetch('/', { cache: 'no-store' }).then((response) => response.text());
        const latest = html.match(/\/assets\/index-[A-Za-z0-9_-]+\.js/);
        if (!stopped && latest && !entry.endsWith(latest[0])) setStale(true);
      } catch {
        // 网络抖一下不影响使用，下一轮再查
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') void check();
    };
    const timer = window.setInterval(() => void check(), CHECK_INTERVAL_MS);
    document.addEventListener('visibilitychange', onVisibility);
    void check();

    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return stale;
}
