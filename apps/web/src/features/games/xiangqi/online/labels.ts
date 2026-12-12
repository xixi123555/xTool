/**
 * 在线对局里的称呼：自己显示「你」，对手显示用户名。
 */
import type { MatchView, Side } from '@xtool/shared';

export function playerNamesOf(
  view: MatchView | null,
  mySide: Side,
): { red: string; black: string } {
  const nameOf = (side: Side): string => {
    const player = view?.players[side];
    if (!player) return '等对手';
    return side === mySide ? '你' : player.name;
  };
  return { red: nameOf('red'), black: nameOf('black') };
}
