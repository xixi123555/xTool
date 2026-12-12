/**
 * 立体棋盘的贴图：木板与棋子都用 Canvas 现画，沿用平面棋盘的木色、线色与繁体棋子字。
 * 只在棋盘挂载时画一次，尺寸变化不会重画。
 */
import * as THREE from 'three';

import { PIECE_LABELS } from '../board';
import type { PieceKind, Side } from '../types';
import { PLATE } from './coords';

/** 木板每个世界单位画多少像素 */
const PLATE_SCALE = 112;
/** 棋子贴图边长，越大字越清楚 */
const PIECE_SIZE = 256;

/** 与 xiangqi.css 里 .xq-board 同一套木色 */
const WOOD = { light: '#f2d6a4', dark: '#dcb277', line: '#7c4a1f' };
const PIECE_FONT = "'KaiTi', 'STKaiti', 'Kaiti SC', 'Songti SC', serif";

function createCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('浏览器不支持 2D 画布，无法生成立体棋盘贴图');
  return { canvas, context };
}

/** 固定种子的伪随机，木纹每次生成都一样，便于比对 */
function seededRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

function roundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.arcTo(x + width, y, x + width, y + height, radius);
  context.arcTo(x + width, y + height, x, y + height, radius);
  context.arcTo(x, y + height, x, y, radius);
  context.arcTo(x, y, x + width, y, radius);
  context.closePath();
}

/** 一粒棋子的棋盘位置标记（炮位、兵位的小折角） */
const MARK_POINTS: Array<[number, number]> = [
  [1, 2],
  [7, 2],
  [0, 3],
  [2, 3],
  [4, 3],
  [6, 3],
  [8, 3],
  [1, 7],
  [7, 7],
  [0, 6],
  [2, 6],
  [4, 6],
  [6, 6],
  [8, 6],
];

/** 木板贴图：木纹底、边框、格线、九宫斜线与楚河汉界 */
export function createBoardTexture(): THREE.CanvasTexture {
  const scale = PLATE_SCALE;
  const width = PLATE.width * scale;
  const height = PLATE.depth * scale;
  const { canvas, context } = createCanvas(width, height);
  // 世界坐标 → 贴图像素：木板横向 ±4.5、纵向 ±5
  const px = (worldX: number) => (worldX + PLATE.width / 2) * scale;
  const py = (worldZ: number) => (worldZ + PLATE.depth / 2) * scale;
  const unit = (worldLength: number) => worldLength * scale;

  const background = context.createLinearGradient(0, 0, width, height);
  background.addColorStop(0, WOOD.light);
  background.addColorStop(1, WOOD.dark);
  context.fillStyle = background;
  context.fillRect(0, 0, width, height);

  // 木纹：一组细长的浅色斜线，方向略随机，避免看起来像塑料
  const random = seededRandom(20251212);
  context.lineCap = 'round';
  for (let index = 0; index < 120; index += 1) {
    const startX = random() * width;
    const startY = random() * height;
    const length = unit(0.6 + random() * 2.4);
    context.beginPath();
    context.moveTo(startX, startY);
    context.lineTo(startX + length * 0.35, startY + length);
    context.strokeStyle = `rgba(122, 74, 31, ${0.02 + random() * 0.05})`;
    context.lineWidth = unit(0.008 + random() * 0.02);
    context.stroke();
  }

  // 边框：外框与内框各一圈，和平面棋盘一致
  context.strokeStyle = WOOD.line;
  context.lineWidth = unit(0.05);
  roundedRect(context, px(-4.3), py(-4.8), unit(8.6), unit(9.6), unit(0.1));
  context.stroke();
  context.globalAlpha = 0.6;
  context.lineWidth = unit(0.017);
  roundedRect(context, px(-4.1), py(-4.6), unit(8.2), unit(9.2), unit(0.05));
  context.stroke();
  context.globalAlpha = 0.9;

  // 格线：先在右下描一遍浅色高光，再压深色线，像是刻进木头里的凹槽
  const carve = (x1: number, y1: number, x2: number, y2: number) => {
    context.strokeStyle = 'rgb(255 246 224 / 0.55)';
    context.lineWidth = unit(0.032);
    context.beginPath();
    context.moveTo(x1 + 1.8, y1 + 1.8);
    context.lineTo(x2 + 1.8, y2 + 1.8);
    context.stroke();
    context.strokeStyle = WOOD.line;
    context.lineWidth = unit(0.025);
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    context.stroke();
  };

  // 十条横线贯通，九条竖线在楚河汉界处断开（边线贯通）
  for (let row = 0; row <= 9; row += 1) {
    const z = py(row - 4.5);
    carve(px(-4), z, px(4), z);
  }
  for (let file = 0; file <= 8; file += 1) {
    const x = px(file - 4);
    const edge = file === 0 || file === 8;
    carve(x, py(-4.5), x, edge ? py(4.5) : py(-0.5));
    if (!edge) carve(x, py(0.5), x, py(4.5));
  }

  // 九宫斜线
  const palaces: Array<[number, number, number, number]> = [
    [-1, -4.5, 1, -2.5],
    [1, -4.5, -1, -2.5],
    [-1, 2.5, 1, 4.5],
    [1, 2.5, -1, 4.5],
  ];
  for (const [x1, z1, x2, z2] of palaces) {
    carve(px(x1), py(z1), px(x2), py(z2));
  }

  // 炮位与兵位的小折角
  context.lineWidth = unit(0.022);
  context.lineJoin = 'round';
  for (const [file, row] of MARK_POINTS) {
    const worldX = file - 4;
    const worldZ = row - 4.5;
    const gap = 0.1;
    const length = 0.16;
    const sidesX = file === 0 ? [1] : file === 8 ? [-1] : [1, -1];
    for (const sx of sidesX) {
      for (const sz of [1, -1]) {
        context.beginPath();
        context.moveTo(px(worldX + sx * gap), py(worldZ + sz * (gap + length)));
        context.lineTo(px(worldX + sx * gap), py(worldZ + sz * gap));
        context.lineTo(px(worldX + sx * (gap + length)), py(worldZ + sz * gap));
        context.stroke();
      }
    }
  }

  // 楚河汉界：四个字沿河界排开
  context.globalAlpha = 0.55;
  context.fillStyle = WOOD.line;
  context.font = `700 ${unit(0.46)}px ${PIECE_FONT}`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  const river: Array<[string, number]> = [
    ['楚', -1.75],
    ['河', -1.25],
    ['漢', 1.25],
    ['界', 1.75],
  ];
  for (const [char, worldX] of river) context.fillText(char, px(worldX), py(0));
  context.globalAlpha = 1;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/** 棋子贴图：木色圆面、双圈描边与繁体棋子字，黑方棋子朝自己的棋手 */
export function createPieceTexture(side: Side, kind: PieceKind): THREE.CanvasTexture {
  const size = PIECE_SIZE;
  const { canvas, context } = createCanvas(size, size);
  const center = size / 2;
  const radius = center;

  const face = context.createRadialGradient(
    center * 0.7,
    center * 0.55,
    radius * 0.08,
    center,
    center,
    radius,
  );
  face.addColorStop(0, '#fffdf5');
  face.addColorStop(0.42, '#f9ebca');
  face.addColorStop(0.76, '#e8ce9d');
  face.addColorStop(1, '#d6b077');
  context.beginPath();
  context.arc(center, center, radius, 0, Math.PI * 2);
  context.fillStyle = face;
  context.fill();

  context.lineWidth = size * 0.03;
  context.strokeStyle = '#a3753f';
  context.beginPath();
  context.arc(center, center, radius - size * 0.015, 0, Math.PI * 2);
  context.stroke();

  context.lineWidth = size * 0.008;
  context.strokeStyle = 'rgb(126 80 32 / 0.5)';
  context.beginPath();
  context.arc(center, center, radius * 0.84, 0, Math.PI * 2);
  context.stroke();

  context.save();
  context.translate(center, center);
  // 黑方棋子转 180°，两个棋手看到的字都是正的
  if (side === 'black') context.rotate(Math.PI);
  context.font = `700 ${size * 0.56}px ${PIECE_FONT}`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = side === 'red' ? '#a51c1c' : '#1c2733';
  context.fillText(PIECE_LABELS[side][kind], 0, size * 0.02);
  context.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/** 棋子下面的接触阴影：一张 Radial 渐变，让棋子看起来压在木板上 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const { canvas, context } = createCanvas(size, size);
  const center = size / 2;
  const gradient = context.createRadialGradient(
    center,
    center,
    size * 0.04,
    center,
    center,
    size * 0.5,
  );
  gradient.addColorStop(0, 'rgb(58 32 10 / 0.55)');
  gradient.addColorStop(0.5, 'rgb(58 32 10 / 0.3)');
  gradient.addColorStop(1, 'rgb(58 32 10 / 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
