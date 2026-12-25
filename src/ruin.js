import * as THREE from 'three';
import { TEX as T, merge, part, tube, matrix } from './classroom.js';
import { rng } from './textures.js';
import { lump, plate, rods, project } from './debris.js';

// 달아나는 길이 되는 교실(1-7)과, 옆 교실(1-6)로 뚫린 벽. 뒷문 구멍(cavein.js)으로 들어와 동쪽 벽을 따라 내려갔다가, 끝에서 돌아 대각선으로 가로질러 벽 구멍으로 나간다
//   내려앉은 천장이 책상 더미 위에 걸쳐 가운데를 세로로 막고, 앞문은 교탁과 책상으로 막혀 있다. 나머지 책상은 지나갈 자리를 비우고 흩어 놓는다
// 자리는 교실 가운데에서 잰 (u, v): u는 동쪽(뒷벽 쪽), v는 남쪽(창 쪽). 교실의 지역 좌표로는 x = -v, z = u
const { min, max, sin, cos, PI, abs } = Math, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const FRAME = new THREE.Matrix4().makeRotationY(-PI / 2);      // (u, 높이, v) → 지역 좌표
const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.95, ...o });
const kinds = () => ({ concrete: std({ map: T.concreteTexture() }), rust: std({ color: 0x5a4034, roughness: 0.75 }), dark: std({ color: 0x1d1c1a, roughness: 1 }) });

// ── 뚫린 벽 ── 구멍의 가장자리: 가운데에서 남쪽(+)·북쪽(-)으로, 바닥에서 높이. 북쪽 바닥에서 올라가 남쪽 바닥으로 내려온다
const EDGE = [[-0.6, 0], [-0.63, 0.34], [-0.56, 0.41], [-0.58, 0.77], [-0.64, 0.93], [-0.57, 1.02], [-0.53, 1.36], [-0.44, 1.42], [-0.43, 1.58], [-0.3, 1.74], [-0.24, 1.72], [-0.15, 1.88], [0.04, 1.95], [0.16, 1.9], [0.2, 1.78], [0.37, 1.72], [0.42, 1.55], [0.54, 1.46], [0.55, 1.15], [0.62, 1.06], [0.6, 0.71], [0.55, 0.62], [0.58, 0.3], [0.65, 0.2], [0.62, 0]];
const PASS = 0.53;                                           // 몸이 지나갈 수 있는 반너비

// 교실 쪽 벽면. 구멍 둘레는 페인트가 떨어져 콘크리트가 드러난다. x: 구멍 가운데의 지역 좌표
export function breachWall({ M, add, colliders, H, wall, x, x0, x1, z0, z1 }) {
  const f = wall === 'front' ? 1 : -1, z = f > 0 ? z1 : z0, edge = EDGE.map(([d, y]) => [x - d, y]), K = kinds(), r = rng(611);
  const face = (poly, off, mat, scale) => {                  // 안쪽을 바라보는 평면. 질감은 옆의 벽과 이어진다 (classroom.js의 boxUV와 같은 좌표)
    const g = new THREE.ShapeGeometry(new THREE.Shape(poly.map(([a, y]) => new THREE.Vector2(a * f, y)))), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - (f > 0 ? x0 : -x1)) / scale, p.getY(i) / scale);
    if (f < 0) g.rotateY(PI);
    const m = new THREE.Mesh(g.translate(0, 0, z + f * off), mat); add(m); return m;
  };
  face([[x0, 0], ...edge.slice().reverse(), [x1, 0], [x1, H], [x0, H]], 0, M.paint, 4);
  const lip = EDGE.map(([d, y], i) => { const k = 0.05 + r() * 0.13, a = Math.atan2(y - 0.9, d); return [x - d - cos(a) * k, i && i < EDGE.length - 1 ? max(0.02, y + sin(a) * k) : 0]; });
  const rim = EDGE.map(([d, y], i) => { const a = Math.atan2(y - 0.9, d); return [x - d + cos(a) * 0.008, i && i < EDGE.length - 1 ? y - sin(a) * 0.008 : 0]; });      // 속면(breachTunnel)의 끝을 조금 덮어 틈이 비치지 않게
  face([...rim.slice().reverse(), ...lip], 0.004, K.concrete, 1.6);
  for (const [a, b] of [[x0, x - PASS], [x + PASS, x1]]) colliders.push({ x: (a + b) / 2, z: (z0 + z1) / 2, hx: (b - a) / 2, hz: (z1 - z0) / 2, rot: 0, low: false });
}

// 두 교실 벽 사이의 속: 부서진 콘크리트, 삐져나온 철근, 1-7 쪽으로 쏟아진 조각. x0, x1: 두 교실의 벽 안쪽 면, z: 구멍 가운데 (월드 좌표)
export function breachTunnel(parent, { x0, x1, z, Y, colliders }) {
  const K = kinds(), r = rng(733), g = new THREE.Group(), rings = [x0 - 0.002, x0 + 0.13, mid(0.36), mid(0.62), x1 - 0.13, x1 + 0.002];
  function mid(k) { return x0 + (x1 - x0) * k; }
  g.position.y = Y;
  const rows = rings.map((x, j) => EDGE.map(([d, y], i) => {
    if (!j || j === rings.length - 1) return [x, y, z + d];
    const k = (0.4 + 0.6 * r()) * 0.075, a = Math.atan2(y - 0.9, d); return [x + (r() - 0.5) * 0.08, i && i < EDGE.length - 1 ? max(0, y + sin(a) * k) : 0, z + d + cos(a) * k];
  })), pos = [];
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < EDGE.length - 1; i++) { const a = rows[j][i], b = rows[j][i + 1], c = rows[j + 1][i + 1], d = rows[j + 1][i]; pos.push(...a, ...c, ...b, ...a, ...d, ...c); }
  const sleeve = new THREE.BufferGeometry(); sleeve.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sleeve.computeVertexNormals();
  const solid = [project(sleeve, r), project(new THREE.BoxGeometry(x1 - x0 + 0.24, 0.02, 1.34).translate((x0 + x1) / 2, -0.004, z).toNonIndexed(), r)], bars = [];
  const at = (geo, x, y, zz, a = 0, b = 0, c = 0) => geo.applyMatrix4(matrix(x, y, zz, a, b, c));
  for (let i = 0; i < 46; i++) {                             // 조각: 벽 밑 양옆에 많고, 지나갈 가운데에는 납작한 것만
    const out = r() < 0.72, far = r() * r(), x = out ? x1 - 0.15 + far * 1.5 : x0 + 0.2 - far * 0.9, side = r() < 0.5 ? -1 : 1, edge = r() < 0.6, q = edge ? 0.07 + r() * 0.17 : 0.03 + r() * 0.06, zz = z + (edge ? side * (0.42 + r() * 0.3 + far * 0.35) : (r() - 0.5) * (0.9 + far));
    solid.push(at(lump(r, q * (1 + r() * 0.7), q * (0.6 + r() * 0.3), q), x, q * 0.26, zz, (r() - 0.5) * 0.5, r() * 6.3, (r() - 0.5) * 0.5));
  }
  for (const [x, y, zz, a, b, c, w, d] of [[x1 + 0.35, 0.07, z + 0.72, 0.08, 0.5, -0.1, 0.62, 0.42], [x1 + 0.12, 0.2, z - 0.72, -0.75, 0.2, 0.1, 0.5, 0.45], [x1 + 0.95, 0.05, z + 0.35, 0.03, 1.4, 0.02, 0.4, 0.3], [x0 - 0.3, 0.06, z - 0.7, 0.05, 0.9, 0.08, 0.45, 0.34]]) solid.push(at(plate(r, w, d, 0.09), x, y, zz, a, b, c));
  for (const i of [6, 8, 10, 12, 13, 15, 17, 19]) {          // 끊어진 철근: 윗부분과 옆에서 안으로 휘어 나온다
    const [d, y] = EDGE[i], a = Math.atan2(y - 1, d), l = 0.1 + r() * 0.14, x = mid(0.25 + r() * 0.5), q = (k, s) => V(x + (r() - 0.5) * 0.05, y + sin(a) * 0.05 - (sin(a) * l + 0.07 * s * s) * k, z + d + cos(a) * 0.05 - cos(a) * l * k);
    bars.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([q(0, 0), q(0.55, 0.6), q(1, 1)]), 6, 0.008, 5));
  }
  for (const [geo, mat] of [[merge(solid), K.concrete], [merge(bars), K.rust]]) { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; g.add(m); }
  parent.updateMatrixWorld(true); g.applyMatrix4(parent.matrixWorld.clone().invert()); parent.add(g);
  for (const s of [-1, 1]) colliders.push({ x: (x0 + x1) / 2, z: z + s * (PASS + 0.1), hx: (x1 - x0) / 2, hz: 0.1, rot: 0, low: false });
}

// 벽이 뚫리면서 부러진 판: x가 cut보다 큰 쪽이 뜯겨 나갔다. dir: 바라보는 쪽(z)
export function brokenBoard({ add, M, z, dir, box: [x0, x1, y0, y1], cut, mat }) {
  const jag = [[0, 0], [-0.02, 0.22], [-0.09, 0.27], [-0.06, 0.55], [0.03, 0.62], [-0.04, 0.8], [-0.16, 0.87], [-0.13, 1]].map(([d, k]) => [cut + d, y0 + (y1 - y0) * k]);
  const shape = (e) => new THREE.Shape([[x0 + e, y0 + e], ...jag.map(([a, b]) => [a - e * 0.3, min(y1 - e, max(y0 + e, b))]), [x0 + e, y1 - e]].map(([a, b]) => new THREE.Vector2(a * dir, b)));
  const back = new THREE.ExtrudeGeometry(shape(0), { depth: 0.03, bevelEnabled: false }), front = new THREE.ShapeGeometry(shape(0.03)), p = front.attributes.position, uv = front.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - min(x0 * dir, x1 * dir)) / (x1 - x0), (p.getY(i) - y0) / (y1 - y0));
  for (const [g, m, off] of [[back, M.alu, 0], [front, mat, 0.032]]) { if (dir < 0) g.rotateY(PI); add(new THREE.Mesh(g.translate(0, 0, z + dir * off), m)); }
}

// 앞벽의 칠판과 게시판: 칠판은 구멍 자리에서 부러져 조각이 벽에 기대 있고, 게시판은 떨어져 바닥에 서 있다. x: 구멍 가운데, z: 앞벽
export function ruinBoards({ M, T, add, x, z }) {
  const chalk = std({ map: T.chalkboardTexture(), roughness: 0.85 });
  brokenBoard({ add, M, z, dir: 1, box: [-0.55, 2.05, 0.9, 2.05], cut: x - 0.72, mat: chalk });
  const lean = (geo, mat, px, py, pz, rx, rz) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.rotation.set(rx, 0, rz, 'XYZ'); add(m); };
  const bit = new THREE.Shape([[-0.36, -0.5], [0.3, -0.44], [0.38, -0.1], [0.27, 0.12], [0.34, 0.42], [-0.1, 0.53], [-0.2, 0.3], [-0.41, 0.14]].map(([a, b]) => new THREE.Vector2(a, b)));
  const geo = new THREE.ExtrudeGeometry(bit, { depth: 0.03, bevelEnabled: false }), p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, 0.75 + p.getX(i) / 2.6, 0.5 + p.getY(i) / 1.15);
  lean(geo, chalk, 0.52, 0.49, z + 0.29, -0.42, 0.12);
  const board = new THREE.Group();
  for (const [g, m, o] of [[new THREE.BoxGeometry(1.0, 0.86, 0.03), M.alu, 0], [new THREE.PlaneGeometry(0.94, 0.8), std({ map: T.bulletinTexture(), roughness: 0.85 }), 0.0165]]) { const k = new THREE.Mesh(g.translate(0, 0, o), m); k.castShadow = k.receiveShadow = true; board.add(k); }
  board.position.set(3.18, 0.44, z + 0.24); board.rotation.set(-0.27, 0, -0.03); add(board);
}

// ── 천장 ── u, v로 잰 네모만큼 내려앉았다. 나머지 천장은 다른 교실과 똑같은 타일 자리
const HOLE = { u0: 1.2, u1: 3.0, v0: -2.5, v1: 1.7 };
// 괴물이 뚫고 나올 자리 (hunt.js의 SPOT). 그때까지는 타일로 막혀 있어 다른 천장과 똑같다. 벽 구멍 바로 앞이다. 타일은 'ruinLid'로 찾아서 spill.js가 떨어뜨린다
const BURST = { u0: -4.2, u1: -2.4, v0: -0.7, v1: 0.5 };
const tiled = (geo, u, v) => { const p = geo.attributes.position, uv = geo.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, u(p, i), v(p, i)); return geo; };
export function ruinCeiling({ scene, M, add, H }) {
  const K = kinds(), r = rng(271), root = new THREE.Group(), { u0, u1, v0, v1 } = HOLE; root.applyMatrix4(FRAME); scene.add(root);
  // 지역 좌표로: x -4.7..4.6, z -4.8..4.8 (타일 무늬 1.2 m가 -4.7, -4.8에서 시작한다)
  for (const [a0, a1, b0, b1] of [[-4.7, 4.6, -4.8, BURST.u0], [-4.7, 4.6, BURST.u1, u0], [-4.7, 4.6, u1, 4.8], ...[HOLE, BURST].flatMap((h) => [[-4.7, -h.v1, h.u0, h.u1], [-h.v0, 4.6, h.u0, h.u1]])]) add(new THREE.Mesh(tiled(new THREE.BoxGeometry(a1 - a0, 0.12, b1 - b0).translate((a0 + a1) / 2, H + 0.06, (b0 + b1) / 2), (p, i) => (p.getX(i) + 4.7) / 1.2, (p, i) => (p.getZ(i) + 4.8) / 1.2), M.ceiling));
  const put = (geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; root.add(m); return m; };
  // 천장 속: 위층 바닥판과 보, 배관, 끊어진 전선
  const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, w = u1 - u0, d = v1 - v0, y0 = H + 0.12, y1 = H + 0.78, k = 0.5;
  put(merge([-1, 1].flatMap((s) => [part(0.02, y1 - y0, d + k * 2, cu + s * (w / 2 + k), (y0 + y1) / 2, cv), part(w + k * 2, y1 - y0, 0.02, cu, (y0 + y1) / 2, cv + s * (d / 2 + k))])), K.dark, false);
  const solid = [part(w + k * 2, 0.04, d + k * 2, cu, y1, cv), part(w + k * 2, 0.24, 0.26, cu, y1 - 0.12, cv - 0.5)].map((g) => project(g.toNonIndexed(), r));
  // 뚫릴 구멍의 천장 속과, 막고 있는 타일
  { const h = BURST, bu = (h.u0 + h.u1) / 2, bw = h.u1 - h.u0 + k * 2, bv = (h.v0 + h.v1) / 2, bd = h.v1 - h.v0;
    put(merge([...[-1, 1].map((s) => part(0.02, y1 - y0, bd + k * 2, bu + s * bw / 2, (y0 + y1) / 2, bv)), ...[-1, 1].map((s) => part(bw, y1 - y0, 0.02, bu, (y0 + y1) / 2, bv + s * (bd / 2 + k)))]), K.dark, false);
    solid.push(project(part(bw, 0.04, bd + k * 2, bu, y1, bv).toNonIndexed(), r));
    const lid = new THREE.Group(); lid.name = 'ruinLid'; lid.userData.dynamic = true; scene.add(lid);
    for (let u = h.u0 + 0.3; u < h.u1; u += 0.6) for (let v = h.v0 + 0.3; v < h.v1; v += 0.6) {
      const g = tiled(new THREE.BoxGeometry(0.6, 0.014, 0.6).translate(-v, 0, u), (p, i) => (p.getX(i) + 4.7) / 1.2, (p, i) => (p.getZ(i) + 4.8) / 1.2).translate(v, 0, -u), m = new THREE.Mesh(g, M.ceiling);
      m.position.set(-v, H + 0.007, u); m.castShadow = m.receiveShadow = true; lid.add(m);
    } }
  put(merge(solid), K.concrete, false);
  put(merge([tube(0.05, d + k * 2, u0 + 0.35, H + 0.42, cv, PI / 2), tube(0.03, d + k * 2, u0 + 0.52, H + 0.46, cv, PI / 2), tube(0.04, 0.9, u1 + 0.1, H + 0.36, v1 - 0.7, 0, 0, PI / 2)]), std({ color: 0x84857f, roughness: 0.55, metalness: 0.3 }), false);
  const wires = [];
  for (const [u, v, l, b] of [[2.75, -1.5, 0.95, 0.16], [2.6, 0.4, 0.7, -0.12], [2.9, 1.25, 1.15, 0.1], [1.5, 1.4, 0.8, 0.2], [2.2, -2.3, 0.6, 0.1]]) wires.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(u - b, H + 0.6, v), V(u, H + 0.1, v), V(u + b * 0.7, H - l * 0.6, v + b * 0.4), V(u + b * 0.2, H - l, v + b)]), 10, 0.007, 5));
  put(merge(wires), M.darkPlastic);
  // 구멍 둘레의 천장틀: 가장자리는 남고 몇 가닥은 휘어 늘어졌다
  const bars = [part(0.03, 0.03, d, u0, H + 0.004, cv), part(0.03, 0.03, d, u1, H + 0.004, cv), part(w, 0.03, 0.03, cu, H + 0.004, v0), part(w, 0.03, 0.03, cu, H + 0.004, v1)];
  for (const [u, v, l, a, b] of [[u1, -0.7, 0.75, -2.0, 0.2], [u1, 1.1, 0.6, -2.3, -0.3], [u0, 0.5, 0.8, -1.0, 0.25], [u0, -1.9, 0.6, -0.8, -0.2]]) bars.push(part(l, 0.012, 0.028, l / 2, 0, 0).applyMatrix4(matrix(u, H - 0.004, v, 0, b, a)));
  put(merge(bars), M.panelFrame);
  // 내려앉은 천장판: 타일과 틀이 붙은 채 꺾였다. 양 끝은 동쪽 가장자리에 매달려 비스듬히 늘어지고, 가운데는 떨어져 책상 더미에 기대 있다
  const sheet = (poly, at, rot, tiles) => {                   // poly: (판 위의 가로, 세로), 가로 0이 매달린 모서리
    const geo = new THREE.ExtrudeGeometry(new THREE.Shape(poly.map(([a, b]) => new THREE.Vector2(a, -b))), { depth: 0.016, bevelEnabled: false }).rotateX(-PI / 2), g = new THREE.Group(), strips = [];
    tiled(geo, (p, i) => (p.getZ(i) + tiles[1]) / 1.2, (p, i) => (p.getX(i) + tiles[0]) / 1.2);
    const A = max(...poly.map(([a]) => a)), b0 = min(...poly.map((q) => q[1])), b1 = max(...poly.map((q) => q[1]));
    for (let a = 0.6; a < A - 0.1; a += 0.6) strips.push(part(0.026, 0.03, (b1 - b0) * 0.86, a, 0.02, (b0 + b1) / 2));
    for (let b = b0 + 0.6; b < b1 - 0.1; b += 0.6) strips.push(part(A * 0.88, 0.026, 0.026, A * 0.46, 0.02, b));
    for (const [q, m] of [[geo, M.ceiling], [merge(strips), M.panelFrame]]) { const o = new THREE.Mesh(q, m); o.castShadow = o.receiveShadow = true; g.add(o); }
    g.position.set(...at); g.rotation.set(rot[0], rot[1], rot[2], 'YXZ'); root.add(g);
  };
  const W = PI;                                               // 서쪽으로 늘어진다
  sheet([[0, -0.9], [1.42, -0.9], [1.62, -0.55], [1.5, -0.2], [1.78, 0.05], [1.6, 0.42], [1.74, 0.7], [1.3, 0.9], [0, 0.9]], [u1 - 0.02, H - 0.005, -1.6], [0.05, W, 1.03 * -1], [0, 0.3]);
  sheet([[0, -0.62], [1.2, -0.6], [1.46, -0.3], [1.38, 0.1], [1.6, 0.35], [1.45, 0.62], [0.15, 0.6]], [2.86, 0.03, -0.08], [0.04, W + 0.06, 1.02], [0.6, 0]);
  sheet([[0, -0.6], [1.15, -0.6], [1.5, -0.42], [1.36, 0], [1.52, 0.3], [1.2, 0.6], [0, 0.6]], [u1 - 0.02, H - 0.005, 1.08], [-0.1, W, 1.16 * -1], [0, 0]);
  // 떨어진 등: 하나는 전선에 매달려 기울었고, 하나는 바닥에 엎어졌다
  const lamp = (at, rot) => {
    const g = new THREE.Group(), a = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 1.24), M.panelFrame), b = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.01, 1.1).translate(0, -0.022, 0), std({ map: T.crackedPanelTexture(141), color: 0x8a8a86, roughness: 0.4 }));
    for (const m of [a, b]) { m.castShadow = m.receiveShadow = true; g.add(m); }
    g.position.set(...at); g.rotation.set(...rot, 'YXZ'); root.add(g); g.updateMatrix(); return (x, y, z) => V(x, y, z).applyMatrix4(g.matrix);
  };
  const q = lamp([2.2, 1.96, -0.12], [0.98, 0.35, 0.1]);
  put(merge([[-0.1, -0.5], [0.1, -0.45]].map(([a, b]) => { const e = q(a, 0.02, b); return new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(e.x + a * 0.6, H + 0.5, e.z + 0.05), V(e.x + a * 0.3, (H + e.y) / 2 + 0.2, e.z + 0.04), e]), 8, 0.006, 5); })), M.darkPlastic);
  lamp([3.02, 0.045, 0.62], [0.02, 0.42, PI + 0.03]);
}

// ── 책상 ── 넘어뜨리고 포개고 흩는다
export function ruinDesks({ scene, M, T, H, add, bagGeo, deskMats, chairMats, placeChair, colliders, shardSites, top }) {
  const K = kinds(), r = rng(97), root = new THREE.Group(); root.applyMatrix4(FRAME); scene.add(root);
  const box = (u, v, hx, hz, rot, low = true) => colliders.push({ x: -v, z: u, hx, hz, rot, low });
  const free = (list, u, y, v, rx, ry, rz) => list.push(FRAME.clone().multiply(new THREE.Matrix4().compose(V(u, y, v), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry + PI / 2, rz, 'YXZ')), V(1, 1, 1))));
  // 서 있는 책상. chair: 'on' 위에 엎어 놓은 의자
  const desk = (u, v, a, chair) => { const m = matrix(-v, 0, u, 0, a, 0); deskMats.push(m); box(u, v, 0.34, 0.25, a); if (chair === 'on') placeChair('on', 0, 0, 0, m); };
  const tipped = (u, v, a) => { deskMats.push(matrix(-v, 0.33, u, 0, a, 0).multiply(matrix(0, 0, 0, 0, 0, PI / 2))); box(u - sin(a) * -0.375, v + cos(a) * 0.375, 0.39, 0.24, a); };
  const chair = (kind, u, v, a) => placeChair(kind, -v, u, a);

  // 보에 밀리는 책상 둘 (cavein.js가 찾아서 민다)
  desk(2.54, -3.19, 1.34 - PI / 2, 'on'); desk(2.63, -2.32, 1.391 - PI / 2);
  // 가운데를 막은 더미: 내려앉은 천장 밑에 깔린 책상과 의자
  for (const [u, y, v, rx, ry, rz] of [[2.1, 0.33, -1.0, 0, 0.35, PI / 2], [1.75, 0, -0.35, 0, 0.5, 0.0], [2.3, 0.34, 0.35, 0, -0.5, -PI / 2], [1.85, 0, 1.15, 0, -0.35, 0], [1.95, 1.42, -0.2, PI + 0.12, 0.2, 0.16], [2.42, 0.2, 1.25, 0.95, 0.5, 0.1], [1.9, 1.38, 1.0, PI - 0.16, -0.6, -0.1]]) free(deskMats, u, y, v, rx, ry, rz);
  for (const [u, y, v, rx, ry, rz] of [[2.5, 0.24, -0.75, PI / 2, 2.2, 0.2], [2.62, 0.03, 0.75, 0, 1.1, 0.0], [2.45, 0.86, 0.45, 1.9, 0.6, 0.5], [2.05, 0.78, -1.05, PI - 0.3, 0.8, 0.2]]) free(chairMats, u, y, v, rx, ry, rz);
  box(2.26, -0.58, 0.8, 0.62, 0.04, false); box(2.3, 1.08, 0.88, 0.66, -0.05, false);
  // 앞문을 막아 놓은 교탁과 책상
  const pod = new THREE.Group(), wood = (w, h, d, y) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M.wood); m.position.y = y; m.castShadow = m.receiveShadow = true; pod.add(m); };
  wood(0.9, 1.0, 0.55, 0.5); wood(1.0, 0.04, 0.63, 1.02); pod.position.set(-2.95, 0, -4.1); pod.rotation.y = 0.07; root.add(pod); box(-2.95, -4.1, 0.28, 0.45, 0.07);
  desk(-3.82, -4.13, PI / 2 + 0.06, 'on'); desk(-2.1, -4.1, PI / 2 - 0.12);
  free(deskMats, -3.05, 1.79, -4.12, PI + 0.03, PI / 2 + 0.15, 0.02); free(chairMats, -2.2, 0.78, -4.05, 0, 2.6, 0); free(chairMats, -3.5, 0.26, -3.5, PI / 2, 0.4, 0.0); box(-3.5, -3.42, 0.24, 0.3, 0.4);
  // 북쪽 무리 (더미의 서쪽)
  desk(-2.05, -2.72, 0.16, 'on'); desk(-1.02, -3.5, -0.2); tipped(-0.95, -2.55, 0.5); desk(0.32, -3.45, 0.1, 'on'); desk(0.36, -2.6, -0.12); desk(0.5, -1.62, 0.22, 'on'); desk(-0.72, -1.72, 0.34);
  desk(1.42, -2.1, -0.18, 'on'); desk(1.35, -3.3, 0.07); desk(0.98, -0.62, 0.3);
  chair('side', -1.72, -3.75, 0.4); chair('up', 0.92, -3.05, 1.0); chair('up', -0.2, -2.15, -0.5); chair('back', 1.15, -1.3, 0.5); chair('up', -0.15, -1.05, 0.9);
  // 남쪽 무리 (창 쪽)
  desk(-2.62, 0.5, -0.24, 'on'); desk(-2.45, 1.42, 0.12); desk(-2.55, 3.35, -0.1, 'on'); desk(-1.32, 1.3, 0.3); desk(-1.18, 2.24, -0.08, 'on'); tipped(-1.4, 3.25, -0.7); desk(0.05, 2.1, 0.26, 'on'); desk(0.12, 3.05, -0.2); desk(1.2, 3.12, 0.1, 'on'); desk(1.32, 4.02, -0.12); desk(2.42, 3.62, 0.18);
  chair('up', -1.95, 0.95, 0.7); chair('back', -2.0, 2.35, 1.3); chair('up', -0.62, 1.72, -0.6); chair('side', 0.55, 3.75, 0.9); chair('up', 0.62, 2.62, 0.35); chair('up', 1.85, 3.5, 1.0);
  // 들어온 쪽 벽가
  chair('up', 4.2, -1.05, 0.12); chair('side', 3.62, 3.72, 0.2); chair('up', 4.15, 1.62, 1.1);
  for (const [u, y, v, a, flat] of [[-1.18, 0.11, 0.42, 0.9, 1], [3.95, 0.11, 2.72, 2.2, 1], [0.36, top, -2.62, 0.3, 0]]) { const b = new THREE.Mesh(bagGeo, M.bag); b.castShadow = b.receiveShadow = true; b.position.set(u, y, v); b.rotation.set(flat ? -PI / 2 : 0, a, 0, 'YXZ'); root.add(b); }

  // 콘크리트: 더미 남쪽 끝에 박힌 판과 둘레에 흩어진 조각, 바닥의 천장 부스러기
  const solid = [], place = (geo, u, y, v, a, b, c) => { solid.push(geo.applyMatrix4(matrix(u, y, v, a, b, c))); };
  const steel = [], slab = (u, y, v, a, b, c, w, d, th) => { place(plate(r, w, d, th, 9), u, y, v, a, b, c); steel.push(...rods(r, w, d, 6).map((g) => g.applyMatrix4(matrix(u, y, v, a, b, c)))); };
  slab(2.28, 0.62, 1.72, 1.02, 0.18, 0.12, 1.15, 1.25, 0.14); slab(2.2, 1.16, 0.62, 0.2, 0.7, -0.3, 0.8, 0.7, 0.13); slab(2.7, 0.35, -0.35, 0.2, 0.3, -1.05, 0.75, 0.7, 0.12);
  for (let i = 0; i < 34; i++) { const e = r(), q = 0.05 + r() * r() * 0.2, [u, v] = e < 0.6 ? [2.72 + r() * r() * 0.5, -1.2 + r() * 3.0] : [1.75 + r() * 1.1, 1.95 + r() * r() * 0.6]; place(lump(r, q * (1 + r() * 0.7), q * 0.75, q), u, q * 0.3, v, (r() - 0.5) * 0.6, r() * 6.3, (r() - 0.5) * 0.6); }
  const bits = Array.from({ length: 30 }, (_, i) => { const w = 0.08 + r() * 0.26, d = 0.08 + r() * 0.2, [u, v] = i < 20 ? [2.8 + r() * 1.3, -1.7 + r() * 4.2] : [0.9 + r() * 1.6, 0.9 + r() * 1.6]; return tiled(new THREE.BoxGeometry(w, 0.014, d), (p, k) => p.getX(k) / 1.2 + i * 0.13, (p, k) => p.getZ(k) / 1.2 + i * 0.29).applyMatrix4(matrix(u, 0.009 + r() * 0.004, v, 0, r() * 6.3, 0)); });
  for (const [geo, mat] of [[merge(solid), K.concrete], [merge(steel), K.rust], [merge(bits), M.ceiling]]) { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; root.add(m); }
  shardSites.push([-0.6, 3.0, 0.5, 18], [0.3, 3.35, 0.4, 14]);
}
