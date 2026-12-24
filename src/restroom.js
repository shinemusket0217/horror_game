import * as THREE from 'three';
import { TEX as T, part, tube, merge, matrix } from './classroom.js';
import { REST_SHEET } from './textures.js';
import { hallWork } from './hallwork.js';

// 화장실 앞. 실제 사진을 보고 만들었다. 안은 아직 없어서 유리문은 모두 잠겨 있다.
//   staff: 교직원 화장실 (북쪽 복도). 안으로 들어간 유리문 둘, 그 사이의 덩어리에 흰 철문
//   buildRestFront: 1-7 맞은편 화장실 (중앙 복도). 파랗게 칠한 벽에 여자 화장실, 문이 열린 청소실, 옆으로 들어간 자리의 남자 화장실
// 좌표는 hallwork.js와 같다: x = 벽을 마주 볼 때 왼쪽에서 오른쪽, z = 벽면에서 복도 쪽
const WT = 0.1, BAR = 0.06, HEAD = 2.22, TOP = 2.55;      // 벽 두께, 문틀 굵기, 문짝 위 가로대, 위쪽 창의 위

export function restKit(K) {
  const { M, std, put, slab, old, block, base, crack, cracks, frameAt, locked, steelDoor } = K;
  M.rest ||= std({ map: T.restSheetTexture(), roughness: 0.42 });
  M.restFront ||= std({ map: T.restSheetTexture(), roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  M.blue ||= std({ map: T.corridorWallTexture(1733, 'blue'), roughness: 0.85 });
  const cell = (geo, name) => {
    const [sx, sy, sw, sh] = REST_SHEET.cells[name], uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (sx + 2 + uv.getX(i) * (sw - 4)) / REST_SHEET.w, 1 - (sy + 2 + (1 - uv.getY(i)) * (sh - 4)) / REST_SHEET.h);
    return geo;
  };
  const rest = (geo, name, m) => put('rest', cell(geo, name), m);
  const flat = (name, a, b, y0, y1, d = 0.003) => put('restFront', cell(new THREE.PlaneGeometry(b - a, y1 - y0).translate((a + b) / 2, (y0 + y1) / 2, d), name));
  const within = (m, f) => { const s = K.side; K.at(s.clone().multiply(m)); f(); K.at(s); };      // 벽에서 갈라져 나간 면의 좌표로
  const mould = (a, b, d0 = 0) => put('skirting', slab(a, b, K.CH - 0.034, K.CH, d0, d0 + 0.047));
  const wall = (a, b, mat, d0 = -WT) => { old(mat, slab(a, b, 0, K.CH, d0, 0)); base(a, b, 0); mould(a, b); block(a, b, d0, 0); };

  // 스테인리스 틀에 끼운 불투명 유리문. a~b = 틀의 바깥 폭. glass: 유리 칸의 이름, grip: 손잡이가 있는 쪽, open: 안쪽으로 열린 각도(경첩은 손잡이 반대쪽), top: 위쪽 창의 칸
  const door = (a, b, { glass, grip = 'left', open = 0, top = 'topfrost', mat = 'blue', room }) => {
    const l = a + BAR, r = b - BAR, w = r - l - 0.012, h = HEAD - 0.02, s = 0.075, k = grip === 'left' ? -1 : 1;
    const steel = (...q) => rest(slab(...q), 'steel');
    steel(a, l, 0, TOP, -0.11, 0.02); steel(r, b, 0, TOP, -0.11, 0.02); steel(l, r, TOP - 0.05, TOP, -0.11, 0.02); steel(l, r, HEAD, HEAD + 0.07, -0.11, 0.015); steel(l, r, 0, 0.012, -0.1, 0);
    rest(slab(l, r, HEAD + 0.07, TOP - 0.05, -0.05, -0.04), top);
    old(mat, slab(a, b, TOP, K.CH, -WT, 0)); mould(a, b);
    // 문짝: 원점 = 문 가운데의 바닥
    const geos = [], leaf = (geo, name) => geos.push(cell(geo, name)), x0 = -w / 2, x1 = w / 2, u = k * (w / 2 - s - 0.045);
    for (const q of [[x0, x0 + s, 0, h], [x1 - s, x1, 0, h], [x0 + s, x1 - s, 0, 0.1], [x0 + s, x1 - s, h - 0.09, h]]) leaf(slab(...q, -0.022, 0.022), 'steel');
    leaf(slab(x0 + s, x1 - s, 0.1, h - 0.09, -0.006, 0.006), glass);
    for (const e of [-1, 1]) {                                                         // 앞뒤의 세로 손잡이
      leaf(tube(0.015, 0.78, u, 1.12, e * 0.062), 'steel');
      for (const y of [0.86, 1.38]) leaf(tube(0.009, 0.056, u, y, e * 0.034, Math.PI / 2), 'steel');
    }
    if (open) {
      const m = matrix(k < 0 ? r - 0.006 : l + 0.006, 0.01, -0.05, 0, k * open, 0);
      for (const g of geos) put('rest', g.translate(k * w / 2, 0, 0).applyMatrix4(m));
      return;
    }
    const c = (l + r) / 2, g = frameAt()(c), mesh = new THREE.Mesh(merge(geos), M.rest);
    mesh.position.set(c, 0.01, -0.045); mesh.userData.dynamic = true; mesh.castShadow = mesh.receiveShadow = true; g.add(mesh);
    block(a, b, -0.12, 0); locked(g, l, r, room, mesh, HEAD);
  };
  const plate = (u, name) => {                                                         // 벽에서 튀어나온 이름표
    const w = 0.42, h = 0.158; rest(part(w, h, 0.018, 0, 0, 0), name, matrix(u, 2.3, w / 2 + 0.05, 0, Math.PI / 2, 0));
    rest(slab(u - 0.014, u + 0.014, 2.215, 2.385, 0, 0.055), 'pale');
  };
  const person = (x, y, h, col, skirt) => {                                            // 벽에 붙인 사람 그림. y = 발끝
    const q = h / 10, s = new THREE.Shape((skirt ? [[-1, 0], [1, 0], [1, 3.2], [2.5, 3.2], [1.1, 7.7], [-1.1, 7.7], [-2.5, 3.2], [-1, 3.2]] : [[-1.1, 0], [1.1, 0], [1.1, 3.8], [1.8, 3.8], [1.8, 7.7], [-1.8, 7.7], [-1.8, 3.8], [-1.1, 3.8]]).map(([a, b]) => new THREE.Vector2(a * q, b * q)));
    for (const g of [new THREE.ShapeGeometry(s), new THREE.CircleGeometry(q, 20).translate(0, 9 * q, 0)]) {
      const uv = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / q / 6 + 0.5, p.getY(i) / h);
      put('restFront', cell(g, col), matrix(x, y, 0.003));
    }
  };
  const switches = (x, y = 1.18) => { for (const u of [x - 0.065, x + 0.065]) { rest(slab(u - 0.037, u + 0.037, y - 0.06, y + 0.06, 0, 0.009), 'pale'); rest(part(0.036, 0.062, 0.01, u, y, 0.011, 0.09), 'ceramic'); } };
  const tact = (x, z) => put('restFront', cell(new THREE.PlaneGeometry(0.3, 0.3).rotateX(-Math.PI / 2), 'tact'), matrix(x, 0.004, z));      // 점자 블록

  // ── 교직원 화장실 ── 왼쪽(남)에서 오른쪽(북)으로: 여자, 철문이 있는 덩어리, 남자
  const staff = (a, b) => {
    const D = 0.8, p = a + 1.34, q = b - 1.22, c = (p + q) / 2, room = '교직원 화장실';
    const sides = [[a, 1], [p, -1], [q, 1], [b, -1]];                                    // 들어간 자리의 옆벽: 서 있는 자리와 바라보는 쪽
    for (const [x, s] of sides) {
      old('wall', s > 0 ? slab(x - 0.06, x, 0, K.CH, -D - WT, -WT) : slab(x, x + 0.06, 0, K.CH, -D - WT, -WT));
      put('skirting', slab(...(s > 0 ? [x - 0.01, x + 0.012] : [x - 0.012, x + 0.01]), 0, 0.1, -D, 0.012));
      put('skirting', slab(...(s > 0 ? [x - 0.01, x + 0.045] : [x - 0.045, x + 0.01]), K.CH - 0.034, K.CH, -D, 0.047));
    }
    block(a - 0.06, a, -D, 0); block(p, q, -D, 0); block(b, b + 0.06, -D, 0);
    // 가운데 덩어리의 앞: 바닥에서 뜬 철문, 양쪽의 사람 그림
    const w = 0.46;
    for (const [u, v] of [[p, c - w], [c + w, q]]) old('wall', slab(u, v, 0, K.CH, -WT, 0));
    base(p, q, 0); mould(p, q); steelDoor(c - w, c + w, room, { y0: 0.3, y1: 2.22, label: false });
    flat('notice', c - 0.13, c + 0.15, 1.36, 1.56, 0.0075);
    person((p + c - w) / 2, 1.5, 0.42, 'picto', true); person((q + c + w) / 2, 1.5, 0.42, 'picto', false);
    crack(q - 0.24, 0.72, 0, 0.6); crack(p + 0.2, 2.3, 0, 0.5);
    // 뒤로 들어간 유리문
    within(matrix(0, 0, -D), () => {
      old('blue', slab(a, a + 0.17, 0, K.CH, -WT, 0)); base(a, a + 0.17, 0); block(a, a + 0.17, -WT, 0);
      door(a + 0.17, p, { glass: 'dark1', grip: 'right', top: 'topdark', room }); door(q, b, { glass: 'dark2', grip: 'left', top: 'topdark', room });
    });
    within(matrix(a, 0, 0, 0, Math.PI / 2, 0), () => { switches(0.4); crack(0.45, 0.62, 0, 0.55); });
    plate(a - 0.16, 'plateW'); plate(b + 0.2, 'plateM');
    tact(a + 0.75, 0.42); tact(q + 0.6, 0.42);
  };
  return { cell, rest, flat, within, wall, mould, door, plate, person, switches, tact, staff };
}

// ── 1-7 맞은편 화장실 ── plan: 맵의 restFront { z: 앞벽의 면, parts: 서쪽부터 [wall 파란 벽 | steel 교직원 화장실 앞과 같은 철문 (관리 시설) | nook 들어간 자리와 남자 화장실 | closet 청소실 | door 여자 화장실] }
export function buildRestFront(scene, { plan, Y, CH, wall: paint, wood, skirting, colliders, interactables }) {
  const rand = T.rng(8300), x0 = plan.parts[0].x, end = plan.parts.at(-1), x1 = end.x + end.w, DEEP = 1.5, IN = 1.25;
  const K = hallWork(scene, { Y, CH, rand, zones: ['restroom'], zoneAt: () => 0, wall: paint, wood, skirting, colliders, interactables });
  const { put, slab, old, block, base, crack, cracks } = K, R = restKit(K), front = matrix(0, 0, plan.z);
  const jamb = (x, s, d0, d1, thick = 0.06) => {                                       // 앞벽에서 안쪽으로 꺾인 벽. s: 바라보는 쪽(+1 = 동쪽)
    old('blue', s > 0 ? slab(x - thick, x, 0, CH, d0, d1) : slab(x, x + thick, 0, CH, d0, d1)); block(...(s > 0 ? [x - thick, x] : [x, x + thick]), d0, d1);
    put('skirting', slab(...(s > 0 ? [x - 0.01, x + 0.012] : [x - 0.012, x + 0.01]), 0, 0.1, d0, d1 + 0.012));
  };
  K.at(front);
  const make = {
    wall: (a, b) => { R.wall(a, b, 'blue'); if (b - a > 1.2) cracks(a, b, 0); },
    steel: (a, b, o) => { K.steelDoor(a, b, o.room, { y0: 0.3, y1: 2.22, label: false, mat: 'blue' }); R.mould(a, b); crack(a + 0.2, 2.42, 0, 0.4); },
    nook: (a, b) => {
      const step = 0.12;                                                               // 서쪽 벽은 안쪽에서 한 번 더 물러난다
      jamb(a, 1, -0.72, -WT, step); jamb(a - step, 1, -DEEP, -0.72); jamb(b, -1, -DEEP, -WT);
      R.within(matrix(0, 0, -DEEP), () => {
        const r = b - 0.07, l = r - 1.0;
        R.wall(a - step, l, 'blue'); R.wall(r, b, 'blue'); R.door(l, r, { glass: 'frost2', grip: 'left', room: '화장실(남)' });
        R.flat('band', l - 0.42, l, 1.03, 1.33); R.person(l - 0.2, 1.46, 0.4, 'pale', false); crack(l - 0.5, 2.0, 0, 0.7);
      });
      R.within(matrix(b, 0, 0, 0, -Math.PI / 2, 0), () => crack(-0.8, 0.9, 0, 0.8));
      R.plate(a - 0.1, 'signM');
    },
    closet: (a, b) => {                                                                // 청소실: 문이 안쪽으로 열린 채
      const l = a - 0.17, r = b + 0.42, w = r - l, y = CH, S = (k) => k * 1.6;
      R.door(a, b, { glass: 'frost0', grip: 'left', open: 1.42 });
      const tile = (len, m) => { const g = new THREE.PlaneGeometry(len, y), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setX(i, uv.getX(i) * len / 1.6); put('rest', R.cell(g, 'marble').translate(len / 2, y / 2, 0), m); };
      tile(w, matrix(l, 0, -IN)); tile(IN - WT, matrix(l, 0, -WT, 0, Math.PI / 2, 0)); tile(IN - WT, matrix(r, 0, -IN, 0, -Math.PI / 2, 0));
      R.rest(new THREE.PlaneGeometry(w, IN).rotateX(-Math.PI / 2), 'floor', matrix((l + r) / 2, 0.004, -IN / 2));
      for (const [p, q] of [[l, a], [b, r]]) put('lower', new THREE.PlaneGeometry(q - p, y).rotateY(Math.PI).translate((p + q) / 2, y / 2, -WT - 0.002));
      block(l - 0.05, l, -IN, -WT); block(r, r + 0.05, -IN, -WT); block(l, r, -IN - 0.05, -IN);
      // 청소용 싱크: 높은 등판, 깊은 통, 굵은 다리, 수도꼭지 둘
      const c = a + 0.36, at = (u, v, d, ...t) => matrix(c + u, v, -IN + d, ...t), pot = (g, m) => R.rest(g, 'ceramic', m), basin = (x, h, z, k, kz) => { const g = new THREE.BoxGeometry(x, h, z).translate(0, h / 2, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.01) { p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * kz); } g.computeVertexNormals(); return g; };
      const back = new THREE.Shape(); back.moveTo(-0.23, 0); back.lineTo(0.23, 0); back.lineTo(0.21, 0.34); back.quadraticCurveTo(0.2, 0.42, 0.12, 0.42); back.lineTo(-0.12, 0.42); back.quadraticCurveTo(-0.2, 0.42, -0.21, 0.34); back.closePath();
      const plateGeo = new THREE.ExtrudeGeometry(back, { depth: 0.05, bevelEnabled: false }); { const uv = plateGeo.attributes.uv, p = plateGeo.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) + 0.5, p.getY(i) * 2); }
      pot(plateGeo, at(0, 0.62, 0.01));
      pot(basin(0.42, 0.34, 0.36, 0.84, 0.74), at(0, 0.36, 0.22));
      for (const [x, z, u, d] of [[0.5, 0.05, 0, 0.41], [0.05, 0.4, -0.225, 0.22], [0.05, 0.4, 0.225, 0.22]]) pot(new THREE.BoxGeometry(x, 0.07, z), at(u, 0.7, d));
      R.rest(new THREE.PlaneGeometry(0.4, 0.34).rotateX(-Math.PI / 2), 'rubber', at(0, 0.703, 0.21));
      pot(tube(0.055, 0.36, 0, 0.18, 0), at(0.02, 0, 0.17)); pot(tube(0.1, 0.05, 0, 0.025, 0), at(0.02, 0, 0.17));
      for (const u of [-0.11, 0.1]) { const st = (g) => R.rest(g, 'steel', at(u, 0.93, 0.06)); st(tube(0.018, 0.07, 0, 0, 0.03, Math.PI / 2)); st(tube(0.012, 0.08, 0, -0.035, 0.07)); st(part(0.05, 0.012, 0.012, 0, 0.03, 0.04)); }
      block(c - 0.25, c + 0.25, -IN, -IN + 0.44, true);
      // 노란 대걸레 통
      const bucket = (g, name, ...t) => R.rest(g, name, matrix(a + 0.12, 0, -0.62, 0, 0.5, 0).multiply(matrix(...t)));
      const tub = basin(0.3, 0.32, 0.42, 0.78, 0.8);
      bucket(tub, 'yellow', 0, 0.09, 0); bucket(new THREE.PlaneGeometry(0.27, 0.39).rotateX(-Math.PI / 2), 'rubber', 0, 0.412, 0);
      bucket(basin(0.24, 0.24, 0.17, 0.7, 0.7), 'yellow', 0, 0.4, -0.14); bucket(new THREE.PlaneGeometry(0.21, 0.14).rotateX(-Math.PI / 2), 'rubber', 0, 0.642, -0.14); bucket(tube(0.012, 0.42, 0, 0, 0), 'steel', 0.13, 0.78, -0.14, 0.5, 0, 0);
      for (const u of [-0.1, 0.1]) for (const d of [-0.15, 0.15]) bucket(tube(0.035, 0.024, 0, 0, 0, 0, 0, Math.PI / 2), 'rubber', u, 0.036, d);
      block(a - 0.06, a + 0.3, -0.86, -0.4, true); block(b - 0.12, b - 0.02, -0.7, -WT);
      K.mop(matrix(l + 0.1, 1.5, -0.2, 0, Math.PI / 2, 0.06));
    },
    door: (a, b) => {                                                                  // 여자 화장실
      R.door(a, b, { glass: 'frost1', grip: 'left', room: '화장실(여)' });
      R.flat('band', a - 0.46, a, 1.03, 1.33); R.switches(a - 0.2); R.person(a - 0.21, 1.46, 0.4, 'pale', true); R.plate(a - 0.14, 'signW'); R.tact((a + b) / 2 - 0.1, 0.45);
    },
  };
  for (const o of plan.parts) make[o.t](o.x, o.x + o.w, o);
  {                                                                                    // 청소실 왼쪽의 스위치, 오른쪽의 비상등과 콘센트
    const c = plan.parts.find((o) => o.t === 'closet'), l = c.x, r = c.x + c.w, box = (...q) => R.rest(slab(...q), 'pale');
    R.flat('band', l - 0.49, l, 1.03, 1.33); R.switches(l - 0.2);
    box(r + 0.24, r + 0.44, 2.2, 2.32, 0, 0.07); for (const u of [r + 0.28, r + 0.4]) R.rest(tube(0.045, 0.05, u, 2.37, 0.05, Math.PI / 2), 'ceramic');
    box(r + 0.26, r + 0.38, 0.9, 1.02, 0, 0.03);
  }
  K.flush();
  return { extras: [{ name: '화장실 앞', cluster: 'restroom', x0, x1, z0: plan.z - DEEP, z1: plan.z }], update: (dt) => { for (const u of K.updates) u(dt); } };
}
