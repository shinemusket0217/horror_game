import * as THREE from 'three';
import { part as slab, tube, merge, matrix } from './classroom.js';
import { FIRE_LEAF, fireLeafTexture } from './textures.js';
import { tornPlane } from './torn.js';

// 계단실 방화문: 크림색 철제 문짝 두 개. 실제 계단실 안쪽에서 찍은 사진을 보고 만들었다. (맵 barriers의 "type": "stairDoors")
// 둘 다 계단 쪽(-z)으로 열린다.
//   서쪽(x가 작은 쪽) 문짝: 90도 열려 계단실 옆벽에 붙는다
//   동쪽 문짝: 180도 젖혀져 통로 옆의 벽에 붙는다. 그래서 통로는 폭의 2/3뿐이고 나머지 1/3은 벽이다
// 벽에는 열린 문짝이 들어가는 얕은 틀이 둘러져 있다. 닫히면 복도 쪽으로 보이는 면에 CCTV 안내문이 붙어 있다.
// b: 막을 자리 { x, z, w, d, open }, z + d = 복도 쪽 벽면. 벽 두께는 문틀 깊이(LINE)와 같고, 문틀은 복도 쪽 벽면에 맞춘다. open: 문이 열려 있는지
const F = 0.06, H = 2.18, THICK = 0.045, LINE = 0.3;      // 틀 폭, 문 높이, 문짝 두께, 문틀 깊이 = 벽 두께
let mats;

export function buildStairDoors(scene, b, { Y, H: CH, box, skirting, wall, colliders }) {
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const M = mats ||= {
    leaf: std({ map: fireLeafTexture(), roughness: 0.5 }),
    edge: std({ color: 0xb5ae9a, roughness: 0.55 }),
    frame: std({ color: 0x9c9d8c, roughness: 0.55 }),
    alu: std({ color: 0xa8aaa8, metalness: 0.6, roughness: 0.5 }),
    dark: std({ color: 0x262626, roughness: 0.6 }),
  };
  const L = (b.w - F * 2) / 3, x0 = b.x + F, x1 = x0 + L * 2, z1 = b.z + b.d, z0 = z1 - LINE, end = b.x + b.w;
  // ── 벽 ── 통로 위와 옆
  box(b.x, end, H, CH, z0, z1, wall);
  box(x1, end, 0, H, z0, z1, wall);
  skirting(x1 + 0.002, end, z0, z1);
  colliders.push({ x: (x1 + end) / 2, z: (z0 + z1) / 2, hx: (end - x1) / 2, hz: LINE / 2, rot: 0 });
  box(b.x - 0.3, b.x, 0, CH, z0 - L - F - 0.04, z0, wall);                     // 계단실 옆벽: 통로 모서리와 같은 줄까지 채운다
  skirting(b.x - 0.3, b.x, z0 - L - F - 0.04, z0);
  colliders.push({ x: b.x - 0.15, z: z0 - (L + F + 0.04) / 2, hx: 0.15, hz: (L + F + 0.04) / 2, rot: 0 });
  if (b.x < x0) {                                                            // 서쪽 틀 뒤의 좁은 기둥
    box(b.x, x0 - 0.03, 0, H, z0, z1, wall);
    colliders.push({ x: b.x + F / 2, z: (z0 + z1) / 2, hx: F / 2, hz: LINE / 2, rot: 0 });
  }

  // ── 철판 틀 ──
  const bins = {}, put = (k, geo, at) => { if (at) geo.applyMatrix4(at); (bins[k] ||= []).push(geo); };
  const bar = (k, a, c, y0, y1, d0, d1) => put(k, slab(c - a, y1 - y0, d1 - d0, (a + c) / 2, (y0 + y1) / 2, (d0 + d1) / 2));
  const stop = b.open ? z0 : z0 + THICK + 0.006;                              // 닫힌 문짝이 닿는 턱. 열려 있으면 벽 끝까지 감싼다
  const OUT = 0.05;                                                          // 벽에서 나온 만큼 = 열린 문짝이 들어가는 깊이
  bar('frame', x0 - 0.03, x0, 0, H, z0, z1 + 0.003); bar('frame', x1 - 0.03, x1 + 0.001, 0, H, stop, z1 + 0.003);        // 통로 안쪽
  bar('frame', x0, x1, H - 0.03, H + 0.001, stop, z1 + 0.003);
  bar('frame', b.x, end, H, H + 0.075, z0 - OUT, z0 + 0.002);                 // 계단 쪽: 통로와 젖힌 문짝 위를 한 줄로 지난다
  bar('frame', end - F, end, 0, H, z0 - OUT, z0 + 0.002);
  bar('frame', b.x - 0.03, b.x + OUT, H, H + 0.075, z0 - L - F, z0 - OUT);     // 옆벽: 열린 문짝을 두르는 틀
  bar('frame', b.x - 0.03, b.x + OUT, 0, H, z0 - L - F, z0 - L);
  bar('alu', x0, x1, 0, 0.005, z0 - 0.005, z0 + 0.05);                         // 문이 닫히는 줄의 금속 띠

  // ── 문짝 ── 원점 = 경첩 쪽 아래 모서리, +x로 뻗고 앞면(+z)이 닫혔을 때 복도를 본다. side: 1 = 서쪽, -1 = 동쪽
  const cell = (name, w, h, x, y, z, flip, torn) => {
    const [sx, sy, sw, sh] = FIRE_LEAF.cells[name], g = torn ? tornPlane(w, h, torn) : new THREE.PlaneGeometry(w, h), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (sx + 1 + (flip ? 1 - uv.getX(i) : uv.getX(i)) * (sw - 2)) / FIRE_LEAF.w, 1 - (sy + 1 + (1 - uv.getY(i)) * (sh - 2)) / FIRE_LEAF.h);
    return g.translate(x, y, z);
  };
  for (const side of [1, -1]) {
    const w = L - 0.004, h = H - 0.042, y0 = 0.008, name = side > 0 ? 'west' : 'east', mx = side * w / 2;
    const turn = b.open ? (side > 0 ? Math.PI / 2 : -Math.PI) : 0;
    const at = matrix(side > 0 ? x0 : x1, 0, z0, 0, turn, 0);
    put('edge', slab(w, h, THICK - 0.002, mx, y0 + h / 2, THICK / 2), at);
    put('leaf', cell(name, w, h, mx, y0 + h / 2, THICK), at);
    put('leaf', cell(name, w, h, 0, 0, 0, true).rotateY(Math.PI).translate(mx, y0 + h / 2, 0), at);
    if (side < 0) put('leaf', cell('sign', 0.34, 0.24, side * 0.25, 1.62, THICK + 0.006, false, 'cctv'), at);
    for (const f of [1, -1]) {                                               // 동그란 매립 손잡이: 테두리, 오목한 바닥, 돌리는 고리
      const hx = side * (w - 0.085), hz = f > 0 ? THICK : 0, to = (d) => hz + f * d;
      put('alu', new THREE.TorusGeometry(0.039, 0.0055, 8, 28).translate(hx, 0.93, to(0.001)), at);
      put('alu', new THREE.CircleGeometry(0.037, 24).rotateY(f > 0 ? 0 : Math.PI).translate(hx, 0.93, to(0.001)), at);
      put('dark', new THREE.TorusGeometry(0.025, 0.0028, 6, 18, Math.PI * 1.6).rotateZ(-0.7).translate(hx, 0.93, to(0.003)), at);
      put('alu', slab(0.05, 0.008, 0.004, hx, 0.93, to(0.003)), at);
    }
    for (const y of [0.22, 1.02, 1.86]) put('frame', tube(0.009, 0.11, -side * 0.002, y, -0.004), at);          // 경첩
    if (!b.open) {                                                           // 문닫이 팔: 복도 쪽 위 모서리
      put('alu', slab(0.2, 0.045, 0.035, side * 0.3, H - 0.085, THICK + 0.018), at);
      put('alu', slab(0.34, 0.012, 0.016, side * 0.36, H - 0.052, THICK + 0.03), at);
    }
    const c = new THREE.Vector3(mx, 0, THICK / 2).applyMatrix4(at);
    colliders.push({ x: c.x, z: c.z, hx: L / 2, hz: THICK / 2 + 0.01, rot: turn });
  }
  if (!b.open) bar('dark', (x0 + x1) / 2 - 0.004, (x0 + x1) / 2 + 0.004, 0, H - 0.04, z0 + 0.004, z0 + THICK - 0.002);   // 두 짝 사이의 틈
  for (const [k, list] of Object.entries(bins)) {
    const m = new THREE.Mesh(merge(list), M[k]);
    m.position.y = Y;
    m.castShadow = k !== 'leaf';
    m.receiveShadow = true;
    scene.add(m);
  }
  return { x0: b.x, x1, end, z1, H };                                              // 문 옆 벽을 칠할 때 쓴다 (corridorend.js)
}
