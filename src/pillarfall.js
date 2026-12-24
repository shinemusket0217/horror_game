import * as THREE from 'three';
import { merge, tube, part } from './classroom.js';
import { wallUV } from './corridor.js';
import { rng } from './textures.js';
import { project, lump, plate, rods } from './debris.js';
import { Fall, V, quat, clamp, mix, ease, THICK } from './fall.js';

// 홈베이스 앞 기둥이 부러진다. 1-6에서 달려 나오는 플레이어의 눈앞에서 기둥에 비스듬한 금이 쫙 가고, 윗동이 그 금을 따라 서쪽으로 미끄러져 내려와 넘어지며 세 동강 난다
//   받치던 천장도 기둥 쪽부터 뜯겨, 양옆(홈베이스 쪽과 엘리베이터 쪽)이 차례로 내려앉는다. 북쪽으로 곧장 가는 길이 막혀서 서쪽으로 돌아가야 한다
//   0초 금이 간다 → slide 미끄러진다 → 아랫모서리가 바닥에 닿고 넘어간다 → hitAt 바닥을 친다. 천장은 0.2초부터 타일이, 왼쪽·오른쪽 순서로 위층 바닥이 떨어진다(land)
//   조각이 떨어지고 쌓이는 장치는 fall.js. 좌표: 가로·세로는 월드, y는 바닥에서 높이. 복도는 기둥의 남쪽(+z)이다
export const TOPPLE = { crack: 0.28, slide: 0.32, land: 1.2, end: 7 };
const { min, max, sin, cos, PI, abs, sqrt, hypot } = Math, _v = V(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), UP = V(0, 1, 0);
// 금이 지나가는 높이: 면마다 [왼쪽 끝에서 0~1, 높이]. 남(복도 쪽) → 동 → 북 → 서로 한 바퀴. 서남쪽 모서리가 가장 낮고 동북쪽이 가장 높다
const CRACK = [
  [[0, 0.88], [0.17, 1.0], [0.313, 1.12], [0.4, 1.29], [0.47, 1.4], [0.6, 1.415], [0.705, 1.4], [0.823, 1.37], [0.9, 1.6], [1, 1.77]],
  [[0, 1.77], [0.05, 1.79], [0.2, 1.87], [0.35, 1.83], [0.55, 1.97], [0.78, 2.01], [1, 2.13]],
  [[0, 2.13], [0.2, 1.99], [0.36, 1.93], [0.5, 1.68], [0.72, 1.6], [0.85, 1.4], [1, 1.24]],
  [[0, 1.24], [0.25, 1.1], [0.45, 1.15], [0.65, 0.97], [0.85, 0.95], [1, 0.88]],
];
const SLOPE = [1.16, -0.44], TAN = hypot(...SLOPE), DOWN = V(-SLOPE[0], 0, -SLOPE[1]).normalize();      // 금의 기울기와, 윗동이 미끄러지는 쪽

export class PillarFall extends Fall {
  // area: 무너질 천장 { x0, x1, z0, z1 }, pillar: { mesh, x0, x1, z0, z1 } 멀쩡한 기둥, wide: 잔해가 메우는 [서쪽 끝, 동쪽 끝], gate: 달려 나오는 문 { x, z }
  constructor(scene, { area, pillar, wide, gate, Y, H, ceiling, colliders }, { onCrack, onFall, onCrash } = {}) {
    const r = rng(9091);
    super({ area, Y, H, ceiling, colliders }, { r, landAt: TOPPLE.land, end: TOPPLE.end, reach: [[(area.x0 + area.x1) / 2 - 0.4, H / 2, area.z1 - 0.7], 6.2] });
    Object.assign(this, { pillar, wide, gate, onCrack, onFall, onCrash, cx: (pillar.x0 + pillar.x1) / 2, cz: (pillar.z0 + pillar.z1) / 2 });
    this.M = { ...this.M, paint: pillar.mesh.material };
    this.lid = this._lid(ceiling);
    this.hollow = this._hollow([[-0.75, 0.9, 1.6], [0.5, 0.4, 2.3]]);
    this.hollow.add(new THREE.Mesh(lump(r, 0.84, 1.3, 0.84, [3, 3, 3], 0.09).translate(this.cx, H + 0.84, this.cz), this.M.concrete));      // 위층에 남은 기둥의 윗머리
    this.mound = this._mound();
    this._crackLine();
    this._shaft();
    this._tiles({
      when: (i, n, x) => 0.2 + r() * 0.3 + 0.07 * abs(x - this.cx), hang: (i, j, n, m) => (j === m - 1 && (i === 2 || i === 9) ? 'z' : i === n - 1 && j === 1 ? 'x' : null),      // 기둥 쪽부터 뜯긴다
      spot: (cx, cz) => { const out = r() < 0.36; return [cx + (r() - 0.5) * 0.9, out ? area.z1 + 0.35 + r() * r() * 1.5 : cz + (r() - 0.5) * 1.2]; },      // out: 복도 바닥으로 튀어 나가는 것
    });
    this._heavy(); this._small();
    this.falling = new THREE.Group(); this._bake();
    this._dust(13, (i) => {
      if (i < 2) return { t0: 0.04 + i * 0.3, x: this.cx - 0.2 + i * 0.3, y: 1.2 + i * 0.5, z: pillar.z1 + 0.1, vx: 0, vz: 0.35 };                               // 금에서 뿜어져 나온다
      if (i < 5) return { t0: this.hitAt - 0.02 + (i - 2) * 0.05, x: this.cx - 1.0 - (i - 2) * 0.8, y: 0.35, z: pillar.z1 + 0.55, vx: -0.5 + (i - 3) * 0.5, vz: 1.0 };      // 기둥이 바닥을 친 자리
      const left = i % 2, x = left ? mix(wide[0] + 0.6, pillar.x0, r()) : mix(pillar.x1, wide[1] - 0.4, r());
      return { t0: TOPPLE.land + (left ? 0 : 0.2) + (i - 5) * 0.03, x, y: 0.4 + r() * 1.3, z: area.z1 - 0.3, vx: (r() - 0.5) * 0.9, vz: 1.2 + r() * 1.7 };
    }, [(wide[0] + wide[1]) / 2, area.z1 - 0.1, 10.6, 6.2]);
    this._place(scene, this.lid, this.hollow, this.mound, this.falling, this.scar, this.stump);
    const fill = (x0, x1, z0, z1) => this.block((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2), zm = area.z0 + 1.5;
    fill(...wide, area.z0 - 0.6, zm); fill(wide[0] + 0.65, wide[1] - 0.05, zm, area.z1 + 0.14);
    this.block(...this.lying, { low: true });
  }

  // ── 금 ── 기둥 둘레를 한 바퀴 도는 선. this.line: 촘촘한 점들 { x, z, y, 면의 바깥쪽 nx, nz, 떨어져 나간 칠의 너비 lo·hi, 금의 굵기 w }
  _corner(f, u) { const { x0, x1, z0, z1 } = this.pillar; return f === 0 ? [mix(x0, x1, u), z1, 0, 1] : f === 1 ? [x1, mix(z1, z0, u), 1, 0] : f === 2 ? [mix(x1, x0, u), z0, 0, -1] : [x0, mix(z0, z1, u), -1, 0]; }
  _crackLine() {
    const { r, M } = this;
    this.ring = CRACK.map((pts, f) => pts.map(([u, y]) => { const [x, z] = this._corner(f, u); return { x, z, y }; }));      // 갈라진 면의 둘레 (꺾이는 점만)
    this.line = CRACK.map((pts, f) => {
      const out = [];
      pts.slice(1).forEach(([u1, y1], i) => { const [u0, y0] = pts[i], n = max(1, Math.round((u1 - u0) / 0.055)); for (let k = i ? 1 : 0; k <= n; k++) out.push([mix(u0, u1, k / n), mix(y0, y1, k / n)]); });
      return out.map(([u, y]) => { const [x, z, nx, nz] = this._corner(f, u), big = r() < 0.2 ? 0.05 : 0; return { x, z, y, nx, nz, u, lo: 0.006 + r() * r() * 0.034 + big * r(), hi: 0.006 + r() * r() * 0.034 + big * r(), w: 0.003 + r() * 0.0045 }; });
    });
    // 점 사이를 잇는 띠: 금에서 아래로 a(p), 위로 b(p)만큼. 서남쪽 모서리에서 가까운 것부터 늘어놓아, 그리는 개수를 늘리면 금이 퍼져 나간다
    const strip = (off, a, b, more = []) => {
      const quads = [...more];
      this.line.forEach((pts, f) => pts.slice(1).forEach((q, i) => {
        const p = pts[i], ex = off * (i === 0 ? 1 : 0), ez = off * (i === pts.length - 2 ? 1 : 0), dx = -(p.nz) * -1, dz = -p.nx, P = (o, y, e) => [o.x + p.nx * off + dx * e, y, o.z + p.nz * off + dz * e];
        const at = [(p.u + q.u) / 2, 1 + (p.u + q.u) / 2, 3 - (p.u + q.u) / 2 - 0.4, 1 - (p.u + q.u) / 2][f];
        quads.push([at, [P(p, p.y - a(p), -ex), P(q, q.y - a(q), ez), P(q, q.y + b(q), ez), P(p, p.y + b(p), -ex)]]);
      }));
      quads.sort((p, q) => p[0] - q[0]);
      const pos = quads.flatMap(([, [A, B, C, D]]) => [...A, ...B, ...C, ...A, ...C, ...D]), g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
      return project(g, r);
    };
    this.strip = strip;
    // 큰 금에서 갈라져 나간 잔금 (앞에서 보이는 두 면)
    const twigs = [];
    for (const [f, i, up] of [[0, 3, 1], [0, 6, -1], [0, 9, -1], [0, 11, 1], [0, 14, -1], [1, 4, -1], [1, 9, 1]]) {
      const p = this.line[f][min(i, this.line[f].length - 2)], side = r() < 0.5 ? -1 : 1, at = (f ? 1 : 0) + p.u; let u = 0, y = p.y, w = 0.005, a = 0.5 + r() * 0.7;
      for (let k = 0; k < 7; k++) {
        const l = 0.03 + r() * 0.03, u1 = u + side * cos(a) * l, y1 = y + up * sin(a) * l, w1 = max(0.0008, w - 0.0007), T = (d, h) => { const c = clamp(p.u + d / 0.77, 0.01, 0.99), [x, z, nx, nz] = this._corner(f, c); return [x + nx * 0.0025, h, z + nz * 0.0025]; };
        const [L, R] = side > 0 ? [[u, y, w], [u1, y1, w1]] : [[u1, y1, w1], [u, y, w]];
        twigs.push([at + 0.08 + k * 0.03, [T(L[0], L[1] - L[2]), T(R[0], R[1] - R[2]), T(R[0], R[1] + R[2]), T(L[0], L[1] + L[2])]]);
        u = u1; y = y1; w = w1; a = clamp(a + (r() - 0.5) * 1.1, 0.2, 1.5);
      }
    }
    this.scar = new THREE.Group();
    this.scar.add(new THREE.Mesh(strip(0.0016, (p) => p.lo, (p) => p.hi), M.concrete), new THREE.Mesh(strip(0.0026, (p) => p.w, (p) => p.w, twigs), M.dark));
  }

  // 둘레의 높이 lo, hi 사이의 기둥 토막: [칠한 옆면, 깨진 윗면·아랫면]. lo가 없으면 바닥까지
  _slice(lo, hi) {
    const { r, ring, cx, cz } = this, wall = [], raw = [], loop = ring.flatMap((l) => l.slice(0, -1));
    const plane = (h) => { const n = loop.length, m = loop.reduce((s, p) => s + h(p), 0) / n; return (x, z, k, p) => (k === 1 ? h(p) : mix(m + (x - cx) * SLOPE[0] * 0.8, h(p), k * 0.7) + (sin(x * 37 + z * 23) * 0.035 + sin(z * 51 - x * 19) * 0.03)); };
    for (const l of ring) l.slice(1).forEach((q, i) => { const p = l[i], a = lo ? lo(p) : 0, b = lo ? lo(q) : 0, c = hi(q), d = hi(p); wall.push(p.x, a, p.z, q.x, b, q.z, q.x, c, q.z, p.x, a, p.z, q.x, c, q.z, p.x, d, p.z); });
    const cap = (h, up) => {
      const y = plane(h), K = [1, 0.72, 0.4], at = (k, p) => { const x = mix(cx, p.x, k), z = mix(cz, p.z, k); return [x, y(x, z, k, p), z]; }, mid = [cx, y(cx, cz, 0, loop[0]), cz];
      const tri = (a, b, c) => raw.push(...(up ? [...a, ...b, ...c] : [...a, ...c, ...b]));
      loop.forEach((p, i) => { const q = loop[(i + 1) % loop.length]; for (let k = 0; k < 2; k++) { const [a, b, c, d] = [at(K[k], p), at(K[k], q), at(K[k + 1], q), at(K[k + 1], p)]; tri(a, b, c); tri(a, c, d); } tri(at(K[2], p), at(K[2], q), mid); });
    };
    cap(hi, true); if (lo) cap(lo, false);
    const geo = (pos) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.computeVertexNormals(); return g; };
    return [wallUV(geo(wall)), project(geo(raw), r)];
  }
  // 깨진 면에서 나온 철근: 둘레 안쪽 여덟 자리. h: 그 자리의 높이, dir: 위(1) 아래(-1)
  _bars(h, dir, len, bend) {
    const { r, cx, cz } = this, hw = (this.pillar.x1 - this.pillar.x0) / 2 - 0.08;
    return [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]].map(([a, b]) => {
      const x = cx + a * hw, z = cz + b * hw, y = h(x, z) - dir * 0.12, l = 0.12 + len * (0.4 + r() * 0.6), q = bend * (0.5 + r()), at = (k) => V(x + DOWN.x * q * k * k, y + dir * l * k, z + DOWN.z * q * k * k + (r() - 0.5) * 0.02 * k);
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3([at(0), at(0.5), at(1)]), 6, 0.009, 5);
    });
  }

  // ── 기둥 ── 밑동은 서 있고, 윗동은 금을 따라 미끄러지다 넘어져 세 동강 난다
  _shaft() {
    const { r, H, M, pillar: p, cx, cz } = this, crack = (o) => o.y, tilt = (x, z) => 1.5 + (x - cx) * SLOPE[0] + (z - cz) * SLOPE[1];
    const wob = (o, s) => sin(o.x * 41 + o.z * 29 + s) * 0.035 + sin(o.z * 67 - o.x * 31 + s * 2) * 0.03;
    const cut1 = (o) => 2.0 + (o.x - cx) * 0.75 - (o.z - cz) * 0.2 + wob(o, 1), cut2 = (o) => 2.5 + (o.x - cx) * 0.4 + (o.z - cz) * 0.12 + wob(o, 4), head = (o) => H + 0.13 + wob(o, 7);
    const base = this._slice(null, crack);
    this.stump = new THREE.Group();
    this.stump.add(new THREE.Mesh(base[0], M.paint), new THREE.Mesh(merge([base[1], this.strip(0.0016, (o) => o.lo, () => 0.004)]), M.concrete));
    this.bars = new THREE.Mesh(merge(this._bars(tilt, 1, 0.3, 0.16)), M.metal); this.stump.add(this.bars);

    // 통째로 움직이는 동안의 자세. 서쪽 면의 아랫모서리(K)가 금을 따라 바닥까지 내려오고, 거기를 축으로 넘어간다
    const K = V(p.x0, 0.95, cz), half = (p.x1 - p.x0) / 2, yaw = Math.atan2(DOWN.z, -DOWN.x), axis = V(DOWN.z, 0, -DOWN.x), LOW = 0.012, LEAN = 0.24, run = (K.y - LOW) / TAN, T1 = sqrt(2 * hypot(run, K.y - LOW) / 8), step = 1 / 120, lean = [LEAN];
    for (let a = LEAN, w = 2 * LEAN / T1; a < PI / 2;) { w += 12 * sin(a) * step; a += w * step; lean.push(min(a, PI / 2)); }
    const S = TOPPLE.slide, F = S + T1, HIT = this.hitAt = F + (lean.length - 1) * step;
    const rigid = (t, at, q) => {                            // at: K가 간 자리, q: 돈 각도
      const k = clamp((t - S) / T1, 0, 1), e = ease(k, 0, 1), i = clamp((t - F) / step, 0, lean.length - 1), j = min(lean.length - 1, i + 1) | 0, a = t < F ? LEAN * k * k : mix(lean[i | 0], lean[j], i - (i | 0)), y = yaw * e, d = run * k * k + 0.1 * ease(t, F, HIT);
      at.set(cx - cos(y) * half + DOWN.x * d, mix(K.y, LOW, k * k), cz + sin(y) * half + DOWN.z * d);
      return q.setFromAxisAngle(axis, a).multiply(_q2.setFromAxisAngle(UP, y));
    };
    // 바닥을 친 뒤 토막마다 [더 밀려가는 거리, 옆으로, 도는 각도, 튀는 높이]
    const parts = [[crack, cut1, 0.02, 0.0, 0.04, 0.0], [cut1, cut2, 0.13, 0.05, -0.13, 0.03], [cut2, head, 0.36, -0.07, 0.3, 0.07]], P = V(), Q = new THREE.Quaternion(), side = V(-DOWN.z, 0, DOWN.x);
    this.rest = parts.map(([lo, hi, go, off, turn, hop], n) => {
      const [paint, raw] = this._slice(lo, hi); paint.computeBoundingBox(); const c = paint.boundingBox.getCenter(V()), arm = c.clone().sub(K);
      const mean = (h) => (x, z) => h({ x, z }), bars = [n ? this._bars(mean(lo), -1, 0.16, 0.03) : [], n < 2 ? this._bars(mean(hi), 1, 0.16, 0.03) : []].flat().filter(() => r() < 0.7);
      const path = { end: HIT + 0.55, at: (t, o, q) => {
        rigid(min(t, HIT), P, q); o.copy(arm).applyQuaternion(q).add(P); if (t <= HIT) return;
        const u = min(1, (t - HIT) / 0.5), e = 1 - (1 - u) ** 2;
        o.addScaledVector(DOWN, go * e).addScaledVector(side, off * e); o.y += hop * sin(PI * min(1, u * 1.4)); q.premultiply(_q2.setFromAxisAngle(UP, turn * e));
      } }, pose = { pos: V(), rot: quat(0, 0, 0) }, put = (bin, g) => this.put(bin, g.translate(-c.x, -c.y, -c.z), pose, pose, { path, delay: S, hidden: true });
      put('paint', paint); put('concrete', n ? raw : merge([raw, this.strip(0.0016, () => 0.004, (o) => o.hi)])); if (bars.length) put('metal', merge(bars));
      const o = V(), q = new THREE.Quaternion(); path.at(99, o, q);
      return { x: o.x, z: o.z, yaw: yaw + turn, l: (hi({ x: p.x0, z: cz }) || 1.6) - (n ? lo({ x: p.x0, z: cz }) : 1.05) };
    });
    // 누운 기둥을 막는 자리
    const A = V(cx, 0, cz).addScaledVector(DOWN, half + run), C = this.rest[2], B = V(C.x, 0, C.z).addScaledVector(DOWN, C.l / 2), len = A.distanceTo(B);
    this.lying = [(A.x + B.x) / 2, (A.z + B.z) / 2, len / 2, 0.43, yaw];
    // 그 위에도 부스러기가 얹힌다
    for (const o of this.rest) for (let a = -o.l / 2; a <= o.l / 2; a += this.C / 2) for (let b = -half; b <= half; b += this.C / 2) this.raise(o.x + cos(o.yaw) * a + sin(o.yaw) * b, o.z - sin(o.yaw) * a + cos(o.yaw) * b, half * 2 - 0.01);
  }

  // ── 잔해 더미의 속 ── 기둥 양옆의 두 무더기. 남쪽(복도)으로 가파르고, 기둥 밑동 앞은 낮다
  _mound() {
    const [w0, w1] = this.wide, x0 = w0 - 0.35, x1 = w1 + 0.8, z1 = this.area.z1 + 0.55, z0 = this.area.z0 - 1.05, TOP = 1.42;
    const form = (x, z) => {
      const foot = 0.3 + 0.16 * sin(x * 2.9 + 1) + 0.09 * sin(x * 7.1), e = clamp((z1 - foot - z) / 1.5, 0, 1), w = clamp((z - z0 - 0.3 - 0.17 * sin(x * 2.3) - 0.1 * sin(x * 6.7)) / 1.3, 0, 1), k = e * (1.35 - 0.35 * e), q = sin(z * 5.1 + x * 2.3) * sin(x * 4.7 - z * 1.9) * 0.12;
      const dip = 1 - 0.6 * Math.exp(-(((x - this.cx) / 0.62) ** 2)) * ease(z, this.area.z0 + 0.6, this.pillar.z1);
      // 양 끝: 안쪽은 사물함과 엘리베이터 벽에 맞닿고, 복도로 나온 데서는 비스듬히 잦아든다
      const l = clamp((x - x0 - 0.2 - 0.14 * sin(z * 5)) / 1.3, 0, 1), m = clamp((x1 - 0.2 - 0.14 * sin(z * 4.3 + 1) - x) / 1.3, 0, 1), ends = mix(1, (1 - (1 - l) ** 2) * (1 - (1 - m) ** 2), ease(z, this.area.z0 + 0.8, this.area.z0 + 1.6));
      return max(0, ends * (TOP * k * (1 - (1 - w) ** 2) * (0.9 + 0.1 * cos((x - this.cx) * 1.9)) * mix(0.72, 1, ease(x, w0, w0 + 1.3)) + q * k) * dip);
    };
    return this._heap({ x0, x1, z0, z1 }, 62, 27, form);
  }

  // ── 위층 바닥 ── 왼쪽(서쪽)이 먼저, 오른쪽이 조금 뒤에 쏟아진다
  _heavy() {
    const { r, H, area: a, pillar: p, wide } = this, late = (x) => (x < this.cx ? 0.36 : 0.52), front = a.z1 + 0.25;
    const above = (x, z) => ({ pos: V(clamp(x + (r() - 0.5) * 0.7, a.x0 + 0.3, a.x1 - 0.3), H + 0.35 + r() * 0.5, clamp(z + (r() - 0.5) * 0.7, a.z0 + 0.3, a.z1 - 0.3)), rot: quat((r() - 0.5) * 0.7, r() * 6.3, (r() - 0.5) * 0.7) });
    const drop = (geo, x, z, rad, thick, o = {}) => this.put('concrete', geo, above(x, z), this.lay(x, z, rad, thick, o), { delay: late(x) + r() * 0.36, hop: 0.01 + r() * 0.05, ...o });
    const spans = [[wide[0] + 0.35, p.x0 - 0.12], [p.x1 + 0.15, wide[1] - 0.3]], onShaft = (x, z) => this.height(x, z) > 0.7 && z > p.z1 - 0.1 && x < p.x0;
    for (const [s, [x0, x1]] of spans.entries()) {
      for (let i = 0; i < 44; i++) {                         // 덩어리: 복도 쪽 비탈에 많고, 북쪽 비탈에도 있다
        const q = 0.12 + r() * r() * 0.3, x = mix(x0, x1, r()), z = i % 4 === 3 ? a.z0 - 0.7 + r() * 1.1 : front - r() ** 1.5 * 2.3; if (onShaft(x, z)) continue;
        drop(lump(r, q * (1 + r() * 0.6), q * (0.6 + r() * 0.4), q), x, z, q * 0.5, q * 0.6, { tilt: 0.5 });
      }
      for (let i = 0; i < 9; i++) { const w = 0.5 + r() * 0.6, d = 0.45 + r() * 0.5, th = 0.12 + r() * 0.04, x = mix(x0 + 0.25, x1 - 0.25, (i % 5 + r()) / 5), z = i > 6 ? a.z0 - 0.3 + r() * 0.5 : front - 0.45 - r() * 1.5; if (!onShaft(x, z + 0.2)) drop(plate(r, w, d, th), x, z, min(w, d) * 0.45, th, { tilt: 0.34 }); }
    }
    for (let i = 0; i < 12; i++) { const q = 0.07 + r() * 0.12, x = this.cx + 0.1 + (r() - 0.35) * 1.1, z = p.z1 + 0.08 + r() * 0.5; drop(lump(r, q * 1.4, q * 0.8, q), x, z, q * 0.5, q * 0.6, { tilt: 0.6, delay: 0.5 + r() * 0.5 }); }      // 밑동 앞
    // 통째로 떨어져 비스듬히 선 판: 양옆이 막힌 것이 한눈에 보인다
    const big = (at, rot, w, d, th, delay) => {
      const pose = [{ pos: V(clamp(at[0], a.x0 + w / 2, a.x1 - w / 2), H + 0.42, clamp(at[2], a.z0 + 0.7, a.z1 - 0.7)), rot: quat(0, rot[1], 0) }, { pos: V(...at), rot: quat(...rot) }], o = { delay, hop: 0.05 };
      this.put('concrete', plate(r, w, d, th, 9), ...pose, o); this.put('metal', merge(rods(r, w, d, 7)), ...pose, o);
    };
    big([55.75, 1.34, 56.3], [0.95, 0.12, 0.1], 1.9, 1.65, 0.17, 0.4); big([54.05, 1.15, 56.45], [0.7, -0.32, -0.22], 1.4, 1.3, 0.16, 0.5);
    big([59.35, 1.32, 56.3], [0.98, -0.16, -0.12], 1.9, 1.6, 0.17, 0.58); big([60.65, 1.05, 56.75], [0.62, 0.3, 0.42], 1.15, 1.05, 0.15, 0.68);
    this.put('concrete', lump(r, 0.3, 0.34, 2.1, [2, 2, 8], 0.03), { pos: V(59.9, H + 0.45, 56.4), rot: quat(0, 1.2, 0) }, { pos: V(60.05, 1.28, 57.0), rot: quat(0.5, 1.15, 0.12) }, { delay: 0.66, hop: 0.04 });      // 부러진 보
    // 배관과 천장 틀
    this.put('steel', tube(0.045, 2.2, 0, 0, 0, 0, 0, PI / 2), { pos: V(55.4, H + 0.17, a.z0 + 0.45), rot: quat(0, 0, 0) }, { pos: V(54.75, 1.05, 57.05), rot: quat(0, 0.35, 0.5) }, { delay: 0.44, hop: 0.06 });
    for (let i = 0; i < 11; i++) {
      const l = 0.55 + r() * 0.8, [x0, x1] = spans[i % 2], x = mix(x0, x1, r()), z = front + 0.3 - r() * 1.7, to = this.lay(x, z, 0.12, 0.03, { tilt: 0.35 }); to.pos.y += 0.03;
      this.put('steel', merge([part(l, 0.003, 0.024, 0, 0, 0), part(l, 0.03, 0.003, 0, 0.015, 0)]), { pos: V(clamp(x, a.x0 + 0.5, a.x1 - 0.5), H + 0.02, clamp(z, a.z0 + 0.3, a.z1 - 0.3)), rot: quat(0, 0, 0) }, to, { delay: 0.28 + r() * 0.4, hop: 0.06 });
    }
  }

  // ── 부스러기 ── 금에서 튀는 것, 천장에서 쏟아지는 것. 타일 조각은 더미가 다 쌓인 뒤 그 위에 얹는다
  _small() {
    const { r, H, area: a, pillar: p, wide } = this;
    for (const [geo, pos, [x, z], delay] of this.late) this.put('tile', geo, { pos, rot: quat(0, 0, 0) }, this.lay(x, z, 0.16, THICK, { tilt: 0.25 }), { delay, hop: 0.02 + r() * 0.05 });
    for (let i = 0; i < 34; i++) {
      const f = i % 3 ? 0 : 1, o = this.line[f][(r() * this.line[f].length) | 0], q = 0.008 + r() * r() * 0.035, out = 0.12 + r() * r() * 1.1, x = o.x + o.nx * out + (r() - 0.5) * 0.4, z = o.z + o.nz * out + (r() - 0.5) * 0.3;
      this.put('crumb', new THREE.BoxGeometry(q * 1.3, q * 0.7, q), { pos: V(o.x + o.nx * 0.01, o.y, o.z + o.nz * 0.01), rot: quat(r() * 3, r() * 3, r() * 3) }, { pos: V(x, this.height(x, z) + q * 0.35, z), rot: quat(0, r() * 6.3, 0) }, { delay: (f + o.u) * 0.16 + r() * 0.3, up: r() * 0.9, hop: 0.01 + r() * 0.05, hidden: true });
    }
    for (let i = 0; i < 110; i++) {
      const q = 0.014 + r() * r() * 0.06, far = r() ** 2 * 2.3, x = mix(wide[0] + 0.4, wide[1] - 0.2, r()), z = a.z1 + 0.35 - r() * 1.3 + far, y = this.height(x, z), delay = i < 20 ? 0.16 + r() * 0.3 : i > 94 ? 1.7 + r() * 2.6 : 0.5 + r() * 0.55;
      this.put('crumb', new THREE.BoxGeometry(q * 1.3, q * 0.7, q), { pos: V(clamp(x, a.x0 + 0.1, a.x1 - 0.1), H + (i < 20 ? -0.01 : 0.15), clamp(z - far * 0.8, a.z0 + 0.2, a.z1 - 0.1)), rot: quat(r() * 3, r() * 3, r() * 3) }, { pos: V(x, y + q * 0.35, z), rot: quat(0, r() * 6.3, 0) }, { delay, hop: 0.02 + r() * 0.12, hidden: true });
    }
  }

  // 멀쩡한 기둥으로
  reset() { super.reset(); this.fell = this.crashed = false; this._show(); }
  _show() {                                                  // 금이 가는 동안은 멀쩡한 기둥 위에 금만 퍼지고, 미끄러지기 시작하면 두 동강 난 것으로 바꾼다
    const { t } = this, split = t >= TOPPLE.slide;
    this.pillar.mesh.visible = !split; this.stump.visible = split; this.bars.visible = t > TOPPLE.slide + 0.22;
    this.scar.visible = t > 0 && !split;
    for (const m of this.scar.children) { const n = m.geometry.attributes.position.count / 6; m.geometry.setDrawRange(0, 6 * Math.round(n * clamp(t / TOPPLE.crack, 0, 1))); }
  }
  // from: 플레이어 자리, speed: 달리는 빠르기 (m/s). 문을 막 나서려 할 때 시작한다
  approach(from, speed) { const { gate: g } = this; if (this.t < 0 && abs(from.x - g.x) < 1.6 && from.z < g.z + 0.35 + 0.3 * speed && from.z > g.z - 1.8) this.start(); }
  start() {
    if (this.t >= 0) return;
    for (const b of this.blocks) b.hx = b.on;
    this.begin(); this._show();
    this.tell('onCrack', this.cx, 1.3, this.pillar.z1);
  }
  get shake() {
    const { t } = this; if (t < 0 || t > 3.6) return 0;
    const hit = (at, k, d) => (t > at ? k * Math.exp(-(t - at) * d) : 0);
    return 0.2 * ease(t, 0.1, 0.4) * (1 - ease(t, 1.4, 3.2)) + hit(0, 0.3, 7) + hit(this.hitAt, 0.6, 4.5) + hit(TOPPLE.land + 0.08, 0.55, 3.4);
  }
  update(dt, eye) {
    if (this.t < 0 || this.t > TOPPLE.end) return;
    const t = this.t += dt;
    if (!this.crashed && t >= TOPPLE.land - 0.1) { this.crashed = true; this.tell('onCrash', this.cx, 0.6, this.area.z1 - 0.6); }
    if (!this.fell && t >= this.hitAt) { this.fell = true; this.tell('onFall', this.lying[0], 0.4, this.lying[1]); }
    this._show(); this.flow(eye);
  }
}
