import * as THREE from 'three';
import { merge, part } from './classroom.js';
import { wallUV } from './corridor.js';
import { BRICK, rng, gymFloorTexture } from './textures.js';
import { lump, project } from './debris.js';
import { Fall, V, quat, clamp, mix, ease } from './fall.js';

// 미술 교과실의 금 간 벽을 몸으로 부수고 체육관으로 떨어진다. 세 번 부딪힌다
//   1 앞줄 벽돌이 발밑으로 쏟아진다 → 2 뒷줄까지 밀려 나가 캄캄한 구멍이 보인다 → 3 남은 벽돌과 같이 몸이 벽을 뚫고 나간다
// 벽돌은 처음부터 진짜 벽돌이고 앞면에 원래 그림(BRICK)이 그대로 입혀져 있어서, 부딪히기 전에는 그냥 금 간 벽으로 보인다
// 시간: 부딪힐 때마다 STEP초씩 건너뛴 한 줄의 시계를 쓴다 (n번째에 부딪힌 순간 = (n - 1) × STEP). 조각의 움직임은 이 시계만 보고 정해진다
const STEP = 10, G = 9.8, { min, max, sin, cos, PI, sqrt, abs, hypot, exp, floor } = Math;
export const DROP = 3.6;                                      // 체육관 바닥까지 (체육관은 3층)
const MAT = { x: 2.75, w: 2.6, d: 3.4, h: 0.4 };              // 떨어지는 자리의 안전 매트: 벽에서 가운데까지, 너비, 폭, 두께
const HIT = 1.12;                                             // 어깨가 닿는 높이

// ── 벽돌 칸 ── 그림의 벽돌 한 장이 80 × 26픽셀, 줄마다 반 장씩 어긋난다. 회벽이 다 떨어져 나간 칸만 부서진다
const BW = 80, BH = 26, P = BRICK.w / BRICK.pw;               // 픽셀 하나의 길이 (m)
const inPoly = (poly, x, y) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = poly[i], [p, q] = poly[j]; if ((b > y) !== (q > y) && x < (p - a) * (y - b) / (q - b) + a) c = !c; } return c; };
const rows = [];
for (let r = 0; (r + 1) * BH <= BRICK.ph; r++) {
  const x0 = r % 2 ? -40 : 0, on = [];
  for (let i = 0; i < 9; i++) { const a = x0 + i * BW; if ([[a, 0], [a + BW, 0], [a, BH], [a + BW, BH]].every(([x, y]) => inPoly(BRICK.inner, x, r * BH + y))) on.push(a); }
  if (on.length) rows.push({ y: r * BH, a: on[0], b: on[on.length - 1] + BW });
}
const EDGE = [...rows.flatMap((r) => [[r.b, r.y], [r.b, r.y + BH]]), ...rows.slice().reverse().flatMap((r) => [[r.a, r.y + BH], [r.a, r.y]])].filter((p, i, l) => { const q = l[(i + 1) % l.length]; return p[0] !== q[0] || p[1] !== q[1]; });
// 구멍의 둘레 (그림의 픽셀). 벽에 붙은 그림에서도, 벽에서도 이 모양을 뺀다
export const HOLE = EDGE;
// 벽을 네모나게 비워 둘 자리: 가운데에서 반 폭, 아래·위 높이. 구멍 둘레는 이 파일의 벽판이 메운다
export const OPENING = { half: 0.84, y0: 0.16, y1: 2.04 };
export const CRACK_OFF = 1.14;                                // 교과실 남쪽 벽에서 금 간 벽 가운데까지

// ── 몸을 던지는 움직임 ── 튕겨 나오고 나면 고개만 왼쪽 어깨 너머로 돌려 뒤의 문을 잠깐 보고, 다시 벽을 본다. look: 두 번째로 부딪히고 돌아본 눈앞에서 문이 터지는 때, turn: 다시 벽 쪽으로 도는 때, stay: 문이 터졌으면 그만큼 더 본다. [시각, 벽에서 거리, 왼쪽으로 튼 각도, 기울기, 눈높이 차이, 고개]
export const RAM = { ready: 0.34, hit: 0.76, look: 1.54, turn: 1.92, stay: 0.2, end: 2.4, slow: 0.82, speed: 3.0 };
const KEYS = [[0.34, 0.95, 0.12, -0.02, -0.02, -0.06], [0.52, 1.1, 0.4, -0.06, -0.07, -0.1], [0.76, 0.3, 0.55, -0.17, -0.13, -0.14], [0.86, 0.4, 0.5, 0.05, -0.12, -0.2], [1.04, 0.66, 0.42, 0.02, -0.07, -0.2], [1.48, 0.84, 3.1, -0.07, -0.03, -0.05], [1.92, 0.86, 3.2, -0.05, -0.02, -0.04], [2.4, 0.86, 0, 0, 0, -0.08]];
// s초의 자세. last: 뚫고 나가는 마지막. 돌려주는 값: { d, yaw, roll, y, pitch, over: 다 떨어졌는가 }
export function ramPose(s, last, eye) {
  if (last && s > RAM.hit) {
    const u = (s - RAM.hit) * RAM.slow, d = 0.3 - RAM.speed * u, v = max(0, u - 0.2), k = ease(u, 0.02, 0.95);      // 문턱을 지난 뒤부터 떨어진다
    const y = -0.13 + 0.2 * ease(u, 0, 0.2) - G * v * v / 2;
    return { d, yaw: mix(0.55, 0.12, ease(u, 0, 0.5)), roll: -0.17 + 0.62 * k, y, pitch: mix(-0.14, -1.12, k), over: eye + y < MAT.h + 0.34 - DROP, fly: true };
  }
  const f = KEYS.findIndex((q) => q[0] > s), i = f < 0 ? KEYS.length - 1 : max(1, f), a = KEYS[s < KEYS[0][0] ? 0 : i - 1], b = KEYS[s < KEYS[0][0] ? 0 : i], k = a === b ? 0 : clamp((s - a[0]) / (b[0] - a[0]), 0, 1), e = k * k * (3 - 2 * k), at = (j) => mix(a[j], b[j], e);
  return { d: mix(a[1], b[1], b[0] === RAM.hit ? k * k : e), yaw: at(2), roll: at(3), y: at(4), pitch: at(5) };                 // 벽으로는 점점 빨라진다
}

export class Breakout extends Fall {
  // x0, x1: 벽의 교과실 쪽·체육관 쪽 면, z: 금 간 벽의 가운데, brick·wall: 재질
  constructor(scene, { x0, x1, z, brick, wall, Y, H, ceiling, colliders }) {
    const r = rng(8181);
    super({ area: { x0, x1, z0: z - 1, z1: z + 1 }, Y, H, ceiling, colliders }, { r, landAt: 0.1, end: STEP * 3, reach: [[x0 + 1.5, -1, z], 7] });
    Object.assign(this, { x0, x1, z, n: 0 }); const solid = brick.clone(); solid.polygonOffset = false;                      // 켜 두면 벽돌의 옆면이 앞으로 당겨져 줄눈을 덮는다
    this.M = { ...this.M, brick: solid, wall };
    this.lid = this._panel(); this.stubs = new THREE.Group(); this.gym = this._gym();
    this._bricks(); this._crumbs();
    this.falling = new THREE.Group(); this._bake();
    this._dust(10, (i) => {
      const n = i < 2 ? 1 : i < 5 ? 2 : 3, back = i % 2;
      return { n, t0: (n - 1) * STEP + 0.02 + (i % 3) * 0.05, x: back ? x1 + 0.1 : x0 - 0.12, y: 0.6 + r() * 0.8, z: z + (r() - 0.5) * 0.6, vx: (back ? 1 : -1) * (0.4 + r() * 0.5) * (n > 2 ? 1.6 : 1), vz: (r() - 0.5) * 0.8 };
    }, [x0 - 0.62, z, 1.7, 2.2]);
    for (const p of this.puffs) { const k = p.n > 2 ? 0.85 : 0.5; p.size *= k; p.grow *= k; p.dark *= p.n > 2 ? 0.95 : 0.7; p.at = p.t0; }
    this._place(scene, this.lid, this.stubs, this.gym, this.falling);
    colliders.push({ x: (x0 + x1) / 2, z, hx: (x1 - x0) / 2, hz: OPENING.half, rot: 0, low: false });       // 걸어서는 지나갈 수 없다
  }
  px(x, y) { return [this.z - BRICK.w / 2 + x * P, BRICK.y0 + BRICK.h - y * P]; }      // 그림의 픽셀 → [세계 z, 바닥에서 높이]

  // ── 구멍 둘레의 벽과 그 속 ──
  _panel() {
    const { x0, x1, z, M } = this, { half, y0, y1 } = OPENING, e = 0.012, g = new THREE.Group(), rim = EDGE.map(([x, y]) => this.px(x, y));
    const face = (x, dir) => {
      const s = new THREE.Shape([[-half - e, y0 - e], [half + e, y0 - e], [half + e, y1 + e], [-half - e, y1 + e]].map(([a, b]) => new THREE.Vector2(-dir * (z + a), b))); s.holes.push(new THREE.Path(rim.map(([a, b]) => new THREE.Vector2(-dir * a, b))));
      const geo = new THREE.ShapeGeometry(s).rotateY(dir * PI / 2);                 // dir -1: 교과실 쪽
      return wallUV(geo.translate(x, 0, 0));
    };
    g.add(new THREE.Mesh(merge([face(x0, -1), face(x1, 1)].map((q) => q.toNonIndexed())), M.wall));
    // 끊어진 속면: 둘레의 벽돌이 그대로 이어져 보이게, 바로 옆 벽돌의 그림을 두께만큼 늘여 쓴다
    const pos = [], uv = [];
    EDGE.forEach(([ax, ay], i) => {
      const [bx, by] = EDGE[(i + 1) % EDGE.length], [za, ya] = this.px(ax, ay), [zb, yb] = this.px(bx, by), l = hypot(bx - ax, by - ay), nx = (by - ay) / l, ny = -(bx - ax) / l, D = 38;      // n: 구멍의 바깥쪽
      const q = [[x0 - 0.005, za, ya, ax, ay, 2], [x0 - 0.005, zb, yb, bx, by, 2], [x1, zb, yb, bx, by, D], [x1, za, ya, ax, ay, D]];
      for (const k of [0, 2, 1, 0, 3, 2]) { const [X, Zz, y, u, v, o] = q[k]; pos.push(X, y, Zz); uv.push((u + nx * o) / BRICK.pw, 1 - (v + ny * o) / BRICK.ph); }
    });
    const sleeve = new THREE.BufferGeometry(); sleeve.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sleeve.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); sleeve.computeVertexNormals();
    g.add(new THREE.Mesh(sleeve, M.brick));
    return g;
  }

  // ── 벽돌 ── 앞줄(교과실 쪽)과 뒷줄. 몇 장씩 모르타르에 붙은 채 덩어리로 떨어진다
  _bricks() {
    const { x0, x1, r } = this, cells = rows.flatMap((w) => Array.from({ length: (w.b - w.a) / BW }, (_, i) => ({ x: w.a + i * BW, y: w.y })));
    const far = (c) => { const [z, y] = this.px(c.x + BW / 2, c.y + BH / 2); return hypot(z - this.z, (y - HIT) * 0.85); }, clean = cells.filter((c) => far(c) > 0.42);
    // 상자 하나: 앞뒤 면에는 그림의 (sx, sy) 칸을, 옆면에는 깨끗한 벽돌의 속을 입힌다. at: 덩어리의 가운데
    const block = (c, a, b, src, at, cut = 1, side = 0) => {
      const [z0, y1] = this.px(c.x, c.y), w = BW * P, h = BH * P, L = w * cut, g = part(b - a, h, L, (a + b) / 2 - at.x, y1 - h / 2 - at.y, z0 + (side ? w - L / 2 : L / 2) - at.z).toNonIndexed(), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, dull = clean[floor(r() * clean.length)];
      for (let i = 0; i < uv.count; i++) {
        const fz = (p.getZ(i) + at.z - z0) / w, fy = (y1 - p.getY(i) - at.y) / h, fx = (p.getX(i) + at.x - a) / (b - a), f = abs(n.getX(i)) > 0.5;
        if (f) uv.setXY(i, (src.x + fz * BW) / BRICK.pw, 1 - (src.y + fy * BH) / BRICK.ph); else uv.setXY(i, (dull.x + 6 + (abs(n.getZ(i)) > 0.5 ? fx * 30 : fz * 66)) / BRICK.pw, 1 - (dull.y + 5 + (abs(n.getY(i)) > 0.5 ? fx : fy) * 16) / BRICK.ph);
      }
      return g;
    };
    const layer = (a, b, front) => {
      const left = new Set(cells), key = (c) => cells.find((q) => q.x === c[0] && q.y === c[1]);
      for (const c of cells.slice().sort(() => r() - 0.5)) {
        if (!left.has(c)) continue;
        const lump = [c], d = far(c), n = d < 0.25 ? 1 + floor(r() * 2) : 1 + floor(r() * r() * 7); left.delete(c);
        while (lump.length < n) {                                 // 옆이나 위아래로 붙은 벽돌을 더 붙인다
          const q = lump[floor(r() * lump.length)], next = [[q.x + BW, q.y], [q.x - BW, q.y], [q.x + 40, q.y + BH], [q.x - 40, q.y + BH], [q.x + 40, q.y - BH], [q.x - 40, q.y - BH]].map(key).filter((k) => k && left.has(k));
          if (!next.length) break; const k = next[floor(r() * next.length)]; lump.push(k); left.delete(k);
        }
        const mid = lump.map((q) => this.px(q.x + BW / 2, q.y + BH / 2)).reduce((s, v) => [s[0] + v[0] / lump.length, s[1] + v[1] / lump.length], [0, 0]), at = V((a + b) / 2, mid[1], mid[0]);
        const geo = merge(lump.map((q) => block(q, a, b, front ? q : clean[floor(r() * clean.length)], at)));
        const stage = front ? (d < 0.21 ? 1 : d < 0.4 ? 2 : 3) : d < 0.3 ? 2 : 3;
        this._throw('brick', geo, at, stage, d, { inward: front && (stage === 1 || stage === 2 && r() < 0.45 || stage === 3 && at.y < 0.5 && r() < 0.5), thick: b - a });
      }
    };
    layer(x0 - 0.005, x0 + 0.12, true); layer(x0 + 0.125, x1 - 0.02, false);
    // 다 뚫린 뒤 둘레에 남는, 깨진 벽돌의 밑동
    const O = V(), stub = [];
    for (const w of rows) for (const [x, side] of [[w.a, 0], [w.b - BW, 1]]) for (const [a, b] of [[x0 + 0.004, x0 + 0.12], [x0 + 0.13, x1 - 0.03]]) if (r() < 0.62) stub.push(block({ x, y: w.y }, a, b - r() * 0.03, clean[floor(r() * clean.length)], O, 0.12 + r() * r() * 0.45, side));
    this.stubs.add(new THREE.Mesh(merge(stub), this.M.brick));
  }
  // 부스러기: 벽돌 가루와 회벽 조각. 부딪히기 전에는 보이지 않는다
  _crumbs() {
    const { x0, r } = this;
    for (let i = 0; i < 46; i++) {
      const n = i < 14 ? 1 : i < 28 ? 2 : 3, s = 0.012 + r() * r() * 0.035, a = r() * 6.3, d = r() * (n > 2 ? 0.7 : 0.35), inward = r() < (n > 2 ? 0.4 : 0.75);
      this._throw('concrete', project(lump(r, s * 1.6, s, s * 1.2, [1, 1, 1]), r), V(x0 + (inward ? -0.02 : 0.2), clamp(HIT + sin(a) * d, 0.35, 1.85), this.z + cos(a) * d), n, d, { inward, thick: s, crumb: true });
    }
  }
  // 덩어리 하나의 움직임. stage: 몇 번째에 떨어져 나가는가. 그전에는 부딪힐 때마다 조금씩 밀려나고 비틀어진다
  _throw(bin, geo, at, stage, d, { inward, thick, crumb = false }) {
    const { r } = this, soft = exp(-((d / 0.55) ** 2)) + 0.08, rnd = () => (r() - 0.5) * 2, tilt = [rnd(), rnd(), rnd()], push = crumb ? [0, 0, 0] : [0, 0.016, 0.055].map((v) => v * soft * (0.5 + r()));
    const pose = (k, p, q) => { p.set(at.x + push[k], at.y, at.z); q.copy(quat(tilt[0] * k * 0.02 * soft, tilt[1] * k * 0.05 * soft, tilt[2] * k * 0.03 * soft)); };
    const lag = crumb ? r() * 0.05 : d * 0.05 + (inward && stage < 3 ? r() * r() * 0.25 : 0), hard = [0, 0.55, 1, 1.7][stage] * (1.25 - min(0.8, d) * 0.7);
    const v = V((inward ? -1 : 1.25) * (0.5 + r() * 0.9) * hard, (inward ? 0.3 : 0.7) * r() * hard - 0.1, rnd() * 0.45 * hard + (at.z - this.z) * 0.6 * hard);
    const from = V(), q0 = quat(0, 0, 0); pose(stage - 1, from, q0);
    const ground = (inward ? 0 : -DROP) + thick / 2 + 0.004, T1 = (v.y + sqrt(v.y * v.y + 2 * G * (from.y - ground))) / G, hop = min(1.3, (G * T1 - v.y) * 0.2), T2 = 2 * hop / G, start = (stage - 1) * STEP + lag;
    const axis = V(rnd(), rnd(), rnd()).normalize(), rate = (crumb ? 12 : 2 + r() * 4) * (inward ? 0.8 : 1), flat = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), r() * 6.3).multiply(quat(0, 0, (r() < 0.5 ? -1 : 1) * PI / 2)).multiply(quat(rnd() * 0.1, 0, 0));
    const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), pa = V();
    const spin = (s, q) => q.setFromAxisAngle(axis, rate * s).multiply(q0), qEnd = spin(T1, new THREE.Quaternion());
    // 안쪽으로 떨어진 것은 벽 속으로 되돌아가지 않고, 매트 위에 떨어진 것은 그 위에 놓인다
    this.put(bin, geo, null, null, { delay: start, hidden: crumb, path: { end: start + T1 + T2 + 0.4, at: (t, p, q) => {
      if (t < 0) { pose(0, p, q); return; }
      const n = min(3, floor(t / STEP) + 1), s = t - start;
      if (n < stage || s <= 0) {
        const w = t - (n - 1) * STEP, k = min(n, stage - 1), a = min(n - 1, stage - 1), e = 1 - exp(-w * 45) * cos(w * 60); pose(a, pa, qa); pose(k, p, qb); p.lerpVectors(pa, p.clone(), e); q.slerpQuaternions(qa, qb, clamp(e, 0, 1)); return;
      }
      const u = s - T1, m = u < 0 ? s : T1 + min(u, T2) * 0.4;
      p.set(from.x + v.x * m, u < 0 ? from.y + v.y * s - G * s * s / 2 : ground + max(0, hop * u - G * u * u / 2), from.z + v.z * m);
      if (u < 0) spin(s, q); else q.slerpQuaternions(qEnd, flat, ease(u, 0, T2 + 0.12));
      if (!inward && p.x > this.x1 + MAT.x - MAT.w / 2 && p.x < this.x1 + MAT.x + MAT.w / 2 && abs(p.z - this.z) < MAT.d / 2) p.y = max(p.y, MAT.h - DROP + thick / 2);
    } } });
  }
  put(bin, geo, from, to, o) { return super.put(bin, geo, { pos: V(0, 1, 0) }, { pos: V() }, o); }

  // ── 구멍 너머 ── 체육관은 아직 짓지 않았다. 떨어지는 동안 불빛에 스치는 것만: 마룻바닥과 선, 벽 밑, 안전 매트
  _gym() {
    const { x1, z, M } = this, g = new THREE.Group(), std = (o) => new THREE.MeshStandardMaterial(o), W = 24, D = 18, y = -DROP;
    const floorGeo = new THREE.PlaneGeometry(W, D).rotateX(-PI / 2).translate(x1 + W / 2, y, z + 0.4), p = floorGeo.attributes.position;
    for (let i = 0; i < p.count; i++) floorGeo.attributes.uv.setXY(i, p.getX(i) / 4, p.getZ(i) / 4);
    const map = gymFloorTexture(); this.textures.push(map);
    const line = (a, b, c, d) => part(b - a, 0.004, d - c, (a + b) / 2, y + 0.003, (c + d) / 2);
    const wallGeo = new THREE.PlaneGeometry(D, DROP + 0.4).rotateY(PI / 2).translate(x1 + 0.001, y + (DROP + 0.4) / 2 - 0.16, z + 0.4); wallUV(wallGeo.translate(0, DROP + 0.16, 0)).translate(0, -DROP - 0.16, 0);
    const mx = x1 + MAT.x, { w, d, h } = MAT, half = d / 2 - 0.01;
    const mat = [-1, 1].map((s) => part(w, h, half, mx, y + h / 2, z + s * (half / 2 + 0.01))), trim = [-1, 1].flatMap((s) => [part(w + 0.01, 0.05, half + 0.01, mx, y + h * 0.5, z + s * (half / 2 + 0.01)), part(0.02, 0.1, 0.3, mx - w / 2 - 0.01, y + h * 0.62, z + s * half / 2)]);
    for (const [geo, m] of [[floorGeo, std({ map, roughness: 0.42 })], [wallGeo, M.wall], [merge([line(x1 + 1.0, x1 + 1.05, z - 8, z + 8), line(x1 + 5.2, x1 + 5.25, z - 3, z + 3), line(x1 + 1.05, x1 + 5.2, z + 2.95, z + 3), line(x1 + 1.05, x1 + 5.2, z - 3, z - 2.95)]), std({ color: 0xb9b4a2, roughness: 0.5 })],
      [merge(mat), std({ color: 0x26364d, roughness: 0.7 })], [merge(trim), std({ color: 0xa9a48f, roughness: 0.8 })]]) g.add(new THREE.Mesh(geo, m));
    return g;
  }

  get broken() { return this.n >= 3; }
  get shake() { const s = this.t - (this.n - 1) * STEP; return this.n ? [0, 0.8, 1.1, 1.5][this.n] * exp(-s * 5) : 0; }
  reset() {
    this.t = -1; this.n = 0; for (const m of this.falling.children) m.castShadow = false;       // 맞붙은 벽돌끼리 줄눈에 그림자를 만들지 않게, 멀쩡할 때는 끈다
    for (const p of this.pieces) p.done = false;
    for (const p of this.puffs) { p.t0 = p.at; p.m.visible = false; }
    this.stubs.visible = this.gym.visible = this.film.visible = false;
    this._move(true); for (const p of this.pieces) p.done = false;
  }
  // 한 번 더 부딪혔다
  hit() {
    const to = this.n++ * STEP, skip = to - max(0, this.t);
    for (const p of this.puffs) if (p.n < this.n) p.t0 += skip;
    for (const m of this.falling.children) m.castShadow = true;
    this.t = to; this.gym.visible = this.n > 1; this.stubs.visible = this.n > 2; this._move(true);
  }
  update(dt, eye) {
    if (!this.n) return;
    const s0 = this.t - (this.n - 1) * STEP; if (s0 > STEP - 1) return;
    this.t += dt;
    if (s0 < 3.4) this._move();
    this._puff(eye);
    const s = s0 + dt, was = [0, 0.16, 0.34][this.n - 1]; this.film.visible = true; this.film.material.opacity = mix(was, [0.16, 0.34, 0.6][this.n - 1], ease(s, 0.05, 1.4));
  }
}
