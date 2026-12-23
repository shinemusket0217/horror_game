import * as THREE from 'three';
import { part, tube, matrix } from './classroom.js';
import { END_SHEET } from './textures.js';

// 복도에 두는 물건을 만드는 도구와 물건들 (분리수거함, 노란 상자, 대걸레). 복도 끝(corridorend.js)과 북쪽 복도(northhall.js)가 같이 쓴다.
// put(재질 이름, 지오메트리, 자리): 'sheet' = 복도 끝의 그림 한 장(END_SHEET)에서 색을 가져오는 재질, 'alu' = 알루미늄
export const BIN = { W: 0.41, H: 0.42, DP: 0.33 };      // 분리수거함의 폭, 높이, 깊이
export function hallKit(put) {
  const cellUV = (geo, name, f) => {
    const [sx, sy, sw, sh] = END_SHEET.cells[name], p = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) { const [a, b] = f(i, p, uv); uv.setXY(i, (sx + 2 + a * (sw - 4)) / END_SHEET.w, 1 - (sy + 2 + (1 - b) * (sh - 4)) / END_SHEET.h); }
    return geo;
  };
  // 색칠: 물건 전체를 그 색 칸에 펼친다 (칸 아래쪽일수록 때가 짙다)
  const paint = (geo, name) => {
    geo.computeBoundingBox();
    const { min, max } = geo.boundingBox, wx = Math.max(1e-6, max.x - min.x + max.z - min.z), wy = Math.max(1e-6, max.y - min.y);
    return cellUV(geo, name, (i, p) => [(p.getX(i) - min.x + p.getZ(i) - min.z) / wx, (p.getY(i) - min.y) / wy]);
  };
  const print = (name, w, h, u, y, d, tilt = 0) => cellUV(new THREE.PlaneGeometry(w, h), name, (i, p, uv) => [uv.getX(i), uv.getY(i)]).applyMatrix4(matrix(u, y, d, 0, 0, tilt));
  const rod = (a, b, r, seg = 8) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), dir = B.clone().sub(A), len = dir.length();
    const g = new THREE.CylinderGeometry(r, r, len, seg);
    return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())).translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  };
  const taper = (geo, h, k) => { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const s = k + (1 - k) * p.getY(i) / h; p.setX(i, p.getX(i) * s); p.setZ(i, p.getZ(i) * s); } return geo; };
  const disc = (r, len, u, y, d) => tube(r, len, u, y, d + len / 2, Math.PI / 2);
  const dome = (r, flat, u, y, d) => new THREE.SphereGeometry(r, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, flat).translate(u, y, d);
  // 분리수거함: 앞면 위가 둥글게 파이고 아래는 아치로 뚫렸다
  const { W, H, DP } = BIN;
  const bin = (color, m) => {                                                       // m: 바닥 가운데의 자리
    const s = new THREE.Shape(), a = W / 2;
    s.moveTo(-a, 0); s.lineTo(-0.13, 0); s.quadraticCurveTo(0, 0.12, 0.13, 0); s.lineTo(a, 0); s.lineTo(a, H); s.lineTo(0.12, H); s.absarc(0, H, 0.12, 0, Math.PI, true); s.lineTo(-a, H); s.closePath();
    const face = new THREE.ExtrudeGeometry(s, { depth: 0.018, bevelEnabled: false, curveSegments: 14 }).translate(0, 0, DP / 2 - 0.018);
    put('sheet', cellUV(taper(face, H, 0.88), `bin_${color}`, (i, p) => [p.getX(i) / W + 0.5, p.getY(i) / H]), m);
    for (const g of [part(0.014, H, DP - 0.018, -a + 0.007, H / 2, -0.009), part(0.014, H, DP - 0.018, a - 0.007, H / 2, -0.009), part(W - 0.028, H, 0.014, 0, H / 2, -DP / 2 + 0.007), part(W - 0.03, 0.012, DP - 0.03, 0, 0.13, 0)]) put('sheet', paint(taper(g, H, 0.88), color), m);
    // 속은 어둡다: 파인 자리와 위로 들여다보이는 면
    put('sheet', paint(taper(part(W - 0.03, H - 0.24, 0.006, 0, H / 2 + 0.05, DP / 2 - 0.05), H, 0.88), 'black'), m);
    put('sheet', paint(taper(part(W - 0.03, 0.006, DP - 0.03, 0, H - 0.14, 0), H, 0.88), 'black'), m);
    for (const g of [part(0.012, 0.14, DP - 0.04, -a + 0.02, H - 0.07, -0.008), part(0.012, 0.14, DP - 0.04, a - 0.02, H - 0.07, -0.008), part(W - 0.05, 0.14, 0.012, 0, H - 0.07, -DP / 2 + 0.021)]) put('sheet', paint(taper(g, H, 0.88), 'black'), m);
    for (const g of [part(0.03, 0.03, DP + 0.02, -a, H, 0), part(0.03, 0.03, DP + 0.02, a, H, 0), part(W + 0.03, 0.03, 0.03, 0, H, -DP / 2), part(0.1, 0.03, 0.03, -a + 0.045, H, DP / 2), part(0.1, 0.03, 0.03, a - 0.045, H, DP / 2)]) put('sheet', paint(g, 'black'), m);
  };
  // 노란 플라스틱 상자. m: 바닥 가운데의 자리
  const crate = (m) => {
    const w = 0.5, h = 0.25, d = 0.34;
    for (const [ry, x, z, l] of [[0, 0, d / 2, w], [Math.PI, 0, -d / 2, w], [Math.PI / 2, w / 2, 0, d], [-Math.PI / 2, -w / 2, 0, d]]) for (const f of [0, Math.PI]) {
      put('sheet', cellUV(new THREE.PlaneGeometry(l, h), 'crate', (i, p, uv) => [uv.getX(i), uv.getY(i)]).rotateY(ry + f).translate(x, h / 2, z), m);      // 안팎 두 면
    }
    put('sheet', paint(part(w, 0.01, d, 0, 0.005, 0), 'orange'), m);
    for (const [a, b, c, e] of [[w + 0.03, 0.02, 0, d / 2], [w + 0.03, 0.02, 0, -d / 2], [0.02, d, w / 2, 0], [0.02, d, -w / 2, 0]]) put('sheet', paint(part(a, 0.028, b, c, h, e), 'orange'), m);
  };
  // 대걸레. 원점 = 걸레판, 자루는 -y로 뻗고 술은 앞(+z)에서 늘어진다
  const mop = (m, flat) => {
    put('sheet', paint(part(0.26, 0.045, 0.05, 0, 0.02, 0), 'cobalt'), m);
    put('sheet', paint(part(0.07, 0.12, 0.04, 0, -0.05, 0.03), 'cobalt'), m);
    for (let i = 0; i < 11; i++) {
      const x = -0.135 + i * 0.027, l = 0.3 + 0.05 * Math.sin(i * 2.7), q = 0.05 * Math.sin(i * 4.1);
      put('sheet', paint(part(0.045, l, 0.02, 0, -l / 2, 0), 'mop'), m.clone().multiply(matrix(x, 0.02, -0.005 + 0.008 * Math.sin(i * 3.3), flat ? 0 : -0.04, 0, flat ? (x * 0.45 + q * 0.6) : q * 0.35)));
    }
    put('alu', tube(0.0115, 1.28, 0, -0.68, 0.045), m);
    put('sheet', paint(tube(0.015, 0.13, 0, -1.36, 0.045), 'cobalt'), m);
  };
  return { cellUV, paint, print, rod, taper, disc, dome, bin, crate, mop };
}
