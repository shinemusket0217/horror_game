import * as THREE from 'three';
import { TEX as T, matrix } from './classroom.js';
import { P, DOOR, HEAD, RAIL, SEE, glassKit, glassDoor } from './glasskit.js';
import { wallUV } from './corridor.js';

// 1학년부·학생자치실의 복도 쪽 유리벽. 2교무실(officefront.js)과 같은 틀·유리·유리문이다.
// 문 옆 0.6 m만 안이 보이고, 나머지는 유리 뒤에 두께 30 cm 벽이 있다.
// 맵의 방에 "front": "glass"가 있고 "interior"가 없으면 school.js가 부른다. 벽의 일부만 유리면 맵의 "glass"에 적은 구간만 바꾼다.
//
// 좌표는 officefront.js와 같다 (+z = 복도 쪽). doors: 문 가운데의 x들, span: 유리벽의 [왼쪽 끝, 오른쪽 끝]
export function buildGlassFront(parent, { D, H, wall, skirting, doors, span, seed = 1, lock = false, sign = false }) {
  const Z = D + 0.05, rand = T.rng(seed), colliders = [], shards = [], updates = [], interactables = [];
  const kit = glassKit({ Z, wall, skirting, rand }), { put, flush, slab, glaze, shatter, chunk, spill } = kit;
  const rows = [[0.09, RAIL], [RAIL + 0.05, HEAD], [HEAD + P, H - 0.05]];
  const bars = (a, b, low) => {                                        // 가로 틀
    put('steel', slab(a, b, H - 0.05, H, D + 0.005, D + 0.095));
    put('steel', slab(a, b, HEAD, HEAD + P, D + 0.005, D + 0.095));
    if (!low) return;
    put('steel', slab(a, b, RAIL, RAIL + 0.05, D + 0.01, D + 0.09));
    put('steel', slab(a, b, 0, 0.09, D + 0.005, D + 0.095));
  };
  const post = (a) => put('steel', slab(a, a + P, 0, H, D, D + 0.1));
  const at = [...doors].sort((a, b) => a - b).map((c) => c - DOOR / 2);   // 문간의 왼쪽 끝들
  for (const x of at) {
    post(x - P); post(x + DOOR);
    bars(x, x + DOOR, false);
    glaze(x, x + DOOR, ...rows[2], false);
    for (const s of [x - P / 2, x + DOOR + P / 2]) colliders.push({ x: s, z: Z, hx: P / 2, hz: 0.06, rot: 0 });
    spill(x + DOOR - 0.5, x + DOOR, D - 0.6, D - 0.1, 2, 14);              // 유리문 구멍 아래
    shards.push({ x: x + DOOR - 0.25, z: D - 0.35, r: 0.28 });
  }

  // ── 문 사이, 문과 벽 사이 ── [왼쪽 끝, 오른쪽 끝, 왼쪽이 문인지, 오른쪽이 문인지]
  const w0 = D - 0.255, w1 = D + 0.045;
  const parts = [];
  at.forEach((x, i) => {
    if (!i) parts.push([span[0], x - P, false, true]);
    parts.push([x + DOOR + P, i + 1 < at.length ? at[i + 1] - P : span[1], true, i + 1 < at.length]);
  });
  let broken = 0;
  for (const [a, b, doorL, doorR] of parts) {
    const len = b - a;
    if (len < 0.01) continue;
    if (len < 0.6) {                                                  // 유리를 끼우기엔 좁은 틈은 벽으로
      put('wall', wallUV(new THREE.BoxGeometry(len, H, 0.1).translate((a + b) / 2, H / 2, D + 0.05), parent.position.x));
      put('skirting', slab(a, b, 0, 0.1, D + 0.1, D + 0.112));
      colliders.push({ x: (a + b) / 2, z: Z, hx: len / 2, hz: 0.05, rot: 0 });
      continue;
    }
    // 벽과 만나는 끝에는 기둥
    const x0 = doorL ? a : a + P, x1 = doorR ? b : b - P;
    if (!doorL) post(a);
    if (!doorR) post(b - P);
    const b0 = doorL ? x0 + SEE : a, b1 = doorR ? x1 - SEE : b;        // 유리 뒤에 벽이 있는 구간
    put('wall', wallUV(new THREE.BoxGeometry(b1 - b0, H, w1 - w0).translate((b0 + b1) / 2, H / 2, (w0 + w1) / 2)));
    put('skirting', slab(b0 - (doorL ? 0.012 : 0), b1 + (doorR ? 0.012 : 0), 0, 0.1, w0 - 0.012, D - 0.002));
    colliders.push({ x: (b0 + b1) / 2, z: (w0 + D + 0.1) / 2, hx: (b1 - b0) / 2, hz: (D + 0.1 - w0) / 2, rot: 0 });
    if (doorL) colliders.push({ x: (x0 + b0) / 2, z: Z, hx: SEE / 2, hz: 0.06, rot: 0, low: true });
    if (doorR) colliders.push({ x: (b1 + x1) / 2, z: Z, hx: SEE / 2, hz: 0.06, rot: 0, low: true });
    // 1.6 m쯤마다 기둥을 세우고 칸마다 유리를 끼운다. 칸마다 다르게 깨져 있다
    const n = Math.max(1, Math.round((x1 - x0 + P) / 1.65)), w = (x1 - x0 + P) / n - P;
    for (let i = 0; i < n; i++) {
      const l = x0 + i * (w + P), r = l + w;
      if (i) post(l - P);
      bars(l, r, true);
      const regions = [[l, Math.min(r, b0), false], [Math.max(l, b0), Math.min(r, b1), true], [Math.max(l, b1), r, false]].filter(([p, q]) => q - p > 0.004);
      const whole = (y0, y1) => { for (const [p, q, back] of regions) glaze(p, q, y0, y1, back); };
      const roll = rand(), smash = roll < 0.36 || (!broken && b === parts.at(-1)[1] && i === n - 1), cx = l + w * (0.3 + rand() * 0.4), cy = 1.35 + rand() * 0.4;
      whole(...rows[0]);
      if (rand() < 0.22) shatter(l, r, ...rows[2], [cx, 2.35], { spokes: 9, hole: 0, seed: seed * 7 + broken + i, regions }); else whole(...rows[2]);
      if (!smash && roll > 0.66) { whole(...rows[1]); continue; }
      const hole = smash ? 0.18 + rand() * 0.16 : 0;                    // 뚫렸거나, 금만 갔거나
      shatter(l, r, ...rows[1], [cx, cy], { spokes: smash ? 14 : 10, hole, seed: seed * 13 + i * 3 + Math.round(a * 10), regions });
      if (!smash) continue;
      broken++;
      spill(cx - 0.55, cx + 0.55, D + 0.14, D + 0.95, 9, 42);
      shards.push({ x: cx, z: D + 0.5, r: 0.55 });
      chunk(0.3 + rand() * 0.12, matrix(cx + 0.3, 0.15, D + 0.14, -0.2, 0, 0).multiply(new THREE.Matrix4().makeRotationZ(rand() * 3)), false);
      if (cx > b0 && cx < b1) continue;
      spill(cx - 0.3, cx + 0.3, D - 0.6, D - 0.05, 3, 16);
    }
  }
  flush(parent);

  for (const [i, x] of at.entries()) {
    const { door, update } = glassDoor(kit, parent, colliders, { door0: x, D, Z, seed: seed + 11 + i, sign, lock });
    interactables.push(door); updates.push(update);
  }
  return { colliders, shards, interactables, update: (dt) => { for (const u of updates) u(dt); } };
}
