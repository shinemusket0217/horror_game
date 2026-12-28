import * as THREE from 'three';
import * as TX from './textures.js';
import { placePickup } from './items.js';
import { buildFuseBox } from './fusebox.js';
import { buildHideout, TV, CHARGER } from './hideout.js';
import { breachWall, brokenBoard, ruinBoards, ruinCeiling, ruinDesks } from './ruin.js';

// 질감은 인자가 같으면 한 번만 만든다 (학교 맵에 교실을 여러 개 넣어도 캔버스를 다시 그리지 않고,
// 재질 합치기에서 같은 재질로 묶일 수 있게)
const texCache = new Map();
export const TEX = Object.fromEntries(Object.entries(TX).map(([k, f]) => [k, typeof f === 'function' && k.endsWith('Texture')
  ? (...a) => {
    const key = k + JSON.stringify(a);
    if (!texCache.has(key)) texCache.set(key, f(...a));
    return texCache.get(key);
  }
  : f]));
const T = TEX;
// 책상·의자 같은 반복 지오메트리도 교실끼리 같이 쓴다
const geoCache = new Map();
const shared = (key, make) => {
  if (!geoCache.has(key)) geoCache.set(key, make());
  return geoCache.get(key);
};

// 좌표계 (바닥 y = 0, 교실 중심이 원점)
//   교실   x ∈ [-4.5, 4.5] (폭 9 m), z ∈ [-4.5, 4.5] (길이 9 m), 천장 2.7 m
//   -z = 앞(칠판), +z = 뒤(게시판), -x = 창가, +x = 복도 쪽 칸막이(미닫이문 2개)
//   칸막이 바깥은 학교 맵(school.js)의 복도
export const ROOM = { hx: 4.5, hz: 4.5, h: 2.7 };
// 처음 정한 시작 자리. 책상 배치가 이 자리를 비워 두도록 정해졌으므로 배치용으로 그대로 둔다.
// (실제 시작은 buildClassroom이 돌려주는 spawn: 맨 뒤 가운데 의자 두 개 중 앞쪽 의자에서 깨어난다)
export const SPAWN = { x: 0, z: 3.95, yaw: 0 };
const WAKE_NEAR = { x: 0.71, z: 3.37 };   // 깨어나는 의자 (이 근처에 바로 놓인 의자)
// 교실이 차지하는 바닥 범위 (벽 바깥면까지). 학교 맵에 넣을 때 이 크기에 맞춰 맵을 키운다.
export const FOOTPRINT = { x0: -ROOM.hx - 0.2, x1: ROOM.hx + 0.1, z0: -ROOM.hz - 0.2, z1: ROOM.hz + 0.2 };
// 달빛이 들어오는 방향: 창가(-x) 바깥 높은 곳 → 교실 가운데
export const MOON = { position: [-14, 7, -2.5], target: [0, 0, 0] };

const { hx: HX, hz: HZ, h: H } = ROOM;

// ── 지오메트리 도우미 ──

// 상자 면마다 실제 크기에 맞춰 UV를 늘린다 (질감이 늘어나 보이지 않게)
export function boxUV(geo, w, h, d, tile) {
  const uv = geo.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; // +x -x +y -y +z -z
  for (let f = 0; f < 6; f++) {
    const [su, sv] = dims[f];
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, uv.getX(k) * su / tile, uv.getY(k) * sv / tile);
    }
  }
  return geo;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(1, 1, 1);
export function matrix(x, y, z, rx = 0, ry = 0, rz = 0) {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s);
}

// 작은 부품 상자 (병합용)
export function part(w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  return new THREE.BoxGeometry(w, h, d).applyMatrix4(matrix(x, y, z, rx, ry, rz));
}
export function tube(r, len, x, y, z, rx = 0, ry = 0, rz = 0) {
  return new THREE.CylinderGeometry(r, r, len, 10).applyMatrix4(matrix(x, y, z, rx, ry, rz));
}

// 여러 지오메트리를 하나로 합친다 (position, normal, uv)
export function merge(geos) {
  const pos = [], nor = [], uv = [], idx = [];
  let off = 0;
  for (const g of geos) {
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off);
    else for (let i = 0; i < p.count; i++) idx.push(i + off);
    off += p.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(idx);
  out.computeBoundingSphere();
  return out;
}

// ── 책상과 의자 (원점 = 바닥 가운데, 학생은 +z 쪽에 앉아 -z(칠판)를 본다) ──
const DESK_TOP = 0.75;

export function deskGeometry() {
  const cream = [part(0.65, 0.014, 0.45, 0, DESK_TOP - 0.007, 0)];
  const dark = [
    part(0.66, 0.028, 0.46, 0, DESK_TOP - 0.026, 0),      // 검은 테두리
    part(0.58, 0.08, 0.36, 0, 0.64, -0.02),                // 서랍(책 넣는 칸)
  ];
  const metal = [];
  for (const sx of [-0.29, 0.29]) {
    metal.push(part(0.05, 0.4, 0.05, sx, 0.22, 0));         // 아래 굵은 기둥
    metal.push(part(0.036, 0.32, 0.036, sx, 0.55, 0));      // 높이 조절 기둥
    metal.push(part(0.04, 0.035, 0.46, sx, 0.02, 0));       // 바닥 받침대
    metal.push(part(0.03, 0.03, 0.4, sx, DESK_TOP - 0.05, 0)); // 상판 받침
    for (const sz of [-0.23, 0.23]) dark.push(part(0.05, 0.045, 0.04, sx, 0.022, sz)); // 발 캡
    dark.push(part(0.056, 0.03, 0.056, sx, 0.43, 0));       // 조절 고리
  }
  metal.push(part(0.56, 0.03, 0.03, 0, 0.3, 0.02));         // 가로대
  return { cream: merge(cream), dark: merge(dark), metal: merge(metal) };
}

function chairGeometry() {
  const blue = [
    part(0.4, 0.025, 0.38, 0, 0.43, 0),                     // 좌판
    part(0.38, 0.2, 0.022, 0, 0.71, 0.205, -0.12),          // 등받이
  ];
  const metal = [];
  const dark = [];
  for (const sx of [-0.17, 0.17]) {
    metal.push(part(0.03, 0.42, 0.03, sx, 0.21, -0.02));    // 다리 기둥
    metal.push(part(0.034, 0.03, 0.42, sx, 0.015, -0.02));  // 바닥 받침대
    metal.push(part(0.026, 0.026, 0.36, sx, 0.405, 0));     // 좌판 받침
    metal.push(part(0.024, 0.36, 0.024, sx, 0.6, 0.19, -0.12)); // 등받이 기둥
    for (const sz of [-0.23, 0.19]) dark.push(part(0.045, 0.04, 0.04, sx, 0.02, sz));
  }
  metal.push(part(0.34, 0.024, 0.024, 0, 0.2, -0.02));
  return { blue: merge(blue), metal: merge(metal), dark: merge(dark) };
}

function backpackGeometry() {
  return merge([
    part(0.3, 0.4, 0.16, 0, 0.2, 0),
    part(0.31, 0.05, 0.15, 0, 0.41, 0),
    part(0.24, 0.2, 0.06, 0, 0.13, -0.1),
    part(0.18, 0.1, 0.03, 0, 0.3, -0.09),
    part(0.05, 0.36, 0.025, -0.08, 0.2, 0.09),
    part(0.05, 0.36, 0.025, 0.08, 0.2, 0.09),
    part(0.08, 0.06, 0.02, 0, 0.46, 0.03),
  ]);
}

// 문짝: 세로로 긴 창이 실제로 뚫려 있어 복도 불빛이 새어 들어온다 (창 자리는 textures.js doorTexture와 같다)
export function doorLeaf(w, h, d) {
  const s = new THREE.Shape([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => new THREE.Vector2(x, y)));
  const x0 = -w / 2 + w * 112 / 256, x1 = -w / 2 + w * 144 / 256, y0 = h / 2 - h * 220 / 576, y1 = h / 2 - h * 70 / 576;
  s.holes.push(new THREE.Path([[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => new THREE.Vector2(x, y))));
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2);
  const p = g.attributes.position, uv = g.attributes.uv, caps = g.groups[0];     // 묶음 0 = 앞뒤 면, 1 = 옆면
  for (let i = caps.start; i < caps.start + caps.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
  return g;
}

// ── 교실 짓기 ──

// 창밖 밤 풍경 판 (가로 width m, 세로 52 m). 넓히면 질감을 그만큼 반복한다
export function cityBackdrop(width = 140) {
  let map = T.nightCityTexture();
  if (width > 140) {
    map = map.clone();
    map.wrapS = THREE.RepeatWrapping;
    map.repeat.x = width / 140;
    map.needsUpdate = true;
  }
  return new THREE.Mesh(
    new THREE.PlaneGeometry(width, 52),
    new THREE.MeshBasicMaterial({ map, fog: false, color: 0x8a8a8a }),
  );
}

// scene: 교실을 담을 부모 (학교 맵에서 자리를 잡아 돌려 둔 그룹). 여기서 다루는 좌표는 모두 그 안의 지역 좌표다
// story: 처음 찾을 물건(손전등·퓨즈)을 둘지
// breach: 옆 교실과의 벽에 뚫린 구멍 { wall: 'front' | 'back', x } (x = 구멍 가운데의 지역 좌표)
// ruin: 달아나는 길이 되는 교실 (ruin.js)
export function buildClassroom(scene, { story = true, breach = null, ruin = false } = {}) {
  const colliders = [];
  const interactables = [];   // E키로 쓸 수 있는 것들 (지역 좌표)
  const lampUnits = [];
  const updaters = [];

  const M = {
    paint: new THREE.MeshStandardMaterial({ map: T.paintTexture(), roughness: 0.9 }),
    whitePanel: new THREE.MeshStandardMaterial({ map: T.paintTexture('#e6e6e2', 9), roughness: 0.55 }),
    bluePaint: new THREE.MeshStandardMaterial({ map: T.paintTexture('#7fa2c6', 13), roughness: 0.85 }),
    floor: new THREE.MeshStandardMaterial({ map: T.terrazzoTexture(), roughness: 0.32 }),
    ceiling: new THREE.MeshStandardMaterial({ map: T.ceilingTileTexture(), roughness: 0.95 }),
    wood: new THREE.MeshStandardMaterial({ map: T.woodTexture(), roughness: 0.6 }),
    door: new THREE.MeshStandardMaterial({ map: T.doorTexture(), roughness: 0.6 }),
    skirting: new THREE.MeshStandardMaterial({ color: 0x6c6e70, roughness: 0.6 }),
    stone: new THREE.MeshStandardMaterial({ map: T.terrazzoTexture(), color: 0x9a948a, roughness: 0.4 }),
    glass: new THREE.MeshStandardMaterial({
      color: 0x2a3644, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.3,
      depthWrite: false, side: THREE.DoubleSide,
    }),
    alu: new THREE.MeshStandardMaterial({ color: 0xa8aaa8, metalness: 0.6, roughness: 0.5 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x8a8c8c, metalness: 0.45, roughness: 0.6 }),
    darkPlastic: new THREE.MeshStandardMaterial({ color: 0x262626, roughness: 0.6 }),
    cream: new THREE.MeshStandardMaterial({ map: T.deskTopTexture(), roughness: 0.55 }),
    bluePlastic: new THREE.MeshStandardMaterial({ map: T.chairPlasticTexture(), roughness: 0.4 }),
    whitePlastic: new THREE.MeshStandardMaterial({ color: 0xd9d4c4, roughness: 0.55 }),   // 누렇게 뜬 흰 플라스틱
    grille: new THREE.MeshStandardMaterial({ map: T.grilleTexture(), roughness: 0.55 }),
    screen: new THREE.MeshStandardMaterial({ color: 0x060606, roughness: 0.12, metalness: 0.3 }),
    bag: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.85 }),
    nail: new THREE.MeshStandardMaterial({ color: 0x3a3530, metalness: 0.6, roughness: 0.5 }),
    hole: new THREE.MeshBasicMaterial({ color: 0x020202 }),
    shard: new THREE.MeshStandardMaterial({ color: 0xe6e9ea, roughness: 0.25, side: THREE.DoubleSide }),
    mirror: new THREE.MeshStandardMaterial({ color: 0x9aa0a4, metalness: 1, roughness: 0.06 }),
    panelFrame: new THREE.MeshStandardMaterial({ color: 0xcfcbbf, roughness: 0.55, metalness: 0.2 }),
  };
  // 페인트 벽은 질감 한 장이 4 m (벗겨진 자국이 자주 반복되지 않게)
  for (const k of ['paint', 'whitePanel', 'bluePaint']) M[k].userData.tile = 4;
  const rand = T.rng(99);

  function add(mesh, { cast = true, receive = true } = {}) {
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    scene.add(mesh);
    return mesh;
  }

  // 축에 맞춘 상자 (x0..x1, y0..y1, z0..z1)
  function slab(x0, x1, y0, y1, z0, z1, mat, { collide = false, tile, cast = true } = {}) {
    const w = x1 - x0, h = y1 - y0, d = z1 - z0;
    tile = tile ?? mat.userData.tile ?? 2;
    const m = new THREE.Mesh(boxUV(new THREE.BoxGeometry(w, h, d), w, h, d, tile), mat);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    add(m, { cast });
    if (collide) colliders.push({ x: m.position.x, z: m.position.z, hx: w / 2, hz: d / 2, rot: 0, low: y1 < 1.2 });   // low: 손전등 빛이 위로 넘어가는 낮은 것
    return m;
  }

  // 벽에 붙이는 평면 (normal: 'x+', 'x-', 'z+', 'z-' 방향을 바라봄)
  function decal(w, h, x, y, z, face, mat, { cast = false } = {}) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z);
    m.rotation.y = { 'z+': 0, 'z-': Math.PI, 'x+': Math.PI / 2, 'x-': -Math.PI / 2 }[face];
    return add(m, { cast });
  }

  // 두 점 사이를 잇는 늘어진 전선
  function cable(a, b) {
    const len = a.distanceTo(b);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, len, 6), M.darkPlastic);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    return add(m);
  }

  function floorPlane(x0, x1, z0, z1, mat, y = 0, down = false, tile = 2) {
    const w = x1 - x0, d = z1 - z0;
    const g = new THREE.PlaneGeometry(w, d);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w + x0) / tile, (uv.getY(i) * d + z0) / tile);
    const m = new THREE.Mesh(g, mat);
    m.rotation.x = down ? Math.PI / 2 : -Math.PI / 2;
    m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    return add(m, { cast: false });
  }

  // ── 바닥·천장 ──
  floorPlane(-HX, HX, -HZ, HZ, M.floor);
  // 그림자를 막도록 두께 있는 천장. 크기를 텍스 0.6 m의 배수로 맞춰 격자가 x = -4.7 + 0.6k, z = -4.8 + 0.6k에 온다.
  if (ruin) ruinCeiling({ scene, M, add, H }); else slab(-HX - 0.2, HX + 0.1, H, H + 0.12, -4.8, 4.8, M.ceiling, { tile: 1.2 });

  // ── 앞·뒤 벽 ──
  for (const [wall, z0, z1] of [['front', -HZ - 0.2, -HZ], ['back', HZ, HZ + 0.2]]) {
    if (breach?.wall === wall) breachWall({ M, add, colliders, H, wall, x: breach.x, x0: -HX - 0.2, x1: HX + 0.1, z0, z1 });
    else slab(-HX - 0.2, HX + 0.1, 0, H, z0, z1, M.paint, { collide: true });
  }
  // 걸레받이
  for (const z of [-HZ + 0.006, HZ - 0.006]) for (const [a, b] of breach?.wall === (z < 0 ? 'front' : 'back') ? [[-HX, breach.x - 0.68], [breach.x + 0.68, HX]] : [[-HX, HX]]) slab(a, b, 0, 0.1, z - 0.006, z + 0.006, M.skirting, { cast: false });

  // ── 창가 벽 (x = -3.75 ~ -3.95) ──
  const winY0 = 0.95, winY1 = 2.3;
  const openings = [[-4.0, -0.7], [0.4, 3.6]];
  const wx0 = -HX - 0.2, wx1 = -HX;
  slab(wx0, wx1, 0, winY0, -HZ, HZ, M.paint, { collide: true });
  slab(wx0, wx1, winY1, H, -HZ, HZ, M.paint);
  for (const [z0, z1] of [[-HZ, -4.0], [-0.7, 0.4], [3.6, HZ]]) slab(wx0, wx1, winY0, winY1, z0, z1, M.paint, { collide: true });
  slab(-HX, -HX + 0.012, 0, 0.1, -HZ, HZ, M.skirting, { cast: false });

  // 창문은 낡은 판자로 못질해 막았다. 판자 틈으로 달빛이 가늘게 새어 들어온다.
  const plankMats = [111, 112, 113, 114].map((sd) => new THREE.MeshStandardMaterial({ map: T.plankTexture(sd), roughness: 0.85 }));
  const nailGeos = [];
  const _p = new THREE.Vector3();
  function plank(len, h, x, y, z, tilt) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.025, h, len), plankMats[Math.floor(rand() * plankMats.length)]);
    m.position.set(x, y, z);
    m.rotation.x = tilt;
    add(m);
    m.updateMatrix();
    for (const e of [-1, 1]) for (const dy of [-0.25, 0.25]) {
      if (rand() < 0.12) continue;                          // 빠진 못
      _p.set(0.014, dy * h, e * (len / 2 - 0.05 - rand() * 0.04)).applyMatrix4(m.matrix);
      nailGeos.push(new THREE.CylinderGeometry(0.007, 0.007, 0.008, 8).applyMatrix4(matrix(_p.x, _p.y, _p.z, 0, 0, Math.PI / 2)));
    }
    return m;
  }
  function boardUp(z0, z1, which) {
    const w = z1 - z0, zc = (z0 + z1) / 2;
    let y = winY0 + 0.02;
    let k = 0;
    while (y < winY1 - 0.08) {
      const h = 0.14 + rand() * 0.07;
      const gap = 0.03 + rand() * 0.07;
      const skip = (k === 3 && which === 1) || ((k === 1 || k === 4) && which === 0);  // 떨어져 나가 큰 틈이 생긴 자리
      if (!skip) {
        if (k === 5 && which === 1) {
          // 한쪽 못만 남아 비스듬히 늘어진 판자
          const len = w + 0.2, th = 0.42;
          const pivot = new THREE.Vector3(-HX + 0.04, y + h / 2, z0 - 0.06);
          plank(len, h, pivot.x, pivot.y - Math.sin(th) * len / 2, pivot.z + Math.cos(th) * len / 2, th);
        } else {
          plank(w + 0.22 + rand() * 0.12, h, -HX + 0.0125, y + h / 2, zc + (rand() - 0.5) * 0.12, (rand() - 0.5) * 0.05);
        }
      }
      y += h + gap;
      k++;
    }
    if (which === 0) {                                       // 엇갈려 덧댄 대각선 판자
      const hh = winY1 - winY0, a = Math.atan2(hh, w) * 0.9, len = Math.hypot(w, hh) * 0.92;
      plank(len, 0.17, -HX + 0.0375, (winY0 + winY1) / 2, zc, a);
      plank(len, 0.16, -HX + 0.0375 + 0.001, (winY0 + winY1) / 2 + 0.05, zc + 0.1, -a * 0.95);
    }
  }
  const openingsRef = Object.fromEntries(openings.map((o) => [o[0], o]));
  for (const [z0, z1] of openings) {
    const w = z1 - z0, zc = (z0 + z1) / 2;
    // 돌 창턱
    slab(-HX - 0.2, -HX + 0.13, winY0 - 0.04, winY0, z0 - 0.05, z1 + 0.05, M.stone, { tile: 1 });
    // 창틀(바깥 테두리 + 세로 문살 3개)
    const fx0 = -HX - 0.16, fx1 = -HX - 0.04;
    slab(fx0, fx1, winY0, winY0 + 0.06, z0, z1, M.wood, { tile: 1 });
    slab(fx0, fx1, winY1 - 0.06, winY1, z0, z1, M.wood, { tile: 1 });
    slab(fx0, fx1, winY0, winY1, z0, z0 + 0.06, M.wood, { tile: 1 });
    slab(fx0, fx1, winY0, winY1, z1 - 0.06, z1, M.wood, { tile: 1 });
    for (let k = 1; k < 4; k++) {
      const z = z0 + w * k / 4;
      slab(fx0, fx1, winY0, winY1, z - 0.04, z + 0.04, M.wood, { tile: 1 });
    }
    slab(fx0, fx1, 1.62, 1.66, z0, z1, M.wood, { tile: 1 }); // 가로 살
    // 유리 (그림자를 만들지 않아 달빛이 들어온다)
    decal(w, winY1 - winY0, -HX - 0.1, (winY0 + winY1) / 2, zc, 'x+', M.glass);
    boardUp(z0, z1, openings.indexOf(openingsRef[z0]));
    // 안전봉 2줄
    for (const y of [1.12, 1.33]) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, w + 0.3, 12), M.alu);
      bar.rotation.x = Math.PI / 2;
      bar.position.set(-HX + 0.1, y, zc);
      add(bar);
      for (const z of [z0 - 0.1, z1 + 0.1]) slab(-HX, -HX + 0.1, y - 0.015, y + 0.015, z - 0.015, z + 0.015, M.alu);
    }
  }
  // 창 사이 벽의 공기청정기
  slab(-HX, -HX + 0.2, 1.68, 2.2, -0.68, 0.38, M.grille, { cast: true });
  // 뒤쪽 모서리의 파란 기둥
  slab(-HX, -HX + 0.3, 0, H, 3.95, HZ, M.bluePaint, { collide: true });

  // ── 복도 쪽 칸막이 (x = 4.5 ~ 4.6) ──
  const px0 = HX, px1 = HX + 0.1, pc = HX + 0.05;
  slab(px0, px1, 0, H, -HZ, -4.1, M.paint, { collide: true });
  slab(px0, px1, 0, H, 4.1, HZ, M.paint, { collide: true });
  for (const z of [-4.1, -2.3, 2.3, 4.1]) slab(pc - 0.07, pc + 0.07, 0, H, z - 0.04, z + 0.04, M.wood, { collide: true, tile: 1 });
  slab(pc - 0.07, pc + 0.07, 2.1, 2.2, -4.1, 4.1, M.wood, { tile: 1 });      // 문 위 가로대
  slab(pc - 0.07, pc + 0.07, 2.62, H, -4.1, 4.1, M.wood, { tile: 1 });       // 맨 위 가로대
  // 위쪽 채광창 (8칸)
  decal(8.2, 0.42, pc, 2.41, 0, 'x-', M.glass);
  for (let k = 1; k < 8; k++) {
    const z = -4.1 + 8.2 * k / 8;
    slab(pc - 0.05, pc + 0.05, 2.2, 2.62, z - 0.025, z + 0.025, M.wood, { tile: 1 });
  }
  // 가운데: 아래는 흰 벽, 위는 유리창 4칸
  slab(px0, px1, 0, 1.05, -2.3, 2.3, M.whitePanel, { collide: true });
  slab(pc - 0.08, pc + 0.08, 1.05, 1.12, -2.3, 2.3, M.wood, { tile: 1 });
  decal(4.6, 0.98, pc, 1.61, 0, 'x-', M.glass);
  for (const z of [-1.15, 0, 1.15]) slab(pc - 0.06, pc + 0.06, 1.12, 2.1, z - (z ? 0.03 : 0.045), z + (z ? 0.03 : 0.045), M.wood, { tile: 1 });
  // 미닫이문: 앞문(칠판 쪽)과 뒷문 모두 두 짝이 닫혀 있다 (짝마다 다른 레일이라 살짝 어긋나 있음)
  // E키로 열어 보려 하면 덜컹거리기만 한다: 앞문은 잠겨 있고, 뒷문은 열리지 않는다
  const doorH = 2.08;
  for (const [which, o0, o1] of [['front', -4.06, -2.34], ['back', 2.34, 4.06]]) {
    const mid = (o0 + o1) / 2;
    const leaves = [];
    for (const [z0, z1, dx] of [[o0, mid + 0.03, 0.022], [mid - 0.03, o1, -0.022]]) {
      // 앞뒤(+z/-z) 면에 문 질감을 입히고, 상자를 돌려 칸막이 면에 맞춘다
      const d = new THREE.Mesh(doorLeaf(z1 - z0, doorH, 0.04), [M.door, M.wood]);
      d.rotation.y = Math.PI / 2;
      d.position.set(pc + dx, doorH / 2 + 0.01, (z0 + z1) / 2);
      d.userData.dynamic = true;        // 덜컹거리므로 정적 메시 병합에서 뺀다
      add(d);
      leaves.push({ mesh: d, z: d.position.z });
      // 손잡이 (문짝 안쪽 끝, 양면)
      const hz = z0 < mid ? z1 - 0.1 : z0 + 0.06;
      // 문짝 지역 좌표 (y축으로 90° 돌렸으므로 지역 x = 세계 -z, 지역 z = 세계 +x)
      for (const side of [-1, 1]) {
        const h = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.13, 0.025), M.darkPlastic);
        h.position.set(-(hz + 0.02 - d.position.z), 1.015 - d.position.y, side * 0.0325);
        h.castShadow = true;
        d.add(h);
      }
    }
    // 막힌 자리는 둘로 나눈다: 열면 비는 앞벽 쪽(gate)과 늘 막힌 쪽
    const OPEN = 0.82, gate = { x: pc, z: o0 + OPEN / 2, hx: 0.07, hz: OPEN / 2, rot: 0 };
    const still = { x: pc, z: (o0 + OPEN + o1) / 2, hx: 0.07, hz: (o1 - o0 - OPEN) / 2, rot: 0 };
    colliders.push(gate, still);
    let shake = 1, open = 0, moving = null;                  // moving: 플레이어가 여닫는 중 { t, sec, to: 1 열기 / 0 닫기, done }
    const box = new THREE.Box3(new THREE.Vector3(pc - 0.08, 0, o0), new THREE.Vector3(pc + 0.08, doorH, o1));
    const slide = (k) => {
      open = OPEN * k;
      leaves[0].mesh.position.z = leaves[0].z + open;
      const c = gate.world || gate, passable = k >= 1;          // 다 열린 동안만 지나갈 수 있다
      c.hx = passable ? -1 : 0.07; c.hz = passable ? -1 : OPEN / 2;
    };
    updaters.push((dt) => {
      if (moving) {
        // 열 때는 부드럽게 멈추고, 닫을 때는 밀던 빠르기 그대로 문틀에 부딪힌다
        const m = moving, k = m.t = Math.min(1, m.t + dt / m.sec);
        slide(k === 1 ? m.to : m.to ? k * k * (3 - 2 * k) : 1 - (k < 0.3 ? k * k / 0.51 : (k - 0.15) / 0.85));
        if (k === 1) { moving = null; m.done(); }
      }
      if (shake >= 1) return;
      shake = Math.min(1, shake + dt);                          // 덜컹거리기 시작한 뒤 흐른 시간. 녹음에서 걸리는 때마다 문짝이 튄다
      let k = 0;
      if (shake < 1) for (const [at, m] of [[0.03, 0.006], [0.2, 0.005], [0.29, 0.008]]) if (shake > at) k += m * Math.exp((at - shake) * 14) * Math.sin((shake - at) * 70);
      leaves.forEach((l, i) => { l.mesh.position.z = l.z + (i ? -k : k + open); });
    });
    interactables.push({
      kind: 'door',
      which,
      get label() { return open ? '문 닫기' : '문 열기'; },
      get opened() { return open > 0; },
      message: ruin && which === 'front' ? '(안에서 무언가로 막혀 있다)' : which === 'front' || !story ? '(잠겨있는 듯 하다)' : '(열리지 않는다)',      // 1-11이 아닌 교실은 앞뒤 문이 다 잠겨 있다
      position: new THREE.Vector3(pc - 0.03, 1.02, mid),
      // 바라보는 판정은 점이 아니라 문 전체 사각형으로 (지역 좌표, frame = 교실을 담은 부모)
      box,
      frame: scene,
      rattle() { shake = 0; },
      slide,                            // 앞벽 쪽 문짝을 옆 문짝 뒤로 밀어 연다 (0..1)
      // 플레이어가 여닫는다 (sec초 동안). 자물쇠가 풀려 있을 때만 다시 여닫을 수 있다
      open(sec) { this.enabled = false; moving = { t: 0, sec, to: 1, done: () => { this.enabled = !!this.unlocked; } }; },
      close(sec) { this.enabled = false; moving = { t: 0, sec, to: 0, done: () => { this.enabled = true; } }; },
      // 자물쇠가 풀린 문은 복도에서도 여닫는다. 열린 문간에 서 있을 때는 안 된다 (문에 끼지 않게)
      near: (x, z) => x > -HX && x < pc + 1.8 && z > -HZ && z < HZ && !(open && Math.abs(x - pc) < 0.265 && z < o0 + OPEN + 0.25 && z > o0 - 0.25),
      shut() { moving = null; this.enabled = true; this.unlocked = false; slide(0); },   // 처음 상태로 (죽고 다시 할 때)
      leaves: leaves.map((l) => l.mesh),
      // 문이 통째로 부서졌다 (cavein.js): 문짝을 치우고 문 자리를 비운다. false면 멀쩡한 문으로
      wreck(on) {
        this.enabled = !on;
        for (const l of leaves) l.mesh.visible = !on;
        for (const [c, hz] of [[gate, OPEN / 2], [still, (o1 - o0 - OPEN) / 2]]) { const w = c.world || c; w.hx = on ? -1 : 0.07; w.hz = on ? -1 : hz; }
      },
      // 잠긴 문은 복도에서도 당겨 볼 수 있다. 1-11 앞문은 교실 안에서만 (main.js가 교실에서 나왔는지도 이것으로 안다. 풀린 뒤에는 near)
      inside: (x, z) => x > -HX && x < (story && which === 'front' ? HX : pc + 1.8) && z > -HZ && z < HZ,
    });
  }
  for (const [z0, z1] of [[-4.06, -2.34], [2.34, 4.06]]) slab(pc - 0.05, pc + 0.05, 0, 0.012, z0, z1, M.alu, { cast: false }); // 문 레일

  // 벽시계 (4시 44분에 멈춰 있지만 초침은 돈다)
  {
    const g = new THREE.Group();
    g.position.set(HX - 0.04, 2.41, 0);
    g.rotation.y = -Math.PI / 2;
    scene.add(g);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.04, 40), M.darkPlastic);
    body.rotation.x = Math.PI / 2;
    body.castShadow = true;
    g.add(body);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.185, 40), new THREE.MeshStandardMaterial({ map: T.clockFaceTexture(), roughness: 0.3 }));
    face.position.z = 0.021;
    g.add(face);
    const hand = (len, w, color, z) => {
      const geo = new THREE.BoxGeometry(w, len, 0.004).translate(0, len / 2 - 0.02, 0);
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.5 }));
      m.position.z = z;
      g.add(m);
      return m;
    };
    const hourH = hand(0.1, 0.014, 0x111111, 0.026);
    const minH = hand(0.15, 0.009, 0x111111, 0.03);
    const secH = hand(0.16, 0.004, 0xb01818, 0.034);
    secH.userData.dynamic = true;   // 움직이므로 정적 메시 병합에서 뺀다
    hourH.rotation.z = -((4 + 44 / 60) / 12) * Math.PI * 2;
    minH.rotation.z = -(44 / 60) * Math.PI * 2;
    let sec = 17;
    let acc = 0;
    updaters.push((dt) => {
      acc += dt;
      if (acc >= 1) { acc -= 1; sec = (sec + 1) % 60; }
      secH.rotation.z = -(sec / 60) * Math.PI * 2;
    });
  }

  // ── 앞벽: TV, 칠판, 게시판, 태극기, 교탁 ──
  const fz = -HZ;
  if (!story) slab(TV.x - TV.w / 2, TV.x + TV.w / 2, TV.y - TV.h / 2, TV.y + TV.h / 2, fz, fz + TV.d, M.screen);   // TV (이야기 교실은 떨어지므로 hideout.js가 만든다)
  slab(CHARGER.x0, CHARGER.x1, 0, CHARGER.h, fz, fz + CHARGER.depth, M.whitePlastic, { collide: true });   // 충전함 (왼쪽 구석을 비워 둔다: 숨는 자리)
  decal(0.92, 0.85, (CHARGER.x0 + CHARGER.x1) / 2, 0.52, fz + CHARGER.depth + 0.002, 'z+', M.grille);
  slab(-2.15, -1.75, 0.6, 1.05, fz, fz + 0.1, M.whitePlastic);                                   // 벽 박스
  const board = (x0, x1, map) => {
    slab(x0, x1, 0.9, 2.05, fz, fz + 0.03, M.alu);
    decal(x1 - x0 - 0.06, 1.09, (x0 + x1) / 2, 1.475, fz + 0.032, 'z+', new THREE.MeshStandardMaterial({ map, roughness: 0.85 }));
  };
  board(-1.62, -0.6, T.smallBoardTexture());
  const torn = breach?.wall === 'front', cut = torn ? breach.x - 0.68 : 2.05;                   // 벽이 뚫리면서 칠판도 그 자리에서 부러졌다
  if (torn) ruinBoards({ M, T, add, x: breach.x, z: fz });
  else { board(-0.55, 2.05, T.chalkboardTexture()); board(2.1, 3.4, T.bulletinTexture()); }
  slab(-1.62, cut, 0.86, 0.9, fz, fz + 0.09, M.alu);                                          // 분필 받침
  slab(-0.6, torn ? cut : 2.1, 2.44, 2.5, fz + 0.05, fz + 0.16, M.alu);                                     // 칠판 등
  slab(0.06, 0.66, 2.12, 2.52, fz, fz + 0.02, M.alu);                                          // 태극기 액자
  decal(0.56, 0.37, 0.36, 2.32, fz + 0.022, 'z+', new THREE.MeshStandardMaterial({ map: T.flagTexture(), roughness: 0.7 }));
  slab(3.13, 3.47, 0.3, 0.85, fz, fz + 0.06, M.alu);                                           // 소화기함
  decal(0.26, 0.13, 3.3, 0.72, fz + 0.062, 'z+', new THREE.MeshStandardMaterial({ map: T.labelTexture('소화기'), roughness: 0.6 }));
  // 전등 스위치 (앞문 옆): 판 위에 딸깍 넘어가는 버튼 두 개. E키로 누른다 (main.js)
  slab(4.08, 4.24, 1.13, 1.32, fz, fz + 0.015, M.whitePlastic);
  // 스위치 위 퓨즈 상자: 퓨즈가 하나 빠져 있어서, 퓨즈를 들고 E로 끼워야 스위치로 등을 켤 수 있다. 다른 교실의 것은 닫혀 있다
  const byBoard = (x, z) => x > -HX && x < HX && z > -HZ && z < HZ;
  let fuseBox;
  if (story) fuseBox = buildFuseBox({ M, updaters, add: (g) => scene.add(g), x: 4.11, y: 1.75, z: fz, low: 1.32, inside: byBoard });
  else {
    slab(4.08, 4.24, 1.4, 1.6, fz, fz + 0.05, M.whitePlastic);
    slab(4.085, 4.235, 1.578, 1.584, fz + 0.05, fz + 0.052, M.darkPlastic, { cast: false });   // 뚜껑 이음매
    fuseBox = { kind: 'fuseBox', position: new THREE.Vector3(4.16, 1.5, fz + 0.055), powered: false, inside: byBoard };
  }
  interactables.push(fuseBox);
  {
    const rockerMat = new THREE.MeshStandardMaterial({ color: 0xe9e5da, roughness: 0.45 });
    const rockers = [4.125, 4.195].map((x) => {
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.014), rockerMat);
      r.position.set(x, 1.225, fz + 0.022);
      r.userData.dynamic = true;        // 움직이므로 정적 메시 병합에서 뺀다
      scene.add(r);
      return r;
    });
    const sw = {
      kind: 'lightSwitch',
      position: new THREE.Vector3(4.16, 1.225, fz + 0.03),
      on: false,
      fuseBox,                          // 퓨즈를 끼우기 전에는 눌러도 아무 일 없음
      set(on) {
        this.on = on;
        for (const r of rockers) r.rotation.x = on ? 0.22 : -0.22;   // 켜짐: 아래쪽이 눌림
      },
      // 교실 안에서만 누를 수 있다 (칸막이 너머 복도에서는 안 됨)
      inside: (x, z) => x > -HX && x < HX && z > -HZ && z < HZ,
    };
    sw.set(false);
    interactables.push(sw);
  }
  if (!ruin) {
    slab(0.15, 1.05, 0, 1.0, -3.72, -3.17, M.wood, { collide: true, tile: 1 });                // 교탁
    slab(0.1, 1.1, 1.0, 1.04, -3.76, -3.13, M.wood, { tile: 1 });
  }

  // ── 처음 방에서 찾을 물건: 교탁 위 손전등 (E키로 줍는다). 퓨즈는 책상 배치 뒤에 ──
  if (story) {
    const inRoom = (x, z) => x > -HX && x < HX && z > -HZ && z < HZ;
    interactables.push(placePickup(scene, 'flashlight', new THREE.Vector3(0.62, 1.04 + 0.026, -3.42), 0.9, inRoom));
  }

  // ── 뒷벽: 긴 게시판, 거울, 높은 책상 ──
  const bz = HZ;
  if (breach?.wall === 'back') brokenBoard({ add, M, z: bz, dir: -1, box: [-2.2, 2.4, 0.95, 2.2], cut: breach.x - 0.68, mat: new THREE.MeshStandardMaterial({ map: T.backBoardTexture(), roughness: 0.3 }) });
  else slab(-2.2, 2.4, 0.95, 2.2, bz - 0.03, bz, M.alu);
  if (breach?.wall !== 'back') decal(4.54, 1.19, 0.1, 1.575, bz - 0.032, 'z-', new THREE.MeshStandardMaterial({ map: T.backBoardTexture(), roughness: 0.3 }));
  slab(3.0, 3.4, 1.1, 1.95, bz - 0.05, bz, M.wood, { tile: 1 });
  decal(0.32, 0.75, 3.2, 1.525, bz - 0.052, 'z-', M.mirror);
  slab(3.75, 4.03, 1.65, 1.85, bz - 0.03, bz, M.screen);
  slab(3.6, 3.7, 1.15, 1.27, bz - 0.015, bz, M.whitePlastic);
  {
    const g = merge([
      part(0.04, 1.04, 0.04, -0.3, 0.52, 0), part(0.04, 1.04, 0.04, 0.3, 0.52, 0),
      part(0.04, 0.035, 0.42, -0.3, 0.02, 0), part(0.04, 0.035, 0.42, 0.3, 0.02, 0),
      part(0.6, 0.03, 0.03, 0, 0.25, 0),
    ]);
    const m = new THREE.Mesh(g, M.metal);
    m.position.set(3.85, 0, bz - 0.26);
    add(m);
    slab(3.5, 4.2, 1.04, 1.08, bz - 0.47, bz - 0.05, M.wood, { tile: 1 });
    colliders.push({ x: 3.85, z: bz - 0.26, hx: 0.36, hz: 0.22, rot: 0, low: true });
  }
  // 바닥 테이프 자국
  slab(-1.9, -1.45, 0.001, 0.003, 1.6, 1.64, new THREE.MeshStandardMaterial({ color: 0x23366e, roughness: 0.6 }), { cast: false });

  // ── 천장: 조명 패널(일부는 깨짐), 에어컨, 원형 디퓨저 ──
  // 패널 상태: ok / cracked(금 간 채로 켜짐) / dead(깨져서 안 켜짐, 켤 때만 잠깐 번쩍)
  //            hanging(한쪽이 떨어져 매달림, 스파크) / missing(덮개가 없어 속이 보임)
  const panelXs = [-3.4, -1.15, 1.15, 3.4];
  const panelZs = [-2.9, 0, 2.9];
  const panelState = {
    '-3.4,-2.9': 'cracked', '1.15,-2.9': 'dead', '3.4,-2.9': 'dead',
    '-1.15,0': 'hanging', '1.15,2.9': 'cracked', '3.4,2.9': 'missing',
    ...(ruin && { '1.15,2.9': 'fallen', '-1.15,2.9': 'fallen' }),      // 천장째 내려앉았다 (ruin.js)
  };
  const shardSites = [];
  const sparkTex = T.sparkTexture();
  for (const z of panelZs) {
    for (const [a, b] of [[0, 1], [2, 3]]) {
      const panels = [];
      let spark = null;
      const lit = [];
      for (const x of [panelXs[a], panelXs[b]]) {
        const state = panelState[`${x},${z}`] || 'ok';
        if (state === 'fallen') continue;
        if (state === 'hanging') {
          // 천장에 남은 검은 구멍 + 한쪽 끝만 붙어 늘어진 등기구 + 전선
          slab(x - 0.17, x + 0.17, H - 0.004, H, z - 0.62, z + 0.62, M.hole, { cast: false });
          const g = new THREE.Group();
          g.position.set(x, H - 0.01, z + 0.62);
          g.rotation.x = -0.52;
          g.rotation.z = 0.08;
          scene.add(g);
          const frame = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 1.24), M.panelFrame);
          frame.position.set(0, -0.02, -0.62);
          frame.castShadow = true;
          g.add(frame);
          const bit = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.01, 0.45), new THREE.MeshStandardMaterial({ map: T.crackedPanelTexture(141), color: 0x8a8a86, roughness: 0.4 }));
          bit.position.set(0, -0.045, -0.3);
          g.add(bit);
          // 부모(scene) 기준 좌표로. 세계 좌표로 구하면 학교 맵에서 교실 자리만큼 한 번 더 옮겨진다
          g.updateMatrix();
          const end = new THREE.Vector3(0, -0.04, -1.2).applyMatrix4(g.matrix);
          for (const dx of [-0.07, 0.06]) cable(new THREE.Vector3(x + dx, H, z - 0.55), end.clone().add(new THREE.Vector3(dx, 0, 0)));
          const light = new THREE.PointLight(0xbcd4ff, 0, 5, 2);
          light.position.copy(end).add(new THREE.Vector3(0, -0.08, 0));
          scene.add(light);
          const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: sparkTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, fog: false }));
          sprite.position.copy(light.position);
          sprite.scale.setScalar(0.25);
          scene.add(sprite);
          spark = { light, sprite };
          shardSites.push([x, z - 0.4, 0.7, 30]);
          continue;
        }
        slab(x - 0.17, x + 0.17, H - 0.04, H, z - 0.62, z + 0.62, M.panelFrame, { cast: false });
        if (state === 'missing') {
          slab(x - 0.145, x + 0.145, H - 0.041, H - 0.039, z - 0.585, z + 0.585, M.hole, { cast: false });
          for (const dz of [-0.2, 0.25]) cable(new THREE.Vector3(x - 0.05, H - 0.04, z + dz), new THREE.Vector3(x - 0.05 + rand() * 0.1, H - 0.3 - rand() * 0.15, z + dz + 0.05));
          shardSites.push([x, z, 0.6, 26]);
          continue;
        }
        const broken = state === 'cracked' || state === 'dead';
        const mat = new THREE.MeshStandardMaterial({
          color: state === 'dead' ? 0x77756e : 0x9a9a96,
          emissive: 0xeef3e2, emissiveIntensity: 0, roughness: 0.4,
          map: broken ? T.crackedPanelTexture(150 + panels.length + Math.round(z * 10)) : null,
        });
        if (broken) mat.emissiveMap = mat.map;
        const d = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.01, 1.17), mat);
        d.position.set(x, H - 0.045, z);
        scene.add(d);
        const glow = state === 'ok' ? 1 : state === 'cracked' ? 0.8 : 0;
        panels.push({ material: mat, glow, sputter: state === 'dead' ? 0.7 : glow });
        if (glow > 0) lit.push(x);
        if (state === 'dead') shardSites.push([x, z, 0.5, 16]);
      }
      const cap = panels.reduce((acc, p) => acc + p.glow, 0) / 2;
      const lx = lit.length ? lit.reduce((acc, v) => acc + v, 0) / lit.length : (panelXs[a] + panelXs[b]) / 2;
      lampUnits.push({ position: new THREE.Vector3(lx, H - 0.3, z), panels, cap, spark });
    }
  }
  slab(-0.45, 0.45, H - 0.06, H, -1.9, -1.0, M.grille, { cast: false });                       // 천장형 에어컨
  slab(-0.22, 0.22, H - 0.07, H - 0.06, -1.67, -1.23, M.whitePlastic, { cast: false });
  for (const [x, z] of [[-2.3, -1.45], [2.3, -1.45], [-2.3, 1.45], [2.3, 1.45], [0, 1.45]]) {
    if (ruin && z > 0 && x > -1) continue;
    const d = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.02, 32), M.panelFrame);
    d.position.set(x, H - 0.01, z);
    scene.add(d);
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.022, 32), M.darkPlastic);
    c.position.set(x, H - 0.012, z);
    scene.add(c);
  }

  // ── 책상 30개, 의자: 줄이 흐트러지고, 몇 개는 넘어져 있다 ──
  const desk = shared('desk', deskGeometry);
  const chair = shared('chair', chairGeometry);
  const pairXs = [-2.75, 0, 2.75];   // 짝(1.4 m) 사이 통로 1.35 m ≈ 책상 두 개 폭
  const rowZs = ruin ? [] : [-2.2, -1.0, 0.2, 1.4, 2.6];
  const deskMats = [];
  const chairMats = [];
  const tipped = new Map([['1,1', 0.5], ['3,4', -2.3], ['0,5', 1.2]]);  // 옆으로 넘어진 책상 (값 = 방향)
  const missingDesk = new Set(['2,3']);                                    // 책상이 빠진 자리
  const bagsAt = new Set(['3,1', '1,4', '4,2', '0,2']);
  const bagGeo = shared('bag', backpackGeometry);
  const rot2 = (lx, lz, ry) => [Math.cos(ry) * lx + Math.sin(ry) * lz, -Math.sin(ry) * lx + Math.cos(ry) * lz];
  // 의자 놓기: on(책상 위에 뒤집어) / up(바닥에 바로) / side(옆으로 쓰러짐) / back(뒤로 넘어감)
  const upChairs = [];   // 바로 선 의자들 (깨어날 의자를 고르는 데 쓴다)
  function placeChair(state, x, z, ry, deskMatrix) {
    if (state === 'on') {
      chairMats.push(deskMatrix.clone().multiply(matrix(0, DESK_TOP + 0.4425, 0.05, 0, 0, Math.PI)));
    } else if (state === 'up') {
      chairMats.push(matrix(x, 0, z, 0, ry, 0));
      upChairs.push({ x, z, ry });
      colliders.push({ x, z, hx: 0.22, hz: 0.22, rot: ry, low: true });
    } else if (state === 'side') {
      chairMats.push(matrix(x, 0.2, z, 0, ry, 0).multiply(matrix(0, 0, 0, 0, 0, Math.PI / 2)));
      const [ox, oz] = rot2(-0.41, 0, ry);
      colliders.push({ x: x + ox, z: z + oz, hx: 0.41, hz: 0.24, rot: ry, low: true });
    } else if (state === 'back') {
      chairMats.push(matrix(x, 0.24, z, 0, ry, 0).multiply(matrix(0, 0, 0, Math.PI / 2, 0, 0)));
      const [ox, oz] = rot2(0, 0.41, ry);
      colliders.push({ x: x + ox, z: z + oz, hx: 0.22, hz: 0.41, rot: ry, low: true });
    }
  }
  // 바닥 위 직사각형끼리 겹치는지 (분리축 검사). gap만큼 떨어져 있어야 '안 겹침'
  const corners = (o) => {
    const c = Math.cos(o.rot), sn = Math.sin(o.rot);
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [o.x + c * a * o.hx + sn * b * o.hz, o.z - sn * a * o.hx + c * b * o.hz]);
  };
  const overlaps = (a, b, gap = 0.03) => {
    const ca = corners(a), cb = corners(b);
    for (const o of [a, b]) {
      const c = Math.cos(o.rot), sn = Math.sin(o.rot);
      for (const [ax, az] of [[c, -sn], [sn, c]]) {
        const pa = ca.map(([x, z]) => x * ax + z * az), pb = cb.map(([x, z]) => x * ax + z * az);
        if (Math.max(...pa) + gap < Math.min(...pb) || Math.max(...pb) + gap < Math.min(...pa)) return false;
      }
    }
    return true;
  };
  // 비워 둘 자리: 일어선 자리 (+ 예전 시작 자리. 이 자리 때문에 책상 배치가 정해졌으므로 그대로 둔다)
  const spawnZone = { x: SPAWN.x, z: SPAWN.z, hx: 0.4, hz: 0.4, rot: 0 };
  const blocked = (o) => overlaps(o, spawnZone) || colliders.some((c) => overlaps(o, c));
  // 몇 번 다시 던져 보고 자리가 없으면 포기한다
  const tryPlace = (tries, make) => {
    for (let i = 0; i < tries; i++) {
      const cand = make(i / tries);
      if (!blocked(cand.box)) return cand;
    }
    return null;
  };

  // 통로 한가운데, 뒤쪽을 향해 혼자 놓인 의자 / 뒷벽에 붙은 의자
  if (ruin) ruinDesks({ scene, M, T, H, add, bagGeo, deskMats, chairMats, placeChair, colliders, shardSites, top: DESK_TOP });
  else {
    placeChair('up', -1.4, 0.8, Math.PI + 0.08);
    placeChair('up', 0.7, HZ - 0.3, 0.05);
  }

  // 1) 서 있는 책상
  const desks = [];
  for (let r = 0; r < rowZs.length; r++) {
    for (let c = 0; c < 6; c++) {
      const key = `${r},${c}`;
      const side = c % 2 ? 1 : -1;
      const bx = pairXs[c >> 1] + side * 0.36, bz = rowZs[r];
      if (missingDesk.has(key)) { desks.push({ key, r, x: bx, z: bz, ry: 0, kind: 'missing' }); continue; }
      if (tipped.has(key)) { desks.push({ key, r, x: bx, z: bz, ry: 0, kind: 'tipped' }); continue; }
      // 흐트러진 정도를 시도할 때마다 조금씩 줄인다
      const got = tryPlace(12, (t) => {
        const f = 1 - t;
        const x = bx + side * rand() * 0.2 * f, z = bz + (rand() - 0.5) * 0.24 * f;
        const ry = (rand() - 0.5) * (rand() < 0.25 ? 0.9 : 0.4) * f;
        return { x, z, ry, box: { x, z: z + 0.02, hx: 0.34, hz: 0.25, rot: ry } };
      }) || { x: bx, z: bz, ry: 0, box: { x: bx, z: bz + 0.02, hx: 0.34, hz: 0.25, rot: 0 } };
      colliders.push({ ...got.box, low: true });
      const dm = matrix(got.x, 0, got.z, 0, got.ry, 0);
      deskMats.push(dm);
      desks.push({ key, r, x: got.x, z: got.z, ry: got.ry, kind: 'desk', dm });
    }
  }
  // 2) 옆으로 넘어진 책상
  for (const d of desks.filter((d) => d.kind === 'tipped')) {
    const got = tryPlace(16, (t) => {
      const tr = t === 0 ? tipped.get(d.key) : rand() * Math.PI * 2;
      const x = d.x + (rand() - 0.5) * 0.2, z = d.z + (rand() - 0.5) * 0.2;
      const [ox, oz] = rot2(-0.375, 0, tr);
      return { x, z, tr, box: { x: x + ox, z: z + oz, hx: 0.39, hz: 0.24, rot: tr } };
    });
    if (!got) { d.kind = 'missing'; continue; }
    colliders.push({ ...got.box, low: true });
    deskMats.push(matrix(got.x, 0.33, got.z, 0, got.tr, 0).multiply(matrix(0, 0, 0, 0, 0, Math.PI / 2)));
    Object.assign(d, { x: got.x, z: got.z, ry: got.tr });
  }
  // 3) 의자: 책상 위에 뒤집어 / 바닥에 바로 / 옆으로 쓰러짐 / 뒤로 넘어감
  const chairBox = (state, x, z, ry) => {
    if (state === 'up') return { x, z, hx: 0.22, hz: 0.22, rot: ry };
    const [ox, oz] = state === 'side' ? rot2(-0.41, 0, ry) : rot2(0, 0.41, ry);
    return state === 'side' ? { x: x + ox, z: z + oz, hx: 0.41, hz: 0.24, rot: ry } : { x: x + ox, z: z + oz, hx: 0.22, hz: 0.41, rot: ry };
  };
  for (const d of desks) {
    const k = rand();
    let state = d.kind !== 'desk' ? (rand() < 0.5 ? 'side' : 'back')
      : d.r === 4 ? (k < 0.55 ? 'on' : 'up')
      : k < 0.38 ? 'on' : k < 0.7 ? 'up' : k < 0.9 ? 'side' : 'back';
    if (state !== 'on') {
      const got = tryPlace(12, () => {
        const back = state === 'up' ? 0.48 + rand() * 0.3 : 0.55 + rand() * 0.35;
        const [cx, cz] = rot2((rand() - 0.5) * 0.5, back, d.ry);
        const ry = d.ry + (rand() - 0.5) * (state === 'up' ? 1.6 : 6.28);
        return { x: d.x + cx, z: d.z + cz, ry, box: chairBox(state, d.x + cx, d.z + cz, ry) };
      });
      if (got) placeChair(state, got.x, got.z, got.ry);
      else state = d.kind === 'desk' ? 'on' : 'none';
    }
    if (state === 'on') placeChair('on', 0, 0, 0, d.dm);
    d.chair = state;
    if (bagsAt.has(d.key) && d.kind === 'desk') {
      const b = new THREE.Mesh(bagGeo, M.bag);
      b.position.set(d.x + (rand() - 0.5) * 0.15, DESK_TOP, d.z + (d.key === '0,2' ? -0.12 : 0));
      b.rotation.y = d.ry + (rand() - 0.5) * 0.6 + (d.key === '0,2' ? Math.PI / 2 : 0);
      if (state === 'on') {                                 // 의자를 올린 책상이면 가방은 바닥에 쓰러져 있다
        const [fx, fz] = rot2((rand() - 0.5) * 0.2, -0.5, d.ry);
        b.position.set(d.x + fx, 0.11, d.z + fz);
        b.rotation.set(-Math.PI / 2, 0, (rand() - 0.5) * 1.2);
      } else d.bag = true;                                  // 책상 위에 가방이 있다
      add(b);
    }
  }

  // ── 시작 자리: 의자에 앉은 채 깨어나 (seat), 일어서서 의자 바로 앞에 칠판을 정면으로 보고 선다 ──
  const wc = upChairs.reduce((a, b) => (Math.hypot(b.x - WAKE_NEAR.x, b.z - WAKE_NEAR.z) < Math.hypot(a.x - WAKE_NEAR.x, a.z - WAKE_NEAR.z) ? b : a));
  const wf = [-Math.sin(wc.ry), -Math.cos(wc.ry)];           // 앉은 사람이 보는 쪽 (의자 앞)
  const wr = [-wf[1], wf[0]];                                 // 그 오른쪽
  const spawn = {
    // 의자 앞 0.45 m, 앞 책상 모서리에 걸리지 않게 오른쪽으로 0.1 m
    x: wc.x + wf[0] * 0.45 + wr[0] * 0.1,
    z: wc.z + wf[1] * 0.45 + wr[1] * 0.1,
    yaw: 0,                                                   // 칠판 정면
    seat: { x: wc.x + wf[0] * 0.05, z: wc.z + wf[1] * 0.05, yaw: wc.ry },
  };

  // 퓨즈: 서 있는 책상 가운데 아무 데나 (다시 시작할 때마다 바뀐다).
  // 의자를 올렸거나 가방이 놓인 책상은 빼고, 옆 의자나 쓰러진 책상이 겹치는 자리도 뺀다
  if (story) {
    const boxOf = (geos) => geos.reduce((b, g) => { g.computeBoundingBox(); return b.union(g.boundingBox); }, new THREE.Box3()).expandByScalar(0.09);
    const chairBounds = boxOf(Object.values(chair)), deskBounds = boxOf(Object.values(desk));
    const solids = [...chairMats.map((m) => [m, chairBounds]), ...deskMats.map((m) => [m, deskBounds])].map(([m, box]) => ({ m, box, inv: m.clone().invert() }));
    const at = new THREE.Vector3(), spots = [];
    for (const d of desks) {
      if (d.kind !== 'desk' || d.chair === 'on' || d.bag) continue;
      for (const lx of [-0.2, -0.1, 0, 0.1, 0.2]) for (const lz of [-0.12, -0.04, 0.04]) {
        const [ox, oz] = rot2(lx, lz, d.ry), pos = new THREE.Vector3(d.x + ox, DESK_TOP + 0.018, d.z + oz);
        if (!solids.some((o) => o.m !== d.dm && o.box.containsPoint(at.copy(pos).applyMatrix4(o.inv)))) spots.push({ d, pos });
      }
    }
    const free = [...new Set(spots.map((o) => o.d))];         // 책상부터 고른 뒤 그 위의 자리를 고른다 (책상마다 확률이 같게)
    let last = null;
    const pick = () => {
      const rest = free.filter((d) => d !== last), own = spots.filter((o) => o.d === (last = rest[Math.floor(Math.random() * rest.length)]));
      return own[Math.floor(Math.random() * own.length)].pos;
    };
    const fuse = placePickup(scene, 'fuse', pick(), Math.random() * Math.PI * 2, (x, z) => x > -HX && x < HX && z > -HZ && z < HZ);
    fuse.scatter = () => {
      fuse.object.position.copy(pick());
      fuse.object.rotation.y = Math.random() * Math.PI * 2;
      fuse.object.getWorldPosition(fuse.position);
    };
    interactables.push(fuse);
  }

  const instanced = (geo, mat, mats) => {
    const im = new THREE.InstancedMesh(geo, mat, mats.length);
    mats.forEach((m, i) => im.setMatrixAt(i, m));
    im.computeBoundingSphere();
    return add(im);
  };
  instanced(desk.cream, M.cream, deskMats);
  instanced(desk.dark, M.darkPlastic, deskMats);
  instanced(desk.metal, M.metal, deskMats);
  instanced(chair.blue, M.bluePlastic, chairMats);
  instanced(chair.metal, M.metal, chairMats);
  instanced(chair.dark, M.darkPlastic, chairMats);

  // ── 금과 오래된 흔적 ──
  const crackMats = [1, 2, 3, 4, 5].map((sd) => new THREE.MeshStandardMaterial({
    map: T.crackTexture(sd), transparent: true, depthWrite: false, roughness: 0.9,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }));
  const glassCrackMat = new THREE.MeshStandardMaterial({
    map: T.glassCrackTexture(), transparent: true, depthWrite: false, roughness: 0.15, metalness: 0.2,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const stainMat = new THREE.MeshStandardMaterial({
    map: T.waterStainTexture(), transparent: true, depthWrite: false, roughness: 0.95,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  // face: z+ z- x+ x- up down (그 방향을 바라보는 면에 붙인다)
  function sticker(mat, face, x, y, z, size) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
    m.position.set(x, y, z);
    if (face === 'up') m.rotation.x = -Math.PI / 2;
    else if (face === 'down') m.rotation.x = Math.PI / 2;
    else m.rotation.y = { 'z+': 0, 'z-': Math.PI, 'x+': Math.PI / 2, 'x-': -Math.PI / 2 }[face];
    m.rotateZ(rand() * Math.PI * 2);
    m.receiveShadow = true;
    m.renderOrder = 1;
    scene.add(m);
    return m;
  }
  let ci = 0;
  const crack = (face, x, y, z, size) => sticker(crackMats[ci++ % crackMats.length], face, x, y, z, size);
  const e = 0.004;
  // 앞벽
  crack('z+', -1.05, 2.42, -HZ + e, 1.2);
  crack('z+', 4.0, 2.2, -HZ + e, 0.9);
  const near = [crack('z+', 0.9, 0.45, -HZ + e, 1.1), crack('z+', 1.45, 1.7, -HZ + 0.036, 0.75)];            // 칠판
  if (breach?.wall === 'front') for (const m of near) m.removeFromParent();      // 뚫린 자리의 금은 뺀다
  // 뒷벽
  crack('z-', -3.4, 1.55, HZ - e, 1.5);
  { const m = crack('z-', 1.7, 0.5, HZ - e, 0.9); if (breach?.wall === 'back') m.removeFromParent(); }
  crack('z-', -0.4, 2.45, HZ - e, 1.0);
  // 창가 벽
  crack('x+', -HX + e, 0.5, -2.4, 1.1);
  crack('x+', -HX + e, 0.45, 1.9, 0.9);
  crack('x+', -HX + e, 1.3, -0.15, 0.7);
  // 칸막이 아래 흰 벽
  crack('x-', HX - e, 0.55, -1.0, 0.8);
  // 바닥
  crack('up', 0.6, e, -0.3, 1.7);
  crack('up', -3.75, e, 3.4, 1.3);
  crack('up', 3.75, e, -3.5, 1.1);
  crack('up', 1.5, e, 3.7, 0.9);
  // 천장
  { const m = crack('down', 0.4, H - e, 2.0, 1.7); if (ruin) m.removeFromParent(); }
  crack('down', -2.9, H - e, -3.6, 1.2);
  crack('down', 3.0, H - e, 0.6, 1.0);
  // 깨진 유리: 칸막이 창 한 칸, 채광창 한 칸, TV, 거울
  sticker(glassCrackMat, 'x-', HX + 0.045, 1.62, 0.58, 0.95);
  sticker(glassCrackMat, 'x+', HX + 0.055, 1.62, 0.58, 0.95);
  sticker(glassCrackMat, 'x-', HX + 0.045, 2.41, -2.6, 0.5);
  const tvCrack = sticker(glassCrackMat, 'z+', -3.1, 2.05, -HZ + 0.064, 0.8);
  if (story) {
    tvCrack.removeFromParent();       // 떨어지는 TV에 따로 붙인다
    const hideout = buildHideout(scene, { fz: -HZ, screen: M.screen, crack: glassCrackMat, bracket: M.alu, glass: new THREE.MeshStandardMaterial({ color: 0xf2f8fa, roughness: 0.15 }) });
    updaters.push((dt) => hideout.update(dt));
    interactables.push(hideout.interactable);
  }
  sticker(glassCrackMat, 'z-', 3.2, 1.6, HZ - 0.056, 0.5);
  // 천장 물 자국
  sticker(stainMat, 'down', -3.0, H - 0.005, 1.5, 1.5);
  sticker(stainMat, 'down', ruin ? 1.45 : 1.0, H - 0.005, -3.4, 1.1);      // 1-7은 뚫릴 자리(ruin.js의 BURST)를 피한다
  sticker(stainMat, 'down', -3.6, H - 0.005, 3.6, 1.2);
  sticker(stainMat, 'down', 2.4, H - 0.005, -0.7, 1.2);

  // 빠진 천장 텍스 두 장: 하나는 바닥에 떨어져 깨졌고, 하나는 한쪽 모서리에 걸려 늘어졌다
  slab(-3.5, -2.9, H - 0.003, H - 0.001, 1.2, 1.8, M.hole, { cast: false });
  slab(1.9, 2.5, H - 0.003, H - 0.001, -1.2, -0.6, M.hole, { cast: false });
  {
    const tileA = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.014, 0.34), M.ceiling);
    tileA.position.set(-2.95, 0.012, 1.0);
    tileA.rotation.set(0.04, 0.7, 0.03);
    add(tileA);
    const tileB = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.014, 0.26), M.ceiling);
    tileB.position.set(-2.6, 0.008, 1.12);
    tileB.rotation.set(0, -0.4, 0);
    add(tileB);
    const g = new THREE.Group();
    g.position.set(1.9, H - 0.01, -0.9);
    g.rotation.z = -1.15;
    scene.add(g);
    const tileC = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.014, 0.6), M.ceiling);
    tileC.position.set(0.3, -0.007, 0);
    tileC.castShadow = true;
    g.add(tileC);
    shardSites.push([-2.8, 1.1, 0.5, 18]);
  }
  // 칸막이 유리 파편
  shardSites.push([HX - 0.35, 0.58, 0.45, 20]);

  // 바닥에 흩어진 조명 덮개·유리 파편
  {
    const tri = shared('shard', () => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.06, 0, 0.015, 0.018, 0, 0.065], 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
      return g;
    });
    const mats = [];
    for (const [sx, sz, r, n] of shardSites) {
      for (let i = 0; i < n; i++) {
        const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * r;
        const sc = 0.5 + rand() * 1.4;
        mats.push(new THREE.Matrix4().compose(
          new THREE.Vector3(sx + Math.cos(a) * d, 0.003 + rand() * 0.004, sz + Math.sin(a) * d),
          new THREE.Quaternion().setFromEuler(new THREE.Euler((rand() - 0.5) * 0.15, rand() * 6.3, (rand() - 0.5) * 0.15)),
          new THREE.Vector3(sc, 1, sc),
        ));
      }
    }
    const im = new THREE.InstancedMesh(tri, M.shard, mats.length);
    mats.forEach((m, i) => im.setMatrixAt(i, m));
    im.computeBoundingSphere();
    im.receiveShadow = true;
    scene.add(im);
  }

  if (nailGeos.length) add(new THREE.Mesh(merge(nailGeos), M.nail), { cast: false });

  scene.updateMatrixWorld(true);
  return {
    colliders,
    shards: shardSites.map(([x, z, r]) => ({ x, z, r })),   // 유리 파편이 흩어진 곳 (발소리용)
    lampUnits,
    interactables,
    spawn,
    update(dt, env) { for (const u of updaters) u(dt, env); },
  };
}
