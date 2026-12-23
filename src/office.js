import * as THREE from 'three';
import { TEX as T, part, tube, merge, matrix, boxUV } from './classroom.js';
import { OFFICE_SHEET } from './textures.js';

// 교무실 안. 맵의 방에 "interior": "office"가 있으면 school.js가 부른다.
//
// 좌표계 (바닥 y = 0): 원점 = 문 반대편 벽의 가운데, +z = 문 쪽, x = 좌우. W·D = 벽 안쪽 폭과 깊이
// 칸막이 책상 4개가 2×2로 붙어 한 덩어리다. 가운데 칸막이가 벽에서 문 쪽으로 뻗고, 그 양옆에 두 명씩
// 마주 앉는다. 안쪽 두 책상은 옆면이 문 반대편 벽에 닿는다.
const PT = 0.036, PH = 1.34;                   // 칸막이 두께, 높이
const DW = 2.026, DD = 1.337, TOP = 0.82;      // 책상 하나의 폭, 깊이, 높이 → 네 개를 붙이면 2.71 × 4.16 m
const BIG = 1.2;                               // 의자와 책상 위 물건은 실물의 1.2배

// 모서리가 둥근 상자 (의자 방석, 등받이)
function cushion(w, h, d, r) {
  const g = new THREE.BoxGeometry(w, h, d, 8, 4, 8), p = g.attributes.position, n = g.attributes.normal;
  const v = new THREE.Vector3(), c = new THREE.Vector3(), box = [w / 2 - r, h / 2 - r, d / 2 - r];
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    c.set(...v.toArray().map((a, k) => Math.min(box[k], Math.max(-box[k], a))));
    v.sub(c).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
    p.setXYZ(i, c.x + v.x * r, c.y + v.y * r, c.z + v.z * r);
  }
  return g;
}

export function buildOffice(parent, { W, D, H }) {
  const rand = T.rng(415);
  const colliders = [];
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const M = {
    floor: std({ map: T.terrazzoTexture(), roughness: 0.32 }),
    ceiling: std({ map: T.ceilingTileTexture(), roughness: 0.95 }),
    top: std({ map: T.officeTopTexture(), roughness: 0.5 }),
    // 칸막이와 책은 비스듬히 보이는 옆면일수록 뒤로 밀어 그린다. 그대로 두면 가려진 옆면이 점선처럼 비친다
    fabric: std({ map: T.officeFabricTexture(), roughness: 0.95, polygonOffset: true, polygonOffsetFactor: 1 }),
    frame: std({ color: 0xa8aaa8, metalness: 0.6, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: 1 }),
    sheet: std({ map: T.officeSheetTexture(), roughness: 0.8 }),
    cover: std({ map: T.officeSheetTexture(), roughness: 0.8, polygonOffset: true, polygonOffsetFactor: 1 }),
    pages: std({ color: 0xd9d4c4, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: 1 }),
    // 아래는 교실과 똑같은 재질이라 하나로 합쳐진다
    alu: std({ color: 0xa8aaa8, metalness: 0.6, roughness: 0.5 }),
    dark: std({ color: 0x262626, roughness: 0.6 }),
    white: std({ color: 0xd9d4c4, roughness: 0.55 }),
    screen: std({ color: 0x060606, roughness: 0.12, metalness: 0.3 }),
    seat: std({ color: 0x141414, roughness: 0.85 }),
  };
  const SCALE = new THREE.Vector3(BIG, BIG, BIG);
  const bins = Object.fromEntries(Object.keys(M).map((k) => [k, []]));
  // mat 재질로, 자리 at(행렬)에 놓는다
  const put = (mat, geo, at) => { if (at) geo.applyMatrix4(at); bins[mat].push(geo); };
  // 재질 무늬가 실제 크기로 나오는 상자
  const tiled = (w, h, d, x, y, z, tile) => boxUV(new THREE.BoxGeometry(w, h, d), w, h, d, tile).applyMatrix4(matrix(x, y, z));
  // 인쇄물 한 장(sheet의 한 칸)을 평면으로. 기본은 위를 보고 눕는다 (글자 위쪽 = -z)
  const print = (name, w, h) => {
    const [x, y, sw, sh] = OFFICE_SHEET.cells[name], S = OFFICE_SHEET.size, g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv;
    for (let i = 0; i < 4; i++) uv.setXY(i, (x + 1 + uv.getX(i) * (sw - 2)) / S, 1 - (y + 1 + (1 - uv.getY(i)) * (sh - 2)) / S);
    return g.rotateX(-Math.PI / 2);
  };

  // ── 바닥과 천장 (복도의 회색 격자 위에 덮는다) ──
  for (const [mat, y, up, tile] of [['floor', 0.002, 1, 2], ['ceiling', H - 0.003, -1, 1.2]]) {
    const g = new THREE.PlaneGeometry(W, D), uv = g.attributes.uv;
    for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i) * W / tile, uv.getY(i) * D / tile);
    put(mat, g.rotateX(-up * Math.PI / 2), matrix(0, y, D / 2));
  }
  // 꺼진 형광등 두 개
  for (const z of [D * 0.27, D * 0.7]) {
    put('white', part(0.34, 0.04, 1.24, 0, H - 0.02, z));
    put('alu', part(0.28, 0.006, 1.16, 0, H - 0.043, z));
  }

  // ── 책상 자리: 사람은 +z에 앉아 -z(가운데 칸막이)를 본다 ──
  const seats = [[-1, 0], [1, 0], [-1, 1], [1, 1]].map(([side, row]) => ({
    side, row, at: matrix(side * (PT / 2 + DD / 2), 0, PT + DW / 2 + row * (DW + PT), 0, side * Math.PI / 2, 0),
  }));
  const LEN = (DW + PT) * 2 + PT;                // 덩어리 길이 (벽에서 문 쪽으로)
  const REACH = PT / 2 + DD;                     // 가운데에서 책상 앞면까지

  // 칸막이: 천을 씌운 판 + 알루미늄 테
  const panel = (len, x, z, along) => {          // along: 'z' = 벽에서 문 쪽으로, 'x' = 좌우로
    const box = (l, h, t, off, y) => (along === 'z' ? [t, h, l, x, y, z + off] : [l, h, t, x + off, y, z]);
    put('fabric', tiled(...box(len - 0.05, PH - 0.13, PT - 0.012, 0, 0.09 + (PH - 0.13) / 2), 0.5));
    put('frame', part(...box(len, 0.03, PT, 0, PH - 0.015)));
    put('frame', part(...box(len, 0.03, PT, 0, 0.075)));
    for (const s of [-1, 1]) {
      put('frame', part(...box(0.03, PH, PT, s * (len / 2 - 0.015), PH / 2)));
      put('dark', part(...box(0.05, 0.02, PT + 0.02, s * (len / 2 - 0.06), 0.01)));
    }
  };
  panel(LEN, 0, LEN / 2, 'z');
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) panel(DD - 0.05, s * (PT / 2 + (DD - 0.05) / 2), PT / 2 + i * (DW + PT), 'x');
  colliders.push({ x: 0, z: LEN / 2, hx: REACH, hz: LEN / 2, rot: 0, low: true });

  // 책상 한 개: 상판, 앞 가림판, 옆판, 서랍장
  const desk = (at, drawers) => {
    put('top', tiled(DW, 0.026, DD, 0, TOP - 0.013, 0, 1.4), at);
    put('dark', part(DW, 0.006, 0.004, 0, TOP - 0.013, DD / 2 + 0.002), at);
    put('alu', part(DW - 0.06, 0.05, 0.03, 0, TOP - 0.055, -DD / 2 + 0.05), at);
    for (const s of [-1, 1]) {
      put('white', part(0.025, TOP - 0.05, DD - 0.18, s * (DW / 2 - 0.02), (TOP - 0.03) / 2 + 0.01, -0.06), at);
      put('dark', part(0.04, 0.02, DD - 0.14, s * (DW / 2 - 0.02), 0.01, -0.06), at);
    }
    const x = 0, z = 0, box = at.clone().multiply(matrix(drawers * (DW / 2 - 0.3), 0, DD / 2 - 0.4)).scale(SCALE);   // 바퀴 달린 3단 서랍
    put('white', part(0.4, 0.56, 0.54, x, 0.34, z), box);
    for (const [y, h] of [[0.535, 0.13], [0.385, 0.13], [0.185, 0.23]]) {
      put('white', part(0.384, h, 0.016, x, y, z + 0.276), box);
      put('dark', part(0.39, 0.008, 0.008, x, y + h / 2 + 0.008, z + 0.272), box);
      put('alu', part(0.14, 0.014, 0.022, x, y + h / 2 - 0.035, z + 0.29), box);
    }
    for (const a of [-0.16, 0.16]) for (const b of [-0.22, 0.22]) put('dark', tube(0.025, 0.03, x + a, 0.028, z + b, 0, 0, Math.PI / 2), box);
  };

  // 사무용 의자 (앉은 사람이 -z를 본다). 원점 = 바닥 가운데
  const chair = (at) => {
    put('seat', cushion(0.48, 0.08, 0.47, 0.035).applyMatrix4(matrix(0, 0.47, 0)), at);
    put('seat', cushion(0.44, 0.52, 0.06, 0.028).applyMatrix4(matrix(0, 0.84, 0.235, 0.13)), at);
    put('dark', part(0.07, 0.34, 0.02, 0, 0.6, 0.25, 0.05), at);
    put('dark', part(0.2, 0.03, 0.26, 0, 0.42, 0.03), at);
    put('alu', tube(0.025, 0.24, 0, 0.3, 0), at);
    put('dark', tube(0.036, 0.13, 0, 0.17, 0), at);
    for (const s of [-1, 1]) {                                              // 팔걸이
      put('dark', part(0.03, 0.2, 0.04, s * 0.265, 0.56, 0.04), at);
      put('dark', part(0.09, 0.02, 0.04, s * 0.225, 0.455, 0.04), at);
      put('dark', cushion(0.06, 0.03, 0.26, 0.012).applyMatrix4(matrix(s * 0.265, 0.67, 0.02)), at);
    }
    for (let i = 0; i < 5; i++) {                                           // 다섯 발과 바퀴
      const a = i / 5 * Math.PI * 2, spin = matrix(0, 0, 0, 0, a, 0), g = (q) => q.applyMatrix4(spin);
      put('dark', g(part(0.045, 0.03, 0.29, 0, 0.095, 0.155, 0.12)), at);
      put('dark', g(tube(0.027, 0.045, 0, 0.028, 0.29, 0, 0, Math.PI / 2)), at);
    }
  };
  // 자리 좌표(책상 가운데가 원점)에 1.2배로 놓는다
  const world = (seat, x, y, z, ry = 0) => seat.at.clone().multiply(matrix(x, y, z, 0, ry, 0)).scale(SCALE);

  // ── 책상 위 물건 (자리 좌표, 상판 높이 기준) ──
  const Y = TOP + 0.001;
  const monitor = (at) => {
    put('dark', part(0.52, 0.32, 0.03, 0, 0.3, 0, -0.06), at);
    put('screen', part(0.485, 0.275, 0.004, 0, 0.306, 0.0155, -0.06), at);
    put('dark', part(0.2, 0.17, 0.04, 0, 0.3, -0.03, -0.06), at);
    put('dark', part(0.05, 0.2, 0.025, 0, 0.11, -0.045), at);
    put('dark', part(0.24, 0.014, 0.17, 0, 0.007, -0.02), at);
  };
  const keyboard = (at) => {
    put('dark', part(0.44, 0.018, 0.145, 0, 0.009, 0), at);
    put('sheet', print('keys', 0.43, 0.136).translate(0, 0.0186, 0), at);
  };
  const mouse = (at) => put('dark', new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.031, 0.03, 0.054), at);
  const papers = (at, name, n) => {              // 종이 더미. n: 두께 (장)
    const h = n * 0.0011;
    put('white', part(0.21, h, 0.297, 0, h / 2, 0), at);
    put('sheet', print(name, 0.21, 0.297).translate(0, h + 0.0006, 0), at);
  };
  const mug = (at) => {
    put('white', new THREE.CylinderGeometry(0.04, 0.036, 0.095, 18, 1, true).translate(0, 0.0475, 0), at);
    put('dark', new THREE.CylinderGeometry(0.0385, 0.0385, 0.004, 18).translate(0, 0.075, 0), at);
    put('white', new THREE.TorusGeometry(0.027, 0.006, 6, 12, Math.PI).rotateZ(-Math.PI / 2).translate(0.038, 0.05, 0), at);
  };
  const pens = (at) => {
    put('dark', new THREE.CylinderGeometry(0.036, 0.034, 0.1, 14).translate(0, 0.05, 0), at);
    for (let i = 0; i < 5; i++) {
      const a = i * 1.3, l = 0.14 + 0.012 * (i % 3);
      put(['alu', 'white', 'dark'][i % 3], tube(0.004, l, Math.cos(a) * 0.018, 0.03 + l / 2, Math.sin(a) * 0.018, Math.sin(a) * 0.14, 0, -Math.cos(a) * 0.14), at);
    }
  };
  const books = (at, from, n) => {               // 칸막이에 기대 세운 책과 파일철 (책등이 +z를 본다)
    let x = 0;
    for (let i = 0; i < n; i++) {
      const w = 0.026 + rand() * 0.022, h = 0.22 + rand() * 0.08, d = 0.18 + rand() * 0.03;
      put('pages', part(w - 0.004, h - 0.01, d - 0.01, x + w / 2, h / 2, -0.004), at);
      const name = `book${(from + i) % OFFICE_SHEET.books}`;
      put('cover', print(name, w, h).rotateX(Math.PI / 2).translate(x + w / 2, h / 2, d / 2), at);
      for (const s of [-1, 1]) {                 // 표지 (책등과 같은 색이 이어진다)
        const g = print(name, 0.02, h).rotateX(Math.PI / 2), uv = g.attributes.uv, u = (uv.getX(0) + uv.getX(1)) / 2 - 0.45 * (uv.getX(1) - uv.getX(0));
        for (let k = 0; k < 4; k++) uv.setX(k, u);
        put('cover', g.scale(d / 0.02, 1, 1).rotateY(s * Math.PI / 2).translate(x + w / 2 + s * w / 2, h / 2, 0), at);
      }
      x += w + 0.001;
    }
    put('pages', part(0.003, 0.17, 0.14, x + 0.002, 0.085, 0), at);
  };
  const phone = (at) => {
    put('dark', part(0.17, 0.035, 0.2, 0, 0.025, 0, 0.09), at);
    put('sheet', print('pad', 0.085, 0.12).rotateX(0.09).translate(0.034, 0.0435, 0.02), at);
    put('dark', cushion(0.05, 0.036, 0.21, 0.014).applyMatrix4(matrix(-0.055, 0.058, 0, 0.09)), at);
  };
  const calendar = (at) => {
    put('sheet', print('calendar', 0.21, 0.148).rotateX(Math.PI / 2 - 0.3).translate(0, 0.0735, 0.0235), at);
    put('white', part(0.21, 0.15, 0.003, 0, 0.072, 0.02, -0.3), at);
    put('white', part(0.21, 0.15, 0.003, 0, 0.072, -0.024, 0.3), at);
  };
  const tower = (at) => {                        // 책상 밑 컴퓨터
    put('dark', part(0.17, 0.38, 0.4, 0, 0.2, 0), at);
    put('screen', part(0.12, 0.02, 0.004, 0, 0.34, 0.201), at);
    put('alu', tube(0.009, 0.004, 0.05, 0.28, 0.202, Math.PI / 2), at);
  };
  // 가운데 칸막이에 붙인 쪽지와 종이
  const pin = (seat, name, x, y, tilt) => {
    const [w, h] = name.startsWith('memo') ? [0.075, 0.075] : [0.21, 0.297];
    put('sheet', print(name, w * BIG, h * BIG).rotateX(Math.PI / 2).rotateZ(tilt).translate(x, y, -DD / 2 + 0.008), seat.at.clone());
  };

  // ── 자리마다 다르게 ── (x = 앉은 사람의 좌우, f = 책상 앞 모서리에서 안쪽으로)
  const on = (s, x, f, ry = 0) => world(s, x, Y, DD / 2 - f, ry);
  const BACK = DD - 0.15;                        // 가운데 칸막이에 기대는 깊이
  const [A, B, C, E] = seats;                    // 안쪽 왼쪽, 안쪽 오른쪽, 문 쪽 왼쪽, 문 쪽 오른쪽 (문에서 봤을 때)
  seats.forEach((s, i) => desk(s.at, i === 0 || i === 3 ? 1 : -1));
  // A: 채점하다 만 자리
  monitor(on(A, -0.1, 0.8, 0.12)); keyboard(on(A, -0.12, 0.4, 0.05)); mouse(on(A, 0.27, 0.38, -0.2));
  papers(on(A, 0.66, 0.36, -0.12), 'exam', 46); papers(on(A, 0.62, 0.76, 0.05), 'exam', 22); pens(on(A, -0.66, 0.72));
  books(on(A, -0.94, BACK), 3, 6); papers(on(A, 0.76, 1.1, 0.03), 'exam', 70);
  tower(world(A, -0.7, 0, -0.2)); pin(A, 'memo0', 0.4, 1.12, 0.06); pin(A, 'memo1', 0.53, 1.08, -0.09);
  // B: 책이 많은 자리
  books(on(B, -0.94, BACK), 0, 13); monitor(on(B, 0.36, 0.8, -0.18)); keyboard(on(B, 0.3, 0.38, -0.06)); mouse(on(B, 0.68, 0.36));
  papers(on(B, -0.42, 0.34, 0.2), 'letter', 9); mug(on(B, -0.2, 0.62, 0.7)); papers(on(B, -0.7, 0.62, -0.1), 'exam', 30);
  tower(world(B, 0.7, 0, -0.2)); pin(B, 'table', -0.05, 1.09, 0.02);
  // C: 비어 가는 자리. 전화기와 달력만 남았다
  phone(on(C, 0.7, 0.62, 0.25)); calendar(on(C, 0.12, 0.86, -0.1)); papers(on(C, -0.3, 0.4, 0.35), 'table', 3); mug(on(C, -0.62, 0.7, 2.4));
  books(on(C, -0.94, BACK), 7, 4); pin(C, 'memo2', -0.3, 1.1, -0.05);
  // E: 서류가 쌓인 자리
  monitor(on(E, 0.02, 0.8, -0.05)); keyboard(on(E, 0, 0.38)); mouse(on(E, 0.4, 0.36, 0.3)); calendar(on(E, -0.6, 0.78, 0.2));
  papers(on(E, 0.8, 0.8, 0.06), 'letter', 95); papers(on(E, 0.78, 1.14, -0.04), 'table', 60); papers(on(E, -0.7, 0.34, -0.25), 'exam', 14);
  pens(on(E, 0.5, 0.74)); books(on(E, -0.94, BACK), 5, 5); tower(world(E, -0.7, 0, -0.2));
  pin(E, 'letter', -0.42, 1.09, -0.03); pin(E, 'memo3', 0.42, 1.12, 0.1); pin(E, 'memo0', 0.54, 1.08, -0.04);

  // ── 의자: 저마다 다르게 빠져 있고, 하나는 문 옆 구석에 넘어져 있다 ──
  // f = 책상 앞 모서리에서 바깥으로. 문 쪽 의자(E)는 안쪽 자리로 지나갈 수 있게 바짝 넣어 둔다
  for (const [s, x, f, ry] of [[A, -0.1, 0.3, 0.35], [B, 0.14, 0.42, -0.6], [E, -0.04, 0.13, 0.04]]) {
    const m = world(s, x, 0, DD / 2 + f, ry), v = new THREE.Vector3().setFromMatrixPosition(m);
    chair(m);
    colliders.push({ x: v.x, z: v.z, hx: 0.31, hz: 0.34, rot: s.side * Math.PI / 2 + ry, low: true });
  }
  {
    const TURN = -Math.PI / 2 + 0.1;
    const m = matrix(-0.92, 0.29 * BIG, D - 0.52, 0, TURN, 0).multiply(matrix(0, 0, 0, Math.PI / 2 + 0.06, 0, 0)).scale(SCALE);
    const v = new THREE.Vector3(0, 0.55, 0).applyMatrix4(m);
    chair(m);
    colliders.push({ x: v.x, z: v.z, hx: 0.35, hz: 0.64, rot: TURN, low: true });
  }

  // ── 바닥에 흩어진 종이 ──
  const names = ['exam', 'letter', 'table'];
  for (let i = 0; i < 13; i++) {
    const s = i % 2 ? 1 : -1, x = s * (REACH + 0.12 + rand() * (W / 2 - REACH - 0.36)), z = LEN * 0.3 + rand() * (D - LEN * 0.3 - 0.3);
    put('sheet', print(names[i % 3], 0.21, 0.297), matrix(x, 0.0045 + i * 0.0004, z, 0, rand() * 6.28, 0).scale(SCALE));
  }

  for (const [k, list] of Object.entries(bins)) {
    if (!list.length) continue;
    const m = new THREE.Mesh(merge(list), M[k]);
    m.castShadow = k !== 'floor' && k !== 'ceiling' && k !== 'sheet' && k !== 'cover';
    m.receiveShadow = true;
    parent.add(m);
  }
  return { colliders };
}
