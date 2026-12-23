import * as THREE from 'three';
import { keyTagTexture } from './textures.js';

// 주울 수 있는 물건의 모양 (교실에 놓인 것과 손에 든 것이 같은 모양을 쓴다).
// 모두 +z 방향으로 길게 만든다 (손전등은 +z 끝이 렌즈).

const geo = new Map();
const g = (key, make) => { if (!geo.has(key)) geo.set(key, make()); return geo.get(key); };
// 원기둥을 z축으로 눕힌 것 (+y였던 윗면이 +z로 간다)
const cylZ = (r0, r1, len, seg = 16) => g(`c${r0},${r1},${len}`, () => new THREE.CylinderGeometry(r1, r0, len, seg).rotateX(Math.PI / 2));

const mats = {};
const mat = (key, opts) => (mats[key] ||= new THREE.MeshStandardMaterial(opts));

function piece(geometry, material, x, y, z, order = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.userData.order = order;    // 손에 들었을 때 그리는 순서 (작을수록 먼저)
  return m;
}

// 손전등: 고무 손잡이 + 금속 목 + 머리 + 렌즈 + 빨간 스위치
export function flashlightModel() {
  const grp = new THREE.Group();
  const rubber = mat('rubber', { color: 0xa07a1c, roughness: 0.5 });   // 노란 고무 손전등 (어두운 데서도 눈에 띄게)
  const metal = mat('fmetal', { color: 0x4a4e54, metalness: 0.65, roughness: 0.35 });
  const lens = mat('lens', { color: 0xd9d6c8, roughness: 0.1, metalness: 0.2, emissive: 0xfff0dc, emissiveIntensity: 0 });
  grp.add(
    piece(cylZ(0.018, 0.018, 0.012), metal, 0, 0, -0.106, 1),     // 꼬리 마개
    piece(cylZ(0.017, 0.017, 0.15), rubber, 0, 0, -0.025, 2),     // 손잡이
    piece(cylZ(0.017, 0.026, 0.03), metal, 0, 0, 0.065, 3),       // 목 (앞으로 넓어진다)
    piece(cylZ(0.026, 0.026, 0.035), metal, 0, 0, 0.0975, 4),     // 머리
    piece(g('lensDisc', () => new THREE.CircleGeometry(0.021, 20)), lens, 0, 0, 0.1155, 5),
    piece(g('fswitch', () => new THREE.BoxGeometry(0.009, 0.006, 0.018)), mat('fswitch', { color: 0x8c2020, roughness: 0.5 }), 0, 0.018, 0.01, 6),
  );
  grp.userData.lens = lens;
  return grp;
}

// 퓨즈: 흰 사기 몸통 + 양쪽 놋쇠 마개 + 납작한 날 (카트리지 퓨즈. 잘 보이게 조금 크게)
export function fuseModel() {
  const grp = new THREE.Group();
  const ceramic = mat('ceramic', { color: 0xe6dfcc, roughness: 0.45 });
  const brass = mat('brass', { color: 0xb38b3e, metalness: 0.8, roughness: 0.35 });
  const band = mat('fband', { color: 0x9c2a26, roughness: 0.6 });
  grp.add(
    piece(cylZ(0.016, 0.016, 0.08), ceramic, 0, 0, 0, 1),
    piece(cylZ(0.0163, 0.0163, 0.014), band, 0, 0, 0, 2),
    piece(cylZ(0.018, 0.018, 0.02), brass, 0, 0, -0.047, 2),
    piece(cylZ(0.018, 0.018, 0.02), brass, 0, 0, 0.047, 2),
    piece(g('blade', () => new THREE.BoxGeometry(0.013, 0.003, 0.022)), brass, 0, 0, -0.066, 3),
    piece(g('blade', () => new THREE.BoxGeometry(0.013, 0.003, 0.022)), brass, 0, 0, 0.066, 3),
  );
  return grp;
}

// 열쇠: 놋쇠 열쇠 + 이름이 적힌 노란 꼬리표. 날 끝이 +z, 납작한 면이 +y를 본다
export function keyModel() {
  const grp = new THREE.Group();
  const brass = mat('brass', { color: 0xb38b3e, metalness: 0.8, roughness: 0.35 });
  const ring = mat('fmetal', { color: 0x4a4e54, metalness: 0.65, roughness: 0.35 });
  const tag = mat('keytag', { color: 0xd8b23a, roughness: 0.5 });
  const box = (w, h, d) => g(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
  const hoop = (key, r, t, flat) => g(key, () => new THREE.TorusGeometry(r, t, 8, 20).rotateX(Math.PI / 2).scale(1, flat, 1));
  grp.add(
    piece(hoop('kbow', 0.012, 0.0042, 0.45), brass, 0, 0, 0, 2),
    piece(box(0.007, 0.0032, 0.045), brass, 0, 0, 0.037, 2),
    piece(box(0.007, 0.003, 0.004), brass, 0.005, 0, 0.056, 3),
    piece(box(0.006, 0.003, 0.004), brass, 0.0045, 0, 0.048, 3),
    piece(box(0.004, 0.003, 0.004), brass, 0.0045, 0, 0.041, 3),
    piece(hoop('kring', 0.011, 0.001, 1), ring, 0, 0.001, -0.02, 1),
  );
  const label = new THREE.Group();                                     // 꼬리표는 고리에서 비스듬히 늘어진다
  label.add(piece(box(0.026, 0.0024, 0.058), tag, 0, 0, 0.034, 1));
  const face = piece(g('ktagface', () => new THREE.PlaneGeometry(0.05, 0.021).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2)), mat('ktag', { map: keyTagTexture('학생자치실'), roughness: 0.6 }), 0, 0.0014, 0.036, 2);
  label.add(face);
  label.position.set(-0.004, 0.0045, -0.012);
  label.rotation.y = -0.42;
  grp.add(label);
  return grp;
}

export const ITEMS = {
  flashlight: { label: '손전등', model: flashlightModel, icon: 'flashlight' },
  fuse: { label: '퓨즈', model: fuseModel, icon: 'fuse' },
  councilKey: { label: '학생자치실 열쇠', short: '자치실 열쇠', model: keyModel, icon: 'key' },
};

// 바닥·책상 위에 놓인 주울 물건. 교실 안 interactables에 넣는다.
// pos = 물건 가운데, ry = 눕힌 방향
export function placePickup(scene, item, pos, ry, inside) {
  const obj = ITEMS[item].model();
  obj.position.copy(pos);
  obj.rotation.y = ry;
  obj.userData.dynamic = true;          // 주우면 사라지므로 정적 메시 병합에서 뺀다
  obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  // 놓여 있는 손전등은 렌즈가 희미하게 빛을 받아 반짝인다 (불빛 없이도 찾을 수 있게)
  if (obj.userData.lens) obj.userData.lens.emissiveIntensity = 0.7;
  scene.add(obj);
  return { kind: 'pickup', item, label: ITEMS[item].label, position: pos.clone(), object: obj, taken: false, inside };
}

// 손에 든 모양: 세상 물체보다 항상 앞에 그린다. 반투명 물체(유리 등)까지 다 그린 뒤 맨 마지막에
// 깊이 버퍼만 비우고 그리므로 벽에 바짝 붙어도 손이 벽 속으로 파묻히지 않는다.
// (재질을 투명으로 표시해야 반투명 차례 맨 끝에 그려진다. 불투명도는 1이라 겉보기는 같다)
export function viewModel(item) {
  const obj = ITEMS[item].model();
  let lastFrame = -1;
  const clearOnce = (renderer) => {
    const f = renderer.info.render.frame;
    if (f !== lastFrame) { lastFrame = f; renderer.clearDepth(); }
  };
  const vm = new Map();
  obj.traverse((o) => {
    if (!o.isMesh) return;
    if (!vm.has(o.material)) {
      const m = o.material.clone();
      m.transparent = true;
      m.userData.unique = true;          // 재질 합치기(optimize.js)에서 빼 둔다
      vm.set(o.material, m);
    }
    o.material = vm.get(o.material);
    o.castShadow = false;
    o.receiveShadow = false;
    o.renderOrder = 1000 + o.userData.order;
    o.frustumCulled = false;
    o.onBeforeRender = clearOnce;
  });
  if (obj.userData.lens) obj.userData.lens = vm.get(obj.userData.lens);
  obj.userData.dynamic = true;
  return obj;
}
