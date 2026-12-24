import * as THREE from 'three';
import { TEX as T, part, tube, merge, matrix, boxUV } from './classroom.js';
import { HALL_SHEET, HOME_SHEET, LEAF } from './textures.js';
import { wallUV } from './corridor.js';
import { hallKit } from './hallkit.js';
import { railWindowMaterials } from './railwindow.js';
import { hinged } from './glasskit.js';

// 복도를 꾸미는 도구. 북쪽 복도(northhall.js)와 홈베이스(homebase.js)가 같이 쓴다: 재질, 낡은 벽과 금, 사물함, 잠긴 문, 이름표.
// at(m)으로 지금 다루는 벽의 좌표계를 정한다: x = 벽을 마주 볼 때 왼쪽에서 오른쪽, y = 바닥에서, z = 벽면에서 복도 쪽.
// put(재질 이름, 지오메트리)로 모아 두었다가 flush()에서 zones(묶음 이름)마다 재질별로 합친다. zoneAt(x, z): 세계 좌표가 어느 묶음인지
const WT = 0.1, SKIN = 0.006;                                     // 벽 두께, 벽에 덧댄 면이 떠 있는 거리

export function hallWork(scene, { Y, CH, rand, names = [''], zones, zoneAt, wall, wood, skirting, colliders, interactables }) {
  const std = (o) => new THREE.MeshStandardMaterial(o), updates = [];
  const front = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
  const M = {
    wall, wood, skirting, paint: std({ map: T.corridorWallTexture(1718, true), roughness: 0.9 }), ...railWindowMaterials(wood),
    lower: std({ map: T.paintTexture('#e6e6e2', 9), roughness: 0.55 }),
    glass: std({ color: 0x2a3644, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.3, depthWrite: false, side: THREE.DoubleSide }),
    frost: std({ color: 0xdfe8e5, transparent: true, opacity: 0.66, roughness: 0.6, depthWrite: false, side: THREE.DoubleSide }),
    steel: std({ color: 0x8b8a86, metalness: 0.5, roughness: 0.4 }),
    white: std({ color: 0xd9d4c4, roughness: 0.55 }), dark: std({ color: 0x262626, roughness: 0.6 }),
    black: std({ map: T.hallTileTexture('black'), roughness: 0.4 }), tile: std({ map: T.hallTileTexture('beige'), roughness: 0.35 }),
    locker: std({ map: T.hallSheetTexture(), roughness: 0.6 }), lockerFront: std({ map: T.hallSheetTexture(), roughness: 0.6, ...front }),
    sheet: std({ map: T.endSheetTexture(), roughness: 0.55 }), print: std({ map: T.endSheetTexture(), roughness: 0.6, ...front }),
    home: std({ map: T.homeSheetTexture(), roughness: 0.6 }), homeFront: std({ map: T.homeSheetTexture(), roughness: 0.6, ...front }),
    sign: std({ map: T.signTexture(names), roughness: 0.7 }),
    exit: std({ color: 0x1c5a3a, emissive: 0x18a060, emissiveIntensity: 0.55, roughness: 0.4 }),        // 유도등: 비상 전원이라 아직 켜져 있다
  };
  [1, 3, 4].forEach((s, i) => { M[`split${i}`] = std({ map: T.crackTexture(s), transparent: true, depthWrite: false, roughness: 0.9, ...front }); });
  const NO_CAST = new Set(['glass', 'frost', 'print', 'lockerFront', 'homeFront', 'night', 'stone', 'crack', 'black', 'tile', 'restFront', 'skirting', 'exit', 'split0', 'split1', 'split2']);

  let side = new THREE.Matrix4();
  const bins = zones.map(() => ({}));
  const roots = zones.map((name) => { const g = new THREE.Group(); g.position.y = Y; g.userData.cluster = name; scene.add(g); g.updateMatrixWorld(true); return g; });
  const _c = new THREE.Vector3(); let caught = null;
  const grab = (fn) => { const out = caught = []; fn(); caught = null; return out; };      // fn이 만드는 것을 합치지 않고 [재질 이름, 지오메트리]로 돌려준다 (나중에 움직일 것)
  const put = (k, geo, at) => {
    if (at) geo.applyMatrix4(at);
    geo.applyMatrix4(side); geo.computeBoundingBox();
    if (caught) { caught.push([k, geo]); return; }
    geo.boundingBox.getCenter(_c);
    const b = bins[zoneAt(_c.x, _c.z)];
    (b[k] ||= []).push(geo);
  };
  const kit = hallKit(put), { cellUV, print } = kit;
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
  const cell = (geo, name) => {                                                     // 그림(사물함·홈베이스)의 한 칸을 면 전체에
    const S = HOME_SHEET.cells[name] ? HOME_SHEET : HALL_SHEET, [sx, sy, sw, sh] = S.cells[name], uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (sx + 2 + uv.getX(i) * (sw - 4)) / S.w, 1 - (sy + 2 + (1 - uv.getY(i)) * (sh - 4)) / S.h);
    return geo;
  };

  // ── 문 ──
  const toWorld = (g, it, room) => {                                                // E키로 쓰는 것: 좌표를 세계 좌표로
    const back = g.matrixWorld.clone().invert(), { inside } = it;
    it.position = g.localToWorld(it.position.clone()); it.room = room; it.frame = g;
    it.inside = (x, z) => { const v = new THREE.Vector3(x, Y, z).applyMatrix4(back); return inside(v.x, v.z); };
    interactables.push(it);
  };
  const frameAt = () => {                                                           // 지금 벽의 좌표계를 가진 묶음 (움직이는 문짝용)
    const g = new THREE.Group();
    side.decompose(g.position, g.quaternion, g.scale);
    return (u) => { const v = new THREE.Vector3(u, 0, 0).applyMatrix4(side); roots[zoneAt(v.x, v.z)].add(g); g.updateMatrixWorld(true); return g; };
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
  const locked = (g, a, b, room, leaf, h, message = '(잠겨있는 듯 하다)') => toWorld(g, {
    kind: 'door', which: 'locked', label: '문 열기', opened: false, message,
    position: new THREE.Vector3((a + b) / 2, 1.02, -0.02), box: new THREE.Box3(new THREE.Vector3(a, 0, -0.13), new THREE.Vector3(b, h, 0.03)),
    rattle: rattler(leaf), inside: (x, z) => x > a - 1 && x < b + 1 && z > 0 && z < 1.9,
  }, room);
  // 여닫이문을 단다: 문의 움직임(glasskit.js의 hinged)은 벽의 좌표로 셈하므로, 충돌 상자(own)는 세계 좌표로 옮겨 두고 문이 움직이면 거기서 고친다
  const mount = ({ door, update }, own, g, room) => {
    for (const k of own) {
      const v = new THREE.Vector3(k.x, 0, k.z).applyMatrix4(side);
      k.turn = Math.atan2(-side.elements[2], side.elements[0]);
      colliders.push(k.world = { x: v.x, z: v.z, hx: k.hx, hz: k.hz, rot: k.turn, low: k.low });
    }
    updates.push(update); toWorld(g, door, room);
    return door;
  };
  // 둥근 손잡이가 달린 나무 여닫이문 한 짝 (치수는 textures.js의 LEAF). a~b 사이에 달려 안쪽(-z)으로 열린다. right: 경첩이 오른쪽, h: 문짝 높이, D: 벽의 가운데
  const knobDoor = (a, b, { Z, D = Z, h = LEAF.h, right = false, lock = false, room }) => {
    const g = frameAt()((a + b) / 2), LW = b - a - 0.012, way = right ? -1 : 1, own = [], leaf = new THREE.Group(), t = 0.02, { win, bead, knob } = LEAF;
    const X = (u) => way * (1 - u / LEAF.w) * LW, Yy = (v) => v / LEAF.h * h, dot = (geo, u) => { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, u / LEAF.w, 1.5 / LEAF.h); return geo; };
    leaf.position.set(right ? b - 0.006 : a + 0.006, 0, Z); leaf.userData.dynamic = true;
    const rect = (x0, x1, y0, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => new THREE.Vector2(x, y)), [w0, w1] = [X(win[0]), X(win[1])].sort((p, q) => p - q), [y0, y1] = [Yy(win[2]), Yy(win[3])];
    const shape = new THREE.Shape(rect(Math.min(0, way * LW), Math.max(0, way * LW), 0, h)); shape.holes.push(new THREE.Path(rect(w0, w1, y0, y1).reverse()));
    const board = new THREE.ExtrudeGeometry(shape, { depth: t * 2, bevelEnabled: false }).translate(0, 0, -t), pos = board.attributes.position, uv = board.attributes.uv, caps = board.groups[0].count;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, i < caps ? 1 - way * pos.getX(i) / LW : 0.03 + (pos.getZ(i) + t) * 0.4, pos.getY(i) / h);
    const geos = [board], steel = [], [kx, ky] = [X(knob[0]), Yy(knob[1])], turned = new THREE.LatheGeometry([[0, 0], [0.036, 0], [0.034, 0.006], [0.014, 0.01], [0.012, 0.03], [0.022, 0.036], [0.028, 0.048], [0.026, 0.062], [0.016, 0.068], [0, 0.068]].map(([r, y]) => new THREE.Vector2(r, y)), 20);
    for (const s of [-1, 1]) {
      const z = s * (t + 0.003);
      for (const q of [[w0 - bead, w0, y0 - bead, y1 + bead], [w1, w1 + bead, y0 - bead, y1 + bead], [w0, w1, y0 - bead, y0], [w0, w1, y1, y1 + bead]]) geos.push(dot(slab(...q, z - 0.004, z + 0.004), win[0] + 0.02));
      steel.push(turned.clone().applyMatrix4(matrix(kx, ky, s * t, s * Math.PI / 2, 0, 0)));
    }
    geos.push(dot(part(0.004, 0.013, 0.002, kx, ky, t + 0.0685), win[1] - 0.02));      // 열쇠구멍은 바깥쪽에만
    const body = new THREE.Mesh(merge(geos), M.leaf ||= std({ map: T.knobDoorTexture(), roughness: 0.6 })), glass = new THREE.Mesh(new THREE.PlaneGeometry(w1 - w0, y1 - y0).translate((w0 + w1) / 2, (y0 + y1) / 2, 0), M.glass), grip = new THREE.Mesh(merge(steel), M.steel);
    body.castShadow = body.receiveShadow = grip.receiveShadow = true; glass.renderOrder = 1;
    leaf.add(body, glass, grip);
    return mount(hinged(leaf, g, own, { door0: a, LW, D, Z, lock, right }), own, g, room);
  };
  // 여닫이문과 그 문틀. 실제 문의 사진을 보고 만들었다: 깊은 문틀, 앞으로 나온 가로대, 그 위의 넓은 채광창 한 장. thick: 벽 두께
  const leafDoor = (a, b, { thick = WT, lock = false, room, right = true }) => {
    const l = a + 0.09, r = b - 0.09, back = -thick - 0.015, d = back + 0.115, m = 0.06, y0 = 2.25, y1 = 2.62, pale = (...q) => put('sheet', kit.paint(slab(...q), 'beige'));
    beam(a, a + 0.052, 0, CH, back, 0.035); beam(a + 0.052, l, 0, CH, back, 0.014); block(a, l, back, 0.035);
    beam(b - 0.052, b, 0, CH, back, 0.035); beam(r, b - 0.052, 0, CH, back, 0.014); block(r, b, back, 0.035);
    beam(l, r, 2.1, 2.2, back, 0.024);
    beam(l, r, 2.2, y0, d - 0.09, d - 0.045); beam(l, r, y1, CH, d - 0.09, d - 0.045);
    for (const [p, q] of [[l, l + m], [r - m, r]]) beam(p, q, y0, y1, d - 0.09, d - 0.045);
    for (const q of [[l + m, r - m, y0, y0 + 0.012], [l + m, r - m, y1 - 0.012, y1], [l + m, l + m + 0.012, y0, y1], [r - m - 0.012, r - m, y0, y1]]) pale(...q, d - 0.075, d - 0.041);
    pane('glass', l + m, r - m, y0, y1, d - 0.066);
    return knobDoor(l, r, { Z: d - 0.085, D: d - 0.06, right, lock, room });
  };
  // 흰 철문 (잠김). y0: 바닥에서 떠 있는 높이, mat: 둘레의 벽
  const steelDoor = (a, b, room, { y0 = 0.12, y1 = 2.14, depth = WT, label = true, recess = 0, mat = 'wall' } = {}) => {
    const c = (a + b) / 2, g = frameAt()(c), t = 0.05;
    if (y0 > 0.05) { old(mat, slab(a, b, 0, y0, -depth, 0)); base(a, b, 0); }
    old(mat, slab(a, b, y1, CH, -depth, 0));
    for (const q of [[a, a + t, y0, y1], [b - t, b, y0, y1], [a + t, b - t, y1 - t, y1], [a + t, b - t, y0, y0 + t * 0.6]]) put('white', slab(...q, -depth, 0.022));
    const leaf = new THREE.Mesh(cellUV(part(b - a - 2 * t - 0.01, y1 - y0 - t * 1.6 - 0.01, 0.04, 0, 0, 0), 'white', (i, p, uv) => [uv.getX(i), 0.42 + uv.getY(i) * 0.58]), M.sheet);
    leaf.position.set(c, (y0 + y1) / 2 - 0.01, -0.015 - recess); leaf.userData.dynamic = true; leaf.castShadow = leaf.receiveShadow = true;
    const u = -(b - a) / 2 + t + 0.075, y = -0.13;                                     // 손잡이와 열쇠구멍
    const knob = new THREE.Mesh(merge([tube(0.017, 0.05, u, y + 0.13, 0.04, Math.PI / 2), tube(0.028, 0.02, u, y + 0.13, 0.07, Math.PI / 2), tube(0.034, 0.012, u, y, 0.026, Math.PI / 2)]), M.steel);
    leaf.add(knob); g.add(leaf);
    if (label) put('print', print('label', 0.13, 0.1, c - 0.02, 1.66, 0.012));                    // 작은 표지판
    block(a, b, -depth, 0);
    locked(g, a, b, room, leaf, y1);
  };

  // ── 이름표: 문 옆에서 복도로 튀어나온 판 ──
  const plate = (u, name) => {
    const i = names.indexOf(name), w = 0.44, h = 0.165;
    const g = part(w, h, 0.02, 0, 0, 0), uv = g.attributes.uv, n = g.attributes.normal;
    for (let k = 0; k < uv.count; k++) { const f = Math.abs(n.getZ(k)) > 0.5; uv.setXY(k, f ? uv.getX(k) : 0.01, 1 - (i + (f ? 1 - uv.getY(k) : 0.9)) / names.length); }
    put('sign', g, matrix(u, 2.36, w / 2 + 0.05, 0, Math.PI / 2, 0));
    put('steel', slab(u - 0.014, u + 0.014, 2.28, 2.44, 0, 0.06));
  };

  // ── 사물함 ── a~b를 폭 w쯤의 칸으로 나눈다. tiers: 한 줄에 몇 층, kinds: 칸 색을 고르는 함수
  const skin = (geo, name) => put(HOME_SHEET.cells[name] ? 'home' : 'locker', cell(geo, name));
  const locker = (a, b, d0, depth, h, w, tiers, kinds, skinned = 'side') => {
    const n = Math.round((b - a) / w), u = (b - a) / n, foot = 0.06, top = 0.025, H = (h - foot - top) / tiers, d1 = d0 + depth;
    const body = (geo, name) => skin(geo, name === 'side' ? skinned : name);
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
      body(part(u - 0.008, H - 0.008, 0.016, u / 2, 0, 0).applyMatrix4(m), name);
    }
    block(a, b, d0, d1, h < 1.2);
  };
  const beige = () => `l${Math.floor(rand() * 3)}`, two = (i, t) => `${(i + (t && 0)) % 2 ? 'g' : 'b'}${Math.floor(rand() * 3)}`;

  // 소화기와 벽의 표지. d: 벽에서 떨어진 거리
  const extinguisher = (u, d = 0.17, sign = true) => {
    const { paint } = kit, red = (g) => put('sheet', paint(g, 'red')), black = (g) => put('sheet', paint(g, 'black'));
    if (sign) put('print', print('extsign', 0.19, 0.25, u, 1.02, 0.01, 0.04));
    red(tube(0.075, 0.4, u, 0.24, d)); red(new THREE.SphereGeometry(0.075, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(u, 0.44, d));
    black(tube(0.022, 0.07, u, 0.54, d)); black(part(0.12, 0.02, 0.025, u + 0.03, 0.585, d, 0, 0, 0.25)); black(tube(0.09, 0.04, u, 0.02, d));
    black(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 0.55, 0], [-0.1, 0.52, 0.02], [-0.115, 0.36, 0.03], [-0.09, 0.2, 0.02]].map(([p, q, r]) => new THREE.Vector3(u + p, q, d + r))), 14, 0.01, 6));
    put('sheet', paint(tube(0.0765, 0.13, u, 0.27, d), 'beige'));
    block(u - 0.09, u + 0.09, d - 0.17, d + 0.09, true);
  };

  // 면마다 A → B로 덧댄다. tiled: true면 아래쪽에 베이지 타일
  const face = (ax, az, bx, bz, tiled, d = SKIN) => {                                // A → B를 벽을 마주 볼 때 왼쪽 → 오른쪽으로
    const len = Math.hypot(bx - ax, bz - az), ry = Math.atan2(-(bz - az), bx - ax);
    side = matrix(ax, 0, az, 0, ry, 0);
    old('paint', new THREE.PlaneGeometry(len, CH).translate(len / 2, CH / 2, d));
    if (tiled) { const g = new THREE.PlaneGeometry(len, 1.7).translate(len / 2, 0.85, d + 0.004), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i) * len / 2.4, uv.getY(i) * 1.7 / 2.4); put('tile', g); }
    base(0, len, d + 0.002);
    if (len > 1.2) cracks(0, len, d + 0.004, tiled ? 1.8 : 0.1, CH);
    side = new THREE.Matrix4();
  };

  const flush = () => {
    for (const [k, list] of bins.entries()) for (const [mat, geos] of Object.entries(list)) {
      const mesh = new THREE.Mesh(merge(geos), M[mat]);
      mesh.castShadow = !NO_CAST.has(mat); mesh.receiveShadow = true;
      if (mat === 'glass' || mat === 'frost') mesh.renderOrder = mat === 'frost' ? 2 : 1;
      if (mat.startsWith('split')) mesh.renderOrder = 1;
      roots[k].add(mesh);
    }
  };
  return {
    M, std, updates, roots, SKIN, CH, at: (m) => { side = m; }, get side() { return side; },
    put, grab, skin, slab, old, beam, pane, block, crack, cracks, base, cell, frameAt, toWorld, locked, mount, leafDoor, steelDoor, plate, locker, beige, two, extinguisher, face, flush, ...kit,
  };
}
