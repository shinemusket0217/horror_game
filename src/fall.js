import * as THREE from 'three';
import { merge, tube, part } from './classroom.js';
import { concreteTexture, dustPuffTexture } from './textures.js';
import { project } from './debris.js';

// 천장이 무너지는 장면의 공용 장치 (cavein.js, pillarfall.js, wallfall.js가 이어받는다)
//   떨어지는 조각은 저마다 '처음 자리'와 '끝난 자리'가 정해져 있고, 그 사이를 중력대로 떨어져 한 번 튀고 멎는다. 같은 재질끼리 한 덩어리로 그리고, 움직이는 동안만 꼭짓점을 옮긴다
// 좌표: 가로·세로는 월드, y는 바닥에서 높이
const G = 9.8, CELL = 0.6;                                  // 천장 타일 한 칸
export const THICK = 0.014;                                 // 천장 타일의 두께
const { min, max, sin, cos, PI, sqrt, abs, hypot, floor } = Math;
export const clamp = (v, a, b) => min(b, max(a, v)), mix = (a, b, k) => a + (b - a) * k;
export const ease = (t, a, b) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), quat = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
const _v = V(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), ONE = V(1, 1, 1), UP = V(0, 1, 0), X = V(1, 0, 0), Z = V(0, 0, 1);

// 재질과 질감은 무너지는 곳마다 같은 것을 쓴다
let shared = null;
const stuff = (tile) => {
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.95, ...o });
  return shared ||= { puff: dustPuffTexture(), M: { concrete: std({ map: concreteTexture() }), tile, metal: std({ color: 0x5a4034, roughness: 0.75 }), steel: std({ color: 0x84857f, roughness: 0.55, metalness: 0.3 }), crumb: std({ color: 0xa8a49a }), dark: std({ color: 0x1d1c1a, roughness: 1 }) } };
};

export class Fall {
  // area: 무너질 천장 { x0, x1, z0, z1 } (타일 칸에 맞춘 자리), Y: 바닥, H: 천장 높이, r: 난수, landAt: 큰 덩어리가 바닥에 닿는 때, end: 다 멎는 때, reach: 조각들이 다 들어오는 [가운데, 반지름]
  constructor({ area, Y, H, ceiling, colliders }, { r, landAt, end, reach }) {
    const { M, puff } = stuff(ceiling);
    Object.assign(this, { area, H, r, landAt, end, reach, M, puffMap: puff, textures: [M.concrete.map, puff], bins: {}, pieces: [], blocks: [], colliders, t: -1, mute: false });
    this.root = new THREE.Group(); this.root.position.y = Y; this.root.userData.dynamic = true;
  }
  // 막는 자리. 무너지기 전에는 꺼 둔다
  block(x, z, hx, hz, rot = 0, o = {}) { const k = { x, z, hx: -1, hz, rot, on: hx, ...o }; this.colliders.push(k); this.blocks.push(k); return k; }
  // 다 만든 것을 장면에 넣는다
  _place(scene, ...parts) {
    this.root.add(...parts);
    this.root.traverse((o) => { if (o.isMesh && !o.userData.soft) o.castShadow = o.receiveShadow = true; });
    this.lid.castShadow = false;
    scene.add(this.root);
  }
  tell(name, x, y, z) { if (!this.mute) this[name]?.(V(x, this.root.position.y + y, z)); }

  // ── 무너지기 전의 천장 ── 구멍을 천장과 같은 재질, 같은 무늬로 메운 판 (falltile.js와 같은 방법)
  _lid(ceiling) {
    const { x0, x1, z0, z1 } = this.area, e = 0.004, geo = new THREE.PlaneGeometry(x1 - x0 + e * 2, z1 - z0 + e * 2).rotateX(PI / 2).translate((x0 + x1) / 2, this.H - 0.001, (z0 + z1) / 2), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) geo.attributes.uv.setXY(i, p.getX(i), p.getZ(i));
    const front = ceiling.clone(); Object.assign(front, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -16 });
    return new THREE.Mesh(geo, front);
  }

  // ── 뚫린 천장 속 ── 끊어진 위층 바닥판과 휘어 늘어진 철근, 그 위는 캄캄한 빈 곳
  // pipes: 배관마다 [가운데에서 z로 떨어진 거리, 왼쪽에 남은 길이, 오른쪽에 남은 길이]
  _hollow(pipes) {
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
    g.add(new THREE.Mesh(merge(pipes.flatMap(([z, l, q]) => [pipe(cz + z, x0, x0 + l), pipe(cz + z, x1 - q, x1)])), M.steel));
    return g;
  }

  // ── 잔해 더미의 속 ── 울퉁불퉁한 언덕. 덩어리들이 쏟아질 때 먼지 속에서 솟고, 겉은 조각들이 덮는다. form(x, z): 높이. this.top: 조각을 얹을 때 쓰는 높이표
  _heap(box, NX, NZ, form, C = 0.1) {
    const { r } = this, { x0, x1, z0, z1 } = box, h = [], pos = [], at = (i, j) => h[i * (NZ + 1) + j];
    for (let i = 0; i <= NX; i++) for (let j = 0; j <= NZ; j++) { const x = mix(x0, x1, i / NX), z = mix(z0, z1, j / NZ); h.push([x, form(x, z) + (i && i < NX && form(x, z) > 0.02 ? (r() - 0.4) * 0.17 : -0.03), z]); }
    for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) for (const [p, q] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) pos.push(...at(i + p, j + q));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    Object.assign(this, { C, top: new Map(), form, box });
    return new THREE.Mesh(project(g, r), this.M.concrete);
  }
  height(x, z) { const { x0, x1, z0, z1 } = this.box; return max(this.top.get(floor(x / this.C) * 1e4 + floor(z / this.C)) || 0, x > x0 && x < x1 && z > z0 && z < z1 ? this.form(x, z) : 0); }
  raise(x, z, h) { const k = floor(x / this.C) * 1e4 + floor(z / this.C); this.top.set(k, max(this.top.get(k) || 0, h)); }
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
  // when(i, 줄 수): 떨어지기 시작하는 때, hang(i, j, 줄 수): 걸려 늘어지는 자리, spot(cx, cz): 떨어진 조각이 놓일 [x, z]
  _tiles({ when, hang, spot }) {
    const { r, H } = this, { x0, z0 } = this.area, nx = Math.round((this.area.x1 - x0) / CELL), nz = Math.round((this.area.z1 - z0) / CELL), S = CELL / 2 - 0.004;
    this.late = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const cx = x0 + (i + 0.5) * CELL, cz = z0 + (j + 0.5) * CELL, delay = when(i, nx, cx);
      const slab = (poly) => {
        const c = poly.reduce((s, [x, z]) => [s[0] + x / poly.length, s[1] + z / poly.length], [0, 0]);
        const geo = new THREE.ExtrudeGeometry(new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x - c[0], z - c[1]))), { depth: THICK, bevelEnabled: false }).rotateX(PI / 2).translate(0, THICK / 2, 0), p = geo.attributes.position;
        for (let k = 0; k < p.count; k++) geo.attributes.uv.setXY(k, p.getX(k) + c[0] + cx, p.getZ(k) + c[1] + cz);
        return [geo, V(cx + c[0], H + THICK / 2, cz + c[1])];
      };
      const side = hang(i, j, nx, nz);                       // 'x' 또는 'z': 그쪽 가장자리에 걸린다
      if (side) {                                            // 바깥쪽 모서리에 매달려 흔들린다
        const [geo, pos] = slab([[-S, -S], [S, -S], [S, S], [-S, S]]), s = (side === 'z' ? j : i) ? 1 : -1, A = 0.95 + r() * 0.35;
        this.put('tile', geo, { pos, rot: quat(0, 0, 0) }, { pos, rot: quat(0, 0, 0) }, { path: { end: this.end, at: (t, p, q) => {
          const u = max(0, t - delay), a = A * (1 - Math.exp(-u * 1.5) * cos(u * 6.5)) + 0.03 * Math.exp(-u * 0.6) * sin(u * 5);
          const k = s * S * (1 - cos(a)); p.set(pos.x, pos.y - S * sin(a), pos.z); p[side] += k; if (side === 'z') q.setFromAxisAngle(X, -s * a); else q.setFromAxisAngle(Z, s * a);
        } } });
        continue;
      }
      const cut = [-S, -0.12, 0.1, S].map((u, k) => [u, (k % 2 ? 0.07 : -0.05) + (r() - 0.5) * 0.12]), turn = r() < 0.5, fix = (l) => (turn ? l.map(([x, z]) => [-z, x]) : l);
      for (const poly of [[...cut, [S, S], [-S, S]], [[-S, -S], [S, -S], ...cut.slice().reverse()]]) {
        const [geo, pos] = slab(fix(poly));
        this.late.push([geo, pos, spot(cx, cz), delay + r() * 0.08]);
      }
    }
  }

  // ── 먼지 ── 손전등 빛을 받는 흐릿한 판. 부딪힌 자리에서 부풀며 밀려왔다가 옅어진다. 바닥에는 뽀얗게 가라앉은 자국이 남는다
  // spec(i): { t0: 피어나는 때, x, y, z, vx, vz: 밀려가는 쪽 }, film: 바닥 자국 [가운데 x, z, 너비, 깊이]
  _dust(n, spec, [fx, fz, fw, fd]) {
    const { r } = this, soft = (o) => new THREE.MeshStandardMaterial({ map: this.puffMap, transparent: true, depthWrite: false, roughness: 1, opacity: 0, ...o });
    this.puffs = Array.from({ length: n }, (_, i) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), soft({ color: 0x968f83 }));
      m.userData.soft = true; m.renderOrder = 5; m.receiveShadow = false;
      this.root.add(m);
      return { m, ...spec(i), size: 1.1 + r() * 0.5, grow: 1.5 + r() * 1.1, dark: 0.62 + r() * 0.2, life: 3.6 + r() * 2.4, roll: r() * 6.3, spin: (r() - 0.5) * 0.3 };
    });
    const film = this.film = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2), soft({ color: 0x9c968b, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    film.userData.soft = true; film.renderOrder = 1; film.receiveShadow = true; film.scale.set(fw, 1, fd); film.position.set(fx, 0.005, fz);
    this.root.add(film);
  }
  _puff(eye) {
    const { t } = this;
    this.film.material.opacity = 0.62 * ease(t, this.landAt, 3.2); this.film.visible = t > this.landAt;
    for (const p of this.puffs) {
      const s = t - p.t0, u = s / p.life, on = s > 0 && u < 1; p.m.visible = on; if (!on) continue;
      const far = 1 - Math.exp(-s * 1.1), size = p.size + p.grow * far * 1.25, { m } = p;
      m.position.set(p.x + p.vx * far, p.y + 0.25 * far, p.z + p.vz * far);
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
      geo.boundingSphere = new THREE.Sphere(V(...this.reach[0]), this.reach[1]);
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
  // 멀쩡한 천장으로
  reset() {
    this.t = -1;
    for (const p of this.pieces) p.done = false;
    this.lid.visible = true; this.hollow.visible = this.mound.visible = this.falling.visible = this.film.visible = false;
    for (const p of this.puffs) p.m.visible = false;
    for (const b of this.blocks) b.hx = -1;
  }
  // 무너지기 시작. 겉 천장이 사라지고 조각들이 그 자리에 놓인다
  begin() { this.t = 0; this.lid.visible = false; this.hollow.visible = this.falling.visible = true; this._move(true); }
  // 더미가 솟고 조각과 먼지가 움직인다
  flow(eye) {
    const k = ease(this.t, this.landAt - 0.12, this.landAt + 0.22); this.mound.visible = k > 0; this.mound.scale.y = max(0.01, k);
    this._move(); this._puff(eye);
  }
  // 소리 없이 곧장 다 무너진 뒤로 (장면 보기)
  finish(eye) { this.mute = true; this.start(); while (this.t <= this.end) this.update(0.1, eye); this.mute = false; }
}
