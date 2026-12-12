/**
 * 走子的小狗：用基础几何体拼出来，跑动时四条腿交替、尾巴摆动，棋子顶在它背上。
 *
 * 整组原点在脚下地面、狗头朝 +x，调用方按走子方向旋转整组；
 * 材质统一设为可透明，跑到落点后整体淡出。
 */
import * as THREE from 'three';

const BODY_COLOR = 0xf4e2c2;
const EAR_COLOR = 0xd9a05b;
const DARK_COLOR = 0x3a2414;
const COLLAR_COLOR = 0xc0392b;

/** 棋子顶在背上的位置（相对狗脚下原点） */
const CARRY = { x: -0.14, y: 0.46 };

export interface DogRig {
  group: THREE.Group;
  /** 四条腿的关节，跑动时按相位摆动 */
  legs: THREE.Group[];
  /** 头与口鼻，跑动时轻微点头 */
  head: THREE.Group;
  /** 尾巴关节，摆动幅度大一些 */
  tail: THREE.Group;
  /** 所有材质，淡出时统一改透明度 */
  materials: THREE.MeshStandardMaterial[];
  /** 被顶起的棋子摆放位置 */
  carry: { x: number; y: number };
}

function createMaterial(color: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.62,
    metalness: 0.02,
    transparent: true,
    opacity: 1,
  });
}

/** 造一只小狗；group 交给场景摆到棋盘上，其余关节给动画用 */
export function createDog(): DogRig {
  const group = new THREE.Group();
  const materials: THREE.MeshStandardMaterial[] = [];
  const body = createMaterial(BODY_COLOR);
  const ear = createMaterial(EAR_COLOR);
  const dark = createMaterial(DARK_COLOR);
  const collar = createMaterial(COLLAR_COLOR);
  materials.push(body, ear, dark, collar);

  const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
    const item = new THREE.Mesh(geometry, material);
    item.castShadow = true;
    item.receiveShadow = false;
    return item;
  };

  // 身体：胶囊沿 x 躺下，比棋子略小，棋子压在上面
  const torso = mesh(new THREE.CapsuleGeometry(0.13, 0.4, 6, 16), body);
  torso.rotation.z = Math.PI / 2;
  torso.position.y = 0.3;
  group.add(torso);

  // 四条腿：关节在髋部，向下伸到地面
  const legs: THREE.Group[] = [];
  const legGeometry = new THREE.CapsuleGeometry(0.035, 0.16, 4, 8);
  for (const x of [-0.24, 0.24]) {
    for (const z of [-0.09, 0.09]) {
      const joint = new THREE.Group();
      joint.position.set(x, 0.22, z);
      const leg = mesh(legGeometry, body);
      leg.position.y = -0.1;
      joint.add(leg);
      group.add(joint);
      legs.push(joint);
    }
  }

  // 头：嘴朝前，耳朵、鼻子与眼睛单独上色
  const head = new THREE.Group();
  head.position.set(0.34, 0.36, 0);
  const skull = mesh(new THREE.SphereGeometry(0.15, 20, 16), body);
  head.add(skull);
  const muzzle = mesh(new THREE.SphereGeometry(0.078, 16, 12), body);
  muzzle.position.set(0.15, -0.02, 0);
  muzzle.scale.set(1.25, 0.9, 0.9);
  head.add(muzzle);
  const nose = mesh(new THREE.SphereGeometry(0.032, 12, 10), dark);
  nose.position.set(0.25, -0.01, 0);
  head.add(nose);
  for (const z of [-0.075, 0.075]) {
    const eye = mesh(new THREE.SphereGeometry(0.023, 10, 8), dark);
    eye.position.set(0.13, 0.06, z);
    head.add(eye);
    const flap = mesh(new THREE.SphereGeometry(0.06, 12, 10), ear);
    flap.position.set(0.01, 0.13, z * 1.3);
    flap.scale.set(0.55, 1, 0.85);
    flap.rotation.x = z > 0 ? -0.3 : 0.3;
    head.add(flap);
  }
  group.add(head);

  // 项圈
  const ring = mesh(new THREE.TorusGeometry(0.135, 0.026, 8, 24), collar);
  ring.position.set(0.26, 0.34, 0);
  ring.rotation.y = Math.PI / 2;
  group.add(ring);

  // 尾巴：关节在屁股上方，向上翘起
  const tail = new THREE.Group();
  tail.position.set(-0.34, 0.32, 0);
  tail.rotation.z = 2.35;
  const tailMesh = mesh(new THREE.CapsuleGeometry(0.028, 0.16, 4, 8), body);
  tailMesh.position.y = 0.11;
  tail.add(tailMesh);
  group.add(tail);

  return { group, legs, head, tail, materials, carry: CARRY };
}
