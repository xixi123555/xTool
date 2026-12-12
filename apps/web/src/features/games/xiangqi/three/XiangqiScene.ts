/**
 * 立体棋盘场景：木板、棋子、落点提示、上一步走向与走子的小狗全部由 three.js 绘制。
 *
 * 对局状态仍由 useXiangqiGame 维护，这里只负责把传入的状态画出来，不碰规则；
 * 点击、键盘与无障碍由上层叠在画布上的热区按钮负责，画布本身不接事件。
 */
import * as THREE from 'three';

import type { Board, Move, PieceKind, Position, Side } from '../types';
import { boardToWorld, PLATE, squareKey } from './coords';
import { createDog, type DogRig } from './dog';
import { createBoardTexture, createPieceTexture } from './textures';

/** 每个交叉点在画布里的位置（CSS 像素），上层按它摆放点击热区 */
export interface SquareScreen {
  left: number;
  top: number;
  size: number;
}

export interface SceneOptions {
  /** 系统开启了减少动效：不跑小狗、不做将军呼吸 */
  reducedMotion: boolean;
  /** 尺寸或朝向变化后回调热区位置 */
  onLayout?: (squares: SquareScreen[]) => void;
}

const PIECE_RADIUS = 0.42;
const PIECE_HEIGHT = 0.2;
/** 棋子摆在木板上方一点点，避免和木板贴图打架 */
const SURFACE_Y = 0.012;
/** 标记层再高一点，压在棋子下面 */
const MARKER_Y = 0.006;
const FLIGHT_SECONDS = 0.36;
const FADE_SECONDS = 0.16;
const PULSE_SECONDS = 1.1;
/** 相机仰角与视野：略斜俯视，能看出棋子厚度又不至于变形 */
const CAMERA_ELEVATION = THREE.MathUtils.degToRad(68);
const CAMERA_FOV = 32;
/** 棋盘占画面的比例，1 为刚好贴边 */
const FIT_RATIO = 0.92;

const TARGET_COLOR = 0x0f766e;
const CAPTURE_COLOR = 0xdc2626;
const FALLBACK_ACCENT = 0x4f46e5;

interface PieceView {
  group: THREE.Group;
  side: Side;
  kind: PieceKind;
}

interface Flight {
  from: Position;
  to: Position;
  elapsed: number;
  phase: 'run' | 'fade';
  /** 顶在狗背上的临时棋子 */
  carried: THREE.Group | null;
}

/** 读取主题强调色，上一步的走向与主题保持一致 */
function readAccentColor(): number {
  if (typeof window === 'undefined') return FALLBACK_ACCENT;
  const raw = window.getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
  const parts = raw.split(/\s+/).map((value) => Number.parseInt(value, 10));
  const red = parts[0];
  const green = parts[1];
  const blue = parts[2];
  if (red === undefined || green === undefined || blue === undefined) return FALLBACK_ACCENT;
  if ([red, green, blue].some((value) => !Number.isFinite(value))) return FALLBACK_ACCENT;
  return (red << 16) | (green << 8) | blue;
}

export class XiangqiScene {
  private readonly options: SceneOptions;
  /** 画布由场景自己创建并挂到容器上：React 严格模式下重挂载会换一块新画布 */
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  /** 随朝向整体旋转的一组：木板、棋子、标记与小狗都挂在上面 */
  private readonly boardGroup = new THREE.Group();
  private readonly piecesGroup = new THREE.Group();
  private readonly selectionGroup = new THREE.Group();
  private readonly moveGroup = new THREE.Group();
  private readonly dogGroup = new THREE.Group();
  private readonly textures: THREE.Texture[] = [];
  private readonly clock = new THREE.Clock();
  /** 棋子面（带字的贴图）材质，按红黑与兵种缓存 */
  private readonly faceMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private pieces = new Map<string, PieceView>();
  private kings: Partial<Record<Side, Position>> = {};
  private pieceGeometry: THREE.CylinderGeometry | null = null;
  /** 棋子柱身与顶面的材质、顶面几何，所有棋子共用 */
  private bodyMaterials: THREE.Material[] | null = null;
  private faceGeometry: THREE.PlaneGeometry | null = null;
  private dog: DogRig | null = null;
  private flight: Flight | null = null;
  /** 小狗正带着的落点棋子先藏起来，落地再显示 */
  private hiddenKey: string | null = null;
  private checkRing: THREE.Mesh | null = null;
  private checkSide: Side | null = null;
  private landscape = false;
  private width = 0;
  private height = 0;
  private elapsed = 0;
  private accent = FALLBACK_ACCENT;

  constructor(container: HTMLElement, options: SceneOptions) {
    this.options = options;
    this.canvas = document.createElement('canvas');
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    container.appendChild(this.canvas);
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 0.1, 120);
    this.scene.add(this.boardGroup);
    this.boardGroup.add(this.piecesGroup, this.selectionGroup, this.moveGroup, this.dogGroup);

    this.buildLights();
    this.buildBoard();
    this.checkRing = this.createRingMesh(0.44, 0.52, CAPTURE_COLOR, 0.85);
    this.checkRing.visible = false;
    this.boardGroup.add(this.checkRing);

    this.renderer.setAnimationLoop(this.tick);
  }

  /** 画布尺寸变化（CSS 像素），会重新拟合相机并回调热区 */
  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.layout();
  }

  /** 横向铺满时棋盘跟着转 90°，长边顺着页面较长的一边 */
  setLandscape(landscape: boolean): void {
    if (landscape === this.landscape) return;
    this.landscape = landscape;
    this.layout();
  }

  setBoard(board: Board): void {
    const next = new Map<string, PieceView>();
    const kept = new Set<PieceView>();
    this.kings = {};
    for (let y = 0; y < board.length; y += 1) {
      const row = board[y];
      if (!row) continue;
      for (let x = 0; x < row.length; x += 1) {
        const piece = row[x];
        if (!piece) continue;
        if (piece.kind === 'king') this.kings[piece.side] = { x, y };
        const key = squareKey(x, y);
        const existing = this.pieces.get(key);
        if (existing && existing.side === piece.side && existing.kind === piece.kind) {
          next.set(key, existing);
          kept.add(existing);
          continue;
        }
        // 原位换了棋子（悔棋、重开）就重画一颗
        if (existing) this.dropPiece(existing);
        const view = this.addPiece(piece.side, piece.kind, x, y);
        next.set(key, view);
        kept.add(view);
      }
    }
    for (const view of this.pieces.values()) {
      if (!kept.has(view)) this.dropPiece(view);
    }
    this.pieces = next;
    this.updateCheckPosition();
  }

  /** 选中棋子与可落点：青色圆环与小圆点，可吃子用红圈 */
  setSelection(selected: Position | null, targets: Move[]): void {
    this.clearSelection();
    if (selected) {
      const ring = this.createRingMesh(0.44, 0.5, TARGET_COLOR, 0.95);
      const halo = this.createRingMesh(0.52, 0.62, TARGET_COLOR, 0.25);
      for (const mesh of [ring, halo]) {
        const spot = boardToWorld(selected.x, selected.y);
        mesh.position.set(spot.x, MARKER_Y, spot.z);
        this.selectionGroup.add(mesh);
      }
    }
    for (const move of targets) {
      const spot = boardToWorld(move.to.x, move.to.y);
      const capture = this.pieces.has(squareKey(move.to.x, move.to.y));
      if (capture) {
        const ring = this.createRingMesh(0.44, 0.52, CAPTURE_COLOR, 0.9);
        ring.position.set(spot.x, MARKER_Y, spot.z);
        this.selectionGroup.add(ring);
        continue;
      }
      const dot = this.createRingMesh(0.02, 0.11, TARGET_COLOR, 0.85);
      const glow = this.createRingMesh(0.14, 0.21, TARGET_COLOR, 0.28);
      for (const mesh of [dot, glow]) {
        mesh.position.set(spot.x, MARKER_Y, spot.z);
        this.selectionGroup.add(mesh);
      }
    }
  }

  /** 上一步：起点圆环、落点光环与一支箭头；animate 为真时小狗顶着棋子跑过去 */
  setLastMove(move: Move | null, animate: boolean): void {
    this.clearMove();
    if (!move) {
      this.cancelFlight();
      return;
    }
    this.accent = readAccentColor();
    const from = boardToWorld(move.from.x, move.from.y);
    const to = boardToWorld(move.to.x, move.to.y);
    const start = this.createRingMesh(0.44, 0.5, this.accent, 0.5);
    start.position.set(from.x, MARKER_Y, from.z);
    const end = this.createRingMesh(0.44, 0.52, this.accent, 0.95);
    end.position.set(to.x, MARKER_Y, to.z);
    this.moveGroup.add(start, end);
    this.addArrow(from, to);
    if (animate) this.startFlight(move);
    else this.cancelFlight();
  }

  setCheck(side: Side | null): void {
    this.checkSide = side;
    if (this.checkRing) this.checkRing.visible = side !== null;
    this.updateCheckPosition();
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    this.cancelFlight();
    this.clearSelection();
    this.clearMove();
    for (const material of this.faceMaterials.values()) material.dispose();
    this.faceMaterials.clear();
    for (const material of this.bodyMaterials ?? []) material.dispose();
    this.bodyMaterials = null;
    this.pieceGeometry?.dispose();
    this.pieceGeometry = null;
    this.faceGeometry?.dispose();
    this.faceGeometry = null;
    for (const texture of this.textures) texture.dispose();
    this.textures.length = 0;
    this.renderer.dispose();
    this.scene.clear();
    this.canvas.remove();
  }

  // ── 场景搭建 ─────────────────────────────────────────────

  private buildLights(): void {
    this.scene.add(new THREE.HemisphereLight(0xfff3df, 0x6d4b2c, 0.65));
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.28));
    const key = new THREE.DirectionalLight(0xfff6e8, 2.4);
    key.position.set(4.5, 9, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -9;
    key.shadow.camera.right = 9;
    key.shadow.camera.top = 9;
    key.shadow.camera.bottom = -9;
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 40;
    key.shadow.bias = -0.0012;
    key.shadow.normalBias = 0.02;
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xbfd6ff, 0.55);
    fill.position.set(-6, 4.5, -5);
    this.scene.add(fill);
  }

  private buildBoard(): void {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(PLATE.width, 0.5, PLATE.depth),
      new THREE.MeshStandardMaterial({ color: 0xb07f47, roughness: 0.82, metalness: 0.02 }),
    );
    body.position.y = -0.253;
    body.castShadow = true;
    body.receiveShadow = true;
    this.boardGroup.add(body);

    const texture = createBoardTexture();
    this.textures.push(texture);
    const top = new THREE.Mesh(
      new THREE.PlaneGeometry(PLATE.width, PLATE.depth),
      new THREE.MeshStandardMaterial({ map: texture, roughness: 0.72, metalness: 0.02 }),
    );
    top.rotation.x = -Math.PI / 2;
    top.receiveShadow = true;
    this.boardGroup.add(top);

    // 木板浮在地面上，用一块只接收阴影的透明平面托住，看起来有空间感
    const shadowCatcher = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.ShadowMaterial({ opacity: 0.18 }),
    );
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.position.y = -0.56;
    shadowCatcher.receiveShadow = true;
    this.scene.add(shadowCatcher);
  }

  /** 柱身：侧面浅木色、顶面稍亮，字由单独的面片盖在上面 */
  private cylinderMaterials(): THREE.Material[] {
    if (!this.bodyMaterials) {
      this.bodyMaterials = [
        new THREE.MeshStandardMaterial({ color: 0xe1c391, roughness: 0.6, metalness: 0.03 }),
        new THREE.MeshStandardMaterial({ color: 0xf3e0b6, roughness: 0.55, metalness: 0.03 }),
        new THREE.MeshStandardMaterial({ color: 0xa9793f, roughness: 0.84 }),
      ];
    }
    return this.bodyMaterials;
  }

  private faceMaterial(side: Side, kind: PieceKind): THREE.MeshStandardMaterial {
    const key = `${side}-${kind}`;
    const cached = this.faceMaterials.get(key);
    if (cached) return cached;
    const texture = createPieceTexture(side, kind);
    this.textures.push(texture);
    const material = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.45,
      metalness: 0.03,
      transparent: true,
      depthWrite: false,
    });
    this.faceMaterials.set(key, material);
    return material;
  }

  private faces(): THREE.PlaneGeometry {
    if (!this.faceGeometry) {
      this.faceGeometry = new THREE.PlaneGeometry(PIECE_RADIUS * 2, PIECE_RADIUS * 2);
    }
    return this.faceGeometry;
  }

  private geometry(): THREE.CylinderGeometry {
    if (!this.pieceGeometry) {
      this.pieceGeometry = new THREE.CylinderGeometry(PIECE_RADIUS, PIECE_RADIUS, PIECE_HEIGHT, 48);
    }
    return this.pieceGeometry;
  }

  private addPiece(side: Side, kind: PieceKind, x: number, y: number): PieceView {
    const body = new THREE.Mesh(this.geometry(), this.cylinderMaterials());
    body.position.y = PIECE_HEIGHT / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    const face = new THREE.Mesh(this.faces(), this.faceMaterial(side, kind));
    face.rotation.x = -Math.PI / 2;
    face.position.y = PIECE_HEIGHT + 0.0015;
    const group = new THREE.Group();
    const spot = boardToWorld(x, y);
    group.position.set(spot.x, SURFACE_Y, spot.z);
    group.add(body, face);
    // 小狗正带着这颗棋子时先藏着，落地后再现身
    if (this.hiddenKey === squareKey(x, y)) group.visible = false;
    this.piecesGroup.add(group);
    return { group, side, kind };
  }

  private dropPiece(view: PieceView): void {
    this.piecesGroup.remove(view.group);
  }

  /** 清掉一组标记，几何与材质都是随标记临时造的，一起销毁 */
  private clearGroup(group: THREE.Group): void {
    for (const child of [...group.children]) {
      group.remove(child);
      if (!(child instanceof THREE.Mesh)) continue;
      child.geometry.dispose();
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      for (const material of materials) material.dispose();
    }
  }

  private clearSelection(): void {
    this.clearGroup(this.selectionGroup);
  }

  private clearMove(): void {
    this.clearGroup(this.moveGroup);
  }

  private createRingMesh(inner: number, outer: number, color: number, opacity: number): THREE.Mesh {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(inner, outer, 48),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    return mesh;
  }

  /** 上一步的箭头：一条细长的杆加一个三角头，平铺在棋盘上 */
  private addArrow(from: { x: number; z: number }, to: { x: number; z: number }): void {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 0.001) return;
    const ux = dx / distance;
    const uz = dz / distance;
    // 棋子就挨着落点时没有空间从圆环外起笔，直接从圆心画起
    const start = distance <= 1.1 ? 0 : PIECE_RADIUS + 0.06;
    const end = Math.min(PIECE_RADIUS + 0.08, distance * 0.55);
    const tip = { x: to.x - ux * end, z: to.z - uz * end };
    const tail = { x: from.x + ux * start, z: from.z + uz * start };
    const head = Math.min(0.3, Math.max(0.16, (distance - start - end) * 0.6));
    const base = { x: tip.x - ux * head, z: tip.z - uz * head };
    const wing = head * 0.55;
    const material = new THREE.MeshBasicMaterial({
      color: this.accent,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const shaftLength = Math.hypot(base.x - tail.x, base.z - tail.z);
    if (shaftLength > 0.001) {
      const shaft = new THREE.Mesh(
        new THREE.BoxGeometry(shaftLength, 0.008, 0.085),
        material.clone(),
      );
      shaft.position.set((tail.x + base.x) / 2, MARKER_Y + 0.002, (tail.z + base.z) / 2);
      shaft.rotation.y = Math.atan2(-uz, ux);
      this.moveGroup.add(shaft);
    }

    const triangle = new THREE.BufferGeometry();
    triangle.setAttribute(
      'position',
      new THREE.BufferAttribute(
        new Float32Array([
          tip.x,
          0,
          tip.z,
          base.x - uz * wing,
          0,
          base.z + ux * wing,
          base.x + uz * wing,
          0,
          base.z - ux * wing,
        ]),
        3,
      ),
    );
    const arrowHead = new THREE.Mesh(triangle, material);
    arrowHead.position.y = MARKER_Y + 0.004;
    this.moveGroup.add(arrowHead);
  }

  // ── 相机与热区 ───────────────────────────────────────────

  private layout(): void {
    if (this.width <= 0 || this.height <= 0) return;
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    // 横放时逆时针转 90°，红方落在左边，与平面棋盘的横屏朝向一致
    this.boardGroup.rotation.y = this.landscape ? -Math.PI / 2 : 0;
    this.boardGroup.updateMatrixWorld(true);
    this.fitCamera();
    this.emitLayout();
  }

  /** 沿固定的仰角后退到刚好放得下整块棋盘的距离 */
  private fitCamera(): void {
    const target = new THREE.Vector3(0, 0.2, 0);
    const direction = new THREE.Vector3(
      0,
      Math.sin(CAMERA_ELEVATION),
      Math.cos(CAMERA_ELEVATION),
    ).normalize();
    // 以格线区（8 × 9 格）为准拟合，木板留边可以稍微出画
    const halfWidth = 4;
    const halfDepth = 4.5;
    const corners: THREE.Vector3[] = [];
    for (const x of [-halfWidth, halfWidth]) {
      for (const y of [-0.05, 0.6]) {
        for (const z of [-halfDepth, halfDepth]) {
          corners.push(new THREE.Vector3(x, y, z).applyMatrix4(this.boardGroup.matrixWorld));
        }
      }
    }

    let distance = 18;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      this.camera.position.copy(target).addScaledVector(direction, distance);
      this.camera.lookAt(target);
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld(true);
      let extent = 0;
      for (const corner of corners) {
        const point = corner.clone().project(this.camera);
        extent = Math.max(extent, Math.abs(point.x), Math.abs(point.y));
      }
      if (extent <= 0.001) break;
      const next = THREE.MathUtils.clamp(distance * (extent / FIT_RATIO), 4, 60);
      if (Math.abs(next - distance) < 0.02) break;
      distance = next;
    }
    this.camera.position.copy(target).addScaledVector(direction, distance);
    this.camera.lookAt(target);
    this.camera.updateMatrixWorld(true);
  }

  /** 把每个交叉点投影成画布里的像素位置，给上层摆放热区与小圆点 */
  private emitLayout(): void {
    const callback = this.options.onLayout;
    if (!callback) return;
    const points: Array<{ x: number; y: number }> = [];
    for (let y = 0; y < 10; y += 1) {
      for (let x = 0; x < 9; x += 1) {
        const spot = boardToWorld(x, y);
        const point = new THREE.Vector3(spot.x, SURFACE_Y + PIECE_HEIGHT / 2, spot.z)
          .applyMatrix4(this.boardGroup.matrixWorld)
          .project(this.camera);
        points.push({
          x: (point.x * 0.5 + 0.5) * this.width,
          y: (-point.y * 0.5 + 0.5) * this.height,
        });
      }
    }
    const squares: SquareScreen[] = [];
    for (let index = 0; index < points.length; index += 1) {
      const point = points[index];
      if (!point) continue;
      const x = index % 9;
      const y = Math.floor(index / 9);
      const right = x < 8 ? points[index + 1] : undefined;
      const down = y < 9 ? points[index + 9] : undefined;
      const gaps: number[] = [];
      if (right) gaps.push(Math.hypot(right.x - point.x, right.y - point.y));
      if (down) gaps.push(Math.hypot(down.x - point.x, down.y - point.y));
      const gap = gaps.length > 0 ? Math.min(...gaps) : 24;
      squares.push({ left: point.x, top: point.y, size: Math.max(18, gap * 0.92) });
    }
    callback(squares);
  }

  // ── 走子动画 ─────────────────────────────────────────────

  private ensureDog(): DogRig {
    if (!this.dog) {
      this.dog = createDog();
      this.dog.group.visible = false;
      this.dogGroup.add(this.dog.group);
    }
    return this.dog;
  }

  private startFlight(move: Move): void {
    this.cancelFlight();
    if (this.options.reducedMotion) return;
    const destination = this.pieces.get(squareKey(move.to.x, move.to.y));
    if (!destination) return;

    const dog = this.ensureDog();
    const from = boardToWorld(move.from.x, move.from.y);
    const to = boardToWorld(move.to.x, move.to.y);
    const angle = Math.atan2(-(to.z - from.z), to.x - from.x);
    dog.group.position.set(from.x, SURFACE_Y, from.z);
    dog.group.rotation.y = angle;
    dog.group.visible = true;
    for (const material of dog.materials) material.opacity = 1;

    const carried = this.createCarriedPiece(destination.side, destination.kind, dog);
    this.hiddenKey = squareKey(move.to.x, move.to.y);
    destination.group.visible = false;

    this.flight = { from: move.from, to: move.to, elapsed: 0, phase: 'run', carried };
  }

  /** 顶在狗背上的临时棋子：材质单独一份，落地时连贴图一起销毁 */
  private createCarriedPiece(side: Side, kind: PieceKind, dog: DogRig): THREE.Group {
    const body = new THREE.Mesh(this.geometry(), this.cylinderMaterials());
    body.position.y = PIECE_HEIGHT / 2;
    body.castShadow = true;
    const face = new THREE.Mesh(this.faces(), this.faceMaterial(side, kind));
    face.rotation.x = -Math.PI / 2;
    face.position.y = PIECE_HEIGHT + 0.0015;
    const group = new THREE.Group();
    group.position.set(dog.carry.x, dog.carry.y, 0);
    group.add(body, face);
    dog.group.add(group);
    return group;
  }

  /** 随身棋子与棋盘上的棋子共用几何和材质，摘掉即可，不做销毁 */
  private dropCarried(flight: Flight): void {
    if (!flight.carried) return;
    flight.carried.removeFromParent();
    flight.carried = null;
  }

  private showDestination(): void {
    if (!this.hiddenKey) return;
    const destination = this.pieces.get(this.hiddenKey);
    if (destination) destination.group.visible = true;
    this.hiddenKey = null;
  }

  private cancelFlight(): void {
    const flight = this.flight;
    this.flight = null;
    if (flight) this.dropCarried(flight);
    this.showDestination();
    if (this.dog) {
      this.dog.group.visible = false;
      for (const material of this.dog.materials) material.opacity = 1;
    }
  }

  private updateFlight(delta: number): void {
    const flight = this.flight;
    const dog = this.dog;
    if (!flight || !dog) return;
    flight.elapsed += delta;

    if (flight.phase === 'run') {
      const from = boardToWorld(flight.from.x, flight.from.y);
      const to = boardToWorld(flight.to.x, flight.to.y);
      const t = Math.min(1, flight.elapsed / FLIGHT_SECONDS);
      const eased = t * t * (3 - 2 * t);
      dog.group.position.set(
        from.x + (to.x - from.x) * eased,
        SURFACE_Y + Math.sin(Math.PI * t) * 0.05,
        from.z + (to.z - from.z) * eased,
      );
      const stride = Math.sin(flight.elapsed * 44);
      dog.legs.forEach((leg, index) => {
        leg.rotation.z = stride * 0.55 * (index % 2 === 0 ? 1 : -1);
      });
      dog.tail.rotation.z = 2.35 + Math.sin(flight.elapsed * 30) * 0.32;
      dog.head.rotation.z = -0.05 + stride * 0.05;
      if (t >= 1) {
        this.dropCarried(flight);
        this.showDestination();
        flight.phase = 'fade';
        flight.elapsed = 0;
      }
      return;
    }

    const remaining = Math.max(0, 1 - flight.elapsed / FADE_SECONDS);
    for (const material of dog.materials) material.opacity = remaining;
    if (remaining <= 0) {
      dog.group.visible = false;
      for (const material of dog.materials) material.opacity = 1;
      this.flight = null;
    }
  }

  // ── 将军呼吸与渲染循环 ───────────────────────────────────

  private updateCheckPosition(): void {
    if (!this.checkRing) return;
    if (!this.checkSide) {
      this.checkRing.visible = false;
      return;
    }
    const king = this.kings[this.checkSide];
    if (!king) {
      this.checkRing.visible = false;
      return;
    }
    const spot = boardToWorld(king.x, king.y);
    this.checkRing.position.set(spot.x, MARKER_Y + 0.002, spot.z);
    this.checkRing.visible = true;
  }

  private readonly tick = (): void => {
    const delta = Math.min(this.clock.getDelta(), 0.05);
    this.elapsed += delta;
    this.updateFlight(delta);
    if (this.checkRing && this.checkRing.visible && !this.options.reducedMotion) {
      const wave = Math.sin((this.elapsed / PULSE_SECONDS) * Math.PI * 2);
      const scale = 1 + wave * 0.06;
      this.checkRing.scale.set(scale, scale, 1);
      const material = this.checkRing.material;
      if (material instanceof THREE.MeshBasicMaterial) {
        material.opacity = 0.72 + wave * 0.16;
      }
    }
    this.renderer.render(this.scene, this.camera);
  };
}
