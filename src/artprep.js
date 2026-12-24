import * as THREE from 'three';
import { TEX as T, part, tube, merge, matrix, doorLeaf } from './classroom.js';
import { hallWork } from './hallwork.js';
import { hinged } from './glasskit.js';
import { TOOLS, BRICK } from './textures.js';

// 미술준비실. 미술실 안쪽의 여닫이문으로 들어간다 (맵의 "innerDoors"에서 이 방과 이어진 문). 복도 쪽 미닫이문은 안에서 선반에 막혀 있다.
//   문 옆의 캐비닛: 닫힌 문 앞으로 밀어 막을 수 있다 | 남쪽 벽: 공구판(망치 자리만 비었다)과 대여 장부 | 동쪽 벽: 금이 간 벽 (뒤는 체육관 위쪽)
// 벽마다 좌표계가 하나씩 (northhall.js와 같다): x = 벽을 마주 볼 때 왼쪽에서 오른쪽, z = 벽에서 방 안쪽
export function buildArtPrep(scene, { room, door, Y, CH, T: WALL, wall, wood, skirting, colliders, interactables }) {
  const t = WALL / 2, x0 = room.x + t, x1 = room.x + room.w - t, z0 = room.z + t, z1 = room.z + room.d - t;
  const K = hallWork(scene, { Y, CH, rand: T.rng(3107), zones: [`room:${room.name}`], zoneAt: () => 0, wall, wood, skirting, colliders, interactables });
  const { M, std, updates, at, put, slab, beam, block, crack, paint, frameAt, toWorld } = K, rand = T.rng(911);
  const cabinetMat = std({ color: 0x7f8785, roughness: 0.5, metalness: 0.3 }), HIGH = 2.1;

  // ── 미술실에서 들어오는 여닫이문 ── 이쪽(방 안)으로 열린다. x = -세계 x, +z = 미술실 쪽
  at(matrix(0, 0, door.z, 0, Math.PI, 0));
  const a = -door.x - door.width / 2, b = a + door.width, F = 0.04, ga = frameAt()((a + b) / 2);
  for (const u of [a, b - F]) beam(u, u + F, 0, HIGH, -t - 0.015, t + 0.015);
  beam(a, b, HIGH - F, HIGH, -t - 0.015, t + 0.015);
  put('alu', slab(a + F, b - F, 0, 0.008, -t, t));
  for (const u of [a, b - F]) block(u, u + F, -t, t);
  const LW = door.width - F * 2 - 0.012, LH = HIGH - F - 0.015, Z = -t + 0.022, leaf = new THREE.Group();
  leaf.position.set(a + F + 0.006, 0, Z); leaf.userData.dynamic = true;
  {
    const geo = doorLeaf(LW, LH, 0.04).translate(LW / 2, LH / 2 + 0.01, 0), { start, count } = geo.groups[1], pos = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = start; i < start + count; i++) uv.setXY(i, 0.03 + (pos.getZ(i) + 0.02) * 0.4, pos.getY(i) / LH);
    geo.clearGroups();
    const board = new THREE.Mesh(geo, std({ map: T.doorTexture(), roughness: 0.6 })), glass = new THREE.Mesh(new THREE.PlaneGeometry(LW * 0.16, LH * 0.29).translate(LW / 2, LH * 0.755, 0), M.glass), knobs = [];
    for (const s of [-1, 1]) knobs.push(tube(0.026, 0.012, LW - 0.07, 0.98, s * 0.026, Math.PI / 2), tube(0.012, 0.05, LW - 0.07, 0.98, s * 0.045, Math.PI / 2), tube(0.028, 0.03, LW - 0.07, 0.98, s * 0.075, Math.PI / 2));
    const knob = new THREE.Mesh(merge(knobs), M.steel);
    board.castShadow = board.receiveShadow = knob.receiveShadow = true; glass.renderOrder = 1;
    leaf.add(board, glass, knob);
  }
  const own = [], { door: gate, update } = hinged(leaf, ga, own, { door0: a + F, LW, D: Z - 0.05, Z, lock: 'artKey' });
  for (const k of own) {
    const v = new THREE.Vector3(k.x, 0, k.z).applyMatrix4(K.side);
    k.turn = Math.PI;
    colliders.push(k.world = { x: v.x, z: v.z, hx: k.hx, hz: k.hz, rot: k.turn, low: k.low });
  }
  updates.push(update);
  toWorld(ga, gate, room.name);

  // ── 문 옆의 철제 캐비닛 ── 문을 닫고 옆으로 밀면 문이 막힌다
  at(matrix(0, 0, z0, 0, 0, 0));
  {
    const w = 1.06, h = 1.86, dp = 0.42, near = 0.1, c1 = door.x, c0 = door.x - door.width / 2 - 0.16 - w / 2, g = frameAt()(c0), body = new THREE.Group(), geos = [part(w, h - 0.05, dp - 0.02, 0, h / 2 + 0.025, near + dp / 2 - 0.01)], darks = [part(w - 0.04, 0.05, dp - 0.06, 0, 0.025, near + dp / 2)];
    for (const s of [-1, 1]) {
      geos.push(part(w / 2 - 0.012, h - 0.09, 0.018, s * w / 4, h / 2 + 0.025, near + dp - 0.011));
      darks.push(part(0.016, 0.13, 0.024, s * 0.05, 1.0, near + dp + 0.008));
      for (const y of [1.58, 1.61, 1.64, 1.67]) darks.push(part(0.2, 0.007, 0.004, s * w / 4, y, near + dp));
    }
    darks.push(part(0.012, h - 0.09, 0.004, 0, h / 2 + 0.025, near + dp - 0.018));
    for (const [list, mat] of [[geos, cabinetMat], [darks, M.dark]]) { const m = new THREE.Mesh(merge(list), mat); m.castShadow = m.receiveShadow = true; body.add(m); }
    body.position.x = c0; body.userData.dynamic = true; g.add(body);
    const shut = block(c0 - w / 2, c0 + w / 2, 0, near + dp), box = new THREE.Box3(new THREE.Vector3(c0 - w / 2, 0, near), new THREE.Vector3(c0 + w / 2, h, near + dp + 0.02));
    let k = 0, to = 0, who = null;
    const place = () => { const x = c0 + (c1 - c0) * k * k * (3 - 2 * k); body.position.x = shut.x = x; box.min.x = x - w / 2; box.max.x = x + w / 2; };
    updates.push((dt) => {
      if (k === to) return;
      k = to ? Math.min(1, k + dt / 1.5) : Math.max(0, k - dt / 1.5);
      place();
      const edge = z0 + near + dp + 0.21;                                              // 밀려오는 자리에 서 있으면 앞으로 비켜난다
      if (who && who.z < edge && Math.abs(who.x - shut.x) < w / 2 + 0.2) who.z = edge;
    });
    toWorld(g, {
      kind: 'push', box, position: new THREE.Vector3(c0, 1, near + dp), get label() { return to ? '캐비닛 치우기' : '캐비닛으로 문 막기'; },
      get refuse() { return gate.opened ? '(문부터 닫아야 한다)' : ''; },
      toggle(p) { if (k !== to) return false; to = 1 - to; who = p; return true; }, set() { k = to = 0; place(); },
      inside: (x, d) => d > 0 && d < 2.2 && x > c0 - 1.6 && x < c1 + 1.6,
    }, room.name);
    Object.defineProperty(gate, 'blocked', { get: () => (to || k ? '(캐비닛에 막혀 열리지 않는다)' : '') });
  }

  // ── 남쪽 벽: 작업대, 공구판, 대여 장부 ── x = -세계 x
  at(matrix(0, 0, z1, 0, Math.PI, 0));
  {
    const c = -(x1 - 2.75), { w, h } = TOOLS, u0 = c - w / 2, y0 = 1.02, map = T.toolBoardTexture();
    M.tools = std({ map, roughness: 0.75 });
    put('tools', new THREE.PlaneGeometry(w, h).translate(c, y0 + h / 2, 0.024)); beam(u0 - 0.03, u0 + w + 0.03, y0 - 0.03, y0 + h + 0.03, 0, 0.022);
    for (const [name, , shapes] of TOOLS.list) if (name !== '망치') for (const [mat, pts] of shapes) {
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), { depth: mat === 'steel' ? 0.008 : 0.02, bevelEnabled: false }); g.clearGroups();
      put(mat === 'red' ? 'sheet' : mat, mat === 'red' ? paint(g, 'red') : g, matrix(u0, y0, mat === 'steel' ? 0.034 : 0.028));
    }
    for (const x of [0.935, 0.965]) put('steel', tube(0.004, 0.04, u0 + x - 0.012 + (x > 0.95 ? 0.024 : 0), y0 + 0.59, 0.044, Math.PI / 2));       // 망치를 걸던 못 두 개
    beam(c - 1.0, c + 1.0, 0.8, 0.84, 0.03, 0.62);                                     // 작업대
    for (const u of [c - 0.95, c + 0.95]) for (const d of [0.08, 0.57]) put('dark', slab(u - 0.025, u + 0.025, 0, 0.8, d - 0.025, d + 0.025));
    beam(c - 0.95, c + 0.95, 0.2, 0.225, 0.06, 0.58); block(c - 1, c + 1, 0, 0.62, true);
    const g = frameAt()(c), box3 = (u, v, y, q, d) => new THREE.Box3(new THREE.Vector3(u, y, 0), new THREE.Vector3(v, q, d)), stand = (x, d) => Math.abs(x - c) < 1.7 && d > 0 && d < 2;
    const log = T.toolLogTexture(), lu = u0 + w + 0.24, lw = 0.25, lh = 0.354, ly = 1.42;        // 못에 걸린 장부
    M.log = std({ map: log, roughness: 0.75 });
    put('log', new THREE.PlaneGeometry(lw, lh), matrix(lu, ly, 0.017, 0, 0, -0.03)); put('dark', part(lw + 0.03, lh + 0.05, 0.012, 0, 0.012, 0), matrix(lu, ly, 0.008, 0, 0, -0.03)); put('steel', part(0.09, 0.03, 0.02, 0, lh / 2 + 0.012, 0), matrix(lu, ly, 0.02, 0, 0, -0.03));
    toWorld(g, { kind: 'read', label: '대여 장부 보기', image: log.image, position: new THREE.Vector3(lu, ly, 0.02), box: box3(lu - lw / 2, lu + lw / 2, ly - lh / 2, ly + lh / 2, 0.05), inside: stand }, room.name);
    toWorld(g, { kind: 'stuck', label: '살펴보기', message: '(망치만 없다)', position: new THREE.Vector3(c, y0 + h / 2, 0.02), box: box3(u0, u0 + w, y0, y0 + h, 0.05), inside: stand }, room.name);
  }

  // ── 서쪽 벽: 복도 쪽 미닫이문을 막고 선 선반 ── x = -세계 z
  at(matrix(x0, 0, 0, 0, Math.PI / 2, 0));
  {
    const c = -(room.doors[0].z), w = 2.0, u0 = c - w / 2, u1 = c + w / 2, d0 = 0.06, d1 = 0.5;
    for (const u of [u0, u1 - 0.035]) for (const d of [d0, d1 - 0.035]) put('steel', slab(u, u + 0.035, 0, 1.9, d, d + 0.035));
    for (const y of [0.12, 0.62, 1.14, 1.66]) beam(u0, u1, y, y + 0.025, d0, d1);
    for (const y of [0.145, 0.645, 1.165, 1.685]) for (let u = u0 + 0.06; u < u1 - 0.3;) {     // 상자들
      const bw = 0.24 + rand() * 0.26, bh = (y > 1.6 ? 0.2 : 0.22) + rand() * 0.16, bd = 0.28 + rand() * 0.1;
      if (u + bw > u1 - 0.04) break;
      if (rand() < 0.82) put('sheet', paint(part(bw, bh, bd, 0, bh / 2, 0), ['beige', 'white', 'grey'][Math.floor(rand() * 3)]), matrix(u + bw / 2, y, (d0 + d1) / 2, 0, (rand() - 0.5) * 0.12, 0));
      u += bw + 0.03 + rand() * 0.05;
    }
    block(u0, u1, 0, d1);
  }

  // ── 동쪽 벽: 금이 가고 벽돌이 드러난 자리 ── x = 세계 z
  at(matrix(x1, 0, 0, 0, -Math.PI / 2, 0));
  {
    const c = (z0 + z1) / 2 - 0.1, { w, h, y0 } = BRICK, sheet = new THREE.ShapeGeometry(new THREE.Shape(BRICK.outer.map(([u, v]) => new THREE.Vector2(u / BRICK.pw - 0.5, 0.5 - v / BRICK.ph)))), uv = sheet.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + 0.5, uv.getY(i) + 0.5);
    M.brick = std({ map: T.brickPatchTexture(), roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    put('brick', sheet.scale(w, h, 1), matrix(c, y0 + h / 2, 0.005));
    for (const [u, y, s] of [[-0.95, 2.0, 1.0], [0.95, 1.9, 1.1], [-1.05, 0.7, 0.9], [1.05, 0.75, 1.0], [0.2, 2.25, 0.8]]) crack(c + u, y, 0.001, s);
    for (let i = 0; i < 16; i++) {                                                     // 떨어진 회벽과 벽돌 조각
      const s = 0.03 + rand() ** 2 * 0.09, u = c + (rand() - 0.5) * 1.9, d = 0.06 + rand() ** 1.6 * 0.75;
      if (i % 4) put('white', new THREE.CylinderGeometry(s, s * 0.9, 0.018, 5).scale(1, 1, 0.7), matrix(u, 0.009, d, 0, rand() * 6, 0)); else put('sheet', paint(part(0.1, 0.055, 0.08, 0, 0.028, 0), 'red'), matrix(u, 0, d, 0, rand() * 6, 0));
    }
    toWorld(frameAt()(c), { kind: 'stuck', label: '벽 살펴보기', message: '(벽이 갈라져 있다. 단단한 걸로 치면 부술 수 있을 것 같다)', position: new THREE.Vector3(c, 1.2, 0), box: new THREE.Box3(new THREE.Vector3(c - w / 2, y0, -0.05), new THREE.Vector3(c + w / 2, y0 + h, 0.04)), inside: (x, d) => Math.abs(x - c) < 1.5 && d > 0 && d < 1.9 }, room.name);
  }
  K.flush();
  return {
    extras: [{ name: room.name, cluster: `room:${room.name}`, x0, x1, z0, z1 }],
    update: (dt) => { for (const u of updates) u(dt); },
  };
}
