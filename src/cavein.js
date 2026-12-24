import * as THREE from 'three';
import { TEX as T, merge, tube, part } from './classroom.js';
import { rng, concreteTexture, dustPuffTexture } from './textures.js';

// 복도가 무너진다. 달려오는 플레이어의 눈앞에서 천장이 내려앉아 길을 막고, 같이 떨어진 보가 옆 교실(1-7)의 뒷문 아래쪽을 뚫고 들어간다. 문은 서 있고, 앉아야(C) 지나갈 수 있는 구멍만 생긴다
//   천장 타일이 먼저 우수수 떨어지고(0초~) → 위층 바닥이 통째로 쏟아지고(0.45초~) → 보가 잔해 위로 떨어져 문을 들이받고, 멈추지 않고 책상까지 밀어내며 교실 안으로 미끄러져 들어간다(hit) → 먼지가 이쪽으로 밀려온다
//   떨어지는 조각은 저마다 '처음 자리'와 '끝난 자리'가 정해져 있고, 그 사이를 중력대로 떨어져 한 번 튀고 멎는다. 같은 재질끼리 한 덩어리로 그리고, 움직이는 동안만 꼭짓점을 옮긴다
// 좌표: 가로·세로는 월드, y는 바닥에서 높이. 문은 남쪽 벽에 있고 교실은 그 남쪽(+z)이다. 플레이어는 동쪽(+x)에서 달려온다
export const CAVE = { hit: 1.3, land: 0.98, end: 7 };      // 보가 문을 들이받는 때, 큰 덩어리가 바닥에 닿는 때, 다 멎는 때
const STAND = 1.5, LEAD = 1.2;                             // 다 무너졌을 때 플레이어가 잔해에서 이만큼(m) 떨어져 있게, 달리는 빠르기만큼(초) 미리 시작한다
const G = 9.8, CELL = 0.6, THICK = 0.014, TOP = 1.5;       // 천장 타일 한 칸과 두께, 잔해 더미의 높이
const { min, max, sin, cos, PI, sqrt, abs, hypot, floor } = Math, clamp = (v, a, b) => min(b, max(a, v)), mix = (a, b, k) => a + (b - a) * k;
const ease = (t, a, b) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), quat = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
const _v = V(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _n = new THREE.Matrix3(), ONE = V(1, 1, 1), UP = V(0, 1, 0), X = V(1, 0, 0), Z = V(0, 0, 1);

export class CaveIn {
  // area: 무너질 천장 { x0, x1, z0, z1 } (타일 칸에 맞춘 자리), side: 복도 양쪽 벽 [북, 남], Y: 바닥, H: 천장 높이, door: 부서질 문 (classroom.js의 interactable)
  constructor(scene, { area, side, Y, H, ceiling, colliders, door }, { onStart, onCrash, onSmash } = {}) {
    Object.assign(this, { area, side, H, door, onStart, onCrash, onSmash });
    const root = this.root = new THREE.Group(), r = this.r = rng(4177), std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.95, ...o });
    root.position.y = Y; root.userData.dynamic = true;
    const concrete = std({ map: concreteTexture() });
    this.M = { concrete, tile: ceiling, metal: std({ color: 0x5a4034, roughness: 0.75 }), steel: std({ color: 0x84857f, roughness: 0.55, metalness: 0.3 }), crumb: std({ color: 0xa8a49a }), dark: std({ color: 0x1d1c1a, roughness: 1 }) };
    this.bins = {}; this.pieces = [];
    this.lid = this._lid(ceiling);
    this.hollow = this._hollow();
    this.mound = this._mound();
    this._tiles(); this._heavy(); this._beam(); this._small();
    this.falling = new THREE.Group(); this._bake();
    this._door();
    this._dust();
    root.add(this.lid, this.hollow, this.mound, this.falling);
    root.traverse((o) => { if (o.isMesh && !o.userData.soft) o.castShadow = o.receiveShadow = true; });
    this.lid.castShadow = false;
    // 막는 자리: 잔해 더미, 문으로 뚫고 들어간 보, 문. 무너지기 전에는 꺼 둔다
    const c = (x, z, hx, hz, rot = 0) => { const k = { x, z, hx: -1, hz, rot, on: hx }; colliders.push(k); return k; };
    const w = area.x1 + 0.06, z0 = side[0] - 0.6, z1 = side[1] + 0.03;
    this.blocks = [c((area.x0 + w) / 2, (z0 + z1) / 2, (w - area.x0) / 2, (z1 - z0) / 2), c(this.beam.to.x, this.beam.to.z, 0.17, 1.15, this.beam.yaw)];
    this.blocks[1].low = true;
    // 문: 구멍 옆에 남은 문짝은 늘 막고, 구멍 위는 서 있을 때만 막는다 (player.js의 crawl)
    const L = this.gate - 0.2, R = this.gate + 1.24, E = this.gate + 1.53, zd = side[1] + 0.05;
    this.blocks.push(c((R + E) / 2, zd, (E - R) / 2, 0.07), Object.assign(c((L + R) / 2, zd, (R - L) / 2, 0.07), { crawl: true }));
    this._desks(scene, colliders);
    scene.add(root);
    this.t = -1;
  }

  // ── 무너지기 전의 천장 ── 구멍을 천장과 같은 재질, 같은 무늬로 메운 판 (falltile.js와 같은 방법)
  _lid(ceiling) {
    const { x0, x1, z0, z1 } = this.area, e = 0.004, geo = new THREE.PlaneGeometry(x1 - x0 + e * 2, z1 - z0 + e * 2).rotateX(PI / 2).translate((x0 + x1) / 2, this.H - 0.001, (z0 + z1) / 2), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) geo.attributes.uv.setXY(i, p.getX(i), p.getZ(i));
    const front = ceiling.clone(); Object.assign(front, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -16 });
    return new THREE.Mesh(geo, front);
  }

  // ── 뚫린 천장 속 ── 끊어진 위층 바닥판과 휘어 늘어진 철근, 그 위는 캄캄한 빈 곳
  _hollow() {
    const { r, H, M } = this, { x0, x1, z0, z1 } = this.area, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0, g = new THREE.Group(), y1 = H + 0.3, y2 = H + 0.46, y3 = H + 1.7;
    const wall = (y, h, grow) => [-1, 1].flatMap((s) => [part(0.02, h, d + grow * 2, cx + s * (w / 2 + grow), y, cz), part(w + grow * 2, h, 0.02, cx, y, cz + s * (d / 2 + grow))]);
    g.add(new THREE.Mesh(merge([...wall((H + y1) / 2 + 0.006, y1 - H - 0.012, -0.012), ...wall((y1 + y3) / 2, y3 - y1 + 0.02, 0.27), part(w + 0.6, 0.02, d + 0.6, cx, y3, cz)]), M.dark));
    // 바닥판: 가운데가 들쭉날쭉하게 뚫렸다. 천장판 속으로 조금 겹쳐야 맞닿은 모서리로 바깥이 새어 보이지 않는다
    const s = new THREE.Shape([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => new THREE.Vector2(a * (w / 2 + 0.3), b * (d / 2 + 0.3)))), rim = [];
    for (let i = 0; i < 26; i++) { const a = i / 26 * PI * 2, k = 0.86 + r() * 0.2, sq = 1 / max(abs(cos(a)), abs(sin(a))) ** 0.8; rim.push([cos(a) * sq * k * (w / 2 - 0.24), sin(a) * sq * k * (d / 2 - 0.24)]); }
    s.holes.push(new THREE.Path(rim.map(([x, z]) => new THREE.Vector2(x, z))));
    g.add(new THREE.Mesh(project(new THREE.ExtrudeGeometry(s, { depth: y2 - y1 + 0.04, bevelEnabled: false }).rotateX(PI / 2).translate(0, y2, 0), r).translate(cx, 0, cz), M.concrete));
    // 철근: 끊어진 면에서 나와 아래로 휘었다
    const bars = rim.filter((_, i) => i % 26 !== 7).map(([x, z]) => {
      const l = hypot(x, z), ux = -x / l, uz = -z / l, out = 0.12 + r() * 0.4, drop = r() * r() * 0.75, y = mix(y1, y2, 0.3 + r() * 0.4), q = (r() - 0.5) * 0.3;
      const at = (a, b) => V(cx + x + ux * a - uz * q * a, y - b, cz + z + uz * a + ux * q * a);
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3([at(-0.1, 0), at(out * 0.4, drop * 0.08), at(out * 0.8, drop * 0.45), at(out, drop)]), 8, 0.007, 5);
    });
    g.add(new THREE.Mesh(merge(bars), M.metal));
    // 끊어진 배관
    const pipe = (za, xa, xb) => tube(0.045, xb - xa, (xa + xb) / 2, H + 0.17, za, 0, 0, PI / 2);
    g.add(new THREE.Mesh(merge([pipe(cz - 1.2, x0, x0 + 0.7), pipe(cz - 1.2, x1 - 0.42, x1), pipe(cz + 0.9, x0, x0 + 0.3), pipe(cz + 0.9, x1 - 0.8, x1)]), M.steel));
    return g;
  }

  // ── 잔해 더미의 속 ── 울퉁불퉁한 언덕. 덩어리들이 쏟아질 때 먼지 속에서 솟고, 겉은 조각들이 덮는다. this.top: 조각을 얹을 때 쓰는 높이표
  _mound() {
    const { r, area: a } = this, [n, s] = this.side, x0 = a.x0 - 0.35, x1 = a.x1 + 0.45, NX = 34, NZ = 28, h = [];
    const form = (x, z) => {                                 // 가운데가 높고 플레이어 쪽(동)으로 가파르게 내려온다. 문 앞은 조금 낮다
      const foot = 0.22 + 0.2 * sin(z * 3.1 + 1) + 0.1 * sin(z * 7.3), e = clamp((x1 - foot - x) / 1.7, 0, 1), w = clamp((x - x0 - 0.2 - 0.2 * sin(z * 2.7)) / 1.5, 0, 1), k = e * (1.35 - 0.35 * e), q = sin(x * 5.1 + z * 2.3) * sin(z * 4.7 - x * 1.9) * 0.12;
      return max(0, TOP * k * (1 - (1 - w) ** 2) * (1 - 0.24 * ease(z, s - 1.4, s)) * (0.88 + 0.12 * cos((z - (n + s) / 2) * 1.2)) + q * k);
    };
    for (let i = 0; i <= NX; i++) for (let j = 0; j <= NZ; j++) { const x = mix(x0, x1, i / NX), z = mix(n, s - 0.03, j / NZ); h.push([x, form(x, z) + (i && i < NX && form(x, z) > 0.02 ? (r() - 0.4) * 0.17 : -0.03), z]); }
    const pos = [], at = (i, j) => h[i * (NZ + 1) + j];
    for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) for (const [p, q] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) pos.push(...at(i + p, j + q));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    this.C = 0.1; this.gx = floor(a.x0 - 2); this.gz = floor(n - 1); this.top = new Map();
    this.form = form; this.box = { x0, x1, z0: n, z1: s - 0.03 };
    const m = new THREE.Mesh(project(g, r), this.M.concrete); return m;
  }
  height(x, z) { const { x0, x1, z0, z1 } = this.box; return max(this.top.get(floor(x / this.C) * 1e4 + floor(z / this.C)) || 0, x > x0 && x < x1 && z > z0 && z < z1 ? this.form(x, z) : 0); }
  // 반지름 rad인 조각을 (x, z)에 얹는다: 밑의 높이들로 자리와 기울기를 정하고, 그만큼 더미가 높아진다
  lay(x, z, rad, thick, { tilt = 0.3, sink = 0.5 } = {}) {
    const { C, r } = this, cells = []; let sum = 0, top = 0, gx = 0, gz = 0;
    for (let a = x - rad; a <= x + rad; a += C) for (let b = z - rad; b <= z + rad; b += C) if (hypot(a - x, b - z) <= rad) { const h = this.height(a, b); cells.push([a, b]); sum += h; top = max(top, h); gx += h * (a - x); gz += h * (b - z); }
    const n = cells.length || 1, mean = sum / n, k = 4 / (n * rad * rad), y = mix(mean, top, 0.45) + thick * (0.5 - sink * 0.3), sx = clamp(gx * k, -1.1, 1.1), sz = clamp(gz * k, -1.1, 1.1);
    for (const [a, b] of cells) this.top.set(floor(a / C) * 1e4 + floor(b / C), max(this.height(a, b), y + thick * 0.35 + sx * (a - x) * 0.7 + sz * (b - z) * 0.7));
    const flat = y < 0.12 ? 0.12 : 1;                       // 맨바닥에 놓인 것은 거의 눕는다
    const q = new THREE.Quaternion().setFromUnitVectors(UP, _v.set(-sx + (r() - 0.5) * tilt * 2 * flat, 1, -sz + (r() - 0.5) * tilt * 2 * flat).normalize()).multiply(quat(0, r() * 6.3, 0));
    return { pos: V(x, max(y, thick / 2 + 0.002), z), rot: q };
  }
  // geo: 원점이 가운데인 조각. from, to: { pos, rot }. delay: 떨어지기 시작하는 때, up: 처음에 튀어 오르는 빠르기, hop: 바닥에서 튀는 높이, hidden: 떨어지기 전에는 보이지 않는다
  put(bin, geo, from, to, { delay = 0, up = 0, hop = 0.03, hidden = false, path = null } = {}) {
    if (geo.index) geo = geo.toNonIndexed();
    const h = max(0.01, from.pos.y - to.pos.y), T1 = (up + sqrt(up * up + 2 * G * h)) / G, T2 = 2 * sqrt(2 * hop / G);
    const p = { from, to, delay, up, T1, T2, v: sqrt(2 * G * hop), hidden, path, end: path ? path.end : delay + T1 + T2 + 0.35, count: geo.attributes.position.count };
    (this.bins[bin] ||= []).push([geo, p]); this.pieces.push(p);
    return p;
  }

  // ── 천장 타일 ── 한 장씩 둘로 갈라져 떨어진다. 가장자리 몇 장은 한쪽이 걸려 늘어진다
  _tiles() {
    const { r, H } = this, { x0, z0 } = this.area, nx = Math.round((this.area.x1 - x0) / CELL), nz = Math.round((this.area.z1 - z0) / CELL), S = CELL / 2 - 0.004;
    this.late = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const cx = x0 + (i + 0.5) * CELL, cz = z0 + (j + 0.5) * CELL, delay = 0.02 + r() * 0.42 + 0.03 * abs(i - nx / 2);
      const slab = (poly) => {
        const c = poly.reduce((s, [x, z]) => [s[0] + x / poly.length, s[1] + z / poly.length], [0, 0]);
        const geo = new THREE.ExtrudeGeometry(new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x - c[0], z - c[1]))), { depth: THICK, bevelEnabled: false }).rotateX(PI / 2).translate(0, THICK / 2, 0), p = geo.attributes.position;
        for (let k = 0; k < p.count; k++) geo.attributes.uv.setXY(k, p.getX(k) + c[0] + cx, p.getZ(k) + c[1] + cz);
        return [geo, V(cx + c[0], H + THICK / 2, cz + c[1])];
      };
      const hang = i === nx - 1 && (j === 1 || j === 4) || i === 0 && j === 2;
      if (hang) {                                            // 바깥쪽 모서리에 매달려 흔들린다
        const [geo, pos] = slab([[-S, -S], [S, -S], [S, S], [-S, S]]), s = i ? 1 : -1, A = 0.95 + r() * 0.35;
        this.put('tile', geo, { pos, rot: quat(0, 0, 0) }, { pos, rot: quat(0, 0, 0) }, { path: { end: CAVE.end, at: (t, p, q) => {
          const u = max(0, t - delay), a = A * (1 - Math.exp(-u * 1.5) * cos(u * 6.5)) + 0.03 * Math.exp(-u * 0.6) * sin(u * 5);
          p.set(pos.x + s * S - s * S * cos(a), pos.y - S * sin(a), pos.z); q.setFromAxisAngle(Z, s * a);
        } } });
        continue;
      }
      const cut = [-S, -0.12, 0.1, S].map((u, k) => [u, (k % 2 ? 0.07 : -0.05) + (r() - 0.5) * 0.12]), turn = r() < 0.5, fix = (l) => (turn ? l.map(([x, z]) => [-z, x]) : l);
      for (const poly of [[...cut, [S, S], [-S, S]], [[-S, -S], [S, -S], ...cut.slice().reverse()]]) {
        const [geo, pos] = slab(fix(poly)), out = r() < 0.42;      // out: 더미 앞바닥으로 튀어 나가는 것
        const x = out ? this.area.x1 + 0.2 + r() * r() * 1.5 : cx + (r() - 0.5) * 0.9, z = clamp(cz + (r() - 0.5) * 1.1, this.side[0] + 0.3, this.side[1] - 0.35);
        this.late.push([geo, pos, [x, z], delay + r() * 0.08]);
      }
    }
  }

  // ── 위층 바닥 ── 넓적한 판과 덩어리들. 밑에 깔릴 것부터 얹는다
  _heavy() {
    const { r, H, area: a } = this, [n, s] = this.side, above = (x, z, i) => ({ pos: V(clamp(x + (r() - 0.5) * 0.7, a.x0 + 0.3, a.x1 - 0.3), H + 0.35 + r() * 0.5, clamp(z + (r() - 0.5) * 0.7, a.z0 + 0.25, a.z1 - 0.25)), rot: quat((r() - 0.5) * 0.7, r() * 6.3, (r() - 0.5) * 0.7) });
    const drop = (geo, x, z, rad, thick, o = {}) => { const to = this.lay(x, z, rad, thick, o); return this.put('concrete', geo, above(x, z), to, { delay: 0.22 + r() * 0.38, hop: 0.01 + r() * 0.05, ...o }); };
    for (let i = 0; i < 62; i++) {                           // 덩어리: 앞쪽 비탈과 바닥에 많다
      const q = 0.12 + r() * r() * 0.32, x = a.x1 + 0.4 - r() ** 1.5 * 2.6, z = mix(n + 0.2, s - 0.25, r());
      if (x > a.x1 && z > s - 0.9) continue;                 // 문 앞은 비워 둔다
      drop(lump(r, q * (1 + r() * 0.6), q * (0.6 + r() * 0.4), q), x, z, q * 0.5, q * 0.6, { tilt: 0.5 });
    }
    // 큰 판: 플레이어 쪽 비탈에 비스듬히 박힌다
    for (const [x, z, w, d, th] of [[73.7, 57.35, 1.05, 0.8, 0.15], [73.75, 58.65, 0.95, 1.15, 0.16], [73.45, 59.75, 0.8, 0.75, 0.14], [72.95, 58.0, 1.25, 0.95, 0.16], [72.9, 59.2, 1.0, 1.1, 0.15], [72.2, 57.6, 1.1, 1.0, 0.16], [72.0, 59.4, 1.2, 1.1, 0.15], [71.4, 58.4, 1.1, 1.3, 0.16], [74.2, 58.05, 0.7, 0.55, 0.13], [74.4, 57.15, 0.6, 0.5, 0.12], [74.3, 58.95, 0.55, 0.6, 0.13], [74.05, 57.6, 0.75, 0.5, 0.12], [74.0, 59.5, 0.6, 0.5, 0.12], [73.95, 60.35, 0.55, 0.5, 0.13]]) drop(plate(r, w, d, th), a.x1 - 74.4 + x, z, min(w, d) * 0.45, th, { tilt: 0.34 });
    // 통째로 떨어져 비스듬히 선 판: 길을 막은 것이 한눈에 보인다. 가장자리에 철근이 삐져나와 있다
    const big = (at, rot, w, d, th, delay, from) => {
      const pose = [{ pos: V(...from), rot: quat(0, rot[1], 0) }, { pos: V(...at), rot: quat(...rot) }], o = { delay, hop: 0.05 };
      this.put('concrete', plate(r, w, d, th, 9), ...pose, o); this.put('metal', merge(rods(r, w, d, 7)), ...pose, o);
    };
    const X1 = a.x1;
    big([X1 - 1.0, 1.36, n + 1.18], [0.22, 0.25, -0.98], 1.9, 1.7, 0.17, 0.3, [X1 - 1.4, H + 0.4, n + 1.3]);
    big([X1 - 1.35, 1.42, n + 2.75], [-0.3, -0.2, -0.72], 1.6, 1.35, 0.16, 0.38, [X1 - 1.6, H + 0.45, n + 2.7]);
    for (let i = 0; i < 20; i++) { const q = 0.09 + r() * 0.17, x = X1 + 0.1 - r() * 2.2; drop(lump(r, q * 1.4, q * 0.8, q), x, mix(n + 0.2, s - 0.4, r()), q * 0.5, q * 0.6, { tilt: 0.6, delay: 0.7 + r() * 0.7 }); }
    for (let i = 0; i < 34; i++) {                           // 반대쪽(서쪽) 비탈: 1-6에서 나오면 이쪽이 보인다
      const wide = i % 4 === 0, q = 0.14 + r() * r() * 0.34, x = a.x0 - 0.3 + r() * 1.7, z = mix(n + 0.2, s - 0.25, r());
      if (wide) drop(plate(r, 0.5 + r() * 0.5, 0.45 + r() * 0.4, 0.13), x, z, 0.24, 0.13); else drop(lump(r, q * (1 + r() * 0.6), q * (0.6 + r() * 0.4), q), x, z, q * 0.5, q * 0.6, { tilt: 0.5 });
    }
    // 배관과 천장 틀
    const pole = (geo, from, to, delay) => this.put('steel', geo, from, to, { delay, hop: 0.06 });
    pole(tube(0.045, 2.4, 0, 0, 0, 0, 0, PI / 2), { pos: V(X1 - 1.7, H + 0.17, n + 0.75), rot: quat(0, 0, 0) }, { pos: V(X1 - 0.55, 1.12, n + 2.05), rot: quat(0, 0.7, -0.62) }, 0.32);
    for (let i = 0; i < 9; i++) {
      const l = 0.55 + r() * 0.8, x = X1 + 0.5 - r() * 1.9, z = mix(n + 0.45, s - 1.0, r()), to = this.lay(x, z, 0.12, 0.03, { tilt: 0.35 });
      to.pos.y += 0.03; pole(merge([part(l, 0.003, 0.024, 0, 0, 0), part(l, 0.03, 0.003, 0, 0.015, 0)]), { pos: V(clamp(x, a.x0 + 0.5, X1 - 0.5), H + 0.02, clamp(z, a.z0 + 0.3, a.z1 - 0.3)), rot: quat(0, 0, 0) }, to, 0.15 + r() * 0.4);
    }
  }

  // ── 보 ── 북쪽 끝이 잔해에 먼저 닿고, 남쪽 끝(앞머리)이 내려오면서 문을 뚫는다. 부딪혀도 되튀지 않고, 바닥으로 떨어지며 그 기세로 교실 안까지 미끄러진다
  _beam() {
    const { r, H, area: a } = this, L = 2.5, s = this.side[1], x = this.gate = a.x1 + 0.4;      // x: 문에서 보가 지나가는 자리 (문의 서쪽 끝 안쪽)
    const IN = 1.69, SLIDE = 0.95, REST = { nose: 0.24, tail: 0.5 };                            // 문을 지나 들어가는 거리, 멈출 때까지, 다 멎었을 때 앞머리와 꼬리의 높이
    // 앞머리의 자리와 기울기 (앞이 숙은 각도, 도는 각도, 구른 각도)
    const keys = [[0.28, a.x1 - 0.35, H + 0.42, s - 0.75, 0, 0, 0], [CAVE.land + 0.05, x - 0.34, 1.35, s - 0.64, 0.03, 0.1, 0.05], [CAVE.hit, x - 0.02, 0.76, s + 0.02, 0.19, 0.1, 0.09]];
    const nose = V(), path = { end: CAVE.hit + SLIDE + 0.05, at: (t, p, q) => {
      if (t < CAVE.hit) {
        const i = t < keys[1][0] ? 0 : 1, k = clamp((t - keys[i][0]) / (keys[i + 1][0] - keys[i][0]), 0, 1), e = i ? k * (0.5 + 0.5 * k) : k * k, [, nx, ny, nz, rx, ry, rz] = keys[i].map((v, j) => mix(v, keys[i + 1][j], e));
        nose.set(nx, ny, nz); q.copy(quat(rx, ry, rz));
      } else {
        const u = t - CAVE.hit, e = 1 - (1 - min(1, u / SLIDE)) ** 2, [, nx, ny, nz, rx, ry, rz] = keys[2], up = ny + L * sin(rx);
        nose.set(nx + 0.19 * e, max(REST.nose, ny - 1.2 * u - G / 2 * u * u), nz + IN * e);
        q.copy(quat(Math.asin(clamp((max(REST.tail, up - 0.3 * u - 4.4 * u * u) - nose.y) / L, -1, 1)), ry, mix(rz, 0.02, min(1, u / 0.4))));
      }
      p.set(0, 0, -L / 2).applyQuaternion(q).add(nose);
    } };
    const geo = lump(r, 0.3, 0.36, L, [2, 2, 10], 0.032), bars = [];
    for (const [u, v] of [[-0.09, -0.12], [0.1, -0.11], [-0.08, 0.12], [0.09, 0.11]]) for (const e of [-1, 1]) {
      const l = 0.14 + r() * 0.3, b = (q) => V(u + (r() - 0.5) * 0.16 * q, v + (r() - 0.6) * 0.2 * q, e * (L / 2 - 0.06 + l * q));
      bars.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([b(0), b(0.5), b(1)]), 6, 0.009, 5));
    }
    const pose = { pos: V(), rot: quat(0, 0, 0) }, to = V(); path.at(99, to, _q);
    this.put('concrete', geo, pose, pose, { path }); this.put('metal', merge(bars), pose, pose, { path });
    this.beam = { to, yaw: keys[2][5], nose: (t) => { path.at(t, _v, _q); return nose.z; } };
  }

  // ── 부스러기 ── 타일 조각과 자잘한 것들은 더미가 다 쌓인 뒤 그 위에 얹는다
  _small() {
    const { r, H, area: a } = this, [n, s] = this.side;
    for (const [geo, pos, [x, z], delay] of this.late) this.put('tile', geo, { pos, rot: quat(0, 0, 0) }, this.lay(x, z, 0.16, THICK, { tilt: 0.25 }), { delay, hop: 0.02 + r() * 0.05 });
    for (let i = 0; i < 90; i++) {
      const q = 0.014 + r() * r() * 0.06, far = r() ** 2 * 2.6, x = a.x1 + 0.45 - r() * 1.2 + far, z = mix(n + 0.12, s - 0.1, r()), y = this.height(x, z);
      const early = i < 14, delay = early ? r() * 0.2 : i > 78 ? 1.4 + r() * 2.6 : 0.35 + r() * 0.5, to = { pos: V(x, y + q * 0.35, z), rot: quat(0, r() * 6.3, 0) };
      this.put('crumb', new THREE.BoxGeometry(q * 1.3, q * 0.7, q), { pos: V(clamp(x - far * 0.8, a.x0 + 0.2, a.x1 - 0.1), H + (early ? -0.01 : 0.15), clamp(z, a.z0 + 0.1, a.z1 - 0.1)), rot: quat(r() * 3, r() * 3, r() * 3) }, to, { delay, hop: 0.02 + r() * 0.12, hidden: true });
    }
  }

  // ── 구멍 뚫린 문 ── 두 문짝은 충격에 비뚤어진 채 서 있고, 보가 지나간 아래쪽만 뜯겨 나간다. 뜯긴 판자는 교실 안으로 날아가 바닥에 눕는다
  _door() {
    const { door, r, gate: x0 } = this; if (!door?.leaves) return;
    const g = this.wreck = new THREE.Group(), inv = new THREE.Matrix4().makeTranslation(0, -this.root.position.y, 0);
    // 구멍의 가장자리: 보가 지나는 줄(gate)에서 동쪽으로, 바닥에서 높이. 서쪽 바닥에서 올라가 동쪽 바닥으로 내려온다
    const edge = [[-0.13, 0], [-0.1, 0.3], [-0.15, 0.5], [-0.08, 0.64], [-0.13, 0.86], [-0.05, 0.93], [-0.02, 1.07], [0.07, 1.09], [0.1, 1.18], [0.24, 1.13], [0.27, 1.02], [0.33, 1.15], [0.47, 1.21], [0.61, 1.17], [0.66, 1.24], [0.7, 1.12], [0.86, 1.1], [0.9, 0.98], [1.0, 1.0], [1.06, 0.86], [1.04, 0.7], [1.15, 0.63], [1.1, 0.46], [1.19, 0.34], [1.15, 0.17], [1.22, 0]].map(([u, y]) => [x0 + u, y]);
    const cross = (x) => { const i = edge.findIndex(([u, y], k) => k > 3 && u >= x), [a, b] = [edge[i - 1], edge[i]]; return mix(a[1], b[1], (x - a[0]) / (b[0] - a[0])); };
    this.leaves = door.leaves.map((leaf, i) => {
      leaf.updateWorldMatrix(true, false); leaf.geometry.computeBoundingBox();
      const [w, h, d] = leaf.geometry.boundingBox.getSize(V()).toArray(), c = V().setFromMatrixPosition(leaf.matrixWorld).applyMatrix4(inv), face = leaf.matrixWorld.clone().premultiply(inv).setPosition(0, 0, 0), right = V(1, 0, 0).transformDirection(face).x;      // 문짝 지역 x가 향하는 월드 방향 (+1 동, -1 서)
      const l = c.x - w / 2, e = c.x + w / 2, top = c.y + h / 2, low = c.y - h / 2;
      // 월드 좌표의 다각형을 문짝에서 뜯어낸 모양으로. 질감은 문짝과 이어진다 (classroom.js의 doorLeaf와 같은 좌표). at: 원점으로 삼을 자리
      const cut = (poly, at, glass) => {
        const s = new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2((x - c.x) * right, max(y, low) - c.y)));
        if (glass) { const x0 = -w / 2 + w * 112 / 256, x1 = -w / 2 + w * 144 / 256, y0 = h / 2 - h * 220 / 576, y1 = h / 2 - h * 70 / 576; s.holes.push(new THREE.Path([[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => new THREE.Vector2(x, y)))); }
        const geo = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2), p = geo.attributes.position, uv = geo.attributes.uv, caps = geo.groups[0];
        for (let k = caps.start; k < caps.start + caps.count; k++) uv.setXY(k, p.getX(k) / w + 0.5, p.getY(k) / h + 0.5);
        geo.applyMatrix4(face).translate(c.x - at.x, c.y - at.y, 0);
        return new THREE.Mesh(geo, leaf.material);
      };
      const hang = V(c.x, top, c.z), rim = i ? [[l, cross(l)], ...edge.filter(([x], k) => k > 3 && x > l), [e, 0]] : [[l, 0], ...edge.filter(([x], k) => k < 4 || x < e), [e, cross(e)]], mesh = cut([...rim, [e, top], [l, top]], hang, true);
      mesh.position.copy(hang); g.add(mesh);
      // 뜯긴 판자: 구멍 자리의 문을 넷으로 (들쭉날쭉한 네모)
      const boards = (i ? [[0.7, 1.08, 0, 0.44], [0.7, 0.94, 0.47, 1.02]] : [[-0.08, 0.2, 0, 0.5], [0.23, 0.64, 0, 0.4], [-0.04, 0.27, 0.53, 0.95], [0.3, 0.64, 0.44, 1.05]]).map(([a, b, y0, y1]) => {
        const j = () => (r() - 0.5) * 0.07, m = (a + b) / 2, n = (y0 + y1) / 2, poly = [[a, y0], [m, y0], [b, y0], [b, n], [b, y1], [m, y1], [a, y1], [a, n]].map(([x, y]) => [x0 + x + j(), y + j()]), at = V(x0 + m, n, c.z), piece = cut(poly, at, false);
        g.add(piece); return { m: piece, a: at, v: V((m - 0.25) * 0.9 + (r() - 0.5) * 0.5, 0.5 + n * 0.9 + r() * 0.5, 1.5 + r() * 1.7), tip: PI / 2, yaw: (r() - 0.5) * 1.8, low: d / 2 + 0.002 + r() * 0.01 };
      });
      for (const o of leaf.children) {                        // 손잡이: 구멍 자리에 있으면 뜯긴 판자에 붙어 같이 날아간다
        const m = o.clone(); m.applyMatrix4(leaf.matrixWorld); m.applyMatrix4(inv); m.updateMatrix();
        const q = o.geometry ? (o.geometry.computeBoundingBox(), o.geometry.boundingBox.getCenter(V()).applyMatrix4(m.matrix)) : m.position.clone(), torn = q.x > x0 - 0.12 && q.x < x0 + 1.1 && q.y < cross(q.x);
        const on = torn ? boards.reduce((a, b) => (hypot(b.a.x - q.x, b.a.y - q.y) < hypot(a.a.x - q.x, a.a.y - q.y) ? b : a)) : null;
        m.position.sub(on ? on.a : hang); (on ? on.m : mesh).add(m);
      }
      return { mesh, hang, boards, lean: i ? 0.035 : 0.075, roll: i ? -0.012 : 0.02 };
    });
    // 튀어 나가는 나뭇조각
    const wood = door.leaves[0].material[1], z = this.side[1] + 0.1;
    this.bits = Array.from({ length: 22 }, () => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.012 + r() * 0.03, 0.01 + r() * 0.012, 0.08 + r() * r() * 0.36), wood); g.add(m);
      return { m, a: V(x0 + r() * 1.1, 0.25 + r() * 0.85, z), v: V((r() - 0.4) * 1.6, 0.6 + r() * 1.6, 0.8 + r() * 3.0), tip: 0, roll: r() * 6, yaw: r() * 6.3, low: 0.008 };
    }).concat(this.leaves.flatMap((o) => o.boards));
    this.root.add(g);
  }
  _swing(t) {
    if (!this.wreck) return;
    const s = t - CAVE.hit; this.wreck.visible = s >= 0; if (s < 0) return;
    for (const { mesh, lean, roll } of this.leaves) {         // 위쪽 레일에 걸린 채 아래가 안으로 밀리고, 잠깐 부르르 떤다
      const k = 1 - Math.exp(-s * 14), q = 0.03 * Math.exp(-s * 6) * sin(s * 42);
      mesh.quaternion.copy(quat(-(lean * k + q), 0, roll * k + q * 0.3));
    }
    for (const { m, a, v, tip, roll = 0, yaw, low } of this.bits) {      // 날아가 바닥에 떨어지고 조금 미끄러진다
      const T1 = (v.y + sqrt(v.y ** 2 + 2 * G * (a.y - low))) / G, q = min(s, T1), sl = s > T1 ? 0.12 * (1 - Math.exp(-(s - T1) * 7)) : 0, k = q / T1;
      m.position.set(a.x + v.x * (q + sl), max(low, a.y + v.y * q - G * q * q / 2), a.z + v.z * (q + sl));
      m.quaternion.copy(quat(tip * k + roll * (1 - k), yaw * k, 0));
    }
  }
  // 구멍 앞에 서 있는가 (앉으라고 알려 줄 때)
  facing(pos, look) { return this.smashed && abs(pos.x - this.gate - 0.55) < 1 && abs(pos.z - this.side[1]) < 1.25 && look.z * Math.sign(this.side[1] - pos.z) > 0.5; }

  // ── 밀려나는 책상 ── 보가 미끄러져 들어가는 줄에 놓인 책상(과 그 위에 얹힌 의자)을 찾아 둔다. 앞의 것이 밀리다 뒤의 것에 닿으면 같이 밀린다
  _desks(scene, colliders) {
    const s = this.side[1], reach = (k) => abs(k.hx * sin(k.rot)) + abs(k.hz * cos(k.rot)); let back = null;
    this.desks = colliders.filter((k) => k.low && k !== this.blocks[1] && k.hx > 0 && abs(k.x - this.gate) < 0.35 && k.z > s + 0.8 && k.z < s + 2.7).sort((a, b) => a.z - b.z).map((k, i) => {
      const e = reach(k), gap = back === null ? 0 : max(0, k.z - e - back), d = { k, x: k.x, z: k.z, rot: k.rot, gap, edge: k.z - e, turn: i % 2 ? -0.3 : 0.45, side: i % 2 ? 0.1 : -0.06, parts: [] }; back = k.z + e; return d;
    });
    if (!this.desks.length) return;
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (!o.isInstancedMesh) return;
      for (let i = 0; i < o.count; i++) {
        const m = new THREE.Matrix4(); o.getMatrixAt(i, m); m.premultiply(o.matrixWorld); const e = m.elements;
        if (abs(e[13] - this.root.position.y) < 1.5) for (const d of this.desks) if (hypot(e[12] - d.x, e[14] - d.z) < 0.3) d.parts.push({ o, i, m, inv: o.matrixWorld.clone().invert() });
      }
    });
  }
  _shove(front) {                                            // front: 보의 앞머리가 와 있는 자리 (없으면 제자리로)
    let push = front === undefined ? 0 : max(0, front - (this.desks[0]?.edge ?? Infinity));
    for (const d of this.desks) {
      push = max(0, push - d.gap); if (d.push === push) continue; d.push = push;
      const a = d.turn * push, x = d.x + d.side * push, z = d.z + push; Object.assign(d.k, { x, z, rot: d.rot + a });
      const move = new THREE.Matrix4().makeTranslation(x, 0, z).multiply(new THREE.Matrix4().makeRotationY(a)).multiply(new THREE.Matrix4().makeTranslation(-d.x, 0, -d.z));
      for (const { o, i, m, inv } of d.parts) { o.setMatrixAt(i, _m.copy(inv).multiply(move).multiply(m)); o.instanceMatrix.needsUpdate = true; }
    }
  }

  // ── 먼지 ── 손전등 빛을 받는 흐릿한 판. 부딪힌 자리에서 부풀며 이쪽으로 밀려왔다가 옅어진다. 바닥에는 뽀얗게 가라앉은 자국이 남는다
  _dust() {
    const { r, area: a, side } = this, map = dustPuffTexture(), soft = (o) => new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 1, opacity: 0, ...o });
    this.textures = [this.M.concrete.map, map];
    this.puffs = Array.from({ length: 11 }, (_, i) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), soft({ color: 0x968f83 })), inside = i > 8;      // 둘은 교실 문 안쪽으로 퍼진다
      m.userData.soft = true; m.renderOrder = 5; m.receiveShadow = false;
      this.root.add(m);
      return { m, inside, t0: inside ? CAVE.hit + 0.05 : i < 3 ? 0.25 + i * 0.2 : CAVE.land + (i - 3) * 0.06, x: inside ? a.x1 + 0.9 : a.x1 - 0.7 + r() * 0.6, y: i < 3 ? 2.2 : 0.35 + r() * 1.3, z: inside ? side[1] + 0.3 : mix(side[0] + 0.5, side[1] - 0.5, (i % 6 + 0.5) / 6), go: inside ? 1.3 : i < 3 ? 0.3 : 1.6 + r() * 2.3, size: 1.1 + r() * 0.5, grow: 1.5 + r() * 1.1, dark: 0.62 + r() * 0.2, life: 3.6 + r() * 2.4, roll: r() * 6.3, spin: (r() - 0.5) * 0.3 };
    });
    const film = this.film = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2), soft({ color: 0x9c968b, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    film.userData.soft = true; film.renderOrder = 1; film.receiveShadow = true; film.scale.set(6.6, 1, 6.2); film.position.set(a.x1 + 0.1, 0.005, (side[0] + side[1]) / 2 + 0.4);
    this.root.add(film);
  }
  _puff(eye) {
    const { t } = this;
    this.film.material.opacity = 0.62 * ease(t, CAVE.land, 3.2); this.film.visible = t > CAVE.land;
    for (const p of this.puffs) {
      const s = t - p.t0, u = s / p.life, on = s > 0 && u < 1; p.m.visible = on; if (!on) continue;
      const far = 1 - Math.exp(-s * 1.1), size = p.size + p.grow * far * 1.25, { m } = p;
      m.position.set(p.x + (p.inside ? 0.2 : p.go) * far, p.y + 0.25 * far, p.z + (p.inside ? p.go * far : 0));
      _v.copy(eye); _v.y -= this.root.position.y; const near = _v.distanceTo(m.position);
      m.lookAt(eye); m.rotateZ(p.roll + p.spin * s); m.scale.setScalar(size);
      m.material.opacity = p.dark * ease(s, 0, 0.28) * (1 - ease(u, 0.3, 1)) * ease(near, 0.45, 1.5);      // 얼굴 앞까지 온 것은 옅어진다
    }
  }

  // 모은 조각을 재질마다 한 덩어리로
  _bake() {
    this.lumps = Object.entries(this.bins).map(([k, list]) => {
      const n = list.reduce((s, [, p]) => s + p.count, 0), P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2); let i = 0;
      for (const [g, p] of list) { p.at = i; P.set(g.attributes.position.array, i * 3); N.set(g.attributes.normal.array, i * 3); U.set(g.attributes.uv.array, i * 2); i += p.count; }
      const geo = new THREE.BufferGeometry(), set = (name, arr, s) => geo.setAttribute(name, new THREE.BufferAttribute(arr, s).setUsage(name === 'uv' ? THREE.StaticDrawUsage : THREE.DynamicDrawUsage));
      set('position', P.slice(), 3); set('normal', N.slice(), 3); set('uv', U, 2);
      geo.boundingSphere = new THREE.Sphere(V((this.area.x0 + this.area.x1) / 2 + 0.6, this.H / 2, (this.side[0] + this.side[1]) / 2), 5);
      const mesh = new THREE.Mesh(geo, this.M[k]); this.falling.add(mesh);
      return { geo, P, N, list: list.map(([, p]) => p) };
    });
    this.bins = null; this.late = null;
  }
  _pose(p, t) {                                              // t초의 자리를 _v, _q에
    if (p.path) { p.path.at(t, _v, _q); return; }
    const s = t - p.delay, { from: a, to: b } = p;
    if (s <= 0) { _v.copy(a.pos); _q.copy(a.rot); return; }
    const k = min(1, s / p.T1), u = s - p.T1, e = u < 0 ? k * 0.86 : 0.86 + 0.14 * ease(u, 0, p.T2 + 0.25);
    _v.lerpVectors(a.pos, b.pos, e);
    _v.y = u < 0 ? a.pos.y + p.up * s - G * s * s / 2 : b.pos.y + max(0, p.v * u - G * u * u / 2);
    _q.slerpQuaternions(a.rot, b.rot, e);
  }
  _move(all = false) {
    const { t } = this;
    for (const { geo, P, N, list } of this.lumps) {
      const pos = geo.attributes.position.array, nor = geo.attributes.normal.array; let dirty = false;
      for (const p of list) {
        if (!all && (p.done || (t < p.delay && !p.path))) continue;
        this._pose(p, t); p.done = t > p.end; dirty = true;
        const e = _m.compose(_v, _q, p.hidden && t < p.delay ? ONE.setScalar(1e-4) : ONE.setScalar(1)).elements, i0 = p.at * 3, i1 = i0 + p.count * 3;
        for (let i = i0; i < i1; i += 3) {
          let x = P[i], y = P[i + 1], z = P[i + 2];
          pos[i] = e[0] * x + e[4] * y + e[8] * z + e[12]; pos[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; pos[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
          x = N[i]; y = N[i + 1]; z = N[i + 2];
          nor[i] = e[0] * x + e[4] * y + e[8] * z; nor[i + 1] = e[1] * x + e[5] * y + e[9] * z; nor[i + 2] = e[2] * x + e[6] * y + e[10] * z;
        }
      }
      if (dirty) geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = true;
    }
  }

  get fallen() { return this.t >= 0; }
  // 멀쩡한 복도로
  reset() {
    this.t = -1; this.jolt = 0; this.crashed = this.smashed = false;
    for (const p of this.pieces) p.done = false;
    this.lid.visible = true; this.hollow.visible = this.mound.visible = this.falling.visible = this.film.visible = false;
    if (this.wreck) this.wreck.visible = false;
    for (const p of this.puffs) p.m.visible = false;
    for (const b of this.blocks) b.hx = -1;
    this._shove();
    this.door?.wreck?.(false);
  }
  // from: 플레이어 자리, speed: 이쪽(서쪽)으로 오는 빠르기 (m/s)
  approach(from, speed) { if (this.t < 0 && from.x - this.area.x1 < STAND + max(0, speed) * LEAD) this.start(); }
  start() {
    if (this.t >= 0) return;
    this.t = 0; this.lid.visible = false; this.hollow.visible = this.falling.visible = true;
    this.blocks[0].hx = this.blocks[0].on;
    this._move(true);
    this.onStart?.(_v.set((this.area.x0 + this.area.x1) / 2, this.root.position.y + this.H, (this.side[0] + this.side[1]) / 2));
  }
  // 흔들림의 세기 (0~1): 우르릉거리는 동안 잘게, 바닥을 칠 때와 문을 들이받을 때 크게
  get shake() {
    const { t } = this; if (t < 0 || t > 3.5) return 0;
    const hit = (at, k, d) => (t > at ? k * Math.exp(-(t - at) * d) : 0);
    return 0.22 * ease(t, 0, 0.2) * (1 - ease(t, 1.2, 3)) + hit(CAVE.land, 0.85, 3.4) + hit(CAVE.hit, 0.5, 5);
  }
  update(dt, eye) {
    if (this.t < 0 || this.t > CAVE.end) return;
    const t = this.t += dt, mid = (this.side[0] + this.side[1]) / 2;
    const k = ease(t, CAVE.land - 0.12, CAVE.land + 0.22); this.mound.visible = k > 0; this.mound.scale.y = max(0.01, k);
    this._move();
    if (!this.crashed && t >= CAVE.land) { this.crashed = true; this.onCrash?.(_v.set(this.area.x1 - 0.6, this.root.position.y + 0.6, mid)); }
    if (!this.smashed && t >= CAVE.hit) { this.smashed = true; for (const b of this.blocks) b.hx = b.on; this.door?.wreck?.(true); this.onSmash?.(_v.set(this.gate, this.root.position.y + 1, this.side[1])); }
    if (this.smashed && t < CAVE.hit + 1.2) this._shove(this.beam.nose(t));
    this._swing(t);
    this._puff(eye);
  }
}

// ── 조각 모양 ──
// 면이 향하는 쪽으로 납작하게 입힌 질감 좌표 (조각마다 다른 자리에서)
function project(geo, r) {
  if (geo.index) geo = geo.toNonIndexed();
  const p = geo.attributes.position, n = geo.attributes.normal, uv = new Float32Array(p.count * 2), a = r(), b = r(), S = 0.62;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), nx = abs(n.getX(i)), ny = abs(n.getY(i)), nz = abs(n.getZ(i));
    const [u, v] = ny >= nx && ny >= nz ? [x, z] : nx > nz ? [z, y] : [x, y]; uv[i * 2] = u * S + a; uv[i * 2 + 1] = v * S + b;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return geo;
}
const facet = (geo, r) => { geo = geo.index ? geo.toNonIndexed() : geo; geo.computeVertexNormals(); return project(geo, r); };
// 모난 덩어리: 상자의 꼭짓점을 제각각 밀어 깬다
function lump(r, w, h, d, seg = [2, 2, 2], rough = 0.16) {
  const geo = new THREE.BoxGeometry(w, h, d, ...seg), p = geo.attributes.position, moved = new Map(), m = min(w, h, d);
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join();
    if (!moved.has(key)) { const corner = (abs(p.getX(i)) > w * 0.49) + (abs(p.getY(i)) > h * 0.49) + (abs(p.getZ(i)) > d * 0.49), c = seg[2] > 2 ? 1 : corner === 3 ? 0.6 + r() * 0.25 : corner === 2 ? 0.82 + r() * 0.2 : 1; moved.set(key, [c, ...[0, 0, 0].map(() => (r() - 0.5) * 2 * rough * (seg[2] > 2 ? 1 : m))]); }
    const [c, x, y, z] = moved.get(key); p.setXYZ(i, p.getX(i) * c + x, p.getY(i) * c + y, p.getZ(i) * c + z);
  }
  return facet(geo, r);
}
// 넓적한 바닥판 조각: 가장자리가 깨진 다각형. 두께는 y
function plate(r, w, d, th, n = 7) {
  const pts = Array.from({ length: n }, (_, i) => { const a = (i + (r() - 0.5) * 0.5) / n * PI * 2, sq = 1 / max(abs(cos(a)), abs(sin(a))) ** 0.7, k = 0.78 + r() * 0.24; return new THREE.Vector2(cos(a) * sq * k * w / 2, sin(a) * sq * k * d / 2); });
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: th, bevelEnabled: false }), p = geo.attributes.position, off = new Map();
  for (let i = 0; i < p.count; i++) if (p.getZ(i) > th / 2) { const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)}`; if (!off.has(key)) off.set(key, 0.82 + r() * 0.2); const k = off.get(key); p.setXY(i, p.getX(i) * k, p.getY(i) * k); }      // 깨진 옆면은 비스듬하다
  return facet(geo.rotateX(-PI / 2).translate(0, -th / 2, 0), r);
}
// 판 가장자리에서 삐져나온 철근
function rods(r, w, d, n) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i + r() * 0.6) / n * PI * 2, x = cos(a), z = sin(a), l = 0.12 + r() * 0.34, b = (r() - 0.5) * 0.3, at = (k) => V(x * (w * 0.42 + l * k), b * k * k, z * (d * 0.42 + l * k));
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3([at(0), at(0.5), at(1)]), 5, 0.007, 5);
  });
}
