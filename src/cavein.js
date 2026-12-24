import * as THREE from 'three';
import { merge, tube, part } from './classroom.js';
import { rng } from './textures.js';
import { lump, plate, rods } from './debris.js';
import { Fall, V, quat, clamp, mix, ease, THICK } from './fall.js';

// 복도가 무너진다. 달려오는 플레이어의 눈앞에서 천장이 내려앉아 길을 막고, 같이 떨어진 보가 옆 교실(1-7)의 뒷문 아래쪽을 뚫고 들어간다. 문은 서 있고, 앉아야(C) 지나갈 수 있는 구멍만 생긴다
//   천장 타일이 먼저 우수수 떨어지고(0초~) → 위층 바닥이 통째로 쏟아지고(0.45초~) → 보가 잔해 위로 떨어져 문을 들이받고, 멈추지 않고 책상까지 밀어내며 교실 안으로 미끄러져 들어간다(hit) → 먼지가 이쪽으로 밀려온다
//   조각이 떨어지고 쌓이는 장치는 fall.js
// 좌표: 가로·세로는 월드, y는 바닥에서 높이. 문은 남쪽 벽에 있고 교실은 그 남쪽(+z)이다. 플레이어는 동쪽(+x)에서 달려온다
export const CAVE = { hit: 1.3, land: 0.98, end: 7 };      // 보가 문을 들이받는 때, 큰 덩어리가 바닥에 닿는 때, 다 멎는 때
const STAND = 1.5, LEAD = 1.2;                             // 다 무너졌을 때 플레이어가 잔해에서 이만큼(m) 떨어져 있게, 달리는 빠르기만큼(초) 미리 시작한다
const G = 9.8, TOP = 1.5;                                  // 잔해 더미의 높이
const { min, max, sin, cos, PI, abs, hypot, sqrt } = Math, _v = V(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();

export class CaveIn extends Fall {
  // area: 무너질 천장 { x0, x1, z0, z1 } (타일 칸에 맞춘 자리), side: 복도 양쪽 벽 [북, 남], Y: 바닥, H: 천장 높이, door: 부서질 문 (classroom.js의 interactable), exit: 달아나는 길 끝의 문. 무너지면 열려 있다 (그 전에는 잠겨 있어서 미리 들어가 볼 수 없다)
  constructor(scene, { area, side, Y, H, ceiling, colliders, door, exit }, { onStart, onCrash, onSmash } = {}) {
    const r = rng(4177);
    super({ area, Y, H, ceiling, colliders }, { r, landAt: CAVE.land, end: CAVE.end, reach: [[(area.x0 + area.x1) / 2 + 0.6, H / 2, (side[0] + side[1]) / 2], 5] });
    Object.assign(this, { side, door, exit, onStart, onCrash, onSmash });
    this.lid = this._lid(ceiling);
    this.hollow = this._hollow([[-1.2, 0.7, 0.42], [0.9, 0.3, 0.8]]);
    this.mound = this._mound();
    this._tiles({
      when: (i, n) => 0.02 + r() * 0.42 + 0.03 * abs(i - n / 2), hang: (i, j, n) => (i === n - 1 && (j === 1 || j === 4) || i === 0 && j === 2 ? 'x' : null),
      spot: (cx, cz) => { const out = r() < 0.42; return [out ? area.x1 + 0.2 + r() * r() * 1.5 : cx + (r() - 0.5) * 0.9, clamp(cz + (r() - 0.5) * 1.1, side[0] + 0.3, side[1] - 0.35)]; },      // out: 더미 앞바닥으로 튀어 나가는 것
    }); this._heavy(); this._beam(); this._small();
    this.falling = new THREE.Group(); this._bake();
    this._door();
    this._dust(11, (i) => {                                 // 뒤의 둘은 교실 문 안쪽으로 퍼진다
      const inside = i > 8, t0 = inside ? CAVE.hit + 0.05 : i < 3 ? 0.25 + i * 0.2 : CAVE.land + (i - 3) * 0.06, x = inside ? area.x1 + 0.9 : area.x1 - 0.7 + r() * 0.6, y = i < 3 ? 2.2 : 0.35 + r() * 1.3;
      const go = inside ? 1.3 : i < 3 ? 0.3 : 1.6 + r() * 2.3; return { t0, x, y, z: inside ? side[1] + 0.3 : mix(side[0] + 0.5, side[1] - 0.5, (i % 6 + 0.5) / 6), vx: inside ? 0.2 : go, vz: inside ? go : 0 };
    }, [area.x1 + 0.1, (side[0] + side[1]) / 2 + 0.4, 6.6, 6.2]);
    this._place(scene, this.lid, this.hollow, this.mound, this.falling);
    // 막는 자리: 잔해 더미, 문으로 뚫고 들어간 보, 문. 무너지기 전에는 꺼 둔다
    const w = area.x1 + 0.06, z0 = side[0] - 0.6, z1 = side[1] + 0.03;
    this.block((area.x0 + w) / 2, (z0 + z1) / 2, (w - area.x0) / 2, (z1 - z0) / 2); this.block(this.beam.to.x, this.beam.to.z, 0.17, 1.15, this.beam.yaw, { low: true });
    // 문: 구멍 옆에 남은 문짝은 늘 막고, 구멍 위는 서 있을 때만 막는다 (player.js의 crawl)
    const L = this.gate - 0.2, R = this.gate + 1.24, E = this.gate + 1.53, zd = side[1] + 0.05;
    this.block((R + E) / 2, zd, (E - R) / 2, 0.07); this.block((L + R) / 2, zd, (R - L) / 2, 0.07, 0, { crawl: true });
    this._desks(scene, colliders);
  }

  // ── 잔해 더미의 속 ── 울퉁불퉁한 언덕. 덩어리들이 쏟아질 때 먼지 속에서 솟고, 겉은 조각들이 덮는다. this.top: 조각을 얹을 때 쓰는 높이표
  _mound() {
    const { r, area: a } = this, [n, s] = this.side, x0 = a.x0 - 0.35, x1 = a.x1 + 0.45, NX = 34, NZ = 28;
    const form = (x, z) => {                                 // 가운데가 높고 플레이어 쪽(동)으로 가파르게 내려온다. 문 앞은 조금 낮다
      const foot = 0.22 + 0.2 * sin(z * 3.1 + 1) + 0.1 * sin(z * 7.3), e = clamp((x1 - foot - x) / 1.7, 0, 1), w = clamp((x - x0 - 0.2 - 0.2 * sin(z * 2.7)) / 1.5, 0, 1), k = e * (1.35 - 0.35 * e), q = sin(x * 5.1 + z * 2.3) * sin(z * 4.7 - x * 1.9) * 0.12;
      return max(0, TOP * k * (1 - (1 - w) ** 2) * (1 - 0.24 * ease(z, s - 1.4, s)) * (0.88 + 0.12 * cos((z - (n + s) / 2) * 1.2)) + q * k);
    };
    return this._heap({ x0, x1, z0: n, z1: s - 0.03 }, NX, NZ, form);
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
  // 멀쩡한 복도로
  reset() {
    super.reset(); this.crashed = this.smashed = false;
    if (this.wreck) this.wreck.visible = false;
    this._shove();
    this.door?.wreck?.(false); this.exit?.shut();
  }
  // from: 플레이어 자리, speed: 이쪽(서쪽)으로 오는 빠르기 (m/s)
  approach(from, speed) { if (this.t < 0 && from.x - this.area.x1 < STAND + max(0, speed) * LEAD) this.start(); }
  start() {
    if (this.t >= 0) return;
    this.blocks[0].hx = this.blocks[0].on;
    if (this.exit) { this.exit.slide(1); this.exit.enabled = false; }
    this.begin();
    this.tell('onStart', (this.area.x0 + this.area.x1) / 2, this.H, (this.side[0] + this.side[1]) / 2);
  }
  // 흔들림의 세기 (0~1): 우르릉거리는 동안 잘게, 바닥을 칠 때와 문을 들이받을 때 크게
  get shake() {
    const { t } = this; if (t < 0 || t > 3.5) return 0;
    const hit = (at, k, d) => (t > at ? k * Math.exp(-(t - at) * d) : 0);
    return 0.22 * ease(t, 0, 0.2) * (1 - ease(t, 1.2, 3)) + hit(CAVE.land, 0.85, 3.4) + hit(CAVE.hit, 0.5, 5);
  }
  update(dt, eye) {
    if (this.t < 0 || this.t > CAVE.end) return;
    const t = this.t += dt;
    if (!this.crashed && t >= CAVE.land) { this.crashed = true; this.tell('onCrash', this.area.x1 - 0.6, 0.6, (this.side[0] + this.side[1]) / 2); }
    if (!this.smashed && t >= CAVE.hit) { this.smashed = true; for (const b of this.blocks) b.hx = b.on; this.door?.wreck?.(true); this.tell('onSmash', this.gate, 1, this.side[1]); }
    if (this.smashed && t < CAVE.hit + 1.2) this._shove(this.beam.nose(t));
    this._swing(t);
    this.flow(eye);
  }
}
