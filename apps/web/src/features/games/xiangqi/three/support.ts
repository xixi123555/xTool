/**
 * 立体棋盘的运行前提：浏览器得能建 WebGL 上下文。
 * 隐私模式、老显卡或禁用硬件加速时会失败，这时页面退回平面棋盘。
 */
export function supportsWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    return context !== null;
  } catch {
    // 个别浏览器在禁用硬件加速时直接抛错，按不支持处理
    return false;
  }
}
