import * as THREE from 'three';
import { merge } from './classroom.js';
import { rng } from './textures.js';
import { lump, plate, rods } from './debris.js';
import { Fall, V, quat, clamp, mix, ease } from './fall.js';

// 1-7 뒷문의 구멍이 막힌다. 플레이어가 기어서 다 넘어오고 나면, 복도 천장의 뚫린 데(cavein.js)에서 남은 덩어리들이 마저 쏟아져 문 앞을 메우고 일부는 구멍으로 밀려 들어온다. 이제 돌아갈 수 없다
//   조각이 떨어지고 쌓이는 장치는 fall.js. 좌표: 가로·세로는 월드, y는 바닥에서 높이. 복도는 문의 북쪽(-z), 교실은 남쪽(+z)
const LAND = 0.72, END = 5.5;
const PAST = 0.87, SOON = 0.9;                             // 문에서 이만큼(m) 들어왔거나, 문을 넘고 이만큼(초) 지났으면 무너진다
const { max, min, PI } = Math;

export class Plug extends Fall {
  // cave: 무너진 복도 (cavein.js). 문의 구멍은 gate-0.1 ~ gate+1.2, 높이 1.2쯤
  constructor(scene, cave, colliders, { onStart, onCrash } = {}) {
    const r = rng(907), door = cave.side[1], g = cave.gate, { x1, z0, z1 } = cave.area, { H } = cave;
    super({ area: cave.area, Y: cave.root.position.y, H, ceiling: cave.M.tile, colliders }, { r, landAt: LAND + 0.16, end: END, reach: [[g + 0.4, 1.3, door - 0.3], 4] });
    Object.assign(this, { door, gate: g, onStart, onCrash }); this.lid = new THREE.Group(); this.hollow = new THREE.Group();

    // 더미의 속: 문 앞에 1.5 m쯤 쌓인다. 구멍 자리는 문짝 두께만큼 메운다
    const IN = 0.62, L = g - 0.08, R = g + 1.17, hole = (x, k) => min(1, (x - L + k) / 0.22, (R + k - x) / 0.28);
    this.mound = this._heap({ x0: x1 - 0.1, x1: g + 1.78, z0: door - 1.6, z1: door + 0.26 }, 34, 30, (x, z) => (z < door ? 1.52 * ease(z, door - 1.55, door - 0.3) ** 0.8 * ease(x, g + 1.72, g + 1.1) * (0.94 + 0.06 * Math.sin(x * 7 + z * 4)) : x < L || x > R ? 0 : 1.14 * (1 - ease(z, door + 0.06, door + 0.24)) * (0.55 + 0.45 * hole(x, 0))));

    const above = (x, z) => ({ pos: V(clamp(x - 0.9 - r() * 0.6, x1 - 1.5, x1 - 0.25), H + 0.3 + r() * 0.45, clamp(z - 0.2 - r() * 0.5, z0 + 0.3, z1 - 0.3)), rot: quat((r() - 0.5) * 0.9, r() * 6.3, (r() - 0.5) * 0.9) });
    const drop = (geo, x, z, rad, thick, o = {}) => this.put('concrete', geo, o.from || above(x, z), this.lay(x, z, rad, thick, o), { delay: r() * 0.26, hop: 0.01 + r() * 0.04, ...o });
    const chunk = (x, z, q, o) => drop(lump(r, q * (1 + r() * 0.6), q * (0.6 + r() * 0.4), q), x, z, q * 0.5, q * 0.6, { tilt: 0.5, ...o });
    for (let i = 0; i < 30; i++) chunk(mix(g - 0.25, g + 1.5, r()), door - 0.18 - r() ** 1.3 * 1.3, 0.14 + r() * r() * 0.3);
    for (const [u, d, w, h] of [[0.1, 0.5, 0.75, 0.6], [0.75, 0.42, 0.8, 0.55], [1.15, 0.7, 0.6, 0.6], [0.45, 0.95, 0.9, 0.7]]) drop(plate(r, w, h, 0.13), g + u, door - d, 0.24, 0.13);
    // 구멍 위쪽 틈을 가리는 큰 판: 문 뒤에 기대선다
    const lean = [{ pos: V(x1 - 0.7, H + 0.4, door - 1.3), rot: quat(0.2, 0.4, 0.2) }, { pos: V(g + 0.62, 1.13, door - 0.24), rot: quat(PI / 2 - 0.22, 0.06, 0.05) }], late = { delay: 0.2, hop: 0.02 };
    this.put('concrete', plate(r, 1.35, 0.95, 0.12, 9), ...lean, late); this.put('metal', merge(rods(r, 1.35, 0.95, 6)), ...lean, late);
    const crumb = (q, from, x, z, o) => this.put('crumb', new THREE.BoxGeometry(q * 1.3, q * 0.7, q), from, { pos: V(x, this.height(x, z) + q * 0.35, z), rot: quat(0, r() * 6.3, 0) }, { hop: 0.02 + r() * 0.06, hidden: true, ...o }), bit = () => 0.014 + r() * r() * 0.05;
    for (let i = 0; i < 18; i++) { const x = mix(g, g + 1.1, r()), z = door - 0.2 - r() * 1.9; crumb(bit(), above(x, z), x, z, { delay: r() * 0.5 }); }
    // 구멍으로 밀려 들어온 것: 비탈이 통째로 미끄러져 나오고(tongue), 그 위로 덩어리와 부스러기가 굴러 내린다
    this.tongue = this._heap({ x0: L - 0.16, x1: R + 0.16, z0: door - 0.1, z1: door + IN + 0.06 }, 24, 14, (x, z) => { const u = max(0, (z - door) / IN), k = u < 0.2 ? 0 : 0.12; return x < L - k || x > R + k || u > 1 ? 0 : 1.1 * (1 - u) ** 1.25 * (0.55 + 0.45 * hole(x, k)); });
    const mouth = (x) => ({ pos: V(mix(x, g + 0.55, 0.4), 0.8 + r() * 0.25, door - 0.12), rot: quat(r() * 3, r() * 3, r() * 3) });
    for (let i = 0; i < 15; i++) { const q = 0.1 + r() * 0.17, x = mix(L + 0.12, R - 0.12, r()), z = door + 0.12 + r() * 0.5; drop(lump(r, q * (1 + r() * 0.6), q * (0.6 + r() * 0.4), q), x, z, q * 0.5, q * 0.6, { tilt: 0.5, from: mouth(x), hidden: true, delay: LAND + 0.05 + r() * 0.3 }); }
    for (let i = 0; i < 28; i++) { const x = mix(g, g + 1.1, r()) + (r() - 0.5) * 0.5, z = door + 0.15 + r() ** 1.4 * 1.5; crumb(bit(), mouth(x), x, z, { delay: LAND + r() * 0.45, up: r() * 0.9 }); }
    this.falling = new THREE.Group(); this._bake();
    this._dust(6, (i) => { const inside = i < 3, out = 0.7 + r() * 0.8; return { t0: LAND - 0.1 + i * 0.05, x: g + 0.2 + r() * 0.7, y: 0.45 + r() * 0.5, z: door + (inside ? 0.2 : -0.5), vx: (r() - 0.4) * 0.6, vz: inside ? out : -out }; }, [g + 0.55, door + 0.3, 2.6, 2.6]);
    this._place(scene, this.lid, this.hollow, this.mound, this.tongue, this.falling);
    this.block(g + 0.55, door + 0.05, 1, 0.12);                                                          // 문
    this.inner = this.block((L + R) / 2, door + 0.3, (R - L) / 2 - 0.05, 0.22, 0, { low: true });        // 구멍 안쪽의 비탈
  }
  reset() { super.reset(); this.tongue.visible = false; this.crashed = false; this.over = 0; }
  // 넘어온 플레이어의 자리 (inside: 1-7 안에 있는가)
  approach(pos, inside, dt) {
    if (this.t >= 0) { if (this.inner.hx < 0 && pos.z > this.door + 0.73) this.inner.hx = this.inner.on; return; }      // 비탈에 걸쳐 서 있으면 비켜난 다음에 막는다
    const d = pos.z - this.door; if (!inside || d < 0.4) return;
    this.over += dt; if (d > PAST || this.over > SOON) this.start();
  }
  start() { if (this.t >= 0) return; this.begin(); this.blocks[0].hx = this.blocks[0].on; this.tell('onStart', this.gate, this.H, this.door - 0.8); }
  finish(eye) { super.finish(eye); this.inner.hx = this.inner.on; }
  get shake() { const { t } = this; return t < LAND || t > 2.5 ? 0 : 0.42 * Math.exp(-(t - LAND) * 4); }
  update(dt, eye) {
    if (this.t < 0 || this.t > END) return;
    this.t += dt; if (!this.crashed && this.t >= LAND) { this.crashed = true; this.tell('onCrash', this.gate + 0.5, 0.8, this.door - 0.3); }
    const k = ease(this.t, LAND, LAND + 0.45); this.tongue.visible = k > 0; this.tongue.position.z = -0.66 * (1 - k); this.tongue.scale.y = mix(0.75, 1, k);
    this.flow(eye);
  }
}
