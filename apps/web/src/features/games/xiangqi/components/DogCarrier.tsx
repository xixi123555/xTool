/**
 * 走子时在棋子下面跑过去的小狗：棋子顶在它头上，跟着棋子一起从起点跑到落点。
 *
 * 小狗画在棋盘的坐标系里、层级压在棋子下面；棋盘整体旋转（横向全屏）时反向转回来，
 * 始终在屏幕上站正。跑完淡出，只留棋子。身上带高光、脚下带投影，做出一点立体感。
 */
import type { CSSProperties } from 'react';

import type { Move } from '../types';

interface DogCarrierProps {
  move: Move;
  /** 棋盘整体顺时针转了 90°（横向全屏） */
  rotated: boolean;
  /** 小狗外框位置：和落点棋子用同一套定位与飞行动画 */
  style: CSSProperties;
}

/** 简单的小狗侧身图：头朝右，跑动时腿和尾巴会动 */
function DogArt() {
  return (
    <svg viewBox="0 6 84 54" className="xq-dog__art" aria-hidden="true">
      <defs>
        {/* 身体从头到尾的纵向渐变，配合描边做出圆润的体积 */}
        <linearGradient id="xqDogBody" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff6e3" />
          <stop offset="0.55" stopColor="#f2ddb8" />
          <stop offset="1" stopColor="#d9b281" />
        </linearGradient>
        <radialGradient id="xqDogHead" cx="0.35" cy="0.28" r="0.85">
          <stop offset="0" stopColor="#fffaf0" />
          <stop offset="0.6" stopColor="#f4e2c2" />
          <stop offset="1" stopColor="#dfbe94" />
        </radialGradient>
      </defs>

      {/* 尾巴 */}
      <path className="xq-dog__tail" d="M14 30 C4 28 3 16 12 13" />
      {/* 四条腿 */}
      <g className="xq-dog__legs">
        <rect className="xq-dog__leg" x="16" y="42" width="8" height="16" rx="4" />
        <rect className="xq-dog__leg" x="30" y="44" width="8" height="14" rx="4" />
        <rect className="xq-dog__leg" x="46" y="42" width="8" height="16" rx="4" />
        <rect className="xq-dog__leg" x="58" y="44" width="8" height="14" rx="4" />
      </g>
      {/* 身体与肚子 */}
      <ellipse className="xq-dog__body-fill" cx="40" cy="34" rx="26" ry="12" />
      <ellipse className="xq-dog__belly" cx="40" cy="39" rx="16" ry="6" />
      {/* 头、耳朵、口鼻 */}
      <circle className="xq-dog__head-fill" cx="62" cy="24" r="14" />
      <path className="xq-dog__ear" d="M56 13 C46 15 44 32 54 31 C50 23 50 18 56 13 Z" />
      <ellipse className="xq-dog__muzzle" cx="74" cy="28" rx="8" ry="6" />
      {/* 鼻子、眼睛、嘴与舌头 */}
      <circle className="xq-dog__nose" cx="80" cy="26" r="2.4" />
      <circle className="xq-dog__nose" cx="66" cy="19" r="2" />
      <path className="xq-dog__mouth" d="M69 31 Q73 34 77 31" />
      <path className="xq-dog__tongue" d="M72 33 h4 v3 a2 2 0 0 1 -4 0 z" />
      {/* 项圈 */}
      <path className="xq-dog__collar" d="M50 23 Q54 27 59 25" />
      {/* 棋子压在头顶处的接触阴影 */}
      <ellipse className="xq-dog__contact" cx="62" cy="12" rx="9" ry="2.6" />
    </svg>
  );
}

export function DogCarrier({ move, rotated, style }: DogCarrierProps) {
  // 朝向：跟着棋子跑，屏幕上是往左跑就把小狗翻过来
  const screenDelta = rotated ? move.from.y - move.to.y : move.to.x - move.from.x;
  const flip = screenDelta < 0 ? -1 : 1;

  return (
    <span className="xq-dog" style={style} aria-hidden="true">
      <span
        className="xq-dog__frame"
        style={{ transform: `${rotated ? 'rotate(-90deg) ' : ''}scaleX(${flip})` }}
      >
        <span className="xq-dog__body">
          <span className="xq-dog__art-wrap">
            <DogArt />
          </span>
        </span>
      </span>
    </span>
  );
}
