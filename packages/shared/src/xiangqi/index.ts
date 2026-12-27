/**
 * 中国象棋的纯逻辑内核：棋盘、规则、局面、着法文字。
 *
 * Web 与服务端共用同一份实现，保证服务端判合法性与客户端看到的局面完全一致。
 */
export * from './types.js';
export * from './board.js';
export * from './rules.js';
export * from './gameState.js';
export * from './notation.js';
export * from './match.js';
export * from './tactics.js';
