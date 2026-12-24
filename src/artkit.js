import * as THREE from 'three';
import { TEX as T, part, tube, matrix } from './classroom.js';
import { ART_SHEET } from './textures.js';

// 미술실(artroom.js)과 미술 교과실(artprep.js)이 같이 쓰는 도구와 물건: 파랑·노랑·흰 문짝의 장, 병, 상자, 노란 바구니, 바퀴 달린 의자.
// K: hallwork.js의 도구, (x0, z0): 방 안쪽의 북서쪽 구석, rand: 물건을 늘어놓을 때 쓰는 난수
export function artKit(K, { rand, x0, z0, colliders }) {
  const { M, std, put, slab, paint, rod, taper } = K;
  M.art ||= std({ map: T.artSheetTexture(), roughness: 0.5 });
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
  // 바퀴 달린 의자 (풀색이나 남색): 앉는 사람이 -z를 본다. fold: 좌판을 접어 세웠다
  const chair = (m, { fold = false, color = 'lime' } = {}) => {
    const lime = (g) => dab(color, g, m), tubes = (list) => { for (const [p, q] of list) dab('cream', rod(p, q, 0.014, 6), m); };
    lime(fold ? part(0.43, 0.4, 0.026, 0, 0.66, 0.11, 0.16) : part(0.43, 0.026, 0.42, 0, 0.455, 0, -0.03)); lime(part(0.43, 0.3, 0.024, 0, 0.78, 0.245, 0.16));
    for (const s of [-1, 1]) {
      tubes([[[s * 0.235, 0.63, 0.04], [s * 0.25, 0.06, -0.25]], [[s * 0.235, 0.63, 0.04], [s * 0.25, 0.06, 0.29]], [[s * 0.235, 0.63, -0.12], [s * 0.235, 0.63, 0.2]], [[s * 0.222, 0.44, 0.17], [s * 0.222, 0.92, 0.275]]]);
      for (const d of [-0.25, 0.29]) sink('dark', tube(0.029, 0.03, s * 0.25, 0.03, d, 0, 0, Math.PI / 2), m);
    }
    tubes([[[-0.235, 0.43, 0.02], [0.235, 0.43, 0.02]], [[-0.24, 0.3, 0.185], [0.24, 0.3, 0.185]]]);
  };
  const into = (load) => { sink = load ? (mat, geo, m) => { if (m) geo.applyMatrix4(m); (load[mat] ||= []).push(geo); } : put; };      // 만든 것을 load에 재질별로 따로 모은다 (움직이는 물건용)
  return { skin, dab, flat, solid, grips, leaves, side, body, shell, glazed, bottle, pile, basket, carton, stock, chair, into, sink: (...q) => sink(...q) };
}
