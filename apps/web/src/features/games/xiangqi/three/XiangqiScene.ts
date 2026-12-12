/**
 * 立体棋盘场景：木板、棋子、落点提示、上一步走向与走子的小狗全部由 three.js 绘制。
 *
 * 对局状态仍由 useXiangqiGame 维护，这里只负责把传入的状态画出来，不碰规则；
 * 鼠标点击走画布射线拾取（尺寸有偏差也不会点偏），键盘与无障碍仍用叠在上层的热区按钮。
 */
import * as THREE from 'three';

import type { Board, Move, Piece, PieceKind, Position, Side } from '../types';
import { boardToWorld, PLATE, squareKey, worldToBoard } from './coords';
import { DOG_CARRY, loadDogModel, type DogModel } from './dog';
import { createBoardTexture, createContactShadowTexture, createPieceTexture } from './textures';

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
  /** 直接在画布上点到了某个十字：热区层只留给键盘，鼠标走射线拾取 */
  onSquarePick?: (position: { x: number; y: number }) => void;
  /** 小狗开始驮棋子 / 棋子到站时回调，上层据此锁住下一步 */
  onFlightChange?: (running: boolean) => void;
  /** 吃子落地：被吃的棋子交给页面上的飞行元素，从棋盘飞到战果托盘 */
  onCaptureArrive?: (info: { capturer: Side; square: Position; piece: Piece }) => void;
}

const PIECE_RADIUS = 0.42;
/** 棋子厚度：做到直径的三分之一，侧面看得出来厚度 */
const PIECE_HEIGHT = 0.26;
/** 棋子顶面的平面（写字的那片），比柱身略小，外圈留一圈倒角 */
const FACE_RADIUS = PIECE_RADIUS * 0.92;
/** 棋子摆在木板上方一点点，避免和木板贴图打架 */
const SURFACE_Y = 0.012;
/** 标记层再高一点，压在棋子下面 */
const MARKER_Y = 0.006;
/** 到站后小狗淡出的时长 */
const FADE_SECONDS = 0.16;
/** 被吃掉的棋子飞向吃子一方的时长 */
const CAPTURE_SECONDS = 0.58;
const PULSE_SECONDS = 1.1;
/** 相机仰角：压低到 56°，棋子的侧面、厚度和投影都看得出来 */
const CAMERA_ELEVATION = THREE.MathUtils.degToRad(56);
const CAMERA_FOV = 30;
/** 棋盘占画面的比例，1 为刚好贴边 */
const FIT_RATIO = 0.97;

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
  /** 这一程用多久，由「走子速度」设置换算 */
  seconds: number;
  phase: 'run' | 'fade';
  /** 顶在狗背上的临时棋子 */
  carried: THREE.Group | null;
  /** 吃子方：被吃的棋子往哪一边飞 */
  capturer: Side;
  /** 被吃掉、还留在原地等吃子棋子落地的棋子 */
  ghost: GhostPiece | null;
  /** 被吃掉的棋子本身，落地后交给页面飞向托盘 */
  captured: Piece | null;
}

/** 被吃掉的棋子：自己的材质（会淡出），落地前一直留在原位 */
interface GhostPiece {
  group: THREE.Group;
  materials: THREE.Material[];
}

/** 一次性的小动画（吃子飞走、落点扩散圈） */
interface SceneEffect {
  elapsed: number;
  /** 返回 false 表示播完了 */
  update: (delta: number) => boolean;
  dispose: () => void;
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
  /** 射线拾取：点棋盘时用它把屏幕坐标换成棋子坐标 */
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private surfaceMesh: THREE.Mesh | null = null;
  private readonly selectionGroup = new THREE.Group();
  private readonly moveGroup = new THREE.Group();
  private readonly dogGroup = new THREE.Group();
  /** 吃子动画等一次性效果挂在这里 */
  private readonly effectGroup = new THREE.Group();
  private readonly textures: THREE.Texture[] = [];
  private readonly clock = new THREE.Clock();
  /** 棋子面（带字的贴图）材质，按红黑与兵种缓存 */
  private readonly faceMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private pieces = new Map<string, PieceView>();
  private kings: Partial<Record<Side, Position>> = {};
  /** 棋子柱身、顶面与接触阴影，所有棋子共用 */
  private bodyMaterial: THREE.MeshStandardMaterial | null = null;
  private pieceGeometry: THREE.LatheGeometry | null = null;
  private faceGeometry: THREE.PlaneGeometry | null = null;
  private contactMaterial: THREE.MeshBasicMaterial | null = null;
  private contactGeometry: THREE.PlaneGeometry | null = null;
  private dog: DogModel | null = null;
  private dogLoading = false;
  private flight: Flight | null = null;
  private effects: SceneEffect[] = [];
  /** 小狗正带着的落点棋子先藏起来，落地再显示 */
  private hiddenKey: string | null = null;
  /** 上一次通知给上层的「小狗在跑」状态，避免重复回调 */
  private flightRunning = false;
  private checkRing: THREE.Mesh | null = null;
  private checkSide: Side | null = null;
  private landscape = false;
  /** 在线对弈执黑时把棋盘转 180°，让自己的棋子在下方 */
  private flipped = false;
  private width = 0;
  private height = 0;
  private elapsed = 0;
  private accent = FALLBACK_ACCENT;
  private disposed = false;

  constructor(container: HTMLElement, options: SceneOptions) {
    this.options = options;
    this.canvas = document.createElement('canvas');
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    container.appendChild(this.canvas);
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 0.1, 120);
    this.scene.add(this.boardGroup);
    this.boardGroup.add(
      this.piecesGroup,
      this.selectionGroup,
      this.moveGroup,
      this.effectGroup,
      this.dogGroup,
    );

    this.buildEnvironment();
    this.buildLights();
    this.buildBoard();
    this.checkRing = this.createRingMesh(0.44, 0.52, CAPTURE_COLOR, 0.85);
    this.checkRing.visible = false;
    this.boardGroup.add(this.checkRing);

    this.renderer.setAnimationLoop(this.tick);
    void this.prepareDog();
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

  /**
   * 画布上的射线拾取：热区是 DOM 按投影摆的，一旦尺寸/DPR 有偏差就会点偏，
   * 这里直接用摄像头射线打棋子，点到哪颗就是哪颗，不依赖热区。
   */
  private readonly handlePointerDown = (event: PointerEvent): void => {
    const callback = this.options.onSquarePick;
    if (!callback) return;
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this.pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);

    // 先看有没有点到棋子：棋子是挂在 boardGroup 里的，world 矩阵已经含朝向
    for (const hit of this.raycaster.intersectObject(this.piecesGroup, true)) {
      const square = this.squareOf(hit.object);
      if (square) {
        callback(square);
        return;
      }
    }

    // 没点到棋子就落在棋盘面上，换算成最近的十字
    if (!this.surfaceMesh) return;
    const [surfaceHit] = this.raycaster.intersectObject(this.surfaceMesh, false);
    if (!surfaceHit) return;
    const local = this.boardGroup.worldToLocal(surfaceHit.point.clone());
    const position = worldToBoard(local.x, local.z);
    if (position) callback(position);
  };

  /** 顺着父节点找棋子所属的格（点到的可能是棋身、字面或接触阴影） */
  private squareOf(object: THREE.Object3D): { x: number; y: number } | null {
    let node: THREE.Object3D | null = object;
    while (node) {
      const square = node.userData?.square as { x: number; y: number } | undefined;
      if (square) return square;
      node = node.parent;
    }
    return null;
  }

  /** 能不能落子：只影响光标，真正的拦截在业务层 */
  setInteractive(interactive: boolean): void {
    this.canvas.style.cursor = interactive ? 'pointer' : 'default';
  }

  /** 横向铺满时棋盘跟着转 90°，长边顺着页面较长的一边 */
  setLandscape(landscape: boolean): void {
    if (landscape === this.landscape) return;
    this.landscape = landscape;
    this.layout();
  }

  /** 在线对弈执黑：棋盘再转 180°，黑方落到自己这一侧 */
  setFlipped(flipped: boolean): void {
    if (flipped === this.flipped) return;
    this.flipped = flipped;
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

  /**
   * 上一步：起点圆环、落点光环与一支箭头。
   * animate 为真时小狗驮着棋子跑过去，seconds 是这一程的时长（来自「走子速度」设置）；
   * captured 是这一手被吃掉的棋子，它会留在原地，等吃子的棋子落地再飞向吃子一方。
   */
  setLastMove(
    move: Move | null,
    animate: boolean,
    seconds: number,
    captured: Piece | null = null,
  ): void {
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
    if (animate) this.startFlight(move, seconds, captured);
    else {
      this.cancelFlight();
      // 悔棋、重开：正在飞的被吃棋子直接收掉，别留在画面上
      this.clearEffects();
    }
  }

  setCheck(side: Side | null): void {
    this.checkSide = side;
    if (this.checkRing) this.checkRing.visible = side !== null;
    this.updateCheckPosition();
  }

  dispose(): void {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.clearEffects();
    this.cancelFlight();
    this.clearSelection();
    this.clearMove();
    this.dog?.mixer.stopAllAction();
    for (const material of this.faceMaterials.values()) material.dispose();
    this.faceMaterials.clear();
    this.bodyMaterial?.dispose();
    this.bodyMaterial = null;
    this.pieceGeometry?.dispose();
    this.pieceGeometry = null;
    this.faceGeometry?.dispose();
    this.faceGeometry = null;
    this.contactMaterial?.dispose();
    this.contactMaterial = null;
    this.contactGeometry?.dispose();
    this.contactGeometry = null;
    for (const texture of this.textures) texture.dispose();
    this.textures.length = 0;
    this.renderer.dispose();
    // 立刻释放 WebGL 上下文：反复切换立体/平面棋盘时不会把上下文用光
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.forceContextLoss();
    this.scene.clear();
    this.canvas.remove();
  }

  // ── 场景搭建 ─────────────────────────────────────────────

  /** 用一张渐变天空当环境光贴图，木器和棋子才有柔和的高光与反射 */
  private buildEnvironment(): void {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 32;
    const context = canvas.getContext('2d');
    if (!context) return;
    const gradient = context.createLinearGradient(0, 0, 0, 32);
    gradient.addColorStop(0, '#fff8ec');
    gradient.addColorStop(0.45, '#e3d2b6');
    gradient.addColorStop(0.62, '#c9ad82');
    gradient.addColorStop(1, '#4a3018');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 64, 32);

    const texture = new THREE.CanvasTexture(canvas);
    texture.mapping = THREE.EquirectangularReflectionMapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    const target = new THREE.PMREMGenerator(this.renderer).fromEquirectangular(texture);
    this.scene.environment = target.texture;
    this.scene.environmentIntensity = 0.6;
    texture.dispose();
  }

  private buildLights(): void {
    this.scene.add(new THREE.HemisphereLight(0xfff4e2, 0x5a3d22, 0.4));
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.16));

    // 主光压低一些，棋子侧面有明暗、投影也拉长，立体感主要靠它
    const key = new THREE.DirectionalLight(0xfff2dc, 2.6);
    key.position.set(5.2, 7.4, 6.2);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -9;
    key.shadow.camera.right = 9;
    key.shadow.camera.top = 9;
    key.shadow.camera.bottom = -9;
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 40;
    key.shadow.bias = -0.0008;
    key.shadow.normalBias = 0.015;
    key.shadow.radius = 3;
    this.scene.add(key);

    // 冷色补光从背面勾一条边，避免暗部糊成一片
    const rim = new THREE.DirectionalLight(0xa9c7ff, 0.7);
    rim.position.set(-6.5, 5, -6);
    this.scene.add(rim);

    // 地面反光：从下往上一点点暖色，棋子底部不至于死黑
    const bounce = new THREE.DirectionalLight(0xc99a63, 0.32);
    bounce.position.set(0.5, -4, 3);
    this.scene.add(bounce);
  }

  private buildBoard(): void {
    const woodSide = new THREE.MeshStandardMaterial({
      color: 0xa9763d,
      roughness: 0.78,
      metalness: 0.02,
    });
    const sideHeight = 0.3;
    const top = new THREE.Mesh(
      new THREE.BoxGeometry(PLATE.width, sideHeight, PLATE.depth),
      woodSide,
    );
    top.position.y = -sideHeight / 2;
    top.castShadow = true;
    top.receiveShadow = true;
    this.boardGroup.add(top);

    // 下面再垫一层稍大的底板，木板就有厚度和台阶，看起来像一块实木棋盘
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(PLATE.width + 0.34, 0.32, PLATE.depth + 0.34),
      new THREE.MeshStandardMaterial({ color: 0x8b5c2c, roughness: 0.85, metalness: 0.02 }),
    );
    base.position.y = -sideHeight - 0.16;
    base.castShadow = true;
    base.receiveShadow = true;
    this.boardGroup.add(base);

    const texture = createBoardTexture();
    this.textures.push(texture);
    const surface = new THREE.Mesh(
      new THREE.PlaneGeometry(PLATE.width, PLATE.depth),
      new THREE.MeshStandardMaterial({
        map: texture,
        roughness: 0.62,
        metalness: 0.03,
        envMapIntensity: 0.7,
      }),
    );
    surface.rotation.x = -Math.PI / 2;
    surface.receiveShadow = true;
    this.boardGroup.add(surface);
    this.surfaceMesh = surface;

    // 木板浮在地面上，用一块只接收阴影的透明平面托住，看起来有空间感
    const shadowCatcher = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.ShadowMaterial({ opacity: 0.22 }),
    );
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.position.y = -sideHeight - 0.42;
    shadowCatcher.receiveShadow = true;
    this.scene.add(shadowCatcher);
  }

  private faceMaterial(side: Side, kind: PieceKind): THREE.MeshStandardMaterial {
    const key = `${side}-${kind}`;
    const cached = this.faceMaterials.get(key);
    if (cached) return cached;
    const texture = createPieceTexture(side, kind);
    this.textures.push(texture);
    const material = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.38,
      metalness: 0.04,
      envMapIntensity: 0.8,
      transparent: true,
      depthWrite: false,
    });
    this.faceMaterials.set(key, material);
    return material;
  }

  private faces(): THREE.PlaneGeometry {
    if (!this.faceGeometry) {
      this.faceGeometry = new THREE.PlaneGeometry(FACE_RADIUS * 2, FACE_RADIUS * 2);
    }
    return this.faceGeometry;
  }

  /** 棋子外形：车出来的圆饼，上下各有一圈倒角，光打上去有高光 */
  private geometry(): THREE.LatheGeometry {
    if (!this.pieceGeometry) {
      const r = PIECE_RADIUS;
      const h = PIECE_HEIGHT;
      const profile = [
        new THREE.Vector2(0, 0),
        new THREE.Vector2(r * 0.95, 0),
        new THREE.Vector2(r * 0.995, h * 0.05),
        new THREE.Vector2(r, h * 0.72),
        new THREE.Vector2(r * 0.995, h * 0.9),
        new THREE.Vector2(r * 0.965, h * 0.975),
        new THREE.Vector2(FACE_RADIUS, h),
        new THREE.Vector2(0, h),
      ];
      this.pieceGeometry = new THREE.LatheGeometry(profile, 64);
    }
    return this.pieceGeometry;
  }

  /** 棋子底下的接触阴影，让棋子看起来是压在木板上 */
  private contactShadow(): THREE.Mesh {
    let material = this.contactMaterial;
    let geometry = this.contactGeometry;
    if (!material || !geometry) {
      const texture = createContactShadowTexture();
      this.textures.push(texture);
      material = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
      geometry = new THREE.PlaneGeometry(1.1, 1.1);
      this.contactMaterial = material;
      this.contactGeometry = geometry;
    }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.rotation.x = -Math.PI / 2;
    return mesh;
  }

  private addPiece(side: Side, kind: PieceKind, x: number, y: number): PieceView {
    const body = new THREE.Mesh(this.geometry(), this.boardPieceMaterial());
    body.castShadow = true;
    body.receiveShadow = true;
    const face = new THREE.Mesh(this.faces(), this.faceMaterial(side, kind));
    face.rotation.x = -Math.PI / 2;
    face.position.y = PIECE_HEIGHT + 0.0015;

    const group = new THREE.Group();
    group.userData.square = { x, y };
    const spot = boardToWorld(x, y);
    group.position.set(spot.x, SURFACE_Y, spot.z);
    const shadow = this.contactShadow();
    shadow.position.y = -SURFACE_Y + 0.004;
    group.add(shadow, body, face);
    // 小狗正带着这颗棋子时先藏着，落地后再现身
    if (this.hiddenKey === squareKey(x, y)) group.visible = false;
    this.piecesGroup.add(group);
    return { group, side, kind };
  }

  private boardPieceMaterial(): THREE.MeshStandardMaterial {
    if (!this.bodyMaterial) {
      this.bodyMaterial = new THREE.MeshStandardMaterial({
        color: 0xe8cfa0,
        roughness: 0.42,
        metalness: 0.05,
        envMapIntensity: 0.9,
      });
    }
    return this.bodyMaterial;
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
    // 横放时逆时针转 90°，红方落在左边，与平面棋盘的横屏朝向一致；
    // 执黑时再转 180°，让黑方落在自己这一侧
    this.boardGroup.rotation.y = (this.landscape ? -Math.PI / 2 : 0) + (this.flipped ? Math.PI : 0);
    this.boardGroup.updateMatrixWorld(true);
    this.fitCamera();
    this.emitLayout();
  }

  /** 沿固定的仰角后退到刚好放得下整块木板（含厚度）的距离 */
  private fitCamera(): void {
    const target = new THREE.Vector3(0, -0.1, 0);
    const direction = new THREE.Vector3(
      0,
      Math.sin(CAMERA_ELEVATION),
      Math.cos(CAMERA_ELEVATION),
    ).normalize();
    const halfWidth = PLATE.width / 2 + 0.17;
    const halfDepth = PLATE.depth / 2 + 0.17;
    const corners: THREE.Vector3[] = [];
    for (const x of [-halfWidth, halfWidth]) {
      for (const y of [-0.62, 0]) {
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

  /** 小狗模型是异步加载的，模型没就绪时这一手直接落位，不耽误下棋 */
  private async prepareDog(): Promise<void> {
    if (this.dog || this.dogLoading) return;
    this.dogLoading = true;
    try {
      const dog = await loadDogModel();
      if (this.disposed) {
        dog.mixer.stopAllAction();
        return;
      }
      this.dog = dog;
      this.dogGroup.add(dog.group);
    } catch (error) {
      console.warn('小狗模型加载失败，走子不再播放小狗动画', error);
    } finally {
      this.dogLoading = false;
    }
  }

  private startFlight(move: Move, seconds: number, captured: Piece | null): void {
    this.cancelFlight();
    if (this.options.reducedMotion) return;
    const dog = this.dog;
    const destination = this.pieces.get(squareKey(move.to.x, move.to.y));
    if (!dog || !destination) return;

    const from = boardToWorld(move.from.x, move.from.y);
    const to = boardToWorld(move.to.x, move.to.y);
    dog.group.position.set(from.x, SURFACE_Y, from.z);
    // 模型头朝 +Z：让 +Z 指向前进方向
    dog.group.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
    dog.group.visible = true;
    for (const material of dog.materials) material.opacity = 1;
    dog.mixer.stopAllAction();
    // 按「每格用时」选步态与播放速率：走两格的时长翻倍，但节奏和走一格时一样
    const cells = Math.max(1, Math.hypot(to.x - from.x, to.z - from.z));
    const pace = seconds / cells;
    const action = pace > 0.7 ? dog.walk : dog.run;
    action.reset();
    action.timeScale = THREE.MathUtils.clamp((0.36 / pace) * 1.8, 0.7, 3.2);
    action.play();

    const carried = this.createCarriedPiece(destination.side, destination.kind, dog);
    // 吃子：被吃的棋子先留在原位，等小狗把吃子棋子送到再飞走
    const ghost = captured ? this.createGhost(captured.side, captured.kind, move.to) : null;
    this.hiddenKey = squareKey(move.to.x, move.to.y);
    destination.group.visible = false;

    this.flight = {
      from: move.from,
      to: move.to,
      elapsed: 0,
      seconds,
      phase: 'run',
      carried,
      capturer: destination.side,
      ghost,
      captured,
    };
    this.notifyFlight(true);
  }

  /** 被吃掉的棋子：材质单独一份（会淡出），摆在原来的格子上 */
  private createGhost(side: Side, kind: PieceKind, at: Position): GhostPiece {
    const bodyMaterial = this.boardPieceMaterial().clone();
    bodyMaterial.transparent = true;
    const faceMaterial = this.faceMaterial(side, kind).clone();
    faceMaterial.transparent = true;
    const body = new THREE.Mesh(this.geometry(), bodyMaterial);
    body.castShadow = true;
    const face = new THREE.Mesh(this.faces(), faceMaterial);
    face.rotation.x = -Math.PI / 2;
    face.position.y = PIECE_HEIGHT + 0.0015;
    const group = new THREE.Group();
    const spot = boardToWorld(at.x, at.y);
    group.position.set(spot.x, SURFACE_Y, spot.z);
    group.add(body, face);
    this.effectGroup.add(group);
    return { group, materials: [bodyMaterial, faceMaterial] };
  }

  /** 收掉棋盘上的替身：被吃的棋子从此由页面上的飞行元素接手 */
  private disposeGhost(flight: Flight): void {
    const ghost = flight.ghost;
    if (!ghost) return;
    ghost.group.removeFromParent();
    for (const material of ghost.materials) material.dispose();
    flight.ghost = null;
  }

  /** 吃子的位置扩散一圈，标出是在哪儿吃的 */
  private playImpact(at: Position): void {
    const spot = boardToWorld(at.x, at.y);
    const ring = this.createRingMesh(0.24, 0.36, CAPTURE_COLOR, 0.9);
    ring.position.set(spot.x, MARKER_Y + 0.01, spot.z);
    this.effectGroup.add(ring);

    const effect: SceneEffect = {
      elapsed: 0,
      update: (delta) => {
        effect.elapsed += delta;
        const t = Math.min(1, effect.elapsed / CAPTURE_SECONDS);
        const spread = THREE.MathUtils.clamp(t / 0.6, 0, 1);
        ring.scale.setScalar(1 + spread * 2.6);
        if (ring.material instanceof THREE.MeshBasicMaterial) {
          ring.material.opacity = 0.9 * (1 - spread);
        }
        return t < 1;
      },
      dispose: () => {
        ring.removeFromParent();
        ring.geometry.dispose();
        if (ring.material instanceof THREE.Material) ring.material.dispose();
      },
    };
    this.effects.push(effect);
  }

  private clearEffects(): void {
    for (const effect of this.effects) effect.dispose();
    this.effects = [];
  }

  /** 只在状态真的变化时通知上层：走子动画期间对方不能走下一步 */
  private notifyFlight(running: boolean): void {
    if (this.flightRunning === running) return;
    this.flightRunning = running;
    this.options.onFlightChange?.(running);
  }

  /** 驮在狗背上的临时棋子：与棋盘上的棋子共用几何和材质，落地摘掉即可 */
  private createCarriedPiece(side: Side, kind: PieceKind, dog: DogModel): THREE.Group {
    const body = new THREE.Mesh(this.geometry(), this.boardPieceMaterial());
    body.castShadow = true;
    const face = new THREE.Mesh(this.faces(), this.faceMaterial(side, kind));
    face.rotation.x = -Math.PI / 2;
    face.position.y = PIECE_HEIGHT + 0.0015;
    const group = new THREE.Group();
    group.position.set(DOG_CARRY.x, DOG_CARRY.y, DOG_CARRY.z);
    group.add(body, face);
    // 挂在狗身上，跟着一起跑
    dog.group.add(group);
    return group;
  }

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
    if (flight) {
      this.dropCarried(flight);
      // 还没到站就被取消（悔棋、重开）：被吃的棋子直接收掉
      this.disposeGhost(flight);
    }
    this.showDestination();
    this.notifyFlight(false);
    if (this.dog) {
      this.dog.group.visible = false;
      this.dog.mixer.stopAllAction();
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
      const t = Math.min(1, flight.elapsed / flight.seconds);
      const eased = t * t * (3 - 2 * t);
      // 跑动时身体轻微起伏，不跳起来，像小跑
      dog.group.position.set(
        from.x + (to.x - from.x) * eased,
        SURFACE_Y + Math.abs(Math.sin(t * Math.PI * 2)) * 0.018,
        from.z + (to.z - from.z) * eased,
      );
      if (t >= 1) {
        // 棋子已经落到目标格，对方可以走下一步；小狗自己淡出，被吃的棋子这时才飞走
        this.dropCarried(flight);
        this.showDestination();
        this.notifyFlight(false);
        if (flight.captured && flight.ghost) {
          // 被吃的棋子交给页面上的飞行元素，从棋盘飞向战果托盘
          this.options.onCaptureArrive?.({
            capturer: flight.capturer,
            square: flight.to,
            piece: flight.captured,
          });
          this.disposeGhost(flight);
          this.playImpact(flight.to);
        }
        flight.phase = 'fade';
        flight.elapsed = 0;
      }
      return;
    }

    const remaining = Math.max(0, 1 - flight.elapsed / FADE_SECONDS);
    for (const material of dog.materials) material.opacity = remaining;
    if (remaining <= 0) {
      dog.group.visible = false;
      dog.mixer.stopAllAction();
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
    if (this.dog?.group.visible) this.dog.mixer.update(delta);
    this.updateFlight(delta);
    if (this.effects.length > 0) {
      this.effects = this.effects.filter((effect) => {
        if (effect.update(delta)) return true;
        effect.dispose();
        return false;
      });
    }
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
