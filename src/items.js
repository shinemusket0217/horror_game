import * as THREE from 'three';
import { knurlTexture } from './textures.js';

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

// 열쇠: 니켈 도금한 납작한 현관 열쇠 + 두 겹으로 감긴 고리. 날 끝이 +z, 납작한 면이 ±y를 본다. 치수는 mm로 적는다
const mm = (pts) => pts.map(([x, z]) => new THREE.Vector2(x / 1000, z / 1000));
// 모서리를 r(mm)만큼 둥글린 다각형
function rounded(pts, r, Kind = THREE.Shape) {
  const path = new Kind(), v = mm(pts), n = v.length;
  v.forEach((p, i) => {
    const toward = (q) => p.clone().add(q.clone().sub(p).setLength(Math.min(r / 1000, p.distanceTo(q) * 0.48))), a = toward(v[(i + n - 1) % n]), b = toward(v[(i + 1) % n]);
    if (i) path.lineTo(a.x, a.y); else path.moveTo(a.x, a.y);
    path.quadraticCurveTo(p.x, p.y, b.x, b.y);
  });
  path.closePath();
  return path;
}
// 모양을 두께 t(mm)로 세운다 (가운데가 y = 0). 가장자리는 살짝 깎는다
const plate = (shape, t, bevel = 0.25) => new THREE.ExtrudeGeometry(shape, { depth: (t - bevel * 2) / 1000, bevelEnabled: true, bevelThickness: bevel / 1000, bevelSize: bevel / 1000, bevelOffset: -bevel / 1000, bevelSegments: 2, curveSegments: 5 })
  .translate(0, 0, -(t / 2 - bevel) / 1000).rotateX(Math.PI / 2);
export function keyModel() {
  const grp = new THREE.Group();
  const nickel = mat('nickel', { color: 0xb9b2a4, metalness: 0.4, roughness: 0.32 });
  const knurl = mat('knurl', { map: knurlTexture(), color: 0xd2ccc0, metalness: 0.35, roughness: 0.42 });
  const steel = mat('keyring', { color: 0xc6c6c4, metalness: 0.45, roughness: 0.2 });
  const HEAD = [[-7.5, -13], [7.5, -13], [13, -7], [13, 4], [7, 11.5], [-7, 11.5], [-13, 4], [-13, -7]];
  const inner = HEAD.map(([x, z]) => [x * 0.83, (z + 0.8) * 0.83 - 0.8]);
  const rim = g('krim', () => { const s = rounded(HEAD, 3.4); s.holes.push(rounded(inner, 2.6, THREE.Path)); return plate(s, 2.5, 0.4); });
  // 테두리 안의 오톨도톨한 판: 세 군데가 뚫려 있고, 위쪽 구멍에 고리를 건다
  const web = g('kweb', () => {
    const s = rounded(HEAD.map(([x, z]) => [x * 0.88, (z + 0.8) * 0.88 - 0.8]), 2.8);
    s.holes.push(rounded([[-5.4, -10.2], [5.4, -10.2], [0, -3.6]], 1.2, THREE.Path), rounded([[-9.6, -6.4], [-3.3, -0.2], [-9.6, 1.2]], 1, THREE.Path), rounded([[9.6, -6.4], [9.6, 1.2], [3.3, -0.2]], 1, THREE.Path));
    return plate(s, 1.5, 0.15);
  });
  // 날: 등 쪽과 이 쪽이 도톰하고 그 사이에 긴 홈이 파여 있다
  const TEETH = [[4.2, 16.5], [4.2, 19.5], [3.1, 20.8], [3.1, 22], [3.9, 23.2], [2.2, 25.3], [2.2, 26.6], [3.4, 28], [1.7, 30.2], [1.7, 31.5], [3.2, 33.3], [2.4, 34.6], [2.4, 36], [3.5, 37.6], [2.7, 39.4], [2.7, 40.4], [0.6, 43.2], [-1.6, 43.6], [-4.2, 41.2]];
  const shape = (pts) => new THREE.Shape(mm(pts));
  grp.add(
    piece(rim, nickel, 0, 0, 0, 2),
    piece(web, knurl, 0, 0, 0, 1),
    piece(g('kneck', () => plate(rounded([[-6.2, 9.5], [6.2, 9.5], [6.2, 15], [4.4, 17], [-4.4, 17], [-6.2, 15]], 1), 2.3, 0.3)), nickel, 0, 0, 0, 2),
    piece(g('kblade', () => plate(shape([[-4.2, 13], [4.2, 13], ...TEETH]), 1.3, 0.15)), nickel, 0, 0, 0, 2),
    piece(g('kspine', () => plate(shape([[-4.2, 13], [-2, 13], [-2, 43], [-4.2, 41.2]]), 2.1, 0.3)), nickel, 0, 0, 0, 3),
    piece(g('kbite', () => plate(shape([[-0.6, 13], [4.2, 13], ...TEETH.slice(0, 17), [-0.6, 43.1]]), 1.9, 0.2)), nickel, 0, 0, 0, 3),
  );
  const ring = new THREE.Group();                                       // 고리: 위쪽 구멍을 꿰고 비스듬히 선다
  for (const s of [-1, 1]) ring.add(piece(g('kloop', () => new THREE.TorusGeometry(0.0105, 0.0008, 8, 32)), steel, 0, 0, s * 0.0008, 1));
  ring.rotation.set(Math.PI / 2, 0.8, 0, 'ZXY');
  ring.position.set(0, 0, -0.0192);
  grp.add(ring);
  return grp;
}

// 굵은 건전지 하나. +y = 양극
export function batteryModel() {
  const grp = new THREE.Group(), cyl = (r, h, y) => new THREE.CylinderGeometry(r, r, h, 20).translate(0, y, 0);
  grp.add(
    piece(g('bbody', () => cyl(0.0163, 0.04, -0.008)), mat('bblack', { color: 0x1c1c1c, roughness: 0.45, metalness: 0.2 }), 0, 0, 0, 1),
    piece(g('bband', () => cyl(0.0164, 0.014, 0.019)), mat('bgold', { color: 0xb8892c, roughness: 0.45, metalness: 0.3 }), 0, 0, 0, 1),
    piece(g('bcap', () => cyl(0.0155, 0.003, 0.0275)), mat('keyring', { color: 0xc6c6c4, metalness: 0.45, roughness: 0.2 }), 0, 0, 0, 1),
    piece(g('btip', () => cyl(0.005, 0.004, 0.031)), mat('keyring', { color: 0xc6c6c4, metalness: 0.45, roughness: 0.2 }), 0, 0, 0, 1),
  );
  return grp;
}

export const ITEMS = {
  flashlight: { label: '손전등', model: flashlightModel, icon: 'flashlight' },
  fuse: { label: '퓨즈', model: fuseModel, icon: 'fuse' },
  councilKey: { label: '학생자치실 열쇠', short: '자치실 열쇠', model: keyModel, icon: 'key' },
  battery: { label: '건전지', model: batteryModel, icon: 'battery' },
  artKey: { label: '미술준비실 열쇠', short: '준비실 열쇠', model: keyModel, icon: 'key' },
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
