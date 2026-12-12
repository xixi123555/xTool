/**
 * 飞向托盘的被吃棋子：一个与托盘棋子同样式的临时元素，
 * 从棋盘上被吃的位置沿弧线飞过去，最后缩小落进托盘。
 *
 * 动画一结束就清掉自己，托盘随即把这颗棋子显示出来，两者正好接上。
 */
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

import { cn } from '../../../../shared/lib/cn';
import { PIECE_LABELS } from '../board';
import { useCaptureFlight } from '../captureFlight';

/** 飞行时长：飞过去 + 落下 */
const FLIGHT_MS = 560;

export function CaptureFlight() {
  const flight = useCaptureFlight((state) => state.flight);
  const clear = useCaptureFlight((state) => state.clear);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!flight || !element) return;
    const dx = flight.to.x - flight.from.x;
    const dy = flight.to.y - flight.from.y;
    // 抬升高度：路程越远飞得越高，但别飞出屏幕
    const lift = Math.min(160, 56 + (Math.abs(dx) + Math.abs(dy)) * 0.2);
    const animation = element.animate(
      [
        { transform: 'translate(0px, 0px) rotate(0deg) scale(1)', offset: 0 },
        {
          transform: `translate(${dx * 0.5}px, ${dy * 0.5 - lift}px) rotate(${flight.rotate * 0.55}deg) scale(1.08)`,
          offset: 0.5,
        },
        {
          transform: `translate(${dx}px, ${dy}px) rotate(${flight.rotate}deg) scale(${flight.endScale})`,
          offset: 1,
        },
      ],
      {
        duration: FLIGHT_MS,
        // 两头慢中间快，末尾收得稳，看起来像真的落下去
        easing: 'cubic-bezier(0.34, 0.02, 0.22, 1)',
        fill: 'forwards',
      },
    );
    animation.onfinish = () => clear();
    return () => animation.cancel();
  }, [clear, flight]);

  if (!flight) return null;
  const label = PIECE_LABELS[flight.piece.side][flight.piece.kind];
  const size = flight.from.size;

  return createPortal(
    <span
      key={flight.id}
      className="xq-flight"
      style={{ left: flight.from.x, top: flight.from.y }}
      aria-hidden="true"
    >
      <span
        ref={ref}
        className={cn('xq-captured', flight.piece.side === 'black' && 'xq-captured--black')}
        style={{
          width: size,
          height: size,
          fontSize: Math.round(size * 0.52),
        }}
      >
        <span style={{ transform: `rotate(${flight.rotate}deg)` }}>{label}</span>
      </span>
    </span>,
    document.body,
  );
}
