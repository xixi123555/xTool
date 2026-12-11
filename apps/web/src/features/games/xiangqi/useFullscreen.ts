/**
 * 全屏对局状态。
 *
 * 页面内用固定定位铺满视口（盖住左侧菜单），同时请求浏览器全屏来收起地址栏；
 * 浏览器不支持或拒绝时只保留页面内全屏，功能不受影响。
 */
import { useCallback, useEffect, useRef, useState } from 'react';

interface FullscreenControl {
  fullscreen: boolean;
  toggle: () => void;
}

export function useFullscreen(escapeSuspended: boolean): FullscreenControl {
  const [fullscreen, setFullscreen] = useState(false);
  const suspended = useRef(escapeSuspended);
  useEffect(() => {
    suspended.current = escapeSuspended;
  }, [escapeSuspended]);

  const exit = useCallback(() => {
    setFullscreen(false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  }, []);

  const enter = useCallback(() => {
    setFullscreen(true);
    if (!document.fullscreenEnabled) return;
    const request = document.documentElement.requestFullscreen?.();
    // 被拒绝时保留页面内全屏，不影响使用
    if (request) void request.catch(() => undefined);
  }, []);

  const toggle = useCallback(() => {
    if (fullscreen) exit();
    else enter();
  }, [enter, exit, fullscreen]);

  // 用户按 Esc 让浏览器退出全屏时，页面内全屏也要跟着退
  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) setFullscreen(false);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  // 浏览器没进入全屏时（不支持或被拒绝），Esc 用来退出页面内全屏
  useEffect(() => {
    if (!fullscreen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // 浏览器全屏下 Esc 由浏览器处理，退出后 fullscreenchange 会同步状态
      if (event.key !== 'Escape' || document.fullscreenElement) return;
      // 抽屉开着时 Esc 只关抽屉。监听常驻并读 ref：抽屉关掉后重新注册的监听
      // 不会再被同一次按键触发，否则会连全屏一起退掉
      if (suspended.current) return;
      exit();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [exit, fullscreen]);

  // 离开页面时退出浏览器全屏，避免把整个应用锁在全屏里
  useEffect(
    () => () => {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    },
    [],
  );

  return { fullscreen, toggle };
}
