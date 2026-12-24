import * as THREE from 'three';
import { TEX as T, part, tube, merge, matrix, deskGeometry } from './classroom.js';
import { hallWork } from './hallwork.js';
import { cushion } from './deskkit.js';
import { ART_SHEET, BRICK } from './textures.js';

// 미술 교과실. 실제 교실 사진을 보고 만들었다. 복도의 여닫이문으로 들어간다 (northhall.js의 leaf. 1학년부에 있던 열쇠로 연다)
//   서쪽(복도 쪽) 벽: 남쪽 끝에 복도 문, 그 옆에 긴 책상과 의자. 문을 닫고 책상을 밀면 사진에서처럼 문 앞이 막힌다
//   북쪽 벽: 서쪽 끝에 미술실로 이어지는 문(맵의 "innerDoors"), 그림을 꽂아 두는 유리장, 파랑·노랑 문짝의 장
//   남쪽 벽: 기둥, 낮은 파란 장, 위는 흰 문짝 가운데는 유리 아래는 색 문짝인 장 다섯 칸 | 동쪽 벽: 상자 더미, 금이 간 벽 (뒤는 체육관 위쪽)
// 벽마다 좌표계가 하나씩 (northhall.js와 같다): x = 벽을 마주 볼 때 왼쪽에서 오른쪽, z = 벽에서 방 안쪽. 방 좌표(FLOOR)는 x = 동쪽으로, z = 남쪽으로
const DEEP = 0.45, OUT = 0.85, UNIT = 0.93;                       // 장의 깊이, 양쪽 끝에서 튀어나온 장의 깊이, 장 한 칸의 폭
const DOOR = 1.138;                                              // 문틀까지 친 문의 폭

export function buildArtPrep(scene, { room, door, Y, CH, T: WALL, wall, wood, skirting, colliders, interactables }) {
  const t = WALL / 2, x0 = room.x + t, x1 = room.x + room.w - t, z0 = room.z + t, z1 = room.z + room.d - t, D = z1 - z0;
  const K = hallWork(scene, { Y, CH, rand: T.rng(3107), zones: [`room:${room.name}`], zoneAt: () => 0, wall, wood, skirting, colliders, interactables });
  const { M, std, updates, at, put, slab, old, beam, pane, block, crack, paint, rod, taper, frameAt, toWorld, leafDoor } = K, rand = T.rng(911);
  const FLOOR = matrix(x0, 0, z0), NORTH = matrix(x0, 0, z0), SOUTH = matrix(x0, 0, z1, 0, Math.PI, 0), EAST = matrix(x1, 0, z0, 0, -Math.PI / 2, 0), WEST = matrix(x0, 0, z0, 0, Math.PI / 2, 0);
  M.art = std({ map: T.artSheetTexture(), roughness: 0.5 }); M.desk = std({ map: T.deskTopTexture(), roughness: 0.55 });

  // ── 도구 ──
  let sink = put;                                                                    // 만든 것을 모으는 곳 (밀리는 책상은 따로 모은다)
  const skin = (geo, name) => {
    const [x, y, w, h] = ART_SHEET.cells[name], uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + 2 + uv.getX(i) * (w - 4)) / ART_SHEET.w, 1 - (y + 2 + (1 - uv.getY(i)) * (h - 4)) / ART_SHEET.h);
    return geo;
  };
  const dab = (name, geo, m) => (ART_SHEET.cells[name] ? sink('art', skin(geo, name), m) : sink('sheet', paint(geo, name), m));        // 그림의 칸이거나 복도 물건의 색
  const flat = (name, w, d, m) => dab(name, new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(0, 0.002, 0), m);           // 눕혀 놓은 그림
  const solid = (X, Z, hx, hz, rot = 0, low = true) => colliders.push({ x: x0 + X, z: z0 + Z, hx, hz, rot, ...(low && { low: true }) });
  const pull = new THREE.CatmullRomCurve3([[0, -0.056, 0], [0, -0.034, 0.022], [0, 0.034, 0.022], [0, 0.056, 0]].map((v) => new THREE.Vector3(...v)));
  const grips = (c, y, d, mat = 'steel') => {                                        // 맞닿은 문짝 두 장의 손잡이와 열쇠 꽂힌 자물쇠
    for (const s of [-1, 1]) put(mat, new THREE.TubeGeometry(pull, 6, 0.0065, 5), matrix(c + s * 0.036, y, d));
    const k = y < 1 ? y - 0.1 : y < 1.4 ? y - 0.095 : y + 0.1;
    put('steel', tube(0.011, 0.012, c + 0.03, k, d + 0.006, Math.PI / 2)); put('dark', part(0.006, 0.036, 0.02, c + 0.03, k - 0.012, d + 0.02));
  };
  const leaves = (a, b, y0, y1, d, [l, r = l], up) => {                              // 문짝 두 장. up: 손잡이가 위쪽
    const c = (a + b) / 2;
    dab(l + 0, slab(a + 0.002, c - 0.002, y0, y1, d - 0.018, d)); dab(r + 1, slab(c + 0.002, b - 0.002, y0, y1, d - 0.018, d));
    grips(c, up ? y1 - 0.13 : y0 + 0.13, d);
  };
  const side = (...q) => dab('side', slab(...q));
  const body = (a, b, y0, y1, d) => side(a, b, y0, y1, 0.004, d - 0.02);
  const shell = (a, b, y0, y1, d, shelves = [], cols = []) => {                      // 속이 보이는 장
    const w = 0.018;
    side(a, a + w, y0, y1, 0, d); side(b - w, b, y0, y1, 0, d); side(a, b, y0, y0 + w, 0, d - 0.004); side(a, b, y1 - w, y1, 0, d - 0.004); side(a, b, y0, y1, 0, 0.01);
    for (const y of shelves) side(a + w, b - w, y, y + w, 0.01, d - 0.03);
    for (const u of cols) side(u - w / 2, u + w / 2, y0, y1, 0.01, d - 0.022);
  };
  const glazed = (a, b, y0, y1, d, y, open) => {                                     // 유리문 두 장. open: 왼쪽 문짝이 활짝 열려 있다
    const c = (a + b) / 2;
    for (const [p, q, e] of [[a, c, a], [c, b, b]]) {
      const swung = open && p === a, m = swung ? matrix(a, 0, d, 0, -1.9, 0) : matrix(a, 0, d);
      put('glass', new THREE.PlaneGeometry(q - p - 0.004, y1 - y0 - 0.006).translate((p + q) / 2 - a, (y0 + y1) / 2, 0), m);
      for (const v of [y0 + 0.09, y1 - 0.09]) put('steel', tube(0.015, 0.02, e + (e === a ? 0.03 : -0.03) - a, v, 0.004, Math.PI / 2), m);
      put('white', new THREE.TubeGeometry(pull, 6, 0.0075, 5), matrix(c + (p === a ? -0.036 : 0.036) - a, y, 0.002).premultiply(m));
      if (swung) for (const v of [1.32, 1.6]) dab('gold', part(0.075, 0.085, 0.002, 0.28, v, 0.003), m);                                  // 붙임쪽지
    }
    put('steel', part(0.07, 0.026, 0.012, c, y0 + 0.025, d + 0.006));
  };

  // ── 물건 ── (m: 놓이는 자리)
  const bottle = (m, r, h, color, cap = 'black', neck = 0.4) => {
    dab(color, tube(r, h, 0, h / 2, 0), m); dab(color, new THREE.CylinderGeometry(r * neck, r, r * 0.6, 10).translate(0, h + r * 0.3, 0), m); dab(cap, tube(r * neck * 1.15, r * 0.7, 0, h + r * 0.9, 0), m);
  };
  const pile = (m, n, w, d, h, name) => { for (let i = 0; i < n; i++) dab(name, part(w, h - 0.002, d, (rand() - 0.5) * 0.016, h * (i + 0.5), (rand() - 0.5) * 0.02, 0, (rand() - 0.5) * 0.05), m); };
  const basket = (m, k = 1) => {                                                     // 노란 플라스틱 바구니
    const w = 0.5, h = 0.25, d = 0.34, M4 = m.clone().multiply(new THREE.Matrix4().makeScale(k, k, k));
    for (const [ry, x, z, l] of [[0, 0, d / 2, w], [Math.PI, 0, -d / 2, w], [Math.PI / 2, w / 2, 0, d], [-Math.PI / 2, -w / 2, 0, d]]) for (const f of [0, Math.PI]) dab('basket', taper(new THREE.PlaneGeometry(l, h).rotateY(ry + f).translate(x, h / 2, z), h, 0.86), M4);
    dab('gold', part(w * 0.86, 0.01, d * 0.86, 0, 0.006, 0), M4);
    for (const [a, b, x, z] of [[w + 0.03, 0.022, 0, d / 2], [w + 0.03, 0.022, 0, -d / 2], [0.022, d, w / 2, 0], [0.022, d, -w / 2, 0]]) dab('gold', part(a, 0.026, b, x, h, z), M4);
  };
  const carton = (m, w, h, d, name = 'kraft') => { dab(name, part(w, h, d, 0, h / 2, 0), m); if (name === 'kraft') dab('beige', part(0.05, 0.002, d + 0.002, 0, h, 0), m); };
  const STOCK = {                                                                   // 선반 한 자리에 놓는 것들 → 차지한 폭
    stack: (u, y, d) => { const n = ['box_white', 'box_red', 'box_black'][Math.floor(rand() * 3)]; pile(matrix(u + 0.12, y, d), 3 + Math.floor(rand() * 5), 0.22, 0.2, 0.03, n); return 0.25; },
    ink: (u, y, d) => { const n = 2 + Math.floor(rand() * 3); for (let i = 0; i < n; i++) bottle(matrix(u + 0.04 + i * 0.075, y, d + (rand() - 0.5) * 0.06), 0.031, 0.14 + rand() * 0.02, 'black', 'white'); return n * 0.075 + 0.02; },
    jars: (u, y, d) => { for (const i of [0, 1]) bottle(matrix(u + 0.05 + i * 0.1, y, d), 0.043, 0.075, ['brown', 'black', 'white'][Math.floor(rand() * 3)], 'white', 0.85); return 0.21; },
    tin: (u, y, d) => { bottle(matrix(u + 0.055, y, d), 0.05, 0.15, ['white', 'leaf', 'sky'][Math.floor(rand() * 3)], 'white'); return 0.13; },
    tray: (u, y, d) => { carton(matrix(u + 0.11, y, d, 0, (rand() - 0.5) * 0.2, 0), 0.2, 0.14 + rand() * 0.06, 0.18, ['navy', 'black', 'grey', 'kraft', 'red'][Math.floor(rand() * 5)]); return 0.24; },
    papers: (u, y, d) => { for (let i = 0; i < 5; i++) dab(['white', 'beige', 'sky', 'cream'][Math.floor(rand() * 4)], part(0.012, 0.19 + rand() * 0.05, 0.22, u + 0.03 + i * 0.022, y + 0.115, d, 0, 0, -0.14)); return 0.17; },
    gap: () => 0.08 + rand() * 0.16,
  };
  const stock = (a, b, y, d) => { const keys = Object.keys(STOCK); for (let u = a + 0.03, last = ''; ;) { const k = keys[Math.floor(rand() * keys.length)]; if (k === last) continue; if (u > b - 0.29) break; u += STOCK[k](u, y, d); last = k; } };
  // 풀색 의자: 앉는 사람이 -z를 본다. fold: 좌판을 접어 세웠다
  const chair = (m, fold) => {
    const lime = (g) => dab('lime', g, m), tubes = (list) => { for (const [p, q] of list) dab('cream', rod(p, q, 0.014, 7), m); };
    lime(fold ? part(0.43, 0.4, 0.026, 0, 0.66, 0.11, 0.16) : part(0.43, 0.026, 0.42, 0, 0.455, 0, -0.03)); lime(part(0.43, 0.3, 0.024, 0, 0.78, 0.245, 0.16));
    for (const s of [-1, 1]) {
      tubes([[[s * 0.235, 0.63, 0.04], [s * 0.25, 0.06, -0.25]], [[s * 0.235, 0.63, 0.04], [s * 0.25, 0.06, 0.29]], [[s * 0.235, 0.63, -0.12], [s * 0.235, 0.63, 0.2]], [[s * 0.222, 0.44, 0.17], [s * 0.222, 0.92, 0.275]]]);
      for (const d of [-0.25, 0.29]) sink('dark', tube(0.029, 0.03, s * 0.25, 0.03, d, 0, 0, Math.PI / 2), m);
    }
    tubes([[[-0.235, 0.43, 0.02], [0.235, 0.43, 0.02]], [[-0.24, 0.3, 0.185], [0.24, 0.3, 0.185]]]);
  };

  // ── 미술실로 이어지는 여닫이문 ── 방 구석에 붙어 있고, 이쪽(방 안)으로 열려 복도 쪽 벽에 기댄다. x = -세계 x, +z = 미술실 쪽
  at(matrix(door.x, 0, room.z - t, 0, Math.PI, 0));
  leafDoor(-DOOR / 2, DOOR / 2, { thick: WALL, room: room.name });

  // ── 북쪽 벽 ──
  at(NORTH);
  for (const u of [1.31, 1.49]) { dab('white', slab(u - 0.035, u + 0.035, 1.12, 1.24, 0, 0.012)); dab('white', slab(u - 0.016, u + 0.016, 1.15, 1.21, 0.012, 0.02)); }      // 전등 스위치
  {                                                                                 // 풀색 통에 꽂아 둔 대걸레 자루, 그 뒤의 종이상자
    const c = 1.46, w = 0.36, h = 0.46, d = 0.3, m = matrix(c, 0, 0.42, 0, 0.1, 0);
    for (const g of [part(w, h, 0.012, 0, h / 2, d / 2), part(w, h, 0.012, 0, h / 2, -d / 2), part(0.012, h, d, -w / 2, h / 2, 0), part(0.012, h, d, w / 2, h / 2, 0), part(w, 0.012, d, 0, 0.01, 0)]) dab('lime', taper(g, h, 0.82), m);
    for (const [a, b, col] of [[[1.4, 0.05, 0.42], [1.36, 1.32, 0.05], 'grey'], [[1.52, 0.05, 0.44], [1.5, 1.38, 0.05], 'grey'], [[1.55, 0.05, 0.36], [1.64, 0.95, 0.08], 'cobalt']]) {
      put('steel', rod(a, b, 0.012, 8)); dab(col, rod(b, b.map((v, i) => v + (v - a[i]) * 0.09), 0.016, 8));
    }
    carton(matrix(1.33, 0, 0.75, 0, 0.35, 0), 0.34, 0.24, 0.26); solid(1.45, 0.45, 0.24, 0.42);
  }
  const G = [1.82, 1.82 + UNIT, 1.82 + UNIT * 2], T0 = G[2], P0 = T0 + UNIT * 2, P1 = P0 + UNIT;
  for (const a of [G[0], G[1]]) {                                                   // 세로 칸막이가 있는 유리장: 위는 책과 화첩, 아래는 세워 둔 그림판
    const b = a + UNIT, cols = [1, 2, 3, 4].map((i) => a + UNIT * i / 5);
    side(a, b, 0, 0.04, 0, DEEP - 0.05);
    for (const [y0, y1, y] of [[0.04, 1.13, 1.0], [1.13, 2.24, 1.31]]) { shell(a, b, y0, y1, DEEP, [], cols); glazed(a, b, y0, y1, DEEP, y); }
    for (let i = 0; i < 5; i++) for (const [y, low] of [[0.06, true], [1.15, false]]) {
      const c = a + UNIT * (i + 0.5) / 5, n = Math.floor(rand() * 5);
      if (!low && n === 4) { for (const [dx, dy] of [[-0.035, 0.035], [0.035, 0.035], [0, 0.095]]) dab('cream', tube(0.032, 0.32, c + dx, y + dy, 0.22, Math.PI / 2)); continue; }      // 말아 둔 종이
      for (let k = 0; k < n; k++) {
        const h = low ? 0.45 + rand() * 0.42 : 0.2 + rand() * 0.16, lean = (rand() - 0.3) * (low ? 0.1 : 0.22);
        dab(['side', 'cream', 'brown', 'navy', 'black', 'white', 'study', 'kraft', 'red'][Math.floor(rand() * 9)], part(low ? 0.012 : 0.022, h, 0.3 + rand() * 0.06, 0, h / 2, 0), matrix(c - 0.055 + k * 0.03, y, 0.21, 0, 0, -lean));
      }
    }
  }
  const tall = (a, d, low, high = ['white']) => { body(a, a + UNIT, 0, 2.3, d); leaves(a, a + UNIT, 0.04, 1.12, d, low, true); leaves(a, a + UNIT, 1.13, 2.29, d, high, false); };
  tall(T0, DEEP, ['blue']); tall(T0 + UNIT, DEEP, ['yellow']); tall(P0, OUT, ['blue']);
  block(G[0], P0, 0, DEEP); block(P0, P1, 0, OUT);
  {                                                                                 // 장 앞의 나무 선반 수레: 노란 바구니, 살충제, 밑에는 흙덩이가 든 상자
    const c = T0 + 0.62, d = 0.78;
    beam(c - 0.5, c + 0.5, 0.94, 0.965, d - 0.22, d + 0.22); beam(c - 0.55, c + 0.36, 0.78, 0.802, d - 0.17, d + 0.24);
    dab('holes', slab(c - 0.48, c + 0.3, 0.42, 0.72, d - 0.19, d - 0.18));
    for (const u of [c - 0.44, c + 0.32]) { put('steel', rod([u, 0.94, d - 0.16], [u, 0.04, d - 0.2], 0.014)); put('steel', rod([u, 0.62, d - 0.17], [u + 0.04, 0.05, d + 0.24], 0.014)); put('steel', rod([u, 0.62, d - 0.17], [u, 0.78, d + 0.1], 0.012)); put('dark', part(0.04, 0.04, 0.05, u + 0.04, 0.02, d + 0.24)); }
    basket(matrix(c - 0.18, 0.967, d, 0, 0.12, 0), 0.92);
    for (const [u, y, r] of [[-0.3, 0.12, 0.5], [-0.12, 0.16, -0.35], [-0.02, 0.1, 0.9]]) { put('frost', part(0.2, 0.15, 0.12, 0, 0, 0), matrix(c + u, 0.98 + y, d, r * 0.5, 0.3, r)); dab('leaf', part(0.12, 0.05, 0.124, 0, -0.02, 0), matrix(c + u, 0.98 + y, d, r * 0.5, 0.3, r)); }
    dab('spray', tube(0.031, 0.21, c + 0.26, 1.07, d + 0.06)); dab('black', tube(0.024, 0.045, c + 0.26, 1.195, d + 0.06));
    const m = matrix(c - 0.16, 0, d + 0.02, 0, 0.18, 0); for (const [s, w, a] of [[1, 0.4, 0], [-1, 0.4, 0], [1, 0.3, 1], [-1, 0.3, 1]]) dab('kraft', a ? part(0.008, 0.2, w, s * 0.2, 0.1, 0) : part(w, 0.2, 0.008, 0, 0.1, s * 0.15), m);
    for (let i = 0; i < 12; i++) dab('brown', new THREE.IcosahedronGeometry(0.035 + rand() * 0.03, 0), matrix((rand() - 0.5) * 0.3, 0.1 + rand() * 0.07, (rand() - 0.5) * 0.2, rand() * 3, rand() * 3, 0).premultiply(m));
    solid(c, d, 0.52, 0.24);
  }

  // ── 남쪽 벽 ── x = 방 좌표의 -x
  at(SOUTH);
  const run = (i) => -(1.76 + UNIT * i);                                             // i번째 칸의 서쪽 끝
  {                                                                                 // 낮은 파란 장
    const a = -1.72, b = -0.84;
    body(a, b, 0, 1.08, DEEP); leaves(a, b, 0.04, 1.07, DEEP, ['blue'], true); side(a - 0.004, b + 0.01, 1.08, 1.105, 0, DEEP + 0.012); block(a, b, 0, DEEP);
    dab('note', new THREE.PlaneGeometry(0.25, 0.29), matrix(b - 0.16, 0.75, DEEP + 0.004, 0, 0, 0.09));
    const y = 1.105, box = (u, v, d, r = 0) => { const m = matrix(u, y + v, d, 0, r, 0); dab('white', part(0.27, 0.115, 0.3, 0, 0.0575, 0), m); dab('grey', part(0.24, 0.09, 0.004, 0, 0.0575, 0.151), m); };
    dab('navy', cushion(0.46, 0.09, 0.4, 0.04).applyMatrix4(matrix(a + 0.27, y + 0.046, 0.23, 0, 0.06, 0))); dab('black', cushion(0.4, 0.07, 0.36, 0.03).applyMatrix4(matrix(a + 0.29, y + 0.118, 0.22, 0, -0.05, 0)));
    box(a + 0.18, 0.155, 0.23, 0.08); box(a + 0.17, 0.27, 0.21, 0.02); box(a + 0.42, 0.155, 0.22, -0.12);
    const bag = matrix(b - 0.18, y, 0.25, 0, -0.22, 0); dab('grey', cushion(0.3, 0.24, 0.16, 0.035).translate(0, 0.12, 0), bag); dab('black', cushion(0.306, 0.09, 0.166, 0.035).translate(0, 0.045, 0), bag); put('dark', new THREE.TorusGeometry(0.05, 0.009, 6, 12, Math.PI).translate(0, 0.24, 0), bag);
    const pic = matrix(b - 0.34, y + 0.2, 0.05, -0.12, 0.05, 0); dab('white', part(0.24, 0.3, 0.018, 0, 0, 0), pic); dab('study', part(0.17, 0.22, 0.004, 0, 0, 0.0095), pic);
  }
  {                                                                                 // 분리수거통과 기둥에 기댄 자루 두 개
    const m = matrix(-0.66, 0, 0.21), h = 0.5; dab('navy', taper(part(0.3, h, 0.28, 0, h / 2, 0), h, 0.86), m); dab('box_white', part(0.14, 0.16, 0.004, 0, 0.3, 0.139), m);
    dab('white', new THREE.CylinderGeometry(0.13, 0.215, 0.13, 4).rotateY(Math.PI / 4).scale(1, 1, 0.93).translate(0, h + 0.065, 0), m); dab('black', part(0.15, 0.09, 0.004, 0, h + 0.07, 0.122, -0.42), m);
    for (const [u, d, v] of [[-0.44, 0.33, -0.275], [-0.5, 0.2, -0.275]]) { put('steel', rod([u, 0, d], [v, 1.32, d - 0.06], 0.012)); dab('cobalt', rod([v - 0.014, 1.2, d - 0.052], [v, 1.32, d - 0.06], 0.0145)); }
    solid(0.66, D - 0.21, 0.17, 0.17);
  }
  for (let i = 0; i < 5; i++) {
    const b = run(i), a = b - UNIT, c = i % 2 ? 'yellow' : 'blue';
    body(a, b, 0, 0.87, DEEP); leaves(a, b, 0.04, 0.865, DEEP, [c], true); body(a, b, 1.8, 2.3, DEEP); leaves(a, b, 1.805, 2.29, DEEP, ['white'], false);
    shell(a, b, 0.87, 1.8, DEEP, [1.17, 1.48]); glazed(a, b, 0.88, 1.79, DEEP, 1.02, i === 1);
    if (i === 1) { basket(matrix(b - 0.28, 0.99, 0.22, 0, 0.03, 0), 0.74); pile(matrix(b - 0.28, 0.888, 0.22), 3, 0.3, 0.24, 0.033, 'box_red'); stock(a, b - 0.5, 0.888, 0.22); } else stock(a, b, 0.888, 0.22);
    stock(a, b, 1.188, 0.2); stock(a, b, 1.498, 0.2);
    if (i === 1) solid(-a - 0.075, D - DEEP - 0.22, 0.23, 0.02, Math.PI - 1.9, false);        // 활짝 열린 유리문
  }
  { const a = run(6), b = run(5); body(a, b, 0, 2.3, OUT); leaves(a, b, 0.04, 1.12, OUT, ['blue', 'yellow'], true); leaves(a, b, 1.13, 2.29, OUT, ['white'], false); block(run(5), run(0), 0, DEEP); block(a, b, 0, OUT); }

  // ── 구석의 기둥, 천장 ──
  at(FLOOR);
  old('wall', slab(0, 0.26, 0, CH, D - 0.42, D)); put('skirting', slab(0, 0.272, 0, 0.1, D - 0.432, D)); block(0, 0.26, D - 0.42, D);
  for (const X of [2.7, 5.5]) for (const Z of [1.0, D - 1.05]) { put('steel', slab(X - 0.62, X + 0.62, CH - 0.012, CH, Z - 0.17, Z + 0.17)); put('lower', slab(X - 0.6, X + 0.6, CH - 0.016, CH - 0.011, Z - 0.15, Z + 0.15)); }      // 꺼진 전등
  dab('white', tube(0.05, 0.035, 4.6, CH - 0.018, 2.5)); dab('white', tube(0.028, 0.02, 4.6, CH - 0.045, 2.5));

  // ── 동쪽 끝의 책상들과 그 위 ──
  const legs = deskGeometry();
  const desk = (X, Z, ry) => {
    const m = matrix(X, 0, Z, 0, ry, 0);
    put('desk', legs.cream.clone(), m); put('dark', legs.dark.clone(), m); dab('beige', legs.metal.clone(), m); solid(X, Z, 0.33, 0.23, ry);
    return (u, v, r = 0, y = 0.751) => m.clone().multiply(matrix(u, y, v, 0, r, 0));
  };
  {
    const q = Math.PI / 2, far = desk(8.0, 1.24, -q), far2 = desk(8.02, 1.93, -q + 0.04), mid = desk(7.5, 1.2, -q), near = desk(7.0, 1.3, -q - 0.06);
    dab('black', part(0.26, 0.03, 0.2, 0, 0.015, 0), far(-0.16, 0, 0.1)); flat('study', 0.3, 0.26, far(0.15, 0.02, -0.06));
    dab('white', new THREE.SphereGeometry(0.075, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.85, 0.7, 1.15), far(0.16, 0.02, 0.3));           // 하얀 가면
    for (const s of [-1, 1]) put('dark', new THREE.SphereGeometry(0.013, 8, 6).scale(1.2, 0.5, 0.8).translate(s * 0.026, 0.046, -0.018), far(0.16, 0.02, 0.3));
    dab('side', part(0.34, 0.02, 0.26, 0, 0.01, 0), far2(-0.05, 0.05, 0.2)); flat('flowers', 0.31, 0.23, far2(-0.05, 0.05, 0.2, 0.772)); dab('side', part(0.24, 0.012, 0.18, 0, 0.006, 0), far2(0.2, 0.1, -0.3)); flat('swatch', 0.22, 0.16, far2(0.2, 0.1, -0.3, 0.764));
    dab('navy', part(0.2, 0.05, 0.14, 0, 0.025, 0), far2(0.18, -0.12, 0.1)); dab('red', part(0.14, 0.035, 0.035, 0, 0.07, 0), far2(0.18, -0.12, 0.5));
    for (let i = 0; i < 7; i++) dab('sky', part(0.09, 0.055, 0.055, 0, 0.028, 0, 0.3 * (i % 3), 0), mid(-0.22 + (i % 4) * 0.07, -0.13 + Math.floor(i / 4) * 0.075, 0.5 + rand(), 0.752 + (i > 3 ? 0.03 : 0)));
    dab('red', tube(0.12, 0.05, 0, 0.025, 0), mid(0.14, 0.04)); dab('gold', tube(0.1, 0.012, 0, 0.056, 0), mid(0.14, 0.04)); dab('brown', part(0.24, 0.018, 0.2, 0, 0.009, 0), mid(-0.12, 0.12, 0.4));
    bottle(near(-0.02, 0.0), 0.03, 0.13, 'red', 'red'); dab('black', tube(0.033, 0.2, 0, 0.1, 0), near(0.07, 0.04)); dab('black', tube(0.022, 0.05, 0, 0.22, 0), near(0.07, 0.04)); bottle(near(0.17, 0.06), 0.045, 0.11, 'black', 'white', 0.7);
    dab('cream', new THREE.CylinderGeometry(0.085, 0.07, 0.12, 16).translate(0, 0.06, 0), near(0.08, -0.1)); dab('gold', tube(0.075, 0.03, 0, 0.07, 0), near(0.08, -0.1));
    dab('white', cushion(0.2, 0.06, 0.13, 0.02).translate(0, 0.031, 0), near(-0.2, -0.02, 0.3)); dab('orange', part(0.09, 0.002, 0.06, 0, 0.063, 0), near(-0.2, -0.02, 0.3));
    for (const [u, v, c] of [[-0.12, 0.13, 'white'], [-0.03, 0.15, 'white'], [0.05, 0.16, 'white'], [-0.2, 0.15, 'white'], [0.12, 0.17, 'red']]) dab(c, tube(0.032, 0.022, 0, 0.012, 0), near(u, v));
    put('steel', new THREE.TorusGeometry(0.03, 0.0035, 5, 10, Math.PI * 1.3).translate(0, -0.12, 0.24), near(0.27, 0));
  }
  {                                                                                 // 파란 손수레에 실린 노란 바구니
    const m = matrix(6.2, 0, 2.62, 0, 0.16, 0), h = [[-0.36, 0.14, -0.17], [-0.38, 0.8, -0.17], [-0.38, 0.86, -0.11], [-0.38, 0.86, 0.11], [-0.38, 0.8, 0.17], [-0.36, 0.14, 0.17]].map((v) => new THREE.Vector3(...v));
    dab('cobalt', part(0.72, 0.03, 0.42, 0, 0.135, 0), m); for (const s of [-1, 1]) for (const u of [-0.28, 0.28]) { put('dark', tube(0.045, 0.03, u, 0.045, s * 0.15, Math.PI / 2), m); put('steel', part(0.05, 0.04, 0.05, u, 0.1, s * 0.15), m); }
    put('steel', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(h, false, 'catmullrom', 0.2), 30, 0.014, 7), m);
    basket(matrix(0.03, 0.152, 0, 0, 0.1, 0).premultiply(m), 1.28); solid(6.2, 2.62, 0.4, 0.24, 0.16);
  }

  // ── 동쪽 벽: 상자 더미, 늘어진 전선, 금이 가고 벽돌이 드러난 자리 ── x = 방 좌표의 z
  at(EAST);
  {
    carton(matrix(0.72, 0, 0.26, 0, 0.05, 0), 0.5, 0.88, 0.42); dab('black', cushion(0.46, 0.5, 0.34, 0.15).applyMatrix4(matrix(0.7, 1.12, 0.25, 0, 0.2, 0.08))); dab('navy', cushion(0.3, 0.6, 0.12, 0.05).applyMatrix4(matrix(0.84, 0.86, 0.47, 0.06, 0, -0.1)));
    carton(matrix(1.42, 0, 0.24, 0, -0.03, 0), 0.76, 0.52, 0.42); dab('cobalt', cushion(0.6, 0.4, 0.2, 0.03).applyMatrix4(matrix(1.38, 0.72, 0.3))); carton(matrix(1.44, 0.92, 0.2), 0.7, 0.12, 0.34); dab('carton', part(0.72, 0.34, 0.26, 0, 0.17, 0), matrix(1.46, 1.04, 0.19, 0, 0.04, -0.02));
    for (const [u, r] of [[1.52, 0.03], [1.63, -0.02]]) { dab('red', tube(0.043, 0.86, 0, 0.43, 0), matrix(u, 0.12, 0.49, 0, 0, r)); dab('black', tube(0.02, 0.004, 0, 0.863, 0), matrix(u, 0.12, 0.49, 0, 0, r)); }
    for (let i = 0; i < 4; i++) dab('kraft', part(0.44, 1.16 - i * 0.05, 0.012, 0, 0.58 - i * 0.025, 0), matrix(2.08 + i * 0.03, 0, 0.17 + i * 0.045, -0.09, 0.08 * i, 0));
    block(0.45, 2.34, 0, 0.42);
    for (const [w, h, u, d, r] of [[0.52, 0.8, 4.58, 0.15, 0.02], [0.42, 0.72, 4.66, 0.19, -0.03]]) dab('kraft', part(w, h, 0.01, 0, h / 2, 0), matrix(u, 0, d, -0.15, 0, r));
    put('dark', rod([1.78, CH, 0.012], [1.84, 2.0, 0.012], 0.006, 6));                 // 천장에서 내려온 전선과 비뚤어진 몰딩
    for (const [p, q] of [[[1.84, 2.02], [2.4, 1.12]], [[2.4, 1.12], [2.37, 0.62]]]) dab('white', part(0.026, Math.hypot(q[0] - p[0], q[1] - p[1]), 0.014, 0, 0, 0), matrix((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 0.008, 0, 0, Math.atan2(q[0] - p[0], p[1] - q[1])));
  }
  {
    const c = 3.42, { w, h, y0 } = BRICK, sheet = new THREE.ShapeGeometry(new THREE.Shape(BRICK.outer.map(([u, v]) => new THREE.Vector2(u / BRICK.pw - 0.5, 0.5 - v / BRICK.ph)))), uv = sheet.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + 0.5, uv.getY(i) + 0.5);
    M.brick = std({ map: T.brickPatchTexture(), roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    put('brick', sheet.scale(w, h, 1), matrix(c, y0 + h / 2, 0.005));
    for (const [u, y, s] of [[-0.95, 2.0, 1.0], [0.95, 1.9, 1.1], [-1.05, 0.7, 0.9], [1.05, 0.75, 1.0], [0.2, 2.25, 0.8]]) crack(c + u, y, 0.001, s);
    for (let i = 0; i < 16; i++) {                                                     // 떨어진 회벽과 벽돌 조각
      const s = 0.03 + rand() ** 2 * 0.09, u = c + (rand() - 0.5) * 1.7, d = 0.06 + rand() ** 1.6 * 0.75;
      if (i % 4) put('white', new THREE.CylinderGeometry(s, s * 0.9, 0.018, 5).scale(1, 1, 0.7), matrix(u, 0.009, d, 0, rand() * 6, 0)); else put('sheet', paint(part(0.1, 0.055, 0.08, 0, 0.028, 0), 'red'), matrix(u, 0, d, 0, rand() * 6, 0));
    }
    toWorld(frameAt()(c), { kind: 'stuck', label: '벽 살펴보기', message: '(벽이 갈라져 있다. 세게 부딪히면 무너질 것 같다)', cue: 'blackout', position: new THREE.Vector3(c, 1.2, 0), box: new THREE.Box3(new THREE.Vector3(c - w / 2, y0, -0.05), new THREE.Vector3(c + w / 2, y0 + h, 0.04)), inside: (x, d) => Math.abs(x - c) < 1.3 && d > 0 && d < 2 }, room.name);
  }

  // ── 서쪽 벽의 긴 책상 ── 복도 문을 닫고 옆으로 밀면 딸린 의자들까지 함께 가서 문을 막는다. x = 방 좌표의 -z (왼쪽이 남쪽)
  at(WEST);
  {
    const c0 = -2.1, c1 = c0 - 0.98, TOP = 0.72, g = frameAt()(c0), group = new THREE.Group(), load = {};
    const entry = interactables.find((it) => it.kind === 'swing' && it.lock === 'artKey');      // 복도에서 들어오는 문
    sink = (mat, geo, m) => { if (m) geo.applyMatrix4(m); (load[mat] ||= []).push(geo); };
    const on = (u, d, r = 0, y = TOP) => matrix(u, y, d, 0, r, 0);
    sink('dark', part(1.8, 0.034, 0.76, 0, TOP - 0.021, 0.45)); dab('side', part(1.78, 0.006, 0.74, 0, TOP - 0.003, 0.45));
    for (const u of [-0.8, 0.8]) for (const d of [0.16, 0.74]) { sink('dark', rod([u * 0.97, TOP - 0.03, d], [u * 1.03, 0.02, d], 0.028, 10)); }
    dab('board', part(0.84, 0.64, 0.02, 0, 0.32, 0), on(0.24, 0.16, 0).multiply(matrix(0, 0, 0, -0.14, 0, 0)));                 // 벽에 기대 둔 하얀 칠판
    {                                                                               // 유리 상자 속의 붉은 꽃
      const m = on(-0.42, 0.33, 0.04); sink('glass', part(0.42, 0.36, 0.32, 0, 0.182, 0), m); dab('black', cushion(0.4, 0.08, 0.3, 0.03).translate(0, 0.041, 0), m);
      for (const [x, z, x2, y2, z2] of [[-0.06, 0.04, -0.1, 0.13, 0.08], [0.0, 0, 0.05, 0.21, 0.02], [0.05, -0.02, 0.1, 0.27, -0.03]]) {
        dab('leaf', rod([x, 0.06, z], [x2, y2, z2], 0.004, 5), m);
        for (let i = 0; i < 6; i++) dab('red', new THREE.IcosahedronGeometry(0.024 + rand() * 0.012, 0), matrix(x2 + (rand() - 0.5) * 0.05, y2 + 0.01 + rand() * 0.03, z2 + (rand() - 0.5) * 0.05, rand() * 3, rand() * 3, 0).premultiply(m));
      }
    }
    {                                                                               // 주전자, 색연필, 종이상자
      const m = on(-0.76, 0.26, 0.5); sink('steel', new THREE.LatheGeometry([[0, 0.012], [0.075, 0.012], [0.078, 0.03], [0.062, 0.19], [0.05, 0.215], [0, 0.222]].map(([r, y]) => new THREE.Vector2(r, y)), 20), m);
      sink('dark', tube(0.082, 0.014, 0, 0.007, 0), m); sink('dark', new THREE.TorusGeometry(0.075, 0.012, 6, 14, Math.PI).rotateZ(-Math.PI / 2).translate(0.055, 0.12, 0), m); sink('dark', tube(0.02, 0.02, 0, 0.23, 0), m);
      carton(on(-0.7, 0.55, 0.12), 0.32, 0.05, 0.24); dab('pencils', part(0.25, 0.085, 0.15, 0, 0.0425, 0), on(-0.68, 0.7, 0.06)); flat('pencils', 0.25, 0.15, on(-0.68, 0.7, 0.06, TOP + 0.086));
      dab('black', part(0.42, 0.022, 0.28, 0, 0.011, 0), on(-0.12, 0.64, -0.05)); sink('frost', cushion(0.34, 0.03, 0.2, 0.012).translate(0, 0.038, 0), on(-0.13, 0.63, 0.1));
    }
    {                                                                               // 물감 묻은 판과 그림들, 은박으로 싼 두개골
      dab('side', part(0.56, 0.05, 0.42, 0, 0.025, 0), on(0.56, 0.56, 0.08)); flat('swatch', 0.54, 0.4, on(0.56, 0.56, 0.08, TOP + 0.05));
      dab('study', part(0.3, 0.018, 0.24, 0, 0.009, 0), on(0.66, 0.42, 0.25, TOP + 0.053)); dab('flowers', part(0.3, 0.018, 0.24, 0, 0.009, 0), on(0.65, 0.42, 0.32, TOP + 0.071)); dab('sky', tube(0.12, 0.01, 0, 0.005, 0), on(0.42, 0.6, 0, TOP + 0.053));
      const m = on(0.67, 0.4, 0.5, TOP + 0.089).multiply(new THREE.Matrix4().makeScale(0.75, 0.75, 0.75));
      sink('steel', new THREE.SphereGeometry(0.072, 14, 10).scale(0.86, 0.9, 1.08).translate(0, 0.1, -0.012), m); sink('steel', cushion(0.082, 0.062, 0.07, 0.022).translate(0, 0.036, 0.036), m);
      for (const s of [-1, 1]) sink('dark', new THREE.SphereGeometry(0.019, 8, 6).scale(1, 0.95, 0.6).translate(s * 0.026, 0.088, 0.054), m); sink('dark', new THREE.ConeGeometry(0.01, 0.022, 3).translate(0, 0.064, 0.068), m);
      const b = on(0.8, 0.2, 0.1); for (const q of [part(0.18, 0.13, 0.008, 0, 0.065, 0.075), part(0.18, 0.13, 0.008, 0, 0.065, -0.075), part(0.008, 0.13, 0.15, -0.09, 0.065, 0), part(0.008, 0.13, 0.15, 0.09, 0.065, 0), part(0.18, 0.01, 0.15, 0, 0.005, 0), part(0.02, 0.05, 0.1, 0, 0.15, 0)]) dab('navy', q, b);
      dab('white', part(0.4, 0.34, 0.34, 0.5, 0.18, 0.36)); dab('grey', part(0.36, 0.14, 0.004, 0.5, 0.26, 0.532)); dab('grey', part(0.36, 0.14, 0.004, 0.5, 0.1, 0.532));
    }
    chair(matrix(-1.17, 0, 0.46, 0, 1.25, 0), true); chair(matrix(-1.05, 0.02, 0.56, 0, 1.15, 0), true);        // 겹쳐 세운 의자
    chair(matrix(-0.62, 0, 1.12, 0, 0.2, 0)); chair(matrix(0.3, 0, 1.06, 0, -0.14, 0));
    sink = put;

    for (const [mat, list] of Object.entries(load)) { const m = new THREE.Mesh(merge(list), M[mat]); m.castShadow = mat !== 'glass' && mat !== 'frost'; m.receiveShadow = true; m.renderOrder = mat === 'frost' ? 2 : mat === 'glass' ? 1 : 0; group.add(m); }
    group.position.x = c0; group.userData.dynamic = true; g.add(group);
    const solids = [[-0.91, 0.91, 0.06, 0.84], [-1.42, -0.91, 0.18, 0.86], [-0.9, -0.34, 0.84, 1.38], [0.02, 0.58, 0.84, 1.33]].map(([a, b, d0, d1]) => ({ mid: (a + b) / 2, half: (b - a) / 2, far: d1, c: block(c0 + a, c0 + b, d0, d1, true) }));
    const box = new THREE.Box3(new THREE.Vector3(0, 0, 0.06), new THREE.Vector3(0, TOP + 0.36, 0.84));
    let k = 0, to = 0, who = null;
    const place = () => { const x = c0 + (c1 - c0) * k * k * (3 - 2 * k); group.position.x = x; for (const s of solids) s.c.z = z0 - x - s.mid; box.min.x = x - 0.91; box.max.x = x + 0.91; };
    place();
    updates.push((dt) => {
      if (k === to) return;
      k = to ? Math.min(1, k + dt / 1.5) : Math.max(0, k - dt / 1.5);
      place();
      for (const s of solids) if (who && who.x < x0 + s.far + 0.21 && Math.abs(who.z - s.c.z) < s.half + 0.2) who.x = x0 + s.far + 0.21;        // 밀려오는 자리에 서 있으면 앞으로 비켜난다
    });
    toWorld(g, {
      kind: 'push', box, position: new THREE.Vector3(c0, 0.7, 0.84), get label() { return to ? '책상 치우기' : '책상으로 문 막기'; },
      get refuse() { return entry.opened ? '(문부터 닫아야 한다)' : ''; },
      toggle(p) { if (k !== to) return false; to = 1 - to; who = p; return true; }, set() { k = to = 0; place(); },
      inside: (x, d) => d > 0 && d < 2.6 && x > c1 - 1.7 && x < c0 + 1.4,
    }, room.name);
    Object.defineProperty(entry, 'blocked', { get: () => (to || k ? '(책상에 막혀 열리지 않는다)' : '') });
  }
  K.flush();
  return {
    extras: [{ name: room.name, cluster: `room:${room.name}`, x0, x1, z0, z1 }],
    update: (dt) => { for (const u of updates) u(dt); },
  };
}
