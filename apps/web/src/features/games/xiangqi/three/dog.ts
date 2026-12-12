/**
 * 走子的小狗：用 Khronos glTF 示例资产里的狐狸模型（自带 Walk / Run 骨骼动画）。
 *
 * 版权：模型 PixelMannen（CC0）；骨骼与动画 tomkranis（CC-BY 4.0）；
 * glTF 转换 @AsoboStudio / @scurest（CC-BY 4.0）。取自 KhronosGroup/glTF-Sample-Assets。
 *
 * 模型自带单位是厘米、头朝 +Z、脚底在 y=0，这里缩放到约一格长，
 * 棋子顶在它背上（背线高度取自模型骨架，放大缩小都跟着走）。
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

import foxUrl from './fox.glb?url';

/** 缩放后小狗大约一格长（棋盘一格 = 1 个世界单位） */
const MODEL_SCALE = 0.0092;
/** 棋子落在背上的位置：模型背线在 y≈0.63、身体中段在 z≈0 处 */
export const DOG_CARRY = { x: 0, y: 0.6, z: 0 } as const;

export interface DogModel {
  /** 小狗整组：位置、朝向由场景控制；模型本体已按比例缩好 */
  group: THREE.Group;
  mixer: THREE.AnimationMixer;
  walk: THREE.AnimationAction;
  run: THREE.AnimationAction;
  /** 可透明材质，到站淡出时统一改透明度 */
  materials: THREE.MeshStandardMaterial[];
}

function clipOf(mixer: THREE.AnimationMixer, clip: THREE.AnimationClip | undefined) {
  if (!clip) throw new Error('小狗模型缺少动画片段');
  const action = mixer.clipAction(clip);
  action.setEffectiveWeight(1);
  return action;
}

/** 加载小狗模型；失败时抛出异常，由场景决定这次走子不播小狗 */
export async function loadDogModel(): Promise<DogModel> {
  const gltf = await new GLTFLoader().loadAsync(foxUrl);
  const model = gltf.scene;
  model.scale.setScalar(MODEL_SCALE);

  const materials: THREE.MeshStandardMaterial[] = [];
  model.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.castShadow = true;
    child.receiveShadow = false;
    // 骨骼动画的包围盒会超出静态包围盒，关掉视锥剔除免得跑到边缘被裁掉
    child.frustumCulled = false;
    const list = Array.isArray(child.material) ? child.material : [child.material];
    for (const material of list) {
      if (!(material instanceof THREE.MeshStandardMaterial)) continue;
      // 到站要淡出，提前打开透明通道，避免播放时改材质重新编译着色器
      material.transparent = true;
      material.opacity = 1;
      material.roughness = 0.85;
      material.metalness = 0;
      materials.push(material);
    }
  });

  const group = new THREE.Group();
  group.add(model);
  group.visible = false;

  const mixer = new THREE.AnimationMixer(model);
  const walkClip = gltf.animations.find((clip) => clip.name === 'Walk') ?? gltf.animations[0];
  const runClip = gltf.animations.find((clip) => clip.name === 'Run') ?? walkClip;

  return {
    group,
    mixer,
    walk: clipOf(mixer, walkClip),
    run: clipOf(mixer, runClip),
    materials,
  };
}
