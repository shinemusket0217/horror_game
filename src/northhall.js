import * as THREE from 'three';
import { TEX as T, part, tube, merge, matrix, boxUV, doorLeaf } from './classroom.js';
import { HALL_SHEET } from './textures.js';
import { wallUV } from './corridor.js';
import { hallKit } from './hallkit.js';
import { railWindow, railWindowMaterials } from './railwindow.js';
import { P as POST, HEAD, RAIL, glassKit } from './glasskit.js';

// 4층 북쪽 복도 (홈베이스에서 미술실1까지). 실제 복도 사진을 보고 만들었다. 맵의 "northHall"에 적힌 순서대로 양쪽 벽을 세운다.
//   wall 낡은 벽 | paint 위는 파랑, 가운데 흰 줄, 아래는 회색 벽 | post 스테인리스 기둥 | open 문 없는 문간
//   door 나무 미닫이문 한 쌍(잠김) | win 나무 틀 유리창 한 칸 | steel 관리 시설의 흰 철문(잠김) | glass 1학년부의 철제 틀 유리문(열린다)
//   in: 벽이 이만큼(m) 들어가 있다, back: 기둥이 뒤로 이만큼 두껍다, sign: 이름표 (1 = 방 이름), cover: 유리를 안에서 가렸다
// 골목 둘: 양치 시설로 들어가는 좁은 골목(안쪽에서 북쪽으로 꺾인다)과, 검은 타일의 사물함 골목(막다른 길). 둘 다 턱이 없다
//
// 벽마다 좌표계가 하나씩: x = 벽을 마주 볼 때 왼쪽에서 오른쪽, y = 바닥에서, z = 벽면에서 복도 쪽
const WT = 0.1, SILL = 1.05, TRANSOM = 2.2, TOP = 2.62;       // 벽 두께, 창턱, 위쪽 창의 아래와 위

export function buildNorthHall(scene, { hall, scale: S, windows, Y, CH, T: OUT, wall, wood, skirting, colliders, interactables, shards }) {
  const std = (o) => new THREE.MeshStandardMaterial(o), rand = T.rng(6100), updates = [];
  const front = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
  const painted = std({ map: T.corridorWallTexture(1718, true), roughness: 0.9 });
  const names = [...hall.west.parts, ...hall.east.parts].filter((p) => p.sign).map((p) => (p.sign === 1 ? p.room : p.sign));
  const M = {
    wall, wood, skirting, paint: painted, ...railWindowMaterials(wood),
    lower: std({ map: T.paintTexture('#e6e6e2', 9), roughness: 0.55 }),
    glass: std({ color: 0x2a3644, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.3, depthWrite: false, side: THREE.DoubleSide }),
    frost: std({ color: 0xdfe8e5, transparent: true, opacity: 0.66, roughness: 0.6, depthWrite: false, side: THREE.DoubleSide }),
    steel: std({ color: 0x8b8a86, metalness: 0.5, roughness: 0.4 }),
    white: std({ color: 0xd9d4c4, roughness: 0.55 }), dark: std({ color: 0x262626, roughness: 0.6 }),
    black: std({ map: T.hallTileTexture('black'), roughness: 0.4 }), tile: std({ map: T.hallTileTexture('beige'), roughness: 0.35 }),
    locker: std({ map: T.hallSheetTexture(), roughness: 0.6 }), lockerFront: std({ map: T.hallSheetTexture(), roughness: 0.6, ...front }),
    sheet: std({ map: T.endSheetTexture(), roughness: 0.55 }), print: std({ map: T.endSheetTexture(), roughness: 0.6, ...front }),
    sign: std({ map: T.signTexture(names), roughness: 0.7 }),
    exit: std({ color: 0x1c5a3a, emissive: 0x18a060, emissiveIntensity: 0.55, roughness: 0.4 }),        // 유도등: 비상 전원이라 아직 켜져 있다
  };
  [1, 3, 4].forEach((s, i) => { M[`split${i}`] = std({ map: T.crackTexture(s), transparent: true, depthWrite: false, roughness: 0.9, ...front }); });
  const NO_CAST = new Set(['glass', 'frost', 'print', 'lockerFront', 'night', 'stone', 'crack', 'black', 'tile', 'skirting', 'exit', 'split0', 'split1', 'split2']);

  // 북쪽 반과 남쪽 반을 따로 묶어서 멀리 있는 쪽은 그리지 않는다
  const MID = 21 * S, bins = { n: {}, s: {} }, roots = {};
  const x0 = 37.35 * S, x1 = hall.east.x + 0.4;
  for (const k of ['n', 's']) { const g = roots[k] = new THREE.Group(); g.position.y = Y; g.userData.cluster = `hall:${k}`; scene.add(g); g.updateMatrixWorld(true); }
  let side = new THREE.Matrix4();
  const _c = new THREE.Vector3();
  const put = (k, geo, at) => {
    if (at) geo.applyMatrix4(at);
    geo.applyMatrix4(side); geo.computeBoundingBox();
    const b = bins[geo.boundingBox.getCenter(_c).z < MID ? 'n' : 's'];
    (b[k] ||= []).push(geo);
  };
  const { cellUV, paint, print, rod, disc, bin, crate, mop } = hallKit(put);
  const slab = (a, b, y0, y1, d0, d1) => part(b - a, y1 - y0, d1 - d0, (a + b) / 2, (y0 + y1) / 2, (d0 + d1) / 2);
  const old = (k, geo) => { geo.applyMatrix4(side); wallUV(geo); geo.applyMatrix4(side.clone().invert()); put(k, geo); };       // 무늬가 옆 벽과 이어지게 세계 좌표로
  const beam = (a, b, y0, y1, d0, d1) => put('wood', boxUV(slab(a, b, y0, y1, d0, d1), b - a, y1 - y0, d1 - d0, 1));
  const pane = (k, a, b, y0, y1, d) => put(k, new THREE.PlaneGeometry(b - a, y1 - y0).translate((a + b) / 2, (y0 + y1) / 2, d));
  const block = (a, b, d0, d1, low) => {
    const v = new THREE.Vector3((a + b) / 2, 0, (d0 + d1) / 2).applyMatrix4(side), turned = Math.abs(side.elements[0]) < 0.5, [hu, hd] = [(b - a) / 2, (d1 - d0) / 2];
    const c = { x: v.x, z: v.z, hx: turned ? hd : hu, hz: turned ? hu : hd, rot: 0, ...(low && { low: true }) };
    colliders.push(c); return c;
  };
  const crack = (u, y, d, size, sy = 1) => put(`split${Math.floor(rand() * 3)}`, new THREE.PlaneGeometry(size, size).rotateZ(rand() * 6.3).scale(1, sy, 1).translate(u, y, d + 0.004));
  const cracks = (a, b, d, y0 = 0, y1 = CH) => {                                    // 벽의 금: 간격, 높이, 크기를 제각각으로
    for (let u = a + 0.2 + rand() * 1.4; ;) {
      const size = Math.min(0.55 + rand() * 0.9, (y1 - y0) * 0.72), h = size * 0.62;
      if (u + h * 2 > b) break;
      crack(u + h, Math.min(y1 - h, y0 + h + rand() * (y1 - y0 - h * 2)), d, size);
      u += h * 2 + 0.5 + rand() * 3;
    }
  };
  const base = (a, b, d) => put('skirting', slab(a, b, 0, 0.1, d - 0.004, d + 0.012));
  const cell = (geo, name) => {                                                     // 사물함 그림의 한 칸을 면 전체에
    const [sx, sy, sw, sh] = HALL_SHEET.cells[name], uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (sx + 2 + uv.getX(i) * (sw - 4)) / HALL_SHEET.w, 1 - (sy + 2 + (1 - uv.getY(i)) * (sh - 4)) / HALL_SHEET.h);
    return geo;
  };

  // ── 문과 창 ──
  const toWorld = (g, it, room) => {                                                // E키로 쓰는 것: 좌표를 세계 좌표로
    const back = g.matrixWorld.clone().invert(), { inside } = it;
    it.position = g.localToWorld(it.position.clone()); it.room = room; it.frame = g;
    it.inside = (x, z) => { const v = new THREE.Vector3(x, Y, z).applyMatrix4(back); return inside(v.x, v.z); };
    interactables.push(it);
  };
  const frameAt = () => {                                                           // 지금 벽의 좌표계를 가진 묶음 (움직이는 문짝용)
    const g = new THREE.Group();
    side.decompose(g.position, g.quaternion, g.scale);
    return (u) => { roots[new THREE.Vector3(u, 0, 0).applyMatrix4(side).z < MID ? 'n' : 's'].add(g); g.updateMatrixWorld(true); return g; };
  };
  const posts = (a, b) => { for (const u of [a, b]) beam(u - 0.045, u + 0.045, 0, CH, -0.13, 0.03); };
  const upper = (a, b) => {                                                         // 위쪽 작은 창 두 장
    const c = (a + b) / 2;
    beam(a, b, 2.1, TRANSOM, -0.12, 0.02); beam(a, b, TOP, CH, -0.12, 0.02);
    beam(c - 0.03, c + 0.03, TRANSOM, TOP, -0.1, 0);
    pane('glass', a, b, TRANSOM, TOP, -0.05);
  };
  const rattler = (leaf) => {                                                       // 덜컹: 녹음에서 걸리는 때마다 튄다 (classroom.js와 같다)
    let t = 1; const x = leaf.position.x;
    updates.push((dt) => {
      if (t >= 1) return;
      t = Math.min(1, t + dt);
      let k = 0;
      if (t < 1) for (const [at, a] of [[0.03, 0.006], [0.2, 0.005], [0.29, 0.008]]) if (t > at) k += a * Math.exp((at - t) * 14) * Math.sin((t - at) * 70);
      leaf.position.x = x + k;
    });
    return () => { t = 0; };
  };
  const doorMat = std({ map: T.doorTexture(), roughness: 0.6 });
  const locked = (g, a, b, room, leaf, h) => toWorld(g, {
    kind: 'door', which: 'locked', label: '문 열기', opened: false, message: '(잠겨있는 듯 하다)',
    position: new THREE.Vector3((a + b) / 2, 1.02, -0.02), box: new THREE.Box3(new THREE.Vector3(a, 0, -0.13), new THREE.Vector3(b, h, 0.03)),
    rattle: rattler(leaf), inside: (x, z) => x > a - 1 && x < b + 1 && z > 0 && z < 1.9,
  }, room);
  const make = {
    wall: (a, b, o, k = 'wall') => {
      const d1 = -(o.in || 0), d0 = d1 - (o.back || WT);
      old(k, slab(a, b, 0, CH, d0, d1));
      put('skirting', slab(a - (o.back ? 0.012 : 0), b + (o.back ? 0.012 : 0), 0, 0.1, d0 - 0.012, d1 + 0.012));
      block(a, b, d0, d1);
      if (b - a > 1.2) cracks(a, b, d1);
    },
    paint: (a, b, o) => make.wall(a, b, o, 'paint'),
    post: (a, b) => { put('steel', slab(a, b, 0, CH, -0.4, 0.015)); block(a, b, -0.4, 0.015); },
    open: (a, b) => {
      old('wall', slab(a, b, 2.1, CH, -WT, 0));
      for (const u of [a, b]) put('steel', slab(u - 0.03, u + 0.03, 0, 2.13, -WT - 0.015, 0.015));
      put('steel', slab(a, b, 2.07, 2.13, -WT - 0.015, 0.015));
    },
    win: (a, b, o) => {
      posts(a, b); upper(a, b);
      put('lower', boxUV(slab(a, b, 0, SILL, -WT, -0.01), b - a, SILL, WT, 4)); old('wall', new THREE.PlaneGeometry(b - a, SILL).translate((a + b) / 2, SILL / 2, 0));
      base(a, b, 0); beam(a, b, SILL, SILL + 0.07, -0.14, 0.04);
      const l = a + 0.045, r = b - 0.045, c = (l + r) / 2, y0 = SILL + 0.07, y1 = 2.1, s = 0.045, fog = o.cover ? y1 - s : y0 + 0.6;
      for (const [p, q, d] of [[l, c + 0.025, -0.035], [c - 0.025, r, -0.065]]) {      // 창짝 두 장이 서로 다른 레일에 있다
        beam(p, q, y0, y0 + s, d - 0.013, d + 0.013); beam(p, q, y1 - s, y1, d - 0.013, d + 0.013);
        beam(p, p + s, y0 + s, y1 - s, d - 0.013, d + 0.013); beam(q - s, q, y0 + s, y1 - s, d - 0.013, d + 0.013);
        pane('glass', p + s, q - s, y0 + s, y1 - s, d); pane('frost', p + s, q - s, y0 + s, fog, d - 0.004);      // 아래쪽은 불투명 시트
        if (rand() < 0.4) put('crack', new THREE.PlaneGeometry(0.5, 0.5).rotateZ(rand() * 6.3).translate((p + q) / 2, 1.62, d + 0.002));
      }
      put('alu', slab(c - 0.012, c + 0.012, 1.55, 1.61, -0.022, -0.008));
      block(a, b, -WT, 0, true);
      if (rand() < 0.7) crack(a + 0.4 + rand() * (b - a - 0.8), 0.46, 0, 0.55);
    },
    door: (a, b, o) => {
      posts(a, b); upper(a, b);
      const l = a + 0.045, r = b - 0.045, c = (l + r) / 2, h = 2.08, g = frameAt()(c), geos = [], grips = [];
      for (const [p, q, d] of [[l, c + 0.03, -0.072], [c - 0.03, r, -0.028]]) {
        const w = q - p, leaf = doorLeaf(w, h, 0.04), { start, count } = leaf.groups[1], pos = leaf.attributes.position, uv = leaf.attributes.uv;
        for (let i = start; i < start + count; i++) uv.setXY(i, 0.03 + (pos.getZ(i) + 0.02) * 0.4, pos.getY(i) / h + 0.5);      // 옆면은 나뭇결만
        leaf.clearGroups();
        geos.push(leaf.translate((p + q) / 2 - c, h / 2 + 0.01, d));
        const u = (p === l ? p + 0.07 : q - 0.07) - c;
        grips.push(part(0.03, 0.42, 0.05, u, 1.12, d), part(0.045, 0.13, 0.05, u, 0.86, d));
        pane('glass', p + w * 0.42, q - w * 0.42, 1.24, 1.86, d);
      }
      const leaf = new THREE.Mesh(merge(geos), doorMat), grip = new THREE.Mesh(merge(grips), M.dark);
      leaf.position.x = c; leaf.userData.dynamic = true; leaf.castShadow = leaf.receiveShadow = grip.receiveShadow = true;
      leaf.add(grip); g.add(leaf);
      put('alu', slab(l, r, 0, 0.012, -WT, 0));
      block(a, b, -WT, 0);
      locked(g, a, b, o.room, leaf, h);
    },
    steel: (a, b, o) => {                                                            // 바닥에서 조금 떠 있는 흰 철문
      const y0 = 0.12, y1 = 2.14, c = (a + b) / 2, g = frameAt()(c), t = 0.05;
      old('wall', slab(a, b, 0, y0, -WT, 0)); old('wall', slab(a, b, y1, CH, -WT, 0)); base(a, b, 0);
      for (const q of [[a, a + t, y0, y1], [b - t, b, y0, y1], [a + t, b - t, y1 - t, y1], [a + t, b - t, y0, y0 + t * 0.6]]) put('white', slab(...q, -WT, 0.022));
      const leaf = new THREE.Mesh(cellUV(part(b - a - 2 * t - 0.01, y1 - y0 - t * 1.6 - 0.01, 0.04, 0, 0, 0), 'white', (i, p, uv) => [uv.getX(i), 0.42 + uv.getY(i) * 0.58]), M.sheet);
      leaf.position.set(c, (y0 + y1) / 2 - 0.01, -0.015); leaf.userData.dynamic = true; leaf.castShadow = leaf.receiveShadow = true;
      const u = -(b - a) / 2 + t + 0.075, y = -0.13;                                     // 손잡이와 열쇠구멍
      const knob = new THREE.Mesh(merge([tube(0.017, 0.05, u, y + 0.13, 0.04, Math.PI / 2), tube(0.028, 0.02, u, y + 0.13, 0.07, Math.PI / 2), tube(0.034, 0.012, u, y, 0.026, Math.PI / 2)]), M.steel);
      leaf.add(knob); g.add(leaf);
      put('print', print('label', 0.13, 0.1, c - 0.02, 1.66, 0.012));                    // 작은 표지판
      block(a, b, -WT, 0);
      locked(g, a, b, o.room, leaf, y1);
    },
    glass: (a, b, o) => glassFront(a, b, o),
  };

  // ── 1학년부: 오른쪽은 미닫이 유리문, 왼쪽은 뿌연 유리. 문은 뿌연 유리 뒤로 밀려 들어간다 ──
  const glassFront = (a, b, o) => {
    const c = (a + b) / 2, g = frameAt()(c), Z = -0.05, kit = glassKit({ Z, wall, skirting, rand }), rows = [[0.09, RAIL], [RAIL + 0.05, HEAD]];
    const steel = (...q) => kit.put('steel', kit.slab(...q));
    for (const u of [a, b - POST]) steel(u, u + POST, 0, CH, -WT, 0);
    steel(c - POST / 2, c + POST / 2, 0, CH, -0.06, 0);
    steel(a, b, HEAD, HEAD + POST, -0.095, -0.005); steel(a, b, CH - 0.05, CH, -0.095, -0.005);
    const l = a + POST, r = c - POST / 2, dl = c + POST / 2, dr = b - POST;
    steel(l, r, 0, 0.09, -0.06, -0.01); steel(l, r, RAIL, RAIL + 0.05, -0.05, -0.01);
    steel(dl, dr, 0, 0.012, -WT, 0);
    kit.put('frost', kit.pane(l, r, ...rows[0], -0.03));
    kit.shatter(l, r, ...rows[1], [l + 0.62, 1.52], { spokes: 13, hole: 0.15, seed: 611, regions: [[l, r, false]], z: -0.03 });
    for (const [p, q] of [[l, r], [dl, dr]]) kit.glaze(p, q, HEAD + POST, CH - 0.05, false, -0.05);
    kit.spill(l + 0.1, r - 0.1, 0.1, 0.8, 5, 26); kit.spill(l + 0.2, r - 0.1, -0.7, -0.2, 3, 14);
    { const v = new THREE.Vector3((l + r) / 2, 0, 0.4).applyMatrix4(side); shards.push({ x: v.x, z: v.z, r: 0.45 }); }
    kit.flush(g);
    block(a, c, -WT, 0, true); block(b - POST, b, -WT, 0);
    // 문짝
    const leaf = new THREE.Group(), w = dr - dl + 0.05, far = -(w - 0.04);
    leaf.position.set(dl - 0.05, 0, -0.08); leaf.userData.dynamic = true;
    for (const q of [[0, 0.05, 0.015, HEAD - 0.005], [w - 0.05, w, 0.015, HEAD - 0.005], [0.05, w - 0.05, 0.015, 0.11], [0.05, w - 0.05, HEAD - 0.08, HEAD - 0.005], [0.05, w - 0.05, RAIL, RAIL + 0.05]]) steel(...q, -0.016, 0.016);
    kit.glaze(0.05, w - 0.05, 0.11, RAIL, false, 0); kit.glaze(0.05, w - 0.05, RAIL + 0.05, HEAD - 0.08, false, 0);
    kit.put('dark', kit.slab(w - 0.042, w - 0.012, 0.98, 1.2, 0.016, 0.019));
    kit.put('sheet', kit.print('sign', 0.31, 0.24, w * 0.5, 1.52, 0.005));
    kit.flush(leaf); g.add(leaf);
    const shut = block(dl, dr, -WT, 0, true), home = shut.hx;
    let k = 0, to = 0, sec = 1; const start = leaf.position.x;
    const door = {
      kind: 'swing', slide: true, position: new THREE.Vector3((dl + dr) / 2, 1.1, Z), box: new THREE.Box3(new THREE.Vector3(dl, 0, -0.12), new THREE.Vector3(dr, HEAD, 0.02)),
      get label() { return to ? '문 닫기' : '문 열기'; }, get opened() { return to === 1; },
      toggle(s) { if (k !== to) return false; to = 1 - to; sec = s; shut.hx = -1; return true; },
      set(open) { k = to = open ? 1 : 0; leaf.position.x = start + far * k; shut.hx = open ? -1 : home; },
      rattle() {},
      // 문간에 서 있을 때는 닫지 못한다 (몸이 끼지 않게)
      inside: (x, z) => x > dl - 1 && x < dr + 1 && Math.abs(z) < 1.9 && !(to && x > dl - 0.25 && x < dr + 0.25 && z > -0.36 && z < 0.26),
    };
    updates.push((dt) => {
      if (k === to) return;
      k = to ? Math.min(1, k + dt / sec) : Math.max(0, k - dt / sec);
      leaf.position.x = start + far * k * k * (3 - 2 * k);
      if (k === to && !to) shut.hx = home;
    });
    toWorld(g, door, o.room);
  };

  // ── 이름표: 문 옆에서 복도로 튀어나온 판 ──
  const plate = (u, name) => {
    const i = names.indexOf(name), w = 0.44, h = 0.165;
    const g = part(w, h, 0.02, 0, 0, 0), uv = g.attributes.uv, n = g.attributes.normal;
    for (let k = 0; k < uv.count; k++) { const f = Math.abs(n.getZ(k)) > 0.5; uv.setXY(k, f ? uv.getX(k) : 0.01, 1 - (i + (f ? 1 - uv.getY(k) : 0.9)) / names.length); }
    put('sign', g, matrix(u, 2.36, w / 2 + 0.05, 0, Math.PI / 2, 0));
    put('steel', slab(u - 0.014, u + 0.014, 2.28, 2.44, 0, 0.06));
  };

  // ── 벽 세우기 ──
  const W = matrix(hall.west.x, 0, 0, 0, Math.PI / 2, 0), E = matrix(hall.east.x, 0, 0, 0, -Math.PI / 2, 0);      // 서쪽 벽은 x = -z, 동쪽 벽은 x = z
  for (const [m, dir, list] of [[W, -1, hall.west.parts], [E, 1, hall.east.parts]]) {
    side = m;
    for (const o of list) {
      const [a, b] = [dir * o.z, dir * (o.z + o.d)].sort((p, q) => p - q);
      make[o.t](a, b, o);
      if (o.sign) plate(dir < 0 ? (o.t === 'glass' ? b - 0.03 : a - 0.1) : b + 0.1, o.sign === 1 ? o.room : o.sign);
    }
    for (let i = 0; i < list.length; i++) {                                          // 천장과 만나는 모서리의 몰딩 (이어진 조각끼리 한 줄로)
      let j = i; while (j + 1 < list.length && Math.abs(list[j + 1].z - list[j].z - list[j].d) < 0.01 && !list[j + 1].in && !list[j].in) j++;
      const [a, b] = [dir * list[i].z, dir * (list[j].z + list[j].d)].sort((p, q) => p - q), d = -(list[i].in || 0);
      put('skirting', slab(a, b, CH - 0.034, CH, d, d + 0.047)); i = j;
    }
  }

  // ── 바깥벽의 큰 창과 그 사이 칠한 벽 ── F: 동쪽 바깥벽의 안쪽 면
  const F = matrix(49.18 * S - OUT, 0, 0, 0, -Math.PI / 2, 0), N = matrix(0, 0, 0.69 * S + OUT);
  windows.forEach((w, i) => {
    side = w.side === 'n' ? N : F;
    railWindow(put, { L: w.L, R: w.R, y0: w.y0, y1: w.y1, depth: OUT, pairs: w.side === 'n' || w.R - w.L > 3 ? 2 : 1, upper: true, cracks: [[[1, false, 0.6, 0.3], [2, true, 0.4, 2]], [[0, false, 0.6, 1.4]], [], [[1, false, 0.7, 2.6], [3, true, 0.42, 0.7]]][i], boards: 31 + i });
  });
  side = N;
  { const [a, b] = [hall.west.x, hall.east.x], w = windows[0]; put('skirting', slab(a, b, CH - 0.034, CH, 0, 0.047)); cracks(a, w.L - 0.1, 0); cracks(a, b, 0, 0.1, 1.05); }
  side = F;
  const z = (v) => v * S, big = windows.filter((w) => w.side === 'e'), skin = 0.006;
  const cover = (a, b, y0 = 0, y1 = CH) => old('paint', new THREE.PlaneGeometry(b - a, y1 - y0).translate((a + b) / 2, (y0 + y1) / 2, skin));
  {
    let a = z(25.56); const end = z(40.7);
    for (const w of big) { cover(a, w.L); cover(w.L, w.R, 0, w.y0); cover(w.L, w.R, w.y1, CH); a = w.R; }
    cover(a, end); put('skirting', slab(z(25.56), end, CH - 0.034, CH, 0, 0.047));
    // 두 창 사이: 위는 회색, 아래는 파랑 (다른 벽과 거꾸로)
    const g = new THREE.PlaneGeometry(big[1].L - big[0].R - 0.16, CH), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, 0.3 + uv.getX(i) * 0.13, 0.998 - uv.getY(i) * 0.996);
    put('paint', g.translate((big[0].R + big[1].L) / 2, CH / 2, 0.012));
    const p0 = z(31.5), p1 = z(32.1), dp = 0.45;                                       // 창 사이 기둥
    old('paint', slab(p0, p1, 0, CH, 0, dp)); put('skirting', slab(p0 - 0.012, p1 + 0.012, 0, 0.1, 0, dp + 0.012)); block(p0, p1, 0, dp);
    cracks(z(39.45), end, skin, 0.1, 1.6); cracks(z(36.3), end, skin, 1.9, CH); cracks(p0, p1, dp, 0.1, 1.4);
  }

  // ── 사물함 ── a~b를 폭 w쯤의 칸으로 나눈다. tiers: 한 줄에 몇 층, kinds: 칸 색을 고르는 함수
  const locker = (a, b, d0, depth, h, w, tiers, kinds) => {
    const n = Math.round((b - a) / w), u = (b - a) / n, foot = 0.06, top = 0.025, H = (h - foot - top) / tiers, d1 = d0 + depth;
    const body = (geo, name) => put('locker', cell(geo, name));
    body(slab(a, b, foot, h, d0, d1 - 0.02), 'side'); body(slab(a + 0.01, b - 0.01, 0, foot, d0, d1 - 0.05), 'side');
    body(slab(a - 0.008, b + 0.008, h - top, h, d0, d1 + 0.008), 'side');
    for (let i = 0; i < n; i++) for (let t = 0; t < tiers; t++) {
      const p = a + i * u, y0 = foot + t * H, name = kinds(i, t), ajar = rand();
      if (ajar > 0.13) { body(slab(p + 0.002, p + u - 0.002, y0 + 0.003, y0 + H - 0.003, d1 - 0.02, d1 - 0.002), name); continue; }
      // 열린 칸: 까만 속과 비스듬히 열린 문짝 (몇 개는 아예 떨어져 나갔다)
      put('locker', cell(new THREE.PlaneGeometry(u - 0.02, H - 0.03).translate(p + u / 2, y0 + H / 2, d1 - 0.016), 'black'));
      for (const [q0, q1, r0, r1] of [[p, p + 0.012, y0, y0 + H], [p + u - 0.012, p + u, y0, y0 + H], [p, p + u, y0, y0 + 0.015], [p, p + u, y0 + H - 0.015, y0 + H]]) body(slab(q0, q1, r0, r1, d1 - 0.02, d1 - 0.002), 'side');
      if (ajar < 0.03) continue;
      const turn = 0.25 + rand() * rand() * 1.5, m = matrix(p + 0.004, y0 + H / 2, d1 - 0.004, 0, -turn, ajar < 0.05 ? -0.05 : 0);
      put('locker', cell(part(u - 0.008, H - 0.008, 0.016, u / 2, 0, 0), name), m);
    }
    block(a, b, d0, d1, h < 1.2);
  };
  const beige = () => `l${Math.floor(rand() * 3)}`, two = (i, t) => `${(i + (t && 0)) % 2 ? 'g' : 'b'}${Math.floor(rand() * 3)}`;
  side = F;
  const LOW = 0.96;
  locker(z(26.2), z(31.46), 0.008, 0.42, LOW, 0.44, 1, beige);
  locker(z(32.14), z(34.7), 0.008, 0.42, LOW, 0.44, 1, beige);
  locker(z(36.7), z(39.6), 0.008, 0.42, LOW, 0.44, 1, beige);
  {                                                                                 // 게시판, 유도등, 대걸레
    const a = z(36.75), b = z(39.45), y0 = 1.12, y1 = 2.24;
    put('locker', slab(a, b, y0, y1, 0.006, 0.05).translate(0, 0, 0)); put('lockerFront', cell(new THREE.PlaneGeometry(b - a, y1 - y0).translate((a + b) / 2, (y0 + y1) / 2, 0.052), 'board'));
    const u = z(36.42); put('sheet', paint(slab(u - 0.12, u + 0.12, 0.62, 0.8, 0, 0.05), 'white')); put('exit', slab(u - 0.1, u + 0.1, 0.64, 0.78, 0.05, 0.053));
    put('white', slab(u - 0.06, u + 0.02, 0.7, 0.72, 0.053, 0.055)); put('white', new THREE.ConeGeometry(0.03, 0.045, 3).rotateZ(-Math.PI / 2).scale(1, 1, 0.05).translate(u + 0.035, 0.71, 0.054));
    for (const [q, t] of [[z(35.5), 0.03], [z(35.72), -0.05]]) mop(matrix(q, 1.655, 0.16, -0.17, 0, t));
  }
  side = W;
  const w = (v) => -v * S, IN = -0.3;                                                 // 서쪽 벽의 x, 들어간 벽면
  locker(w(39.8), w(34.7), IN + 0.006, 0.45, 1.72, 0.3, 2, two);
  {                                                                                 // 분리수거함과 노란 바구니
    const at = (v, d, ry = 0) => matrix(w(v), 0, d, 0, ry, 0);
    crate(at(34.32, -0.02, 0.1)); crate(at(34.3, 0, -0.15).multiply(matrix(0, 0.265, 0))); crate(matrix(w(33.92), 0.19, 0.12, 0, 0.35, 0).multiply(matrix(0, 0, 0, Math.PI / 2 - 0.25, 0, 0)));
    for (const [v, d] of [[33.05, -0.25], [33.05, 0.12], [33.62, -0.25], [33.62, 0.12]]) put('steel', slab(w(v) - 0.012, w(v) + 0.012, 0, 0.62, d - 0.012, d + 0.012));      // 선반
    put('sheet', paint(slab(w(33.64), w(33.03), 0.6, 0.625, -0.27, 0.14), 'black')); put('sheet', paint(slab(w(33.64), w(33.03), 0.14, 0.16, -0.27, 0.14), 'black'));
    bin('white', matrix(w(33.33), 0.625, -0.06, 0, 0.06, 0)); bin('green', matrix(w(33.33) + 0.05, 0.16, -0.06, 0, -0.05, 0));
    bin('blue', matrix(w(33.3), 0.19, 0.42, 0, 0.5, 0).multiply(matrix(0, 0, 0, 0, 0, Math.PI / 2 - 0.1)));                 // 넘어진 통
    for (const [v, d, r] of [[33.0, 0.55, 0.5], [33.65, 0.7, 1.7], [34.0, 0.52, 2.6]]) put('sheet', paint(part(0.2, 0.002, 0.145, 0, 0, 0), 'white'), matrix(w(v), 0.005, d, 0, r, 0));
    block(w(34.6), w(33.0), IN, 0.2, true);
  }
  {                                                                                 // 소화기와 표지
    const u = w(10.33), d = 0.17;
    put('print', print('extsign', 0.19, 0.25, u, 1.02, 0.01, 0.04));
    put('sheet', paint(tube(0.075, 0.4, u, 0.24, d), 'red')); put('sheet', paint(new THREE.SphereGeometry(0.075, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(u, 0.44, d), 'red'));
    put('sheet', paint(tube(0.022, 0.07, u, 0.54, d), 'black')); put('sheet', paint(part(0.12, 0.02, 0.025, u + 0.03, 0.585, d, 0, 0, 0.25), 'black')); put('sheet', paint(tube(0.09, 0.04, u, 0.02, d), 'black'));
    put('sheet', paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 0.55, 0], [-0.1, 0.52, 0.02], [-0.115, 0.36, 0.03], [-0.09, 0.2, 0.02]].map(([p, q, r]) => new THREE.Vector3(u + p, q, d + r))), 14, 0.01, 6), 'black'));
    put('sheet', paint(tube(0.0765, 0.13, u, 0.27, d), 'beige'));
    block(u - 0.09, u + 0.09, 0, d + 0.09, true);
  }
  side = E;
  {                                                                                 // 위클래스 창 밑의 낡은 소파
    const a = z(20.3), b = z(21.75), sofa = (...q) => put('locker', cell(slab(...q), 'sofa')), c = (a + b) / 2;
    sofa(a + 0.12, b - 0.12, 0.1, 0.4, 0.1, 0.68); sofa(a, b, 0.1, 0.82, 0.03, 0.22); sofa(a, a + 0.16, 0.1, 0.58, 0.03, 0.72); sofa(b - 0.16, b, 0.1, 0.58, 0.03, 0.72);
    sofa(a + 0.165, c - 0.005, 0.4, 0.47, 0.2, 0.7); put('locker', cell(part(c - a - 0.17, 0.07, 0.5, 0, 0, 0), 'sofa'), matrix((c + b) / 2 - 0.08, 0.445, 0.49, 0.05, 0.09, 0.03));
    for (const u of [a + 0.08, b - 0.08]) for (const d of [0.1, 0.62]) put('dark', slab(u - 0.03, u + 0.03, 0, 0.1, d - 0.03, d + 0.03));
    block(a, b, 0.03, 0.72, true);
  }

  // ── 골목 ── 면마다 [한쪽 끝, 다른 끝](복도에서 보아 왼쪽 → 오른쪽)으로 덧댄다
  side = new THREE.Matrix4();
  const face = (ax, az, bx, bz, tiled, d = skin) => {                                // A → B를 벽을 마주 볼 때 왼쪽 → 오른쪽으로
    const len = Math.hypot(bx - ax, bz - az), ry = Math.atan2(-(bz - az), bx - ax);
    side = matrix(ax, 0, az, 0, ry, 0);
    old('paint', new THREE.PlaneGeometry(len, CH).translate(len / 2, CH / 2, d));
    if (tiled) { const g = new THREE.PlaneGeometry(len, 1.7).translate(len / 2, 0.85, d + 0.004), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i) * len / 2.4, uv.getY(i) * 1.7 / 2.4); put('tile', g); }
    base(0, len, d + 0.002);
    if (len > 1.2) cracks(0, len, d + 0.004, tiled ? 1.8 : 0.1, CH);
    side = new THREE.Matrix4();
  };
  const xe = hall.west.x, xo = x0, xi = 40.2 * S, n0 = 23.26 * S, n1 = 26.95 * S, s0 = 27.9 * S, s1 = 28.1 * S, t1 = 29.6 * S;
  old('wall', slab(xo, xe - 0.39, 0, CH, s0, s1)); block(xo, xe - 0.39, s0, s1);       // 두 골목 사이의 벽
  face(xe - 0.1, s0, xo, s0, true); face(xi, n1, xe - 0.1, n1, true);                  // 좁은 골목: 남쪽 벽, 북쪽 벽(관리 시설)
  face(xo, s0, xo, n0, true); face(xo, n0, xi, n0, true); face(xi, n0, xi, n1, true);   // 안쪽 넓은 곳: 서쪽, 북쪽, 동쪽
  face(xo, s1, xe - 0.39, s1, false); face(xe, t1, xo, t1, false); face(xo, t1, xo, s1, false);      // 사물함 골목
  // 스테인리스를 댄 모서리
  put('steel', slab(xe - 0.42, xe + 0.004, 0, CH, n1 - 0.02, n1 + 0.004)); put('steel', slab(xe - 0.03, xe + 0.006, 0, CH, n1 - 0.05, n1 + 0.004));
  {                                                                                 // 검은 타일: 입구는 폭 전체, 안쪽은 북쪽 벽을 따라 한 줄
    const floor = (a, b, c, d) => { const g = new THREE.PlaneGeometry(b - a, d - c).rotateX(-Math.PI / 2).translate((a + b) / 2, 0.004, (c + d) / 2), p = g.attributes.position; for (let i = 0; i < 4; i++) g.attributes.uv.setXY(i, p.getX(i) / 1.6, p.getZ(i) / 1.6); put('black', g); };
    floor(xe - 1.3, xe - 0.02, s1, t1); floor(xo, xe - 1.3, s1, s1 + 0.8);
    put('steel', slab(xe - 0.03, xe, 0, 0.006, s1, t1));
  }
  side = matrix(0, 0, t1, 0, Math.PI, 0);                                             // 사물함 골목의 남쪽 벽: x = -세계 x
  locker(-(xe - 1.42), -(xo + 0.9), 0.012, 0.45, 1.72, 0.3, 2, two);
  {                                                                                 // 청소도구함: 한쪽 문이 열려 자루들이 삐져나와 있다
    const a = -(xe - 0.7), b = a + 0.62, d1 = 0.45, h = 1.05, beigeBox = (...q) => put('sheet', paint(slab(...q), 'beige')), m = (a + b) / 2;
    beigeBox(a, a + 0.02, 0, h, 0.012, d1); beigeBox(b - 0.02, b, 0, h, 0.012, d1); beigeBox(a, b, 0, 0.05, 0.012, d1); beigeBox(a, m + 0.02, h - 0.02, h, 0.012, d1); beigeBox(m, b, h - 0.02, h, 0.012, 0.1);
    put('sheet', paint(slab(a + 0.02, b - 0.02, 0.05, h - 0.02, 0.014, 0.03), 'black')); beigeBox(a + 0.01, m, 0.04, h - 0.01, d1, d1 + 0.018);
    put('sheet', paint(part(b - m, h - 0.05, 0.018, -(b - m) / 2, 0, 0), 'beige'), matrix(b, h / 2 + 0.02, d1 + 0.01, 0, 1.25, 0));
    put('dark', slab(m - 0.05, m - 0.03, 0.6, 0.72, d1 + 0.018, d1 + 0.03));
    for (const [u, d, t, l, c] of [[m + 0.06, 0.2, 0.06, 1.45, 'cobalt'], [m + 0.13, 0.3, -0.05, 1.5, 'white'], [m + 0.2, 0.18, 0.1, 1.38, 'grey']]) {
      put('sheet', paint(rod([u, 0.06, d], [u + t, l, d + 0.06], 0.012), c)); put('sheet', paint(part(0.2, 0.05, 0.04, u + t, l, d + 0.06, 0.2, t * 6, 0.12), c === 'grey' ? 'red' : 'cobalt'));
    }
    block(a, b, 0, d1 + 0.02);
  }

  for (const [k, list] of Object.entries(bins)) for (const [mat, geos] of Object.entries(list)) {
    const mesh = new THREE.Mesh(merge(geos), M[mat]);
    mesh.castShadow = !NO_CAST.has(mat); mesh.receiveShadow = true;
    if (mat === 'glass' || mat === 'frost') mesh.renderOrder = mat === 'frost' ? 2 : 1;
    if (mat.startsWith('split')) mesh.renderOrder = 1;
    roots[k].add(mesh);
  }
  const box = { x0, x1 };
  return {
    extras: [{ name: '북쪽 복도', cluster: 'hall:n', ...box, z0: 0, z1: MID }, { name: '북쪽 복도', cluster: 'hall:s', ...box, z0: MID, z1: 40.8 * S }],
    update: (dt) => { for (const u of updates) u(dt); },
  };
}
