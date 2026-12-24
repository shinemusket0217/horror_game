import * as THREE from 'three';

// 부서진 콘크리트 조각의 모양 (cavein.js, pillarfall.js, wallfall.js, ruin.js가 같이 쓴다). r: 난수 함수
const { min, max, sin, cos, PI, abs } = Math, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// 면이 향하는 쪽으로 납작하게 입힌 질감 좌표 (조각마다 다른 자리에서)
export function project(geo, r) {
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
export function lump(r, w, h, d, seg = [2, 2, 2], rough = 0.16) {
  const geo = new THREE.BoxGeometry(w, h, d, ...seg), p = geo.attributes.position, moved = new Map(), m = min(w, h, d);
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join();
    if (!moved.has(key)) { const corner = (abs(p.getX(i)) > w * 0.49) + (abs(p.getY(i)) > h * 0.49) + (abs(p.getZ(i)) > d * 0.49), c = seg[2] > 2 ? 1 : corner === 3 ? 0.6 + r() * 0.25 : corner === 2 ? 0.82 + r() * 0.2 : 1; moved.set(key, [c, ...[0, 0, 0].map(() => (r() - 0.5) * 2 * rough * (seg[2] > 2 ? 1 : m))]); }
    const [c, x, y, z] = moved.get(key); p.setXYZ(i, p.getX(i) * c + x, p.getY(i) * c + y, p.getZ(i) * c + z);
  }
  return facet(geo, r);
}
// 넓적한 바닥판 조각: 가장자리가 깨진 다각형. 두께는 y
export function plate(r, w, d, th, n = 7) {
  const pts = Array.from({ length: n }, (_, i) => { const a = (i + (r() - 0.5) * 0.5) / n * PI * 2, sq = 1 / max(abs(cos(a)), abs(sin(a))) ** 0.7, k = 0.78 + r() * 0.24; return new THREE.Vector2(cos(a) * sq * k * w / 2, sin(a) * sq * k * d / 2); });
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: th, bevelEnabled: false }), p = geo.attributes.position, off = new Map();
  for (let i = 0; i < p.count; i++) if (p.getZ(i) > th / 2) { const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)}`; if (!off.has(key)) off.set(key, 0.82 + r() * 0.2); const k = off.get(key); p.setXY(i, p.getX(i) * k, p.getY(i) * k); }      // 깨진 옆면은 비스듬하다
  return facet(geo.rotateX(-PI / 2).translate(0, -th / 2, 0), r);
}
// 판 가장자리에서 삐져나온 철근
export function rods(r, w, d, n) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i + r() * 0.6) / n * PI * 2, x = cos(a), z = sin(a), l = 0.12 + r() * 0.34, b = (r() - 0.5) * 0.3, at = (k) => V(x * (w * 0.42 + l * k), b * k * k, z * (d * 0.42 + l * k));
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3([at(0), at(0.5), at(1)]), 5, 0.007, 5);
  });
}
