import * as THREE from 'three';
import { TEX as T, part, tube, matrix } from './classroom.js';
import { hallWork } from './hallwork.js';
import { artKit } from './artkit.js';
import { cushion } from './deskkit.js';
import { railWindow } from './railwindow.js';
import { PLANE, STUDIO_SHEET } from './textures.js';

// 미술실. 복도 창 너머로 찍은 실제 사진들을 보고 만들었다. 복도 쪽 문 둘은 잠겨 있고, 남서쪽 구석의 문으로 미술 교과실과 이어진다 (그 문은 artprep.js가 단다)
//   북쪽 벽: 바깥 창 둘(줄무늬 블라인드), 그 사이의 시계와 쪽지, 창 밑의 접이식 탁자와 찰흙 인형 | 동쪽 벽: 파랑·노랑 장 위의 종이 비행기, 흑백 그림, 긴 싱크대와 붓이 꽂힌 노란 통, 기둥, 다시 장
//   남쪽 벽: 그림이 붙은 칠판과 내려온 화면, 그 앞의 선생님 책상 | 가운데: 대리석 무늬 책상 두 개씩, 바퀴 달린 의자 | 천장: 철망 선풍기, 꺼진 전등
// 벽 좌표는 northhall.js와 같고, 방 좌표(FLOOR)는 X = 동쪽으로, Z = 남쪽으로
export const ART_WINDOWS = [[0.5, 4.3, 2], [5.55, 7.6, 1]];         // 북쪽 창: 방 안쪽 서쪽 벽에서부터 [왼쪽, 오른쪽, 미닫이 두 짝씩 몇 벌]
const TOP = 0.74, LOW = 1.25, UNIT = 0.9, DEEP = 0.48;             // 책상 높이, 장의 높이, 한 칸의 폭, 깊이

export function buildArtRoom(scene, { room, Y, CH, T: WALL, depth, win, wall, wood, skirting, colliders, interactables }) {
  const t = WALL / 2, x0 = room.x + t, x1 = room.x + room.w - t, z0 = room.z + t, z1 = room.z + room.d - t, W = x1 - x0, D = z1 - z0;
  const K = hallWork(scene, { Y, CH, rand: T.rng(4711), zones: [`room:${room.name}`], zoneAt: () => 0, wall, wood, skirting, colliders, interactables });
  const { M, std, at, put, slab, old, block, base, crack, cracks, rod } = K, rand = T.rng(1207);
  const A = artKit(K, { rand, x0, z0, colliders }), { dab, solid, leaves, side, body, bottle, pile, carton, stock, chair } = A;
  const FLOOR = matrix(x0, 0, z0), NORTH = FLOOR, SOUTH = matrix(x0, 0, z1, 0, Math.PI, 0), EAST = matrix(x1, 0, z0, 0, -Math.PI / 2, 0), WEST = matrix(x0, 0, z0, 0, Math.PI / 2, 0);
  const onto = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
  M.studio = std({ map: T.studioSheetTexture(), roughness: 0.45 }); M.pinned = std({ map: T.studioSheetTexture(), roughness: 0.75, ...onto });
  M.blue = std({ map: T.corridorWallTexture(1733, 'blue'), roughness: 0.85 }); M.clock = std({ map: T.clockFaceTexture(), roughness: 0.3 });
  const cell = (geo, name, [u0, v0, u1, v1] = [0, 0, 1, 1]) => {                       // 그림의 한 칸(또는 그 일부)을 면마다
    const [x, y, w, h] = STUDIO_SHEET.cells[name], uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + 2 + (u0 + uv.getX(i) * (u1 - u0)) * (w - 4)) / STUDIO_SHEET.w, 1 - (y + 2 + (1 - v0 - uv.getY(i) * (v1 - v0)) * (h - 4)) / STUDIO_SHEET.h);
    return geo;
  };
  const pic = (name, geo, m, uv) => put('studio', cell(geo, name, uv), m);
  const pin = (name, w, h, m) => put('pinned', cell(new THREE.PlaneGeometry(w, h), name), m);      // 벽이나 바닥에 붙은 종이
  const lying = (X, y, Z, r = 0) => matrix(X, y, Z, 0, r, 0).multiply(matrix(0, 0, 0, -Math.PI / 2, 0, 0));

  // ── 북쪽 벽 ──
  at(NORTH);
  ART_WINDOWS.forEach(([L, R, pairs], i) => {
    const { y0, y1 } = win, blinds = i ? 2 : 4, w = (R - L) / blinds;
    railWindow(put, { L, R, y0, y1, depth, pairs, upper: true, cracks: i ? [[1, false, 0.6, 0.8]] : [[0, false, 0.6, 2.2], [2, true, 0.4, 1.1]] });
    for (let k = 0; k < blinds; k++) {                                                // 줄무늬 블라인드: 내려온 길이가 제각각이고 하나는 한쪽이 떨어졌다
      const fell = i === 0 && k === 2, h = fell ? 0.95 : [0.72, 0.95, 0, 0.62, 0.8, 1.1][i * 4 + k], c = L + (k + 0.5) * w, m = matrix(c, y1 - 0.03, 0.035, 0, 0, fell ? -0.2 : 0);
      put('alu', tube(0.022, w - 0.03, 0, 0, 0, 0, 0, Math.PI / 2), m); pic('blind', part(w - 0.05, h, 0.005, 0, -h / 2, 0), m, [0, 0, 1, h / 1.2]); put('alu', part(w - 0.05, 0.02, 0.012, 0, -h, 0), m);
    }
  });
  {                                                                                 // 시계(4시 44분), 작은 쪽지들
    const c = 4.92, y = 2.24, r = 0.17; put('dark', tube(r + 0.012, 0.035, c, y, 0.018, Math.PI / 2)); put('clock', new THREE.CircleGeometry(r, 32).translate(c, y, 0.037));
    for (const [l, w, a] of [[0.09, 0.012, (4 + 44 / 60) / 12], [0.135, 0.008, 44 / 60]]) put('dark', part(w, l, 0.003, 0, l / 2 - 0.02, 0), matrix(c, y, 0.041, 0, 0, -a * Math.PI * 2));
    for (let i = 0; i < 6; i++) if (i !== 4) pin(`pin${i}`, 0.21, 0.29, matrix(4.77 + (i % 2) * 0.27, 1.8 - Math.floor(i / 2) * 0.34, 0.004, 0, 0, i === 3 ? 0.32 : (rand() - 0.5) * 0.06));
    pin('pin4', 0.21, 0.29, lying(4.8, 0.004, 0.85, 1.1));
    crack(4.95, 0.55, 0, 0.7); cracks(2.0, 4.3, 0, 0.1, 1.1);
  }
  old('blue', slab(W - 0.72, W, 0, CH, 0, 0.5)); put('skirting', slab(W - 0.732, W, 0, 0.1, 0, 0.512)); block(W - 0.72, W, 0, 0.5);      // 파랗게 칠한 기둥
  const clay = (X, y, Z, k = 1) => {                                                 // 굽지 않은 찰흙 인형: 손으로 뭉친 몸통과 머리, 팔. 더러는 쓰러졌고 더러는 그냥 덩어리
    const n = ['white', 'cream', 'cream', 'kraft', 'brown'][Math.floor(rand() * 5)], h = (0.035 + rand() * 0.04) * k, fall = rand() < 0.35, m = matrix(X, y + (fall ? h * 0.32 : 0), Z, 0, rand() * 6, 0).multiply(matrix(0, 0, 0, fall ? Math.PI / 2 : (rand() - 0.5) * 0.3, 0, (rand() - 0.5) * 0.3));
    const lump = (r, sx, sy, sz, ...q) => { const g = new THREE.IcosahedronGeometry(r, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const f = 1 + 0.16 * Math.sin(p.getX(i) / r * 5 + p.getY(i) / r * 7 + X * 40); p.setXYZ(i, p.getX(i) * f * sx, p.getY(i) * f * sy, p.getZ(i) * f * sz); } g.computeVertexNormals(); dab(n, g, m.clone().multiply(matrix(...q))); };
    if (rand() < 0.25) { lump(h * 0.5, 1.2, 0.6, 0.9, 0, h * 0.25, 0); return; }
    lump(h * 0.42, 0.95, 1.25, 0.8, 0, h * 0.45, 0); lump(h * 0.27, 1, 1.1, 0.95, (rand() - 0.5) * h * 0.2, h * 1.12, 0);
    for (const s of [-1, 1]) if (rand() < 0.75) dab(n, rod([s * h * 0.3, h * 0.72, 0], [s * h * (0.55 + rand() * 0.2), h * (0.3 + rand() * 0.8), h * 0.15], h * 0.09, 5), m);
  };
  const folding = (a, b, Z, r = 0) => {                                               // 바퀴 달린 하얀 접이식 탁자와 비닐
    const m = matrix((a + b) / 2, 0, Z, 0, r, 0), w = b - a, h = 0.72;
    dab('white', part(w, 0.028, 0.58, 0, h - 0.014, 0), m); put('dark', part(w - 0.3, 0.05, 0.03, 0, h - 0.06, 0), m);
    for (const u of [-w / 2 + 0.24, w / 2 - 0.24]) {
      put('alu', part(0.05, 0.05, 0.4, u, h - 0.05, 0), m); for (const d of [-1, 1]) { put('alu', rod([u, h - 0.05, d * 0.06], [u, 0.07, d * 0.25], 0.017, 7), m); put('dark', tube(0.032, 0.025, u, 0.034, d * 0.255, 0, 0, Math.PI / 2), m); }
    }
    put('frost', new THREE.PlaneGeometry(w * 0.94, 0.5).rotateX(-Math.PI / 2).translate(0, h + 0.004, 0), m); put('frost', new THREE.PlaneGeometry(w * 0.6, 0.24).translate(-w * 0.1, h - 0.115, 0.296), m);
    solid((a + b) / 2, Z, w / 2, 0.3, r);
  };
  folding(0.42, 2.22, 0.36); folding(2.34, 4.14, 0.42, -0.05);
  dab('study', part(0.5, 0.02, 0.36, 0, 0, 0), matrix(0.78, 0.74, 0.36, 0, 0.12, 0)); dab('sky', part(0.26, 0.012, 0.18, 0, 0, 0), matrix(2.9, 0.735, 0.36, 0, 0.5, 0));
  for (let i = 0; i < 17; i++) clay(1.25 + i * 0.165 + (i > 5 ? 0.25 : 0), 0.724, 0.2 + rand() * 0.38);
  bottle(matrix(3.92, 0.722, 0.3), 0.03, 0.12, 'sky', 'white');
  {                                                                                 // 물감을 칠한 상자 더미
    const box = (w, h, d, m) => pic('paintbox', part(w, h, d, 0, h / 2, 0), m); box(0.62, 0.5, 0.44, matrix(6.6, 0, 0.34, 0, 0.06, 0)); carton(matrix(7.22, 0, 0.3, 0, -0.1, 0), 0.5, 0.42, 0.4); box(0.5, 0.36, 0.38, matrix(7.18, 0.42, 0.3, 0, 0.16, 0)); box(0.4, 0.24, 0.34, matrix(6.62, 0.5, 0.33, 0, -0.2, 0));
    box(0.42, 0.3, 0.36, matrix(6.2, 0.02, 1.05, 0.02, 0.7, 0)); solid(6.92, 0.33, 0.62, 0.28); solid(6.2, 1.05, 0.22, 0.2, 0.7);
  }

  // ── 동쪽 벽 ── x = 방 좌표의 Z
  at(EAST);
  const row = (a, list, h = LOW) => {                                                // 파랑·노랑 장
    list.forEach((c, i) => { body(a + i * UNIT, a + (i + 1) * UNIT, 0, h, DEEP); leaves(a + i * UNIT, a + (i + 1) * UNIT, 0.05, h - 0.01, DEEP, [c], true); });
    const b = a + list.length * UNIT; side(a - 0.01, b + 0.01, h, h + 0.025, 0, DEEP + 0.015); block(a, b, 0, DEEP); return b;
  };
  const n1 = row(0.6, ['blue', 'yellow', 'blue', 'yellow']);
  {                                                                                 // 종이 상자로 만든 비행기
    const { w: L, h: H } = PLANE, a = 0.42, y = LOW + 0.03;
    const s = new THREE.Shape(PLANE.pts.map(([u, v]) => new THREE.Vector2(u, v))), g = new THREE.ExtrudeGeometry(s, { depth: 0.36, bevelEnabled: false }), uv = g.attributes.uv, p = g.attributes.position, caps = g.groups[0].count;
    for (let i = 0; i < uv.count; i++) { if (i < caps) uv.setXY(i, p.getX(i) / L, p.getY(i) / H); else uv.setXY(i, 0.985, 0.35); }
    pic('plane', g, matrix(a, y, 0.06, 0, 0, -0.012));
  }
  pic('mono', part(1.62, 0.47, 0.012, 0, 0, 0), matrix(2.25, 2.33, 0.008, 0, 0, 0.012));
  dab('grey', slab(3.75, 4.66, 1.32, 2.62, 0.002, 0.02)); pic('notice', slab(4.72, 8.94, 1.74, CH - 0.03, 0.002, 0.03));
  {                                                                                 // 긴 스테인리스 싱크대, 뒤의 턱에 붓통
    const a = n1 + 0.22, b = 8.9, d = 0.56, h = 0.85, st = (...q) => put('steel', slab(...q));
    st(a, b, 0.08, h - 0.05, 0, d - 0.03); put('dark', slab(a + 0.02, b - 0.02, 0, 0.08, 0, d - 0.08)); st(a, b, h - 0.05, h + 0.02, d - 0.05, d); st(a, b, h - 0.05, h + 0.02, 0.2, 0.25);
    st(a, a + 0.03, h - 0.05, h + 0.02, 0.25, d - 0.05); st(b - 0.03, b, h - 0.05, h + 0.02, 0.25, d - 0.05); st(a, b, 0.62, 1.2, 0, 0.2); st(a - 0.01, b + 0.01, 1.2, 1.225, 0, 0.24); st(a, b, 1.225, 1.62, 0, 0.012);
    for (let u = a + 1.1; u < b - 0.4; u += 1.1) put('dark', slab(u - 0.003, u + 0.003, 0.1, h - 0.06, d - 0.03, d - 0.028));
    for (let i = 0; i < 6; i++) {                                                      // 수도꼭지
      const u = a + 0.36 + i * 0.71; put('alu', tube(0.024, 0.02, u, 1.02, 0.21, Math.PI / 2)); if (i === 3) continue;
      put('alu', rod([u, 1.02, 0.2], [u, 1.03, 0.31], 0.012)); put('alu', rod([u, 1.03, 0.31], [u, 0.97, 0.35], 0.011)); put('alu', part(0.07, 0.014, 0.014, u, 1.062, 0.25, 0, i * 0.7));
    }
    put('dark', slab(a + 0.05, b - 0.05, h - 0.075, h - 0.07, 0.25, d - 0.05));
    const brushes = (u, y, z, n, lean = 0.3) => { for (let k = 0; k < n; k++) { const q = rand() * 6.3, l = 0.17 + rand() * 0.12, r = 0.03 + rand() * 0.02, tip = [u + Math.cos(q) * (r + l * lean), y + l, z + Math.sin(q) * (r + l * lean)], foot = [u + Math.cos(q) * r * 0.5, y, z + Math.sin(q) * r * 0.5]; dab(['black', 'brown', 'black', 'red', 'cream'][Math.floor(rand() * 5)], rod(foot, tip, 0.0045, 4)); dab(rand() < 0.6 ? 'black' : 'kraft', rod(tip, tip.map((v, j) => v + (v - foot[j]) * 0.16), 0.008, 4)); } };
    const pot = (u, y, z, k = 1) => { dab('gold', new THREE.CylinderGeometry(0.085 * k, 0.068 * k, 0.15 * k, 14).translate(0, 0.075 * k, 0), matrix(u, y, z)); dab('gold', tube(0.09 * k, 0.012, u, y + 0.15 * k, z)); put('dark', tube(0.078 * k, 0.004, u, y + 0.154 * k, z)); };
    for (let i = 0; i < 13; i++) { const u = a + 0.55 + i * 0.2 + (rand() - 0.5) * 0.03; if (i === 4) continue; pot(u, 1.226, 0.12); if (i > 6 && i < 10) pot(u, 1.31, 0.12, 0.96); brushes(u, i > 6 && i < 10 ? 1.44 : 1.33, 0.12, 5 + Math.floor(rand() * 4)); }
    pot(a + 1.38, 0.0, 0.95); dab('black', slab(a + 0.02, a + 0.42, 1.226, 1.29, 0.02, 0.22)); dab('black', slab(b - 1.3, b - 0.72, 1.226, 1.28, 0.02, 0.22)); for (let i = 0; i < 9; i++) brushes(b - 1.24 + i * 0.06, 1.24, 0.12, 2, 0.5);
    for (const [u, c, r, q] of [[b - 0.55, 'cream', 0.045, 0.1], [b - 0.42, 'red', 0.03, 0.14], [b - 0.3, 'white', 0.035, 0.17], [b - 0.16, 'sky', 0.03, 0.12]]) bottle(matrix(u, 1.226, 0.12), r, q, c, 'white', 0.6);
    for (const [u, c] of [[a + 1.5, 'orange'], [a + 2.4, 'white'], [a + 2.52, 'cream']]) bottle(matrix(u, h + 0.02, d - 0.09), 0.035, 0.13, c, 'white', 0.5);
    for (let i = 0; i < 7; i++) { const u = a + 1.0 + rand() * 1.3, z = 0.8 + rand() * 0.5; dab(['brown', 'black'][i % 2], rod([u, 0.008, z], [u + (rand() - 0.5) * 0.4, 0.008, z + (rand() - 0.5) * 0.3], 0.006, 5)); }      // 바닥에 쏟아진 붓
    block(a, b, 0, d);
  }
  old('wall', slab(8.98, 9.55, 0, CH, 0, 0.5)); put('skirting', slab(8.968, 9.562, 0, 0.1, 0, 0.512)); block(8.98, 9.55, 0, 0.5); crack(9.25, 1.7, 0.5, 0.8);
  {
    const a = 9.62, b = row(a, ['yellow', 'blue', 'yellow', 'blue', 'yellow'].slice(0, Math.floor((D - 0.05 - a) / UNIT))), y = LOW + 0.026;
    stock(a, a + 1.5, y, 0.24); for (let i = 0; i < 4; i++) { const w = 0.2 + rand() * 0.12, h = 0.24 + rand() * 0.12; dab(['study', 'flowers', 'cream', 'study'][i], part(w, h, 0.014, 0, h / 2, 0), matrix(a + 1.72 + i * 0.27, y, 0.14 + rand() * 0.12, -0.18, (rand() - 0.5) * 0.4, 0)); }
    for (let u = a + 2.85; u < b - 0.4; u += 0.42) pile(matrix(u + 0.1, y, 0.24, 0, rand() * 0.4, 0), 3 + Math.floor(rand() * 5), 0.3, 0.22, 0.03, ['navy', 'cream', 'box_red', 'box_black', 'sky'][Math.floor(rand() * 5)]);
    cracks(a, b, 0, 1.5, CH);
    // 바퀴 달린 틀에 걸린 하얀 타공판
    const m = matrix(10.35, 0, 0.98, 0, 0.16, 0); pic('peg', part(1.0, 1.35, 0.03, 0, 1.03, 0), m); for (const u of [-0.51, 0.51]) { put('alu', part(0.03, 1.72, 0.04, u, 0.9, 0), m); put('alu', part(0.03, 0.03, 0.56, u, 0.08, 0), m); for (const d of [-0.25, 0.25]) put('dark', tube(0.032, 0.022, u, 0.033, d, 0, 0, Math.PI / 2), m); }
    block(9.83, 10.87, 0.88, 1.08);
  }

  // ── 남쪽 벽 ── x = 방 좌표의 -X
  at(SOUTH);
  {
    const a = -6.95, b = -1.5, y0 = 0.86, y1 = 2.06; pic('chalk', new THREE.PlaneGeometry(b - a, y1 - y0).translate((a + b) / 2, (y0 + y1) / 2, 0.03)); side(a, b, y0, y1, 0.002, 0.028);
    for (const q of [[a - 0.03, b + 0.03, y1, y1 + 0.035], [a - 0.03, b + 0.03, y0 - 0.035, y0], [a - 0.03, a, y0, y1], [b, b + 0.03, y0, y1]]) put('alu', slab(...q, 0, 0.045)); put('alu', slab(a, b, y0 - 0.05, y0 - 0.03, 0.02, 0.11));
    for (const [u, c] of [[-2.6, 'black'], [-2.42, 'cobalt'], [-3.3, 'red']]) dab(c, tube(0.009, 0.13, u, y0 - 0.02, 0.07, 0, 0, Math.PI / 2 + 0.1));
    const l = -6.35, r = -4.05, m = matrix((l + r) / 2, 2.46, 0.13, 0, 0, 0.012);                             // 내려온 화면: 한쪽 끝이 조금 처졌다
    dab('white', part(r - l + 0.16, 0.08, 0.08, 0, 0.02, 0), m); pic('screen', part(r - l, 1.95, 0.004, 0, -0.98, 0), m); dab('black', part(r - l, 0.03, 0.02, 0, -1.96, 0), m);
    dab('white', part(0.24, 0.28, 0.2, 0, 0, 0), matrix(-2.35, 2.38, 0.2, 0.2, 0.25, 0)); dab('grey', part(0.2, 0.24, 0.004, 0, 0, 0.102), matrix(-2.35, 2.38, 0.2, 0.2, 0.25, 0)); put('alu', slab(-2.38, -2.32, 2.34, 2.42, 0, 0.12)); dab('white', slab(-2.4, -2.3, 2.1, 2.2, 0, 0.02));
    cracks(-8.6, -7.0, 0); crack(-1.9, 0.5, 0, 0.6);
    pin('fallen0', 0.28, 0.38, lying(-2.6, 0.004, 0.42, 0.5)); pin('fallen1', 0.34, 0.26, lying(-3.25, 0.004, 0.7, -0.8)); pin('fallen2', 0.27, 0.36, lying(-1.75, 0.0045, 0.75, 2.2));      // 바닥에 떨어진 그림
  }
  // ── 서쪽(복도 쪽) 벽 ── x = 방 좌표의 -Z
  at(WEST);
  for (let i = 0; i < 4; i++) dab(['study', 'flowers', 'swatch', 'study'][i], part(0.32, 0.42, 0.008, 0, 0, 0), matrix(-11.0 + (i % 2) * 0.38, 1.92 - Math.floor(i / 2) * 0.48, 0.006, 0, 0, i === 3 ? 0.12 : 0));
  for (const u of [-10.15, -9.98]) { dab('white', slab(u - 0.06, u + 0.06, 1.3, 1.42, 0, 0.022)); dab('grey', slab(u - 0.035, u + 0.035, 1.35, 1.4, 0.022, 0.024)); } for (const u of [-10.13, -10.01]) { dab('white', slab(u - 0.035, u + 0.035, 1.06, 1.18, 0, 0.01)); dab('white', slab(u - 0.017, u + 0.017, 1.09, 1.15, 0.01, 0.017)); }
  dab('grey', slab(-9.7, -9.3, 1.1, 1.65, 0, 0.1)); put('dark', slab(-9.37, -9.35, 1.34, 1.42, 0.1, 0.112));

  // ── 가운데의 책상들 ── 대리석 무늬 상판, 까만 테두리. 긴 쪽이 남북
  at(FLOOR);
  const table = (m, turn = 0) => {
    const w = 0.75, l = 1.5, k = rand() * 0.45, uv = rand() < 0.5 ? [k, 0, k + 0.5, 1] : [k + 0.5, 1, k, 0];
    pic('marble', new THREE.PlaneGeometry(w - 0.012, l - 0.012).rotateX(-Math.PI / 2).translate(0, TOP + 0.001, 0), m, uv); pic('edge', part(w, 0.032, l, 0, TOP - 0.016, 0), m);
    for (const s of [-1, 1]) { for (const d of [-1, 1]) pic('metal', part(0.045, TOP - 0.03, 0.045, s * (w / 2 - 0.04), TOP / 2 - 0.015, d * (l / 2 - 0.05)), m); pic('metal', part(w - 0.12, 0.09, 0.02, 0, TOP - 0.08, s * (l / 2 - 0.05)), m); pic('metal', part(0.02, 0.09, l - 0.14, s * (w / 2 - 0.04), TOP - 0.08, 0), m); }
    pic('edge', part(w - 0.1, 0.012, l - 0.16, 0, TOP - 0.16, 0), m); if (turn) pic('metal', part(0.55, 0.42, 0.012, 0, 0.46, l / 2 - 0.02), m);
  };
  const island = (X, Z, r = 0, gap = 0) => { const m = matrix(X, 0, Z, 0, r, 0); for (const s of [-1, 1]) table(m.clone().multiply(matrix(s * (0.378 + gap / 2), 0, 0)), rand() < 0.4); solid(X, Z, 0.756 + gap / 2, 0.75, r); return (u, v, y = TOP, q = 0) => m.clone().multiply(matrix(u, y, v, 0, q, 0)); };
  const seat = (X, Z, r, color = 'navy', body = true) => { chair(matrix(X, 0, Z, 0, r, 0), { color }); if (body) solid(X, Z, 0.24, 0.26, r); };
  const E = -Math.PI / 2, WW = Math.PI / 2, IX = [1.62, 4.25], IZ = [2.65, 5.0, 7.35, 9.7];
  const T11 = island(IX[0], IZ[0]), T12 = island(IX[0], IZ[1], 0.03), T13 = island(IX[0], IZ[2]), T21 = island(IX[1], IZ[0], -0.04), T22 = island(IX[1], IZ[1]), T23 = island(IX[1], IZ[2], 0.05); island(IX[1], IZ[3], -0.02);
  {                                                                                 // 교과실 문 쪽의 책상: 하나는 비스듬히 밀렸고 하나는 옆으로 넘어졌다
    table(matrix(1.35, 0, 9.55, 0, 0.35, 0), 1); solid(1.35, 9.55, 0.375, 0.75, 0.35);
    table(matrix(2.36, 0.375, 10.1, 0, 0.12, 0).multiply(matrix(0, 0, 0, 0, 0, Math.PI / 2)).multiply(matrix(0, -TOP / 2, 0))); solid(2.36, 10.1, 0.37, 0.75, 0.12);
  }
  for (const [X, Z, r, c, b] of [[0.62, 2.3, E, 'lime'], [2.72, 2.2, WW + 0.3, 'navy'], [2.7, 3.05, WW - 0.2, 'lime'], [0.7, 5.3, E + 0.5, 'navy'], [2.74, 4.7, WW, 'lime'], [2.7, 5.4, WW + 0.15, 'lime'], [2.74, 7.0, WW - 0.4, 'navy'], [2.7, 7.75, WW, 'lime'],
    [5.3, 2.3, WW + 0.2, 'navy'], [5.34, 3.1, WW, 'lime'], [5.32, 4.65, WW - 0.15, 'navy'], [5.5, 5.5, 0.6, 'navy'], [5.3, 7.2, WW, 'lime'], [5.36, 9.3, WW + 0.1, 'navy'], [5.3, 10.05, WW - 0.3, 'lime'], [3.0, 9.0, 2.2, 'navy']]) seat(X, Z, r, c, b);
  for (const [X, Z, a, r, c] of [[0.55, 7.0, Math.PI / 2, 0.7, 'lime'], [3.35, 11.2, -Math.PI / 2, 2.4, 'navy']]) { chair(matrix(X, 0.27, Z, 0, r, 0).multiply(matrix(0, 0, 0, 0, 0, a)).multiply(matrix(0, -0.45, 0)), { color: c }); solid(X, Z, 0.38, 0.26, r); }      // 넘어진 의자
  for (const [f, list] of [[T11, [[0.2, 0.3], [-0.3, -0.2]]], [T21, [[0.1, 0.2], [0.3, 0.4], [-0.35, 0.1]]], [T23, [[-0.2, -0.3]]]]) for (const [u, v] of list) { const p = new THREE.Vector3().setFromMatrixPosition(f(u, v)); clay(p.x, TOP + 0.002, p.z, 1.2); }
  dab('sky', part(0.38, 0.02, 0.27, 0, 0.01, 0), T12(0.3, -0.3, TOP, 0.4)); pic('mat', part(0.42, 0.006, 0.3, 0, 0.003, 0), T22(-0.3, 0.2, TOP, 0.1)); for (let i = 0; i < 5; i++) dab(['red', 'cobalt', 'gold', 'leaf', 'black'][i], tube(0.005, 0.15, 0, 0.008, 0, Math.PI / 2, 0, 0), T22(-0.34 + i * 0.06, 0.18, TOP, i * 1.3));
  for (let i = 0; i < 6; i++) dab(['white', 'cream', 'beige'][i % 3], part(0.21, 0.002, 0.297, 0, 0.001 + i * 0.002, 0), T13(0.2 + rand() * 0.2, rand() * 0.4, TOP, rand() * 3));
  bottle(T23(0.35, 0.35), 0.045, 0.09, 'gold', 'black', 0.9); bottle(T12(-0.4, 0.4), 0.032, 0.14, 'red', 'white');

  // ── 싱크대 앞: 비닐과 은박을 덮은 책상, 물감 수레 ──
  {
    const g = new THREE.PlaneGeometry(1.64, 0.92, 26, 14).rotateX(-Math.PI / 2), p = g.attributes.position;      // 구겨진 은박 덮개: 가장자리가 늘어진다
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), o = Math.max(0, Math.abs(x) - 0.75) + Math.max(0, Math.abs(z) - 0.38); p.setY(i, 0.012 * Math.abs(Math.sin(x * 19 + z * 7)) + 0.01 * Math.sin(z * 31 + x * 5) + 0.012 - o * 3.4 * (0.8 + 0.4 * Math.sin(x * 14 + z * 11))); }
    g.computeVertexNormals(); const m = matrix(6.95, 0, 5.05, 0, WW + 0.03, 0); table(m.clone().multiply(matrix(0, 0, 0, 0, Math.PI / 2, 0))); put('alu', g.translate(0, TOP + 0.008, 0), m); solid(6.95, 5.05, 0.42, 0.78);
    for (let i = 0; i < 8; i++) clay(6.72 + rand() * 0.42, TOP + 0.022, 4.5 + rand() * 1.1, 1.5); dab('white', part(0.2, 0.22, 0.16, 0, 0.11, 0), matrix(6.9, TOP + 0.02, 5.3, 0, 0.4, 0)); bottle(matrix(7.1, TOP + 0.02, 4.75), 0.04, 0.16, 'white', 'red');
    table(matrix(7.0, 0, 8.15, 0, -0.03, 0)); solid(7.0, 8.15, 0.375, 0.75); put('frost', new THREE.PlaneGeometry(0.72, 1.4).rotateX(-Math.PI / 2), matrix(7.0, TOP + 0.005, 8.15)); for (let i = 0; i < 9; i++) clay(6.74 + rand() * 0.5, TOP + 0.006, 7.55 + rand() * 1.2, 1.5); bottle(matrix(6.8, TOP, 8.6), 0.045, 0.08, 'cream', 'white', 0.9);
    const q = matrix(6.75, 0, 6.35, 0, 0.2, 0), tier = (y) => { for (const [w, h, d, x, z] of [[0.36, 0.012, 0.56, 0, 0], [0.012, 0.09, 0.56, -0.18, 0], [0.012, 0.09, 0.56, 0.18, 0], [0.36, 0.09, 0.012, 0, -0.28], [0.36, 0.09, 0.012, 0, 0.28]]) dab('sky', part(w, h, d, x, y + (h > 0.05 ? 0.045 : 0), z), q); };
    for (const y of [0.14, 0.48, 0.84]) tier(y); for (const u of [-0.18, 0.18]) for (const d of [-0.28, 0.28]) { dab('sky', part(0.026, 0.86, 0.026, u, 0.5, d), q); put('dark', tube(0.036, 0.024, u, 0.036, d, 0, 0, Math.PI / 2), q); }
    for (let i = 0; i < 12; i++) bottle(q.clone().multiply(matrix(-0.12 + (i % 3) * 0.12, 0.848, -0.2 + Math.floor(i / 3) * 0.135)), 0.03, 0.12, ['white', 'red', 'cobalt', 'gold', 'white', 'leaf', 'orange', 'black'][Math.floor(rand() * 8)], 'white', 0.45);
    for (let i = 0; i < 5; i++) bottle(q.clone().multiply(matrix((rand() - 0.5) * 0.2, 0.488, -0.2 + i * 0.1)), 0.035, 0.1, ['cream', 'black', 'red'][i % 3], 'white', 0.6); carton(q.clone().multiply(matrix(0, 0.148, 0)), 0.26, 0.2, 0.4, 'grey');
    solid(6.75, 6.35, 0.2, 0.3, 0.2); seat(6.35, 7.7, E + 0.3, 'lime'); seat(6.42, 8.6, E - 0.2, 'navy');
  }

  // ── 선생님 책상 ── 칠판 앞. 한 번도 치운 적 없는 물건 더미
  {
    const Z = D - 2.35, y = TOP + 0.002, on = (X, dz = 0, r = 0, v = y) => matrix(X, v, Z + dz, 0, r, 0);
    for (const X of [3.95, 5.46]) table(matrix(X, 0, Z, 0, Math.PI / 2, 0), 1); solid(4.7, Z, 1.52, 0.38);
    pic('papers', part(0.16, 0.17, 0.2, 0, 0.085, 0), on(3.38, 0.2, 0.06)); carton(on(3.62, 0.2, -0.05), 0.3, 0.1, 0.26, 'box_white'); pic('mat', part(0.3, 0.02, 0.22, 0, 0.01, 0), on(3.62, 0.2, 0.2, y + 0.1));
    for (const [X, dz, n, c, r] of [[3.4, -0.18, 5, 'box_red', 0.3], [3.72, -0.17, 4, 'navy', -0.2], [4.02, -0.2, 6, 'black', 0.1], [4.05, 0.14, 4, 'box_black', -0.35], [4.36, -0.16, 5, 'cream', 0.2]]) pile(on(X, dz, r), n, 0.27, 0.2, 0.026, c);
    dab('pencils', part(0.34, 0.06, 0.22, 0, 0.03, 0), on(4.42, 0.16, 0.1)); for (const [X, dz, c] of [[4.66, -0.2, 'black'], [4.78, -0.12, 'cobalt'], [4.72, 0.08, 'black'], [4.9, 0.2, 'grey']]) { dab(c, tube(0.042, 0.11, 0, 0.055, 0), on(X, dz)); for (let i = 0; i < 6; i++) { const q = rand() * 6.3; dab(['black', 'red', 'cobalt', 'gold', 'brown'][Math.floor(rand() * 5)], rod([Math.cos(q) * 0.02, 0.04, Math.sin(q) * 0.02], [Math.cos(q) * 0.05, 0.2 + rand() * 0.04, Math.sin(q) * 0.05], 0.005, 5), on(X, dz)); } }
    dab('white', part(0.36, 0.24, 0.26, 0, 0.12, 0), on(5.12, -0.1, 0.05)); dab('swatch', part(0.3, 0.012, 0.2, 0, 0.246, 0), on(5.12, -0.1, 0.05)); dab('grey', part(0.3, 0.07, 0.004, 0, 0.12, 0.132), on(5.12, -0.1, 0.05));
    dab('white', part(0.4, 0.2, 0.34, 0, 0.1, 0), on(5.7, -0.08, -0.06)); dab('black', part(0.3, 0.05, 0.02, 0, 0.12, 0.17), on(5.7, -0.08, -0.06)); dab('white', tube(0.11, 0.1, 0, 0.05, 0), on(5.7, -0.1, 0, y + 0.2));
    for (let i = 0; i < 6; i++) dab('white', part(0.21, 0.002, 0.297, 0, 0, 0), matrix(3.1 + rand() * 1.2, 0.004 + i * 0.001, Z + 0.75 + rand() * 0.6, 0, rand() * 3, 0));
    // 등받이가 풀색인 사무용 의자
    const m = matrix(5.75, 0, Z + 0.98, 0, 0.5, 0); dab('black', cushion(0.48, 0.09, 0.46, 0.035).translate(0, 0.46, 0), m); dab('lime', cushion(0.42, 0.5, 0.05, 0.02).applyMatrix4(matrix(0, 0.86, 0.24, 0.14, 0, 0)), m); put('dark', tube(0.028, 0.34, 0, 0.26, 0), m); for (const s of [-1, 1]) { put('dark', part(0.04, 0.03, 0.26, s * 0.27, 0.66, 0.02), m); put('dark', part(0.03, 0.2, 0.03, s * 0.27, 0.55, 0.06), m); }
    for (let i = 0; i < 5; i++) { const q = i / 5 * 6.283; put('dark', rod([0, 0.1, 0], [Math.cos(q) * 0.27, 0.07, Math.sin(q) * 0.27], 0.017, 6), m); put('dark', tube(0.028, 0.03, Math.cos(q) * 0.27, 0.03, Math.sin(q) * 0.27, 0, q, Math.PI / 2), m); }
    solid(5.75, Z + 0.98, 0.27, 0.27, 0.5);
    put('dark', new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[5.3, 0.01, Z + 0.3], [5.0, 0.01, Z + 0.9], [4.5, 0.01, Z + 1.0], [4.3, 0.01, Z + 1.6], [4.1, 0.01, D - 0.15], [4.1, 0.3, D - 0.012]].map((v) => new THREE.Vector3(...v))), 40, 0.007, 5));      // 바닥을 가로지르는 전선
  }
  {                                                                                 // 남동쪽 구석: 천장에 매달린 꺼진 텔레비전
    const m = matrix(7.65, 1.98, D - 1.15, 0, -0.75, 0).multiply(matrix(0, 0, 0, 0.1, 0, 0.03)); dab('black', part(1.16, 0.68, 0.05, 0, 0, 0), m.clone().multiply(matrix(0, 0, 0, 0, Math.PI, 0))); pic('edge', part(1.12, 0.63, 0.004, 0, 0.01, 0, 0, Math.PI).translate(0, 0, -0.027), m);
    put('dark', rod([7.62, CH, D - 1.12], [7.64, 2.05, D - 1.13], 0.022, 8)); 
  }

  // ── 천장 ──
  const fan = (X, Z, dx = 0, dz = 0) => {                                              // 철망 선풍기. dx, dz: 기운 각도
    const top = matrix(X, CH, Z), h = matrix(X, CH - 0.26, Z, dx, rand() * 6, dz);
    dab('cream', part(0.15, 0.05, 0.15, 0, -0.025, 0), top); dab('cream', rod([0, -0.04, 0], [0, -0.28, 0], 0.022, 8), top);
    dab('cream', new THREE.CylinderGeometry(0.075, 0.09, 0.15, 14).translate(0, -0.06, 0), h); dab('cream', tube(0.055, 0.03, 0, -0.29, 0), h);
    for (const [r, y] of [[0.1, -0.15], [0.2, -0.165], [0.275, -0.215], [0.2, -0.285], [0.1, -0.3]]) put('alu', new THREE.TorusGeometry(r, 0.0035, 3, 22).rotateX(Math.PI / 2).translate(0, y, 0), h);
    for (let i = 0; i < 16; i++) { const q = i / 16 * 6.283, c = Math.cos(q), s = Math.sin(q); for (const [r0, y0, r1, y1] of [[0.07, -0.145, 0.2, -0.165], [0.2, -0.165, 0.275, -0.215], [0.275, -0.215, 0.2, -0.285], [0.2, -0.285, 0.05, -0.3]]) put('alu', rod([c * r0, y0, s * r0], [c * r1, y1, s * r1], 0.0022, 3), h); }
    for (let i = 0; i < 3; i++) dab('beige', part(0.13, 0.006, 0.2, 0, 0, 0.14, 0, 0, 0.3), h.clone().multiply(matrix(0, -0.225, 0, 0, i * 2.094, 0)));
  };
  fan(2.3, 3.5); fan(6.0, 3.9, 0.1, 0.05); fan(4.1, 6.4); fan(2.2, 8.9, -0.55, 0.3); fan(6.1, 9.3);
  for (const [X, Z] of [[1.7, 1.5], [4.6, 1.7], [7.0, 2.2], [1.6, 6.2], [6.3, 6.6], [3.2, 10.4], [6.4, 11.4], [3.2, 13.6]]) { put('steel', slab(X - 0.17, X + 0.17, CH - 0.012, CH, Z - 0.62, Z + 0.62)); put('lower', slab(X - 0.15, X + 0.15, CH - 0.016, CH - 0.011, Z - 0.6, Z + 0.6)); }
  dab('beige', slab(3.65, 4.55, CH - 0.045, CH, 3.6, 4.5)); for (const [a, b, c, d] of [[3.72, 4.48, 3.67, 3.71], [3.72, 4.48, 4.39, 4.43], [3.72, 3.76, 3.73, 4.37], [4.44, 4.48, 3.73, 4.37]]) put('dark', slab(a, b, CH - 0.048, CH - 0.044, c, d)); dab('grey', slab(3.86, 4.34, CH - 0.049, CH - 0.044, 3.82, 4.28));      // 냉난방기
  { const m = matrix(4.95, CH - 0.3, 9.3); dab('white', part(0.34, 0.1, 0.27, 0, 0, 0), m); put('dark', tube(0.035, 0.03, 0.08, 0, 0.14, Math.PI / 2), m); put('alu', rod([4.95, CH, 9.3], [4.95, CH - 0.25, 9.3], 0.016, 8)); dab('white', cushion(0.22, 0.04, 0.22, 0.015).translate(2.9, CH - 0.03, 6.9)); }      // 빔프로젝터, 무선 공유기
  for (const [X, Z] of [[3.1, 5.2], [5.3, 8.1]]) { dab('white', tube(0.13, 0.012, X, CH - 0.006, Z)); dab('grey', tube(0.105, 0.003, X, CH - 0.013, Z)); }
  { put('dark', slab(4.2, 6.2, CH - 0.1, CH - 0.06, D - 1.44, D - 1.4)); for (const X of [4.4, 5.2, 6.0]) put('dark', rod([X, CH, D - 1.42], [X, CH - 0.08, D - 1.42], 0.01, 6)); for (const [X, r] of [[4.45, 0.5], [4.95, 0.35], [5.5, 0.6], [6.0, 0.4]]) dab('black', new THREE.CylinderGeometry(0.035, 0.055, 0.15, 12).applyMatrix4(matrix(X, CH - 0.17, D - 1.39, -r, 0, 0))); }      // 조명 레일
  at(FLOOR);
  for (let i = 0; i < 9; i++) dab(['white', 'cream', 'white', 'sky'][i % 4], part(0.21, 0.002, 0.297, 0, 0, 0), matrix(0.4 + rand() * 6, 0.003 + i * 0.0006, 1.2 + rand() * 9.6, 0, rand() * 3, 0));
  pin('fallen2', 0.27, 0.36, lying(3.05, 0.004, 6.2, 0.6));

  {                                                                                 // 동쪽 장의 끝에 이어진 두 칸 (교과실과의 벽을 남쪽으로 옮기면서 늘었다)
    at(EAST); const a = 9.62 + 5 * UNIT; row(a, ['blue', 'yellow'].slice(0, Math.floor((D - 0.05 - a) / UNIT)));
    for (const [u, n, c] of [[a + 0.24, 6, 'navy'], [a + 0.66, 4, 'cream']]) pile(matrix(u, LOW + 0.026, 0.24, 0, 0.12, 0), n, 0.3, 0.22, 0.03, c); at(FLOOR);
  }

  K.flush();
  return { extras: [{ name: room.name, cluster: `room:${room.name}`, x0, x1, z0, z1 }] };
}
