import * as THREE from 'three';
import { merge, part } from './classroom.js';
import { wallUV } from './corridor.js';
import { rng } from './textures.js';
import { project, lump, plate } from './debris.js';
import { Fall, V, quat, clamp, mix, ease } from './fall.js';

// 홈베이스 서쪽 통로에서 키 큰 사물함이 뒤의 벽과 같이 넘어진다. 기둥을 피해 돌아온 플레이어가 통로를 달려 올라올 때 벽에 금이 가고, 벽이 사물함을 밀며 통로로 쓰러진다
//   사물함은 맞은편 낮은 사물함에 머리가 걸려 비스듬히 끼고, 벽은 그 위에서 조각난다. 통로는 막히지만 벽이 있던 자리(세면실과 골목 사이)에 구멍이 생겨서, 세면실로 들어가 구멍을 넘고 골목으로 빠져나온다
//   0초 금이 간다 → push 벽이 사물함을 밀기 시작한다 → hit 사물함이 맞은편을 치고 벽이 부서진다
//   조각이 떨어지고 쌓이는 장치는 fall.js. 좌표: 가로·세로는 월드, y는 바닥에서 높이. 넘어지는 쪽은 동쪽(+x)이다
export const TIP = { push: 0.3, hit: 1.12, end: 5.6 };
const { min, max, sin, cos, PI, abs, hypot, atan2, ceil } = Math, _q = new THREE.Quaternion(), Z = V(0, 0, 1);
const TH = 0.2, FOOT = 0.24;                                  // 벽 두께, 남는 밑동의 높이
// 끊어지는 선: 아래에서 위로 [자리, 높이]. 이 선의 안쪽(왼쪽·아래)은 남고 나머지가 넘어진다
const CUT = {
  main: [[52.72, FOOT], [52.35, 0.19], [52.05, 0.29], [51.8, FOOT], [51.55, 0.3], [51.36, 0.48], [51.3, 0.8], [51.17, 1.1], [51.24, 1.45], [51.09, 1.8], [51.12, 2.1], [50.98, 2.4], [50.95, 2.7]],      // 사물함 뒤 벽 (z)
  fin: [[43.678, FOOT], [43.4, 0.19], [43.12, 0.26], [42.9, 0.42], [42.78, 0.72], [42.61, 0.98], [42.67, 1.3], [42.53, 1.65], [42.56, 1.95], [42.51, 2.3], [42.52, 2.7]],                                  // 골목과 세면실 사이 벽 (x)
};
const TILES = [[43.678, FOOT - 0.03], [43.4, 0.16], [43.12, 0.22], [42.86, 0.38], [42.73, 0.7], [42.55, 0.96], [42.6, 1.3], [42.44, 1.6], [42.4, 1.86], [42.2, 2.0], [42.12, 2.26], [41.98, 2.36], [41.92, 2.7]];      // 세면실 쪽 타일은 위에서 더 넓게 떨어져 나갔다
// 조각의 자리 (이 점에 가까운 데끼리 한 조각이 된다)
const SEEDS = {
  main: [[52.38, 0.62], [51.72, 0.72], [52.3, 1.32], [51.58, 1.42], [52.42, 2.12], [51.8, 2.02], [51.3, 2.42]],
  fin: [[43.36, 0.66], [43.32, 1.38], [42.9, 1.2], [43.34, 2.2], [42.8, 1.86], [42.72, 2.45]],
};

export class WallFall extends Fall {
  // plan: homebase.js가 모아 둔 것 { wx, wi: 벽의 통로 쪽·안쪽 면, z0, z1, x0, za, zb: 떼어 둔 벽의 자리, wall: 멀쩡한 벽, locker, leaf, gone: 없어질 충돌 상자, M: 재질 }, shelf: 맞은편 낮은 사물함의 { x, h }
  constructor(scene, { plan, shelf = { x: 46.35, h: 0.96 }, Y, H, ceiling, colliders }, { onCrack, onHit } = {}) {
    const r = rng(3307), { wx, wi, z1 } = plan;
    super({ area: { x0: wx, x1: shelf.x, z0: 51.0, z1 }, Y, H, ceiling, colliders }, { r, landAt: TIP.hit, end: TIP.end, reach: [[44.6, 1.2, 51.9], 3.6] });
    Object.assign(this, { plan, shelf, onCrack, onHit, cx: (wx + wi) / 2, cz: (plan.za + plan.zb) / 2, hinge: V(wx, FOOT, 0) });
    const P = plan.M; this.M = { ...this.M, paint: P.paint, plaster: P.wall, glaze: P.tile, jamb: P.steel, sheet: P.sheet };
    this._motion();
    this.lid = this._group(plan.wall, P);
    this.cab = this._cabinet(P);
    this.hollow = this._stay();
    this.mound = this._mound();
    this._break(); this._rubble();
    this.falling = new THREE.Group(); this._bake();
    this._dust(13, (i) => {
      if (i < 3) return { t0: 0.02 + i * 0.12, x: wx + 0.05, y: 1.2 + i * 0.55, z: 51.0 + i * 0.75, vx: 0.45, vz: (r() - 0.5) * 0.3 };                     // 벽의 금에서
      if (i < 6) return { t0: TIP.hit - 0.1 + (i - 3) * 0.06, x: 43.4, y: 0.6 + (i - 3) * 0.6, z: 51.8, vx: -0.35, vz: i % 2 ? 0.9 : -0.9 };                // 구멍의 양쪽으로
      const s = i % 3 ? 1 : -1;
      return { t0: TIP.hit + (i - 6) * 0.03, x: mix(44.3, 46.1, r()), y: 0.3 + r() * 1.1, z: s > 0 ? z1 + 0.25 : 51.0, vx: (r() - 0.5) * 0.7, vz: s * (1.1 + r() * 1.5) };
    }, [44.7, 52.0, 4.6, 5.2]);
    this._place(scene, this.lid, this.cab, this.hollow, this.mound, this.falling);
    this.block((wx + 0.07 + shelf.x) / 2, 51.97, (shelf.x - wx - 0.07) / 2, 1.0); this.block(44.95, 50.88, 0.55, 0.22);
    this.block(42.5, 53.0, 0.2, 0.2, 0, { low: true });
    for (const b of plan.gone) b.on = b.hx;
  }
  _group(list, mats) {
    const by = {}, g = new THREE.Group(); for (const [k, geo] of list) (by[k] ||= []).push(geo);
    for (const [k, geos] of Object.entries(by)) { const m = new THREE.Mesh(merge(geos), mats[k]); if (k.startsWith('split')) { m.renderOrder = 1; m.userData.soft = true; } g.add(m); }
    return g;
  }

  // ── 움직임 ── 사물함은 앞쪽 아랫모서리를 축으로 넘어가며 밀려나, 머리가 맞은편 사물함의 모서리에 걸린다. 벽은 사물함의 뒤쪽 윗모서리에 기댄 채 따라 넘어진다
  _motion() {
    const { plan: { locker: l }, shelf, hinge } = this, d = l.x1 - l.x0, a = Math.asin(shelf.h / l.h), reach = shelf.x - l.h * cos(a) - l.x1;
    this.TILT = PI / 2 - a; this.SLIDE = reach; this.slope = a;
    this.tip = (t) => {                                      // [기운 각도, 밀려난 거리]
      const k = clamp((t - TIP.push) / (TIP.hit - TIP.push), 0, 1), u = t - TIP.hit, jolt = 0.012 * ease(t, 0, 0.07) + 0.008 * sin(t * 46) * Math.exp(-t * 7) * (t > 0 ? 1 : 0);
      return [min(this.TILT, jolt * (1 - k) + this.TILT * k ** 2.3) - (u > 0 ? 0.075 * abs(sin(u * 11)) * Math.exp(-u * 6) : 0), reach * k ** 1.8];
    };
    this.lean = (t) => { const [f, s] = this.tip(t), x = l.x1 + s - d * cos(f) + l.h * sin(f), y = d * sin(f) + l.h * cos(f); return max(0, atan2(x - hinge.x, y - hinge.y) - 0.008); };      // 벽이 기운 각도
    // 부서진 벽이 놓이는 면: 밑동 → 사물함 뒷면의 아랫모서리 → 윗모서리
    const px = l.x1 + reach, foot = V(px - d * cos(this.TILT), d * sin(this.TILT)), top = V(foot.x + l.h * sin(this.TILT), foot.y + l.h * cos(this.TILT)), start = V(hinge.x + 0.03, FOOT + 0.02), n0 = hypot(foot.x - start.x, foot.y - start.y);
    this.bed = (s) => { const [a0, b0, k] = s < n0 ? [start, foot, s / n0] : [foot, top, (s - n0) / hypot(top.x - foot.x, top.y - foot.y)]; return { x: a0.x + (b0.x - a0.x) * k, y: a0.y + (b0.y - a0.y) * k, a: atan2(b0.y - a0.y, b0.x - a0.x) }; };
    this.bedY = (x) => { const [a0, b0] = x < foot.x ? [start, foot] : [foot, top]; return a0.y + (b0.y - a0.y) * (x - a0.x) / (b0.x - a0.x); };
  }

  // ── 사물함 ── 문짝 둘은 넘어지면서 열려 늘어진다
  _cabinet(P) {
    const { plan } = this, l = plan.locker, o = [l.x1, 0, (l.z0 + l.z1) / 2], g = new THREE.Group();
    for (const [, geo] of l.geos) geo.translate(-o[0], 0, -o[2]);
    g.add(...this._group(l.geos, P).children);
    const u = (l.z1 - l.z0) / 4, foot = 0.06, h = (l.h - foot - 0.025) / 2, y = foot + h * 1.5;
    this.leaves = [[0, 'b1', 1], [2, 'b0', 1.35]].map(([i, name, k]) => {
      const z = l.z1 - o[2] - i * u, [[mat, geo]] = plan.leaf(name, u - 0.008, h - 0.008), leaf = new THREE.Mesh(geo.translate(0.009, 0, -u / 2), P[mat]), hole = plan.leaf('black', u - 0.014, h - 0.014)[0];
      leaf.position.set(0.001, y, z); leaf.userData.k = k; g.add(leaf, new THREE.Mesh(hole[1].translate(-0.0072, y, z - u / 2), P[hole[0]]));
      return leaf;
    });
    this.home = o; g.position.set(...o); return g;
  }
  _tip() {
    const { t, cab, home } = this, [f, s] = this.tip(max(0, t));
    cab.position.x = home[0] + (t < 0 ? 0 : s); cab.rotation.z = t < 0 ? 0 : -f; cab.position.z = home[2] + (t > 0 && t < 0.5 ? 0.004 * sin(t * 58) * (1 - t * 2) : 0);
    for (const m of this.leaves) { const u = max(0, t - TIP.push - 0.34 * m.userData.k); m.rotation.y = -(PI / 2) * (1 - Math.exp(-u * 2.4) * cos(u * 8 / m.userData.k)) * (u > 0 ? 1 : 0); }
  }

  // ── 깨진 벽 ── 벽을 평면(가로 u, 높이 v)의 다각형으로 다룬다. main: u = z, fin: u = x. w: 두께 쪽
  _at(side, u, v, w) { return side === 'main' ? [this.cx + w, v, u] : [u, v, this.cz + w]; }
  _edge(side, u, v) { const { plan: p, H } = this, [a, b] = side === 'main' ? [p.z0, p.z1] : [p.x0, p.wi]; return clamp(min(u - a, b - u, v, H - v) / 0.05, 0, 1); }      // 벽의 가장자리에서는 0
  // 금을 들쭉날쭉하게: 어느 조각에서 재도 같은 자리는 같이 밀려서 서로 들어맞는다
  _warp(side, poly) {
    const out = [], n = poly.length;
    for (let i = 0; i < n; i++) { const [a, b] = poly[i], [c, d] = poly[(i + 1) % n], m = max(1, ceil(hypot(c - a, d - b) / 0.065)); for (let k = 0; k < m; k++) out.push([mix(a, c, k / m), mix(b, d, k / m)]); }
    return out.map(([u, v]) => { const e = this._edge(side, u, v); return [u + e * (0.017 * sin(u * 31 + v * 17) + 0.012 * sin(u * 71 - v * 53 + 1)), v + e * (0.017 * sin(v * 37 - u * 13 + 2) + 0.012 * sin(v * 67 + u * 59))]; });
  }
  _geo(tris) {                                               // tris: [점 셋, 바깥쪽]
    const pos = []; for (const [a, b, c, o] of tris) { const x = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], y = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], k = (x[1] * y[2] - x[2] * y[1]) * o[0] + (x[2] * y[0] - x[0] * y[2]) * o[1] + (x[0] * y[1] - x[1] * y[0]) * o[2]; pos.push(...a, ...(k < 0 ? [...c, ...b] : [...b, ...c])); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.computeVertexNormals(); return g;
  }
  _flat(side, poly, w, dir) {
    const out = side === 'main' ? [dir, 0, 0] : [0, 0, dir];
    return THREE.ShapeUtils.triangulateShape(poly.map(([u, v]) => new THREE.Vector2(u, v)), []).map((t) => [...t.map((i) => this._at(side, ...poly[i], w)), out]);
  }
  // 콘크리트 속: 앞뒤 면과, 가운데가 울퉁불퉁한 옆면
  _core(side, poly) {
    const n = poly.length, area = poly.reduce((s, [u, v], i) => { const [p, q] = poly[(i + 1) % n]; return s + u * q - p * v; }, 0), sg = area > 0 ? 1 : -1, T = TH / 2 - 0.004, tris = [...this._flat(side, poly, T, 1), ...this._flat(side, poly, -T, -1)];
    const rough = ([u, v], w) => { const e = this._edge(side, u, v) * 0.03; return this._at(side, u + e * sin(u * 43 + v * 61 + w * 50), v + e * sin(v * 47 - u * 57 + w * 70), w); }, W = [-T, -0.035, 0.04, T];
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % n], du = (q[1] - p[1]) * sg, dv = -(q[0] - p[0]) * sg, o = this._at(side, du, dv, 0).map((x, k) => x - this._at(side, 0, 0, 0)[k]);
      for (let k = 0; k < 3; k++) { const f = (c, j) => (j % 3 ? rough(c, W[j]) : this._at(side, ...c, W[j])), [a, b, c, d] = [f(p, k), f(q, k), f(q, k + 1), f(p, k + 1)]; tris.push([a, b, c, o], [a, c, d, o]); }
    });
    return project(this._geo(tris), this.r);
  }
  // 겉(칠, 타일)은 금에서 조금씩 더 떨어져 나갔다. k: 얼마나
  _inset(side, poly, k = 1) {
    const n = poly.length, sg = poly.reduce((s, [u, v], i) => { const [p, q] = poly[(i + 1) % n]; return s + u * q - p * v; }, 0) > 0 ? 1 : -1;
    return poly.map(([u, v], i) => { const a = poly[(i + n - 1) % n], b = poly[(i + 1) % n], du = -(b[1] - a[1]) * sg, dv = (b[0] - a[0]) * sg, l = hypot(du, dv) || 1, m = this._edge(side, u, v) * k * (0.004 + 0.032 * abs(sin(u * 23.7 + v * 31.3) * sin(u * 57 - v * 19)) ); return [u + du / l * m, v + dv / l * m]; });
  }
  _clip(poly, a, b, c) {                                     // a·u + b·v ≤ c 인 쪽만
    const out = [], n = poly.length, f = ([u, v]) => a * u + b * v - c;
    for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n], x = f(p), y = f(q); if (x <= 0) out.push(p); if ((x < 0 && y > 0) || (x > 0 && y < 0)) { const k = x / (x - y); out.push([mix(p[0], q[0], k), mix(p[1], q[1], k)]); } }
    return out;
  }
  // 겉면: [재질, 지오메트리]. 통로 쪽은 칠, 안쪽은 골목의 벽과 세면실의 타일. 떠 있는 거리는 원래 벽(hallwork.js)과 같다
  _skin(side, poly) {
    const { za, zb } = this.plan, E = TH / 2, D = E + 0.006, out = [], add = (mat, p, w, dir) => {
      if (p.length < 3) return; const g = this._geo(this._flat(side, p, w, dir)), at = g.attributes.position, uv = g.attributes.uv; if (!at.count) return;
      if (mat === 'glaze') for (let i = 0; i < at.count; i++) uv.setXY(i, (side === 'main' ? at.getZ(i) : at.getX(i)) / 2.4, at.getY(i) / 2.4); else wallUV(g);
      out.push([mat, g]);
    };
    if (side === 'main') { add('paint', this._clip(poly, 1, 0, 52.68), D, 1); add('plaster', this._clip(poly, 1, 0, za), -E, -1); add('glaze', this._clip(this._clip(poly, -1, 0, -zb), 1, 0, 52.68), -D, -1); }
    else { add('glaze', poly, D, 1); add('plaster', poly, -E, -1); }
    return out;
  }
  _rest(side, cut = CUT[side]) { const { plan: p, H } = this, [a, b] = side === 'main' ? [p.z0, p.z1] : [p.x0, p.wi]; return [[a, 0], [b, 0], ...cut, [a, H]]; }      // 남는 쪽

  // ── 남은 벽 ── 밑동과 옆이 들쭉날쭉하게 남고, 철근이 휘어 나왔다
  _stay() {
    const { r, H, plan: p, cx, cz } = this, bins = {}, add = (k, g) => (bins[k] ||= []).push(g.index ? g.toNonIndexed() : g), g = new THREE.Group();
    for (const side of ['main', 'fin']) {
      const poly = this._warp(side, this._rest(side)), skin = this._skin(side, this._inset(side, poly, 1.1)); add('concrete', this._core(side, poly));
      for (const [k, geo] of skin) if (side === 'main' || k !== 'glaze') add(k, geo);
    }
    for (const [k, geo] of this._skin('fin', this._inset('fin', this._warp('fin', this._rest('fin', TILES)), 0.9))) if (k === 'glaze') add(k, geo);
    add('jamb', part(TH + 0.03, FOOT + 0.03, 0.08, cx, (FOOT + 0.03) / 2, 52.72));
    const bar = (at, dir, l, bend) => { const q = (k) => V(...at.map((x, i) => x + dir[i] * l * k + bend[i] * l * k * k)); add('metal', new THREE.TubeGeometry(new THREE.CatmullRomCurve3([q(-0.4), q(0), q(0.5), q(1)]), 6, 0.006, 5)); };
    for (let i = 0; i < 9; i++) bar([cx + (r() - 0.5) * 0.08, 0.24, 51.4 + i * 0.15 + r() * 0.06], [0, 1, 0], 0.08 + r() * 0.26, [0.6 + r() * 0.6, -0.3, (r() - 0.5) * 0.6]);
    for (let i = 0; i < 5; i++) bar([42.95 + i * 0.15, 0.24, cz + (r() - 0.5) * 0.08], [0, 1, 0], 0.05 + r() * 0.13, [0.5 + r() * 0.7, -0.2, (r() - 0.5) * 0.5]);
    for (const y of [0.95, 1.4, 1.82, 2.25]) { bar([42.62, y, cz + (r() - 0.5) * 0.08], [1, 0, 0], 0.1 + r() * 0.2, [-0.2, -r() * 0.9, (r() - 0.5) * 0.5]); bar([cx + (r() - 0.5) * 0.08, y + 0.1, 51.14], [0, 0, 1], 0.08 + r() * 0.2, [0.3 + r() * 0.5, -r() * 0.8, -0.1]); }
    // 천장에 남은 벽의 윗머리
    add('concrete', lump(r, TH, 0.1, p.z1 - 50.95, [2, 1, 12], 0.018).translate(cx, H - 0.012, (p.z1 + 50.95) / 2)); add('concrete', lump(r, TH, 0.1, p.wi - 42.4, [2, 1, 9], 0.018).rotateY(PI / 2).translate((p.wi + 42.4) / 2, H - 0.012, cz));
    for (const [k, geos] of Object.entries(bins)) g.add(new THREE.Mesh(merge(geos), this.M[k]));
    return g;
  }

  // ── 넘어지는 벽 ── 통째로 기울다가 사물함에 부딪히며 조각난다
  _break() {
    const { r, H, hinge, plan: p } = this, off = V();
    const rigid = (c, t, o, q) => { const a = this.lean(t); q.setFromAxisAngle(Z, -a); o.set(c.x - hinge.x, c.y - hinge.y, 0).applyQuaternion(q); o.x += hinge.x; o.y += hinge.y; o.z = c.z; };
    const add = (geos, c, to, { brk = TIP.hit, dur = 0.3, hop = 0.02, loose = null } = {}) => {
      const a = V(), qa = new THREE.Quaternion(), spread = V((r() - 0.5) * 0.01, 0, (r() - 0.5) * 0.012), start = loose ?? 0; rigid(c, brk, a, qa);
      const path = { end: brk + dur + 0.4, at: (t, o, q) => {
        if (t <= brk) { rigid(c, t, o, q); o.addScaledVector(spread, ease(t, 0, 0.1) + 1.5 * ease(t, TIP.push, brk)); return; }
        const u = min(1, (t - brk) / dur), e = 1 - (1 - u) ** 1.7, w = max(0, t - brk - dur);
        o.lerpVectors(off.copy(a).addScaledVector(spread, 2.5), to.pos, e); o.y = mix(a.y, to.pos.y, u * u) + (w > 0 && w < 0.3 ? hop * sin(PI * w / 0.3) : 0); q.slerpQuaternions(qa, to.rot, e);
      } };
      const pose = { pos: c, rot: quat(0, 0, 0) };
      for (const [k, geo] of geos) { geo.translate(-c.x, -c.y, -c.z); if (loose !== null) this.put(k, geo, pose, to, { delay: loose, hop: 0.04 }); else this.put(k, geo, pose, to, { path, delay: start }); }
    };
    const pieces = (side) => {
      const whole = [...CUT[side], [side === 'main' ? p.z1 : p.wi, H]], seeds = SEEDS[side];
      return seeds.map(([a, b], i) => {
        let poly = whole; seeds.forEach(([c, d], j) => { if (j !== i) poly = this._clip(poly, 2 * (c - a), 2 * (d - b), c * c + d * d - a * a - b * b); });
        poly = this._warp(side, poly.filter(([u, v], k) => { const [x, y] = poly[(k + 1) % poly.length]; return hypot(u - x, v - y) > 1e-4; }));
        const us = poly.map((q) => q[0]), vs = poly.map((q) => q[1]), c = V(...this._at(side, (min(...us) + max(...us)) / 2, (min(...vs) + max(...vs)) / 2, 0));
        return { c, geos: [['concrete', this._core(side, poly)], ...this._skin(side, this._inset(side, poly, 0.8))] };
      });
    };
    // 사물함 뒤 벽: 사물함 위에 포개져 눕는다. [옆으로, 비틀림, 갸웃, 뜬 높이, 미끄러진 거리]
    const lie = [[0.06, 0.05, 0.05, 0.0, 0.02], [-0.03, -0.09, -0.07, 0.02, 0.04], [0.09, -0.07, 0.06, 0.02, -0.02], [-0.05, 0.1, -0.05, 0.03, 0.05], [0.1, 0.13, 0.1, 0.04, -0.03], [0.0, -0.05, -0.06, 0.05, 0.03], [-0.2, 0.42, -0.28, 0.0, 0.3]];
    pieces('main').forEach(({ c, geos }, i) => {
      const [dz, yaw, roll, up, slip] = lie[i], b = this.bed(max(0.05, c.y - FOOT - slip)), n = TH / 2 + 0.012 + up;
      const rot = quat(0, 0, 0).setFromAxisAngle(Z, b.a - PI / 2).multiply(_q.setFromAxisAngle(V(1, 0, 0), yaw)).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), roll));
      add(geos, c, { pos: V(b.x - sin(b.a) * n, b.y + cos(b.a) * n, c.z + dz), rot }, { brk: TIP.hit + i * 0.012, dur: 0.16 + r() * 0.08, hop: 0.03 });
    });
    // 이어진 벽의 끝: 같이 끌려가다 흩어진다. 큰 것 둘은 타일을 위로 하고 더미에 기대고, 맨 위의 것은 따라가지 못하고 세면실 바닥으로 떨어진다
    const R = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'ZXY'));
    const lay = [
      { pos: V(44.12, 0.72, 52.28), rot: R(-1.25, 0, 0.3) }, { pos: V(44.66, 0.42, 53.0), rot: R(-0.62, 0.12, -0.9) }, { pos: V(43.99, 0.5, 51.5), rot: R(-0.35, 0.8, -0.75) },
      { pos: V(45.35, 1.3, 51.62), rot: R(-1.36, 0, 0.62) }, { pos: V(44.78, 0.2, 50.86), rot: R(-1.42, 0, 0.12) }, { pos: V(42.5, 0.125, 53.0), rot: R(-1.52, 0, 0.5) },
    ];
    pieces('fin').forEach(({ c, geos }, i) => add(geos, c, lay[i], i === 5 ? { loose: TIP.push + 0.12 } : { brk: TIP.hit - 0.05 + i * 0.02, dur: 0.3 + (i % 3) * 0.08, hop: 0.05 }));
    // 세면실 입구의 스테인리스 기둥도 휘어 넘어간다
    const c = V(this.cx, (FOOT + H) / 2 + 0.015, 52.72), b = this.bed(1.24); add([['jamb', part(TH + 0.03, H - FOOT - 0.03, 0.08, c.x, c.y, c.z)]], c, { pos: V(b.x - sin(b.a) * 0.13 - 0.03, b.y + cos(b.a) * 0.13 + 0.13, 52.86), rot: R(0.05, 0, 0.44 - PI / 2) }, { dur: 0.14, hop: 0.04 });
  }

  // ── 잔해 더미의 속 ── 밑동과 사물함 사이, 사물함 밑의 빈 곳을 메우고 양옆(남북)으로 흘러내린다
  _mound() {
    const { wx } = this.plan, x0 = wx - 0.5, x1 = this.shelf.x, z0 = 50.45, z1 = 53.5;
    const form = (x, z) => {
      const wob = 0.12 * sin(x * 5.1 + 1) + 0.07 * sin(x * 11.7), n = clamp((z - 50.72 - wob) / 0.75, 0, 1), s = clamp((53.24 + wob - z) / 0.8, 0, 1), w = clamp((x - x0 - 0.1 - 0.08 * sin(z * 7)) / 0.65, 0, 1);
      const k = (1 - (1 - n) ** 2) * (1 - (1 - s) ** 2) * w * w * (3 - 2 * w), y = mix(0.44, 0.3, ease(x, 44.0, 44.9)) + 0.42 * ease(x, 45.1, 46.3);
      return max(0, k * (y + 0.05 * sin(x * 9 + z * 5) + 0.04 * sin(z * 13 - x * 6)));
    };
    return this._heap({ x0, x1, z0, z1 }, 34, 34, form);
  }

  // ── 잔해 ── 벽에서 부서져 나온 덩어리와 부스러기, 떨어진 타일, 사물함에서 쏟아진 책
  _rubble() {
    const { r, H, plan: p } = this, clear = (x, z) => x > 42.75 && x < 43.72 && z > 50 && z < 53.6;      // 지나갈 길에는 큰 것을 두지 않는다
    const from = (x, z) => { const fin = r() < 0.3, y = 0.4 + r() * 2.0; return fin ? { pos: V(42.8 + r() * 0.8, y, this.cz), rot: quat(0, 0, 0) } : { pos: V(this.cx, y, clamp(z + (r() - 0.5) * 0.6, 51.3, 52.6)), rot: quat(0, 0, 0) }; };
    const drop = (bin, geo, x, z, rad, th, o = {}) => this.put(bin, geo, from(x, z), this.lay(x, z, rad, th, { tilt: 0.45, ...o }), { delay: TIP.hit - 0.32 + r() * 0.3, hop: 0.02 + r() * 0.06, hidden: true, ...o });
    for (let i = 0; i < 62; i++) {                           // 남쪽(플레이어가 오는 쪽) 비탈, 북쪽 비탈, 밑동 앞
      const q = 0.08 + r() * r() * 0.24, k = i % 5, x = k === 4 ? mix(43.95, 44.5, r()) : mix(43.98, 46.2, r()), z = k < 2 ? 52.72 + r() * 0.72 : k < 4 ? 50.62 + r() * 0.6 : 51.3 + r() * 1.3;
      drop('concrete', r() < 0.3 ? plate(r, q * 2, q * 1.5, 0.06 + r() * 0.05) : lump(r, q * (1 + r() * 0.6), q * (0.6 + r() * 0.4), q), x, z, q * 0.5, q * 0.6);
    }
    for (let i = 0; i < 26; i++) { const q = 0.04 + r() * r() * 0.08, x = mix(42.7, 43.95, r()), z = 51.8 + (r() - 0.5) * (r() < 0.5 ? 0.9 : 2.6); if (!clear(x, z) || q < 0.075) drop('concrete', lump(r, q * 1.4, q * 0.8, q), x, z, q * 0.5, q * 0.6); }      // 구멍 둘레
    // 넘어진 벽 위로도 얹힌다
    for (let x = 43.95; x < 46.05; x += this.C / 2) for (let z = 51.1; z < 52.7; z += this.C / 2) this.raise(x, z, this.bedY(x) + TH + 0.05);
    for (let i = 0; i < 12; i++) { const q = 0.06 + r() * 0.12; drop('concrete', lump(r, q * 1.4, q * 0.8, q), mix(44.1, 45.9, r()), mix(51.2, 52.6, r()), q * 0.5, q * 0.6, { delay: TIP.hit + 0.02 + r() * 0.2 }); }
    // 타일: 세면실 벽에서 떨어진 것
    for (let i = 0; i < 46; i++) {
      const w = 0.03 + r() * 0.1, h = 0.03 + r() * 0.05, g = part(w, 0.008, h, 0, 0, 0), uv = g.attributes.uv, a = r(), b = r(); for (let k = 0; k < uv.count; k++) uv.setXY(k, a + uv.getX(k) * w / 2.4, b + uv.getY(k) * h / 2.4);
      const near = i < 30, x = near ? mix(41.95, 43.6, r()) : mix(43.95, 45.6, r()), z = near ? 52.5 + r() ** 2 * 1.1 : 52.8 + r() ** 1.5 * 1.1, to = this.lay(x, z, 0.05, 0.01, { tilt: 0.12 });
      this.put('glaze', g, { pos: V(near ? mix(42.0, 43.6, r()) : 43.8, 0.6 + r() * 2.0, p.zb + 0.02), rot: quat(PI / 2, 0, r() * 3) }, to, { delay: (near ? 0.12 : TIP.hit - 0.2) + r() * 0.7, hop: 0.03 + r() * 0.06, hidden: true });
    }
    // 부스러기
    for (let i = 0; i < 120; i++) {
      const q = 0.012 + r() * r() * 0.05, hole = i % 4 === 0, far = r() ** 2, x = hole ? mix(42.6, 43.95, r()) : mix(43.95, 46.25, r()), z = hole ? 51.8 + (r() - 0.5) * 2.2 : r() < 0.62 ? 52.9 + far * 1.5 : 50.9 - far * 1.1, late = i > 104;
      this.put('crumb', new THREE.BoxGeometry(q * 1.3, q * 0.7, q), late ? { pos: V(hole ? x : this.cx, H - 0.05, hole ? this.cz : mix(51, 52.6, r())), rot: quat(r() * 3, r() * 3, 0) } : from(x, z), { pos: V(x, this.height(x, z) + q * 0.35, z), rot: quat(0, r() * 6.3, 0) }, { delay: late ? 1.6 + r() * 2.4 : i < 26 ? 0.03 + r() * 0.3 : TIP.hit - 0.4 + r() * 0.5, up: r() * 0.8, hop: 0.02 + r() * 0.1, hidden: true });
    }
    // 책과 공책: 열린 칸에서 쏟아진다
    ['cobalt', 'white', 'red', 'beige', 'white', 'cobalt', 'white'].forEach((name, i) => {
      const w = 0.17 + r() * 0.05, x = mix(44.75, 45.9, r()), z = 52.95 + r() * 0.75;
      this.put('sheet', p.book(name, w, 0.012 + r() * 0.02, w * 1.36), { pos: V(44.62, 1.15 + (i % 3) * 0.2, 52.3 - (i % 2) * 0.6), rot: quat(0, 0, PI / 2) }, this.lay(x, z, 0.1, 0.025, { tilt: 0.12 }), { delay: TIP.push + 0.42 + i * 0.05, hop: 0.03, hidden: true });
    });
  }

  // 플레이어가 밑동을 넘을 때 딛는 높이
  rise(x, z) { return this.t < TIP.hit || x < 42.6 || x > 44.0 ? 0 : 0.2 * ease(z, 51.3, 51.72) * (1 - ease(z, 51.88, 52.3)); }

  reset() { super.reset(); this.hitDone = this.opened = false; for (const b of this.plan.gone) b.hx = b.on ?? b.hx; this._tip(); }
  // from: 플레이어 자리, speed: 달리는 빠르기 (m/s). 통로를 올라오는 플레이어의 코앞에서 넘어지도록 빠르기에 맞춰 시작한다
  approach(from, speed) { if (this.t < 0 && from.x > this.plan.wi && from.x < this.shelf.x + 0.2 && from.z > 53.4 && from.z < 53.75 + (TIP.hit + 0.06) * speed) this.start(); }
  start() {
    if (this.t >= 0) return;
    for (const b of this.blocks) b.hx = b.on;
    this.begin(); this.tell('onCrack', this.cx, 1.4, 52);
  }
  get shake() {
    const { t } = this; if (t < 0 || t > 2.6) return 0;
    const hit = (at, k, d) => (t > at ? k * Math.exp(-(t - at) * d) : 0);
    return hit(0, 0.26, 8) + 0.1 * ease(t, 0.2, 0.7) * (1 - ease(t, 1.2, 2.2)) + hit(TIP.hit, 0.8, 4.6);
  }
  update(dt, eye) {
    if (this.t < 0 || this.t > TIP.end) return;
    const t = this.t += dt;
    if (!this.hitDone && t >= TIP.hit - 0.02) { this.hitDone = true; this.tell('onHit', 44.9, 0.7, 52); }
    if (!this.opened && t >= TIP.hit + 0.35) { this.opened = true; for (const b of this.plan.gone) b.hx = -1; }      // 다 넘어간 뒤에 구멍으로 지나갈 수 있다
    this._tip(); this.flow(eye);
  }
}
