import * as THREE from 'three';
import { part, tube, merge, matrix, boxUV } from './classroom.js';
import { END_SHEET, END_WALL, endSheetTexture, endWallTexture, terrazzoTexture, glassCrackTexture } from './textures.js';
import { wallUV } from './corridor.js';

// 4층 복도 끝 (1-11 앞): 계단 방화문 옆 벽부터 막다른 벽의 창까지. 실제 복도 사진을 보고 만들었다. (맵의 "corridorEnd")
//   계단 쪽 벽(N): [파란 칠 + 계단 그림][흰 띠][회갈색/파란 칸, 비상등][흰 띠][회색 벽: 소화전함, 피난안내도, 소화기함]
//   막다른 벽(E): [기둥][청소함][분리수거함 네 개, 노란 상자][작은 휴지통, 대걸레][남색 통, 우산], 그 뒤로 큰 창과 봉 두 줄
// 두 벽 모두 u = 벽을 마주 볼 때 왼쪽에서 오른쪽, d = 벽에서 복도 쪽으로 나온 만큼.
//   N: u = 월드 x, E: u = 월드 z - 계단 쪽 벽면
const PILLAR = { w: 0.4, d: 0.5 };

export function buildCorridorEnd(scene, { door, x1, Y, CH, win, wall, wood, skirtingMat, colliders }) {
  const std = (o) => new THREE.MeshStandardMaterial(o), Z = door.z1;
  const map = endSheetTexture(), front = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
  const M = {
    sheet: std({ map, roughness: 0.55 }),                                       // 색칠한 물건은 전부 이 한 장에서 색을 가져온다 (그리기 호출 하나)
    print: std({ map, roughness: 0.6, ...front }),                               // 앞면 그림과 안내문
    art: std({ map: endWallTexture(), roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }),
    steel: std({ color: 0x8b8a86, metalness: 0.5, roughness: 0.4 }),
    alu: std({ color: 0xa8aaa8, metalness: 0.6, roughness: 0.5 }),
    lamp: std({ color: 0xb01a12, emissive: 0xff1808, emissiveIntensity: 0.9, roughness: 0.3 }),       // 소화전 위치표시등: 비상 전원이라 아직 켜져 있다
    night: std({ color: 0x0b0f16, roughness: 0.1, metalness: 0.4, emissive: 0x16243a, emissiveIntensity: 0.12 }),
    stone: std({ map: terrazzoTexture(), color: 0x9a948a, roughness: 0.4 }),
    crack: std({ map: glassCrackTexture(), transparent: true, depthWrite: false, roughness: 0.15, metalness: 0.2, ...front }),
    wall, wood, skirting: skirtingMat,
  };
  const N = matrix(0, 0, Z), E = matrix(x1, 0, Z, 0, -Math.PI / 2, 0);
  // 문 벽과 옆방 벽이 맞닿은 자리: 속에 묻힌 옆면이 칠 위로 가는 선처럼 비치므로 그 면을 뺀다
  for (const m of scene.children) {
    const q = m.isMesh && m.geometry.type === 'BoxGeometry' && m.geometry.parameters;
    if (!q || Math.abs(m.position.z + q.depth / 2 - Z) > 0.02) continue;
    if (q.depth > 1) {                                                             // 복도와 직각으로 선 벽: 복도 쪽 끝을 벽 속으로 물린다
      const p = m.geometry.attributes.position;
      if (Math.abs(m.position.x - q.width / 2 - door.end) < 0.02) for (let i = 0; i < p.count; i++) if (p.getZ(i) > 0) p.setZ(i, p.getZ(i) - 0.04);
      continue;
    }
    [1, -1].forEach((s, face) => {
      if (Math.abs(m.position.x + s * q.width / 2 - door.end) < 0.02) m.geometry.setIndex([...m.geometry.index.array].filter((_, i) => Math.floor(i / 6) !== face));
    });
  }
  let side = N;
  const bins = {}, put = (k, geo, at) => { if (at) geo.applyMatrix4(at); (bins[k] ||= []).push(geo.applyMatrix4(side)); };
  const slab = (u0, u1, y0, y1, d0, d1) => part(u1 - u0, y1 - y0, d1 - d0, (u0 + u1) / 2, (y0 + y1) / 2, (d0 + d1) / 2);
  const wooden = (...a) => { const g = slab(...a), [u0, u1, y0, y1, d0, d1] = a; return boxUV(g, u1 - u0, y1 - y0, d1 - d0, 1); };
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
  const block = (u0, u1, d1, low) => {                                            // E 벽 앞을 막는다. low: 빛과 눈길은 지나간다
    colliders.push({ x: x1 - d1 / 2, z: Z + (u0 + u1) / 2, hx: d1 / 2, hz: (u1 - u0) / 2, rot: 0, ...(low && { low: true }) });
  };

  // ════ N: 계단 쪽 벽 ════
  const end = x1 - PILLAR.d;
  // 칠한 벽: 그림 한 장이 문 왼쪽 끝부터 기둥까지 덮는다
  for (const [a, b, y0, y1] of [[door.x0, door.x1 + 0.001, door.H + 0.001, CH], [door.x1 + 0.001, end, 0, CH]]) {
    const g = new THREE.PlaneGeometry(b - a, y1 - y0).translate((a + b) / 2, (y0 + y1) / 2, 0.008), p = g.attributes.position;
    for (let i = 0; i < 4; i++) g.attributes.uv.setXY(i, (p.getX(i) - door.x1 + END_WALL.door) / END_WALL.w, p.getY(i) / END_WALL.h);
    put('art', g);
  }
  const at = (m) => door.x1 + m;                                                   // 문틀에서 오른쪽으로 m미터
  const frame = (u0, u1, y0, y1, t, d) => {
    put('steel', slab(u0, u1, y0, y0 + t, 0, d)); put('steel', slab(u0, u1, y1 - t, y1, 0, d));
    put('steel', slab(u0, u0 + t, y0 + t, y1 - t, 0, d)); put('steel', slab(u1 - t, u1, y0 + t, y1 - t, 0, d));
  };
  const handle = (u, y, d) => {                                                    // 세로로 긴 매립 손잡이
    put('alu', new THREE.TorusGeometry(0.02, 0.005, 6, 18).scale(1, 3.1, 1).translate(u, y, d + 0.002));
    put('sheet', paint(new THREE.CircleGeometry(0.019, 16).scale(1, 3.1, 1).translate(u, y, d + 0.003), 'black'));
  };
  {                                                                                // 소화전함
    const u = at(2.66), w = 0.8, y0 = 0.28, y1 = 1.56, d = 0.014, y = 1.385;
    frame(u - w / 2, u + w / 2, y0, y1, 0.036, 0.024);
    put('print', print('hydrant', w - 0.07, y1 - y0 - 0.07, u, (y0 + y1) / 2, d));
    handle(u - 0.29, y, d); handle(u - 0.31, 0.8, d);
    put('sheet', paint(disc(0.082, 0.03, u - 0.14, y, d), 'red')); put('sheet', paint(dome(0.08, 0.3, u - 0.14, y, d + 0.03), 'red'));       // 경종
    put('sheet', paint(disc(0.02, 0.006, u - 0.14, y - 0.045, d + 0.045), 'white'));
    put('sheet', paint(disc(0.054, 0.018, u + 0.045, y + 0.025, d), 'white')); put('lamp', dome(0.043, 0.75, u + 0.045, y + 0.025, d + 0.018));
    put('sheet', paint(disc(0.018, 0.012, u + 0.04, y - 0.062, d), 'red'));
    put('print', print('tag', 0.075, 0.032, u, y1 - 0.018, 0.026));
    put('print', print('plan', 0.54, 0.394, u - 0.03, y1 + 0.205, 0.012, -0.035));   // 피난안내도: 한쪽이 처졌다
    put('sheet', paint(part(0.17, 0.17, 0.02, u - 0.07, 2.33, 0.01), 'red'));         // 시각경보기
    put('sheet', paint(new THREE.CapsuleGeometry(0.024, 0.05, 4, 10).translate(u - 0.065, 2.335, 0.026), 'white'));
    put('sheet', paint(disc(0.1, 0.014, u + 0.25, 2.33, 0), 'white')); put('sheet', paint(dome(0.082, 0.3, u + 0.25, 2.33, 0.014), 'white'));   // 스피커
    put('print', print('speaker', 0.07, 0.07, u + 0.25, 2.33, 0.041));
  }
  {                                                                                // 소화기함
    const u = end - 0.92, w = 0.27, y0 = 0.33, y1 = 0.9;
    frame(u - w / 2, u + w / 2, y0, y1, 0.026, 0.022);
    put('print', print('extinguisher', w - 0.05, y1 - y0 - 0.05, u, (y0 + y1) / 2, 0.013));
    handle(u - 0.075, 0.6, 0.013);
    put('print', print('extsign', 0.15, 0.2, u, 1.17, 0.013, 0.03));
  }
  {                                                                                // 비상등: 한쪽 머리가 꺾여 처졌다
    const u = at(1.78), y = 2.3;
    put('sheet', paint(part(0.31, 0.2, 0.065, u, y, 0.033), 'white'));
    put('print', print('label', 0.21, 0.115, u - 0.01, y, 0.067));
    for (const [s, a, b] of [[-1, 0, 0], [1, 0.75, -0.5]]) {
      const m = matrix(u + s * 0.09, y + 0.1, 0.035, b, 0, -a);
      put('sheet', paint(part(0.02, 0.05, 0.02, 0, 0.02, 0), 'white'), m);
      put('sheet', paint(part(0.115, 0.125, 0.045, 0, 0.1, 0), 'white'), m);
      put('sheet', paint(part(0.075, 0.082, 0.004, 0, 0.103, 0.024), 'grey'), m);
      put('alu', part(0.022, 0.022, 0.006, 0, 0.103, 0.027), m);
    }
  }

  // ════ E: 막다른 벽 ════
  side = E;
  {                                                                                // 모서리 기둥
    const g = new THREE.BoxGeometry(PILLAR.d, CH, PILLAR.w), c = [x1 - PILLAR.d / 2, CH / 2, Z + PILLAR.w / 2];
    const m = new THREE.Mesh(wallUV(g, ...c), wall), s = new THREE.Mesh(new THREE.BoxGeometry(PILLAR.d + 0.024, 0.1, PILLAR.w + 0.024), skirtingMat);
    m.position.set(c[0], Y + c[1], c[2]); s.position.set(c[0], Y + 0.05, c[2]);
    m.castShadow = m.receiveShadow = s.receiveShadow = true;
    scene.add(m, s);
    block(0, PILLAR.w, PILLAR.d);
  }
  {                                                                                // 창: 아래는 미닫이 두 짝, 위는 고정창 두 칸. 봉 두 줄
    const { y0, y1 } = win, c = win.z - Z, L = c - win.width / 2, R = c + win.width / 2, T = 0.07, tr = y0 + (y1 - y0) * 0.68, f0 = -0.15, f1 = -0.05;
    put('night', slab(L, R, y0, y1, win.depth * -1, f0 + 0.03));
    put('stone', slab(L - 0.04, R + 0.04, y0 - 0.04, y0 + 0.002, -0.02, 0.05)); put('stone', slab(L, R, y0 - 0.001, y0 + 0.002, -win.depth, 0));
    for (const a of [[L, R, y0, y0 + T], [L, R, y1 - T, y1], [L, R, tr, tr + T], [L, L + T, y0 + T, y1 - T], [R - T, R, y0 + T, y1 - T], [c - T / 2, c + T / 2, y0 + T, tr], [c - T / 2, c + T / 2, tr + T, y1 - T]]) put('wood', wooden(...a, f0, f1));
    for (const [a, b, d] of [[L + T, c + 0.03, 0.02], [c - 0.03, R - T, 0]]) {      // 미닫이 창짝의 틀
      const q0 = f0 + 0.035 + d, q1 = q0 + 0.03, s = 0.045;
      for (const e of [[a, b, y0 + T, y0 + T + s], [a, b, tr - s, tr], [a, a + s, y0 + T, tr], [b - s, b, y0 + T, tr]]) put('wood', wooden(...e, q0, q1));
    }
    put('crack', new THREE.PlaneGeometry(0.9, 0.9).translate(c + 0.55, (y0 + tr) / 2 + 0.05, f0 + 0.036));
    put('crack', new THREE.PlaneGeometry(0.42, 0.42).rotateZ(1.9).translate(L + 0.4, tr + T + 0.16, f0 + 0.036));
    for (const y of [1.4, 1.62]) {
      put('alu', tube(0.014, win.width + 0.1, c, y, 0.12, 0, 0, Math.PI / 2));
      for (const u of [L - 0.05, R + 0.05]) { put('alu', disc(0.026, 0.008, u, y, 0)); put('alu', disc(0.011, 0.13, u, y, 0)); }
    }
  }
  {                                                                                // 청소함: 오른쪽 절반은 위가 뚫려 빗자루가 꽂혀 있다
    const u0 = 0.43, w = 0.82, h = 1.1, D = 0.44, u1 = u0 + w, mid = u0 + w * 0.44;
    put('sheet', paint(slab(u0, u1, 0, h, 0.01, D), 'beige'));
    put('print', print('cabinet', w, h, (u0 + u1) / 2, h / 2, D + 0.004));
    put('sheet', paint(slab(u0 - 0.01, mid, h, h + 0.025, 0, D + 0.02), 'beige'));
    for (const a of [[mid, u1 + 0.01, h, h + 0.025, 0, 0.09], [mid, u1 + 0.01, h, h + 0.025, D - 0.1, D + 0.02], [u1 - 0.05, u1 + 0.01, h, h + 0.025, 0.09, D - 0.1]]) put('sheet', paint(slab(...a), 'beige'));
    put('sheet', paint(slab(mid, u1 - 0.05, h - 0.004, h + 0.002, 0.09, D - 0.1), 'black'));
    for (const [u, d, l, tu, c] of [[0.08, 0.2, 0.17, 0.05, 'blue'], [0.16, 0.24, 0.25, -0.03, 'blue'], [0.26, 0.18, 0.32, 0.09, 'white'], [0.33, 0.26, 0.1, -0.06, 'blue']]) put('sheet', paint(rod([mid + u, h - 0.02, d], [mid + u + tu, h + l, d + 0.03], 0.011), c));
    for (const s of [-0.055, 0.055]) { put('steel', slab(mid + s - 0.014, mid + s + 0.014, 0.83, 0.96, D, D + 0.008)); put('sheet', paint(slab(mid + s - 0.007, mid + s + 0.007, 0.845, 0.945, D + 0.004, D + 0.011), 'black')); }
    block(u0, u1, D + 0.03, true);
  }
  // 분리수거함: 앞면 위가 둥글게 파이고 아래는 아치로 뚫렸다
  const W = 0.41, H = 0.42, DP = 0.33;
  const bin = (u, y, color, ry) => {
    const s = new THREE.Shape(), a = W / 2, m = matrix(u, y, 0.06 + DP / 2, 0, ry, 0);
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
  bin(1.51, 0, 'blue', 0.03); bin(1.98, 0, 'red', -0.05); bin(1.5, 0.435, 'green', -0.04); bin(1.99, 0.435, 'white', 0.1);
  {                                                                                // 노란 플라스틱 상자
    const w = 0.5, h = 0.25, d = 0.34, m = matrix(1.71, 0.875, 0.23, 0, 0.09, 0);
    for (const [ry, x, z, l] of [[0, 0, d / 2, w], [Math.PI, 0, -d / 2, w], [Math.PI / 2, w / 2, 0, d], [-Math.PI / 2, -w / 2, 0, d]]) for (const f of [0, Math.PI]) {
      put('sheet', cellUV(new THREE.PlaneGeometry(l, h), 'crate', (i, p, uv) => [uv.getX(i), uv.getY(i)]).rotateY(ry + f).translate(x, h / 2, z), m);      // 안팎 두 면
    }
    put('sheet', paint(part(w, 0.01, d, 0, 0.005, 0), 'orange'), m);
    for (const [a, b, c, e] of [[w + 0.03, 0.02, 0, d / 2], [w + 0.03, 0.02, 0, -d / 2], [0.02, d, w / 2, 0], [0.02, d, -w / 2, 0]]) put('sheet', paint(part(a, 0.028, b, c, h, e), 'orange'), m);
  }
  {                                                                                // 파란 휴지통 (흰 테, 흔들 뚜껑)
    const m = matrix(2.42, 0, 0.2, 0, 0.1, 0);
    put('sheet', paint(taper(part(0.25, 0.4, 0.21, 0, 0.2, 0), 0.4, 0.86), 'cobalt'), m);
    put('sheet', paint(part(0.265, 0.055, 0.225, 0, 0.425, 0), 'white'), m);
    put('sheet', paint(tube(0.092, 0.22, 0, 0.45, 0, 0, 0, Math.PI / 2), 'cobalt'), m);
  }
  {                                                                                // 남색 통 (뚜껑 없음)
    const h = 0.5, w = 0.36, d = 0.28, m = matrix(3.36, 0, 0.25, 0, -0.14, 0);
    for (const g of [part(w, h, 0.012, 0, h / 2, d / 2), part(w, h, 0.012, 0, h / 2, -d / 2), part(0.012, h, d, w / 2, h / 2, 0), part(0.012, h, d, -w / 2, h / 2, 0), part(w, 0.012, d, 0, 0.2, 0)]) put('sheet', paint(taper(g, h, 0.8), 'navy'), m);
    for (const g of [part(w + 0.03, 0.025, 0.025, 0, h, d / 2), part(w + 0.03, 0.025, 0.025, 0, h, -d / 2), part(0.025, 0.025, d, w / 2, h, 0), part(0.025, 0.025, d, -w / 2, h, 0)]) put('sheet', paint(g, 'navy'), m);
  }
  // 대걸레. 원점 = 걸레판, 자루는 -y로 뻗고 술은 앞(+z)에서 늘어진다
  const mop = (m, flat) => {
    put('sheet', paint(part(0.26, 0.045, 0.05, 0, 0.02, 0), 'cobalt'), m);
    put('sheet', paint(part(0.07, 0.12, 0.04, 0, -0.05, 0.03), 'cobalt'), m);
    for (let i = 0; i < 11; i++) {
      const x = -0.135 + i * 0.027, l = 0.3 + 0.05 * Math.sin(i * 2.7), q = 0.05 * Math.sin(i * 4.1);
      put('sheet', paint(part(0.036, l, 0.02, 0, -l / 2, 0), 'mop'), m.clone().multiply(matrix(x, 0.02, -0.005 + 0.008 * Math.sin(i * 3.3), flat ? 0 : -0.04, 0, flat ? (x * 0.45 + q * 0.6) : q * 0.35)));
    }
    put('alu', tube(0.0115, 1.28, 0, -0.68, 0.045), m);
    put('sheet', paint(tube(0.015, 0.13, 0, -1.36, 0.045), 'cobalt'), m);
  };
  for (const [u, lean] of [[2.6, 0.03], [2.98, -0.02]]) mop(matrix(u, 1.655, 0.155, -0.17, 0, lean));
  mop(matrix(3.02, 0.035, 0.86, -Math.PI / 2 + 0.02, 0, 0).premultiply(new THREE.Matrix4()).multiply(matrix(0, 0, 0, 0, 0, -1.75)), true);       // 하나는 바닥에 쓰러졌다
  {                                                                                // 접은 비닐우산: 봉에 손잡이로 걸려 있다
    const u = 3.56, g = new THREE.CylinderGeometry(0.036, 0.012, 0.62, 9, 6), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = 1 + 0.35 * Math.sin(Math.atan2(p.getZ(i), p.getX(i)) * 3 + p.getY(i) * 6); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
    g.computeVertexNormals();
    put('sheet', paint(g.translate(u, 1.03, 0.17), 'grey'));
    put('sheet', paint(rod([u, 0.66, 0.17], [u, 1.6, 0.17], 0.006), 'white'));
    put('sheet', paint(new THREE.TorusGeometry(0.03, 0.009, 6, 14, Math.PI).rotateY(Math.PI / 2).translate(u, 1.6, 0.14), 'white'));
  }
  block(1.27, 3.7, 0.44, true);
  // ── 천장: CCTV, 동작감지기, 스프링클러 ──
  put('sheet', paint(tube(0.075, 0.04, 1.62, CH - 0.02, 1.0), 'white'));
  put('sheet', paint(new THREE.SphereGeometry(0.052, 18, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).translate(1.62, CH - 0.038, 1.0), 'black'));
  put('sheet', paint(part(0.03, 0.05, 0.03, 1.88, CH - 0.025, 0.86), 'white')); put('sheet', paint(part(0.07, 0.12, 0.055, 1.88, CH - 0.1, 0.87, 0.25), 'white'));
  put('alu', tube(0.03, 0.008, 1.66, CH - 0.004, 1.75)); put('alu', tube(0.008, 0.04, 1.66, CH - 0.025, 1.75));

  const NO_CAST = new Set(['print', 'art', 'night', 'stone', 'crack', 'lamp']);
  for (const [k, list] of Object.entries(bins)) {
    const m = new THREE.Mesh(merge(list), M[k]);
    m.position.y = Y;
    m.castShadow = !NO_CAST.has(k);
    m.receiveShadow = true;
    scene.add(m);
  }
}
