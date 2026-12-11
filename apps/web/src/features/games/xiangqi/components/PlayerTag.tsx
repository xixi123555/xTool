/**
 * 对局双方的名牌：棋子图标、称呼与将军提示；轮到谁走谁就高亮。
 */
import { cn } from '../../../../shared/lib/cn';
import type { Side } from '../types';

interface PlayerTagProps {
  side: Side;
  name: string;
  active: boolean;
  checked: boolean;
}

export function PlayerTag({ side, name, active, checked }: PlayerTagProps) {
  return (
    <div
      className={cn(
        'flex items-center gap-2 rounded-full border px-2.5 py-1.5 transition',
        active
          ? 'border-accent/40 bg-accent-soft text-accent'
          : 'border-line bg-surface text-subtle',
      )}
    >
      <span
        className={cn(
          'flex h-6 w-6 items-center justify-center rounded-full border text-[13px] font-bold',
          side === 'red'
            ? 'border-[#b0844c] bg-[#f7e3bd] text-[#a51c1c]'
            : 'border-[#9aa2ae] bg-[#eef0f3] text-[#1c2733]',
        )}
        aria-hidden="true"
      >
        {side === 'red' ? '帥' : '將'}
      </span>
      <span className="max-w-28 truncate text-xs font-medium">{name}</span>
      {checked && <span className="text-[10px] font-semibold text-danger">将军</span>}
    </div>
  );
}
