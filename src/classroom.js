import * as THREE from 'three';
import * as T from './textures.js';

// 좌표계 (바닥 y = 0, 교실 중심이 원점)
//   교실   x ∈ [-3.75, 3.75] (폭 7.5 m), z ∈ [-4.5, 4.5] (길이 9 m), 천장 2.7 m
//   -z = 앞(칠판), +z = 뒤(게시판), -x = 창가, +x = 복도 쪽 칸막이(미닫이문 2개)
//   복도   x ∈ [3.85, 6.35], z ∈ [-12, 12]
export const ROOM = { hx: 3.75, hz: 4.5, h: 2.7 };
export const HALL = { x0: 3.85, x1: 6.35, z0: -12, z1: 12 };
export const SPAWN = { x: 0, z: 3.7, yaw: 0 };

const { hx: HX, hz: HZ, h: H } = ROOM;

// ── 지오메트리 도우미 ──

// 상자 면마다 실제 크기에 맞춰 UV를 늘린다 (질감이 늘어나 보이지 않게)
function boxUV(geo, w, h, d, tile) {
  const uv = geo.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; // +x -x +y -y +z -z
  for (let f = 0; f < 6; f++) {
    const [su, sv] = dims[f];
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, uv.getX(k) * su / tile, uv.getY(k) * sv / tile);
    }
  }
  return geo;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(1, 1, 1);
function matrix(x, y, z, rx = 0, ry = 0, rz = 0) {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s);
}

// 작은 부품 상자 (병합용)
function part(w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  return new THREE.BoxGeometry(w, h, d).applyMatrix4(matrix(x, y, z, rx, ry, rz));
}
function tube(r, len, x, y, z, rx = 0, ry = 0, rz = 0) {
  return new THREE.CylinderGeometry(r, r, len, 10).applyMatrix4(matrix(x, y, z, rx, ry, rz));
}

// 여러 지오메트리를 하나로 합친다 (position, normal, uv)
function merge(geos) {
  const pos = [], nor = [], uv = [], idx = [];
  let off = 0;
  for (const g of geos) {
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off);
    else for (let i = 0; i < p.count; i++) idx.push(i + off);
    off += p.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(idx);
  out.computeBoundingSphere();
  return out;
}

// ── 책상과 의자 (원점 = 바닥 가운데, 학생은 +z 쪽에 앉아 -z(칠판)를 본다) ──
const DESK_TOP = 0.75;

function deskGeometry() {
  const cream = [part(0.65, 0.014, 0.45, 0, DESK_TOP - 0.007, 0)];
  const dark = [
    part(0.66, 0.028, 0.46, 0, DESK_TOP - 0.026, 0),      // 검은 테두리
    part(0.58, 0.08, 0.36, 0, 0.64, -0.02),                // 서랍(책 넣는 칸)
  ];
  const metal = [];
  for (const sx of [-0.29, 0.29]) {
    metal.push(part(0.05, 0.4, 0.05, sx, 0.22, 0));         // 아래 굵은 기둥
    metal.push(part(0.036, 0.32, 0.036, sx, 0.55, 0));      // 높이 조절 기둥
    metal.push(part(0.04, 0.035, 0.46, sx, 0.02, 0));       // 바닥 받침대
    metal.push(part(0.03, 0.03, 0.4, sx, DESK_TOP - 0.05, 0)); // 상판 받침
    for (const sz of [-0.23, 0.23]) dark.push(part(0.05, 0.045, 0.04, sx, 0.022, sz)); // 발 캡
    dark.push(part(0.056, 0.03, 0.056, sx, 0.43, 0));       // 조절 고리
  }
  metal.push(part(0.56, 0.03, 0.03, 0, 0.3, 0.02));         // 가로대
  return { cream: merge(cream), dark: merge(dark), metal: merge(metal) };
}

function chairGeometry() {
  const blue = [
    part(0.4, 0.025, 0.38, 0, 0.43, 0),                     // 좌판
    part(0.38, 0.2, 0.022, 0, 0.71, 0.205, -0.12),          // 등받이
  ];
  const metal = [];
  const dark = [];
  for (const sx of [-0.17, 0.17]) {
    metal.push(part(0.03, 0.42, 0.03, sx, 0.21, -0.02));    // 다리 기둥
    metal.push(part(0.034, 0.03, 0.42, sx, 0.015, -0.02));  // 바닥 받침대
    metal.push(part(0.026, 0.026, 0.36, sx, 0.405, 0));     // 좌판 받침
    metal.push(part(0.024, 0.36, 0.024, sx, 0.6, 0.19, -0.12)); // 등받이 기둥
    for (const sz of [-0.23, 0.19]) dark.push(part(0.045, 0.04, 0.04, sx, 0.02, sz));
  }
  metal.push(part(0.34, 0.024, 0.024, 0, 0.2, -0.02));
  return { blue: merge(blue), metal: merge(metal), dark: merge(dark) };
}

function backpackGeometry() {
  return merge([
    part(0.3, 0.4, 0.16, 0, 0.2, 0),
    part(0.31, 0.05, 0.15, 0, 0.41, 0),
    part(0.24, 0.2, 0.06, 0, 0.13, -0.1),
    part(0.18, 0.1, 0.03, 0, 0.3, -0.09),
    part(0.05, 0.36, 0.025, -0.08, 0.2, 0.09),
    part(0.05, 0.36, 0.025, 0.08, 0.2, 0.09),
    part(0.08, 0.06, 0.02, 0, 0.46, 0.03),
  ]);
}

// ── 교실 짓기 ──

export function buildClassroom(scene) {
  const colliders = [];
  const lampUnits = [];
  const updaters = [];

  const M = {
    paint: new THREE.MeshStandardMaterial({ map: T.paintTexture(), roughness: 0.9 }),
    whitePanel: new THREE.MeshStandardMaterial({ map: T.paintTexture('#e6e6e2', 9), roughness: 0.55 }),
    bluePaint: new THREE.MeshStandardMaterial({ map: T.paintTexture('#7fa2c6', 13), roughness: 0.85 }),
    hallPaint: new THREE.MeshStandardMaterial({ map: T.paintTexture('#c4c6c2', 17), roughness: 0.9 }),
    floor: new THREE.MeshStandardMaterial({ map: T.terrazzoTexture(), roughness: 0.32 }),
    ceiling: new THREE.MeshStandardMaterial({ map: T.ceilingTileTexture(), roughness: 0.95 }),
    wood: new THREE.MeshStandardMaterial({ map: T.woodTexture(), roughness: 0.6 }),
    door: new THREE.MeshStandardMaterial({ map: T.doorTexture(), roughness: 0.6 }),
    skirting: new THREE.MeshStandardMaterial({ color: 0x6c6e70, roughness: 0.6 }),
    stone: new THREE.MeshStandardMaterial({ map: T.terrazzoTexture(), color: 0x9a948a, roughness: 0.4 }),
    glass: new THREE.MeshStandardMaterial({
      color: 0x2a3644, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.3,
      depthWrite: false, side: THREE.DoubleSide,
    }),
    alu: new THREE.MeshStandardMaterial({ color: 0xb4b8bb, metalness: 0.7, roughness: 0.35 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x9a9da0, metalness: 0.55, roughness: 0.45 }),
    darkPlastic: new THREE.MeshStandardMaterial({ color: 0x262626, roughness: 0.6 }),
    cream: new THREE.MeshStandardMaterial({ color: 0xe6dfc6, roughness: 0.42 }),
    bluePlastic: new THREE.MeshStandardMaterial({ map: T.chairPlasticTexture(), roughness: 0.4 }),
    whitePlastic: new THREE.MeshStandardMaterial({ color: 0xe4e4e0, roughness: 0.5 }),
    grille: new THREE.MeshStandardMaterial({ map: T.grilleTexture(), roughness: 0.55 }),
    screen: new THREE.MeshStandardMaterial({ color: 0x060606, roughness: 0.12, metalness: 0.3 }),
    bag: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.85 }),
    blind: new THREE.MeshStandardMaterial({ map: T.blindTexture(), roughness: 0.9, side: THREE.DoubleSide }),
    mirror: new THREE.MeshStandardMaterial({ color: 0x9aa0a4, metalness: 1, roughness: 0.06 }),
    panelFrame: new THREE.MeshStandardMaterial({ color: 0xd8d8d6, roughness: 0.5, metalness: 0.2 }),
  };

  function add(mesh, { cast = true, receive = true } = {}) {
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    scene.add(mesh);
    return mesh;
  }

  // 축에 맞춘 상자 (x0..x1, y0..y1, z0..z1)
  function slab(x0, x1, y0, y1, z0, z1, mat, { collide = false, tile = 2, cast = true } = {}) {
    const w = x1 - x0, h = y1 - y0, d = z1 - z0;
    const m = new THREE.Mesh(boxUV(new THREE.BoxGeometry(w, h, d), w, h, d, tile), mat);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    add(m, { cast });
    if (collide) colliders.push({ x: m.position.x, z: m.position.z, hx: w / 2, hz: d / 2, rot: 0 });
    return m;
  }

  // 벽에 붙이는 평면 (normal: 'x+', 'x-', 'z+', 'z-' 방향을 바라봄)
  function decal(w, h, x, y, z, face, mat, { cast = false } = {}) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z);
    m.rotation.y = { 'z+': 0, 'z-': Math.PI, 'x+': Math.PI / 2, 'x-': -Math.PI / 2 }[face];
    return add(m, { cast });
  }

  function floorPlane(x0, x1, z0, z1, mat, y = 0, down = false, tile = 2) {
    const w = x1 - x0, d = z1 - z0;
    const g = new THREE.PlaneGeometry(w, d);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w + x0) / tile, (uv.getY(i) * d + z0) / tile);
    const m = new THREE.Mesh(g, mat);
    m.rotation.x = down ? Math.PI / 2 : -Math.PI / 2;
    m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    return add(m, { cast: false });
  }

  // ── 바닥·천장 ──
  floorPlane(-HX, HX, -HZ, HZ, M.floor);
  floorPlane(HX, HALL.x1, HALL.z0, HALL.z1, M.floor);
  slab(-HX - 0.2, HX + 0.1, H, H + 0.12, -HZ - 0.2, HZ + 0.2, M.ceiling, { tile: 1.2 }); // 그림자를 막도록 두께 있는 천장
  slab(HALL.x0, HALL.x1 + 0.2, H, H + 0.12, HALL.z0, HALL.z1, M.ceiling, { tile: 1.2 });

  // ── 앞·뒤 벽 ──
  slab(-HX - 0.2, HX + 0.1, 0, H, -HZ - 0.2, -HZ, M.paint, { collide: true });
  slab(-HX - 0.2, HX + 0.1, 0, H, HZ, HZ + 0.2, M.paint, { collide: true });
  // 걸레받이
  for (const z of [-HZ + 0.006, HZ - 0.006]) slab(-HX, HX, 0, 0.1, z - 0.006, z + 0.006, M.skirting, { cast: false });

  // ── 창가 벽 (x = -3.75 ~ -3.95) ──
  const winY0 = 0.95, winY1 = 2.3;
  const openings = [[-4.0, -0.7], [0.4, 3.6]];
  const wx0 = -HX - 0.2, wx1 = -HX;
  slab(wx0, wx1, 0, winY0, -HZ, HZ, M.paint, { collide: true });
  slab(wx0, wx1, winY1, H, -HZ, HZ, M.paint);
  for (const [z0, z1] of [[-HZ, -4.0], [-0.7, 0.4], [3.6, HZ]]) slab(wx0, wx1, winY0, winY1, z0, z1, M.paint, { collide: true });
  slab(-HX, -HX + 0.012, 0, 0.1, -HZ, HZ, M.skirting, { cast: false });

  for (const [z0, z1] of openings) {
    const w = z1 - z0, zc = (z0 + z1) / 2;
    // 돌 창턱
    slab(-HX - 0.2, -HX + 0.13, winY0 - 0.04, winY0, z0 - 0.05, z1 + 0.05, M.stone, { tile: 1 });
    // 창틀(바깥 테두리 + 세로 문살 3개)
    const fx0 = -HX - 0.16, fx1 = -HX - 0.04;
    slab(fx0, fx1, winY0, winY0 + 0.06, z0, z1, M.wood, { tile: 1 });
    slab(fx0, fx1, winY1 - 0.06, winY1, z0, z1, M.wood, { tile: 1 });
    slab(fx0, fx1, winY0, winY1, z0, z0 + 0.06, M.wood, { tile: 1 });
    slab(fx0, fx1, winY0, winY1, z1 - 0.06, z1, M.wood, { tile: 1 });
    for (let k = 1; k < 4; k++) {
      const z = z0 + w * k / 4;
      slab(fx0, fx1, winY0, winY1, z - 0.04, z + 0.04, M.wood, { tile: 1 });
    }
    slab(fx0, fx1, 1.62, 1.66, z0, z1, M.wood, { tile: 1 }); // 가로 살
    // 유리 (그림자를 만들지 않아 달빛이 들어온다)
    decal(w, winY1 - winY0, -HX - 0.1, (winY0 + winY1) / 2, zc, 'x+', M.glass);
    // 블라인드: 창 윗부분을 가린다
    const blind = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.04, 0.55), M.blind);
    blind.position.set(-HX + 0.03, winY1 - 0.29, zc);
    blind.rotation.y = Math.PI / 2;
    const uv = blind.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i));
    add(blind);
    slab(-HX + 0.01, -HX + 0.08, winY1 - 0.02, winY1 + 0.05, z0, z1, M.whitePlastic); // 블라인드 상자
    // 안전봉 2줄
    for (const y of [1.12, 1.33]) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, w + 0.3, 12), M.alu);
      bar.rotation.x = Math.PI / 2;
      bar.position.set(-HX + 0.1, y, zc);
      add(bar);
      for (const z of [z0 - 0.1, z1 + 0.1]) slab(-HX, -HX + 0.1, y - 0.015, y + 0.015, z - 0.015, z + 0.015, M.alu);
    }
  }
  // 창 사이 벽의 공기청정기
  slab(-HX, -HX + 0.2, 1.68, 2.2, -0.68, 0.38, M.grille, { cast: true });
  // 뒤쪽 모서리의 파란 기둥
  slab(-HX, -HX + 0.3, 0, H, 3.95, HZ, M.bluePaint, { collide: true });

  // ── 복도 쪽 칸막이 (x = 3.75 ~ 3.85) ──
  const px0 = HX, px1 = HX + 0.1, pc = HX + 0.05;
  slab(px0, px1, 0, H, -HZ, -4.1, M.paint, { collide: true });
  slab(px0, px1, 0, H, 4.1, HZ, M.paint, { collide: true });
  for (const z of [-4.1, -2.3, 2.3, 4.1]) slab(pc - 0.07, pc + 0.07, 0, H, z - 0.04, z + 0.04, M.wood, { collide: true, tile: 1 });
  slab(pc - 0.07, pc + 0.07, 2.1, 2.2, -4.1, 4.1, M.wood, { tile: 1 });      // 문 위 가로대
  slab(pc - 0.07, pc + 0.07, 2.62, H, -4.1, 4.1, M.wood, { tile: 1 });       // 맨 위 가로대
  // 위쪽 채광창 (8칸)
  decal(8.2, 0.42, pc, 2.41, 0, 'x-', M.glass);
  for (let k = 1; k < 8; k++) {
    const z = -4.1 + 8.2 * k / 8;
    slab(pc - 0.05, pc + 0.05, 2.2, 2.62, z - 0.025, z + 0.025, M.wood, { tile: 1 });
  }
  // 가운데: 아래는 흰 벽, 위는 유리창 4칸
  slab(px0, px1, 0, 1.05, -2.3, 2.3, M.whitePanel, { collide: true });
  slab(pc - 0.08, pc + 0.08, 1.05, 1.12, -2.3, 2.3, M.wood, { tile: 1 });
  decal(4.6, 0.98, pc, 1.61, 0, 'x-', M.glass);
  for (const z of [-1.15, 0, 1.15]) slab(pc - 0.06, pc + 0.06, 1.12, 2.1, z - (z ? 0.03 : 0.045), z + (z ? 0.03 : 0.045), M.wood, { tile: 1 });
  // 미닫이문 2개: 한 짝은 닫혀 있고 한 짝 자리는 열려 있다
  const doorH = 2.08;
  for (const [z0, z1] of [[-3.2, -2.34], [2.34, 3.2]]) {
    // 앞뒤(+z/-z) 면에 문 질감을 입히고, 상자를 돌려 칸막이 면에 맞춘다
    const d = new THREE.Mesh(new THREE.BoxGeometry(z1 - z0, doorH, 0.045), [M.wood, M.wood, M.wood, M.wood, M.door, M.door]);
    d.rotation.y = Math.PI / 2;
    d.position.set(pc - 0.02, doorH / 2 + 0.01, (z0 + z1) / 2);
    add(d);
    colliders.push({ x: d.position.x, z: d.position.z, hx: 0.05, hz: (z1 - z0) / 2, rot: 0 });
    slab(pc - 0.065, pc - 0.04, 0.95, 1.08, z0 + 0.06, z0 + 0.1, M.darkPlastic); // 손잡이
    slab(pc + 0.0, pc + 0.025, 0.95, 1.08, z0 + 0.06, z0 + 0.1, M.darkPlastic);
  }
  for (const [z0, z1] of [[-4.06, -2.34], [2.34, 4.06]]) slab(pc - 0.05, pc + 0.05, 0, 0.012, z0, z1, M.alu, { cast: false }); // 문 레일

  // 벽시계 (4시 44분에 멈춰 있지만 초침은 돈다)
  {
    const g = new THREE.Group();
    g.position.set(HX - 0.04, 2.41, 0);
    g.rotation.y = -Math.PI / 2;
    scene.add(g);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.04, 40), M.darkPlastic);
    body.rotation.x = Math.PI / 2;
    body.castShadow = true;
    g.add(body);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.185, 40), new THREE.MeshStandardMaterial({ map: T.clockFaceTexture(), roughness: 0.3 }));
    face.position.z = 0.021;
    g.add(face);
    const hand = (len, w, color, z) => {
      const geo = new THREE.BoxGeometry(w, len, 0.004).translate(0, len / 2 - 0.02, 0);
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.5 }));
      m.position.z = z;
      g.add(m);
      return m;
    };
    const hourH = hand(0.1, 0.014, 0x111111, 0.026);
    const minH = hand(0.15, 0.009, 0x111111, 0.03);
    const secH = hand(0.16, 0.004, 0xb01818, 0.034);
    hourH.rotation.z = -((4 + 44 / 60) / 12) * Math.PI * 2;
    minH.rotation.z = -(44 / 60) * Math.PI * 2;
    let sec = 17;
    let acc = 0;
    updaters.push((dt) => {
      acc += dt;
      if (acc >= 1) { acc -= 1; sec = (sec + 1) % 60; }
      secH.rotation.z = -(sec / 60) * Math.PI * 2;
    });
  }

  // ── 앞벽: TV, 칠판, 게시판, 태극기, 교탁 ──
  const fz = -HZ;
  slab(-3.6, -1.7, 1.45, 2.55, fz, fz + 0.06, M.screen);                                     // TV
  slab(-3.65, -2.65, 0, 1.0, fz, fz + 0.45, M.whitePlastic, { collide: true });               // 충전함
  decal(0.92, 0.85, -3.15, 0.52, fz + 0.452, 'z+', M.grille);
  slab(-2.5, -2.1, 0.6, 1.05, fz, fz + 0.1, M.whitePlastic);                                   // 벽 박스
  const board = (x0, x1, map) => {
    slab(x0, x1, 0.9, 2.05, fz, fz + 0.03, M.alu);
    decal(x1 - x0 - 0.06, 1.09, (x0 + x1) / 2, 1.475, fz + 0.032, 'z+', new THREE.MeshStandardMaterial({ map, roughness: 0.85 }));
  };
  board(-1.62, -0.6, T.smallBoardTexture());
  board(-0.55, 2.05, T.chalkboardTexture());
  board(2.1, 3.22, T.bulletinTexture());
  slab(-1.62, 2.05, 0.86, 0.9, fz, fz + 0.09, M.alu);                                          // 분필 받침
  slab(-0.6, 2.1, 2.44, 2.5, fz + 0.05, fz + 0.16, M.alu);                                     // 칠판 등
  slab(0.06, 0.66, 2.12, 2.52, fz, fz + 0.02, M.alu);                                          // 태극기 액자
  decal(0.56, 0.37, 0.36, 2.32, fz + 0.022, 'z+', new THREE.MeshStandardMaterial({ map: T.flagTexture(), roughness: 0.7 }));
  slab(2.38, 2.72, 0.3, 0.85, fz, fz + 0.06, M.alu);                                           // 소화기함
  decal(0.26, 0.13, 2.55, 0.72, fz + 0.062, 'z+', new THREE.MeshStandardMaterial({ map: T.labelTexture('소화기'), roughness: 0.6 }));
  slab(3.35, 3.47, 1.15, 1.3, fz, fz + 0.015, M.whitePlastic);                                 // 스위치
  slab(3.35, 3.47, 1.4, 1.55, fz, fz + 0.015, M.whitePlastic);
  slab(0.15, 1.05, 0, 1.0, -3.72, -3.17, M.wood, { collide: true, tile: 1 });                  // 교탁
  slab(0.1, 1.1, 1.0, 1.04, -3.76, -3.13, M.wood, { tile: 1 });

  // ── 뒷벽: 긴 게시판, 거울, 높은 책상 ──
  const bz = HZ;
  slab(-2.2, 2.4, 0.95, 2.2, bz - 0.03, bz, M.alu);
  decal(4.54, 1.19, 0.1, 1.575, bz - 0.032, 'z-', new THREE.MeshStandardMaterial({ map: T.backBoardTexture(), roughness: 0.3 }));
  slab(2.55, 2.95, 1.1, 1.95, bz - 0.05, bz, M.wood, { tile: 1 });
  decal(0.32, 0.75, 2.75, 1.525, bz - 0.052, 'z-', M.mirror);
  slab(3.2, 3.48, 1.65, 1.85, bz - 0.03, bz, M.screen);
  slab(3.05, 3.15, 1.15, 1.27, bz - 0.015, bz, M.whitePlastic);
  {
    const g = merge([
      part(0.04, 1.04, 0.04, -0.3, 0.52, 0), part(0.04, 1.04, 0.04, 0.3, 0.52, 0),
      part(0.04, 0.035, 0.42, -0.3, 0.02, 0), part(0.04, 0.035, 0.42, 0.3, 0.02, 0),
      part(0.6, 0.03, 0.03, 0, 0.25, 0),
    ]);
    const m = new THREE.Mesh(g, M.metal);
    m.position.set(3.25, 0, bz - 0.26);
    add(m);
    slab(2.9, 3.6, 1.04, 1.08, bz - 0.47, bz - 0.05, M.wood, { tile: 1 });
    colliders.push({ x: 3.25, z: bz - 0.26, hx: 0.36, hz: 0.22, rot: 0 });
  }
  // 바닥 테이프 자국
  slab(-1.9, -1.45, 0.001, 0.003, 1.6, 1.64, new THREE.MeshStandardMaterial({ color: 0x23366e, roughness: 0.6 }), { cast: false });

  // ── 천장: 조명 패널, 에어컨, 원형 디퓨저 ──
  const panelXs = [-2.8, -0.95, 0.95, 2.8];
  const panelZs = [-2.9, 0, 2.9];
  for (const z of panelZs) {
    for (const [a, b] of [[0, 1], [2, 3]]) {
      const mat = new THREE.MeshStandardMaterial({ color: 0x9a9a9a, emissive: 0xf4f7ff, emissiveIntensity: 0, roughness: 0.4 });
      const meshes = [];
      for (const x of [panelXs[a], panelXs[b]]) {
        slab(x - 0.17, x + 0.17, H - 0.04, H, z - 0.62, z + 0.62, M.panelFrame, { cast: false });
        const d = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.01, 1.17), mat);
        d.position.set(x, H - 0.045, z);
        scene.add(d);
        meshes.push(d);
      }
      lampUnits.push({ position: new THREE.Vector3((panelXs[a] + panelXs[b]) / 2, H - 0.3, z), material: mat });
    }
  }
  slab(-0.45, 0.45, H - 0.06, H, -1.9, -1.0, M.grille, { cast: false });                       // 천장형 에어컨
  slab(-0.22, 0.22, H - 0.07, H - 0.06, -1.67, -1.23, M.whitePlastic, { cast: false });
  for (const [x, z] of [[-1.9, -1.45], [1.9, -1.45], [-1.9, 1.45], [1.9, 1.45], [0, 1.45]]) {
    const d = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.02, 32), M.panelFrame);
    d.position.set(x, H - 0.01, z);
    scene.add(d);
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.022, 32), M.darkPlastic);
    c.position.set(x, H - 0.012, z);
    scene.add(c);
  }

  // ── 책상 30개, 의자 ──
  const desk = deskGeometry();
  const chair = chairGeometry();
  const pairXs = [-2.05, 0, 2.05];
  const rowZs = [-2.2, -1.0, 0.2, 1.4, 2.6];
  const rand = T.rng(99);
  const deskMats = [];
  const chairMats = [];
  // 의자가 바닥에 내려와 있는 책상들 (나머지는 의자를 뒤집어 책상 위에 올려 둠)
  const uprightAt = new Map([['3,1', 0.25], ['1,4', -0.5], ['4,5', 0.1]]);
  const bagsAt = new Set(['3,1', '1,4', '4,5', '0,2']);
  const bagGeo = backpackGeometry();
  for (let r = 0; r < rowZs.length; r++) {
    for (let c = 0; c < 6; c++) {
      const x = pairXs[c >> 1] + (c % 2 ? 0.33 : -0.33) + (rand() - 0.5) * 0.05;
      const z = rowZs[r] + (rand() - 0.5) * 0.04;
      const ry = (rand() - 0.5) * 0.06;
      const dm = matrix(x, 0, z, 0, ry, 0);
      deskMats.push(dm);
      colliders.push({ x, z: z + 0.02, hx: 0.34, hz: 0.25, rot: ry });
      const key = `${r},${c}`;
      if (uprightAt.has(key)) {
        const cry = uprightAt.get(key);
        const cx = x + (rand() - 0.5) * 0.1, cz = z + 0.5;
        chairMats.push(matrix(cx, 0, cz, 0, cry, 0));
        colliders.push({ x: cx, z: cz, hx: 0.22, hz: 0.22, rot: cry });
      } else if (key !== '2,2') {
        // 뒤집어서 좌판을 책상 위에, 등받이는 책상 뒤쪽 모서리로 늘어뜨린다
        chairMats.push(dm.clone().multiply(matrix(0, DESK_TOP + 0.4425, 0.05, 0, 0, Math.PI)));
      }
      if (bagsAt.has(key)) {
        const b = new THREE.Mesh(bagGeo, M.bag);
        b.position.set(x + (rand() - 0.5) * 0.15, DESK_TOP, z + (key === '0,2' ? -0.12 : 0));
        b.rotation.y = (rand() - 0.5) * 0.6 + (key === '0,2' ? Math.PI / 2 : 0);
        add(b);
      }
    }
  }
  // 통로 한가운데, 뒤쪽을 향해 혼자 놓인 의자 / 뒷벽에 붙은 의자
  chairMats.push(matrix(-1.0, 0, 0.75, 0, Math.PI + 0.08, 0));
  colliders.push({ x: -1.0, z: 0.75, hx: 0.22, hz: 0.22, rot: 0 });
  chairMats.push(matrix(0.6, 0, HZ - 0.3, 0, 0.05, 0));
  colliders.push({ x: 0.6, z: HZ - 0.3, hx: 0.22, hz: 0.22, rot: 0 });

  const instanced = (geo, mat, mats) => {
    const im = new THREE.InstancedMesh(geo, mat, mats.length);
    mats.forEach((m, i) => im.setMatrixAt(i, m));
    im.computeBoundingSphere();
    return add(im);
  };
  instanced(desk.cream, M.cream, deskMats);
  instanced(desk.dark, M.darkPlastic, deskMats);
  instanced(desk.metal, M.metal, deskMats);
  instanced(chair.blue, M.bluePlastic, chairMats);
  instanced(chair.metal, M.metal, chairMats);
  instanced(chair.dark, M.darkPlastic, chairMats);

  // ── 복도 ──
  const hx0 = HALL.x0, hx1 = HALL.x1;
  slab(HX, HX + 0.1, 0, H, HALL.z0, -HZ - 0.2, M.hallPaint, { collide: true });     // 다른 교실 벽
  slab(HX, HX + 0.1, 0, H, HZ + 0.2, HALL.z1, M.hallPaint, { collide: true });
  slab(hx1, hx1 + 0.2, 0, H, HALL.z0, HALL.z1, M.hallPaint, { collide: true });     // 바깥벽
  slab(HX, hx1 + 0.2, 0, H, HALL.z0 - 0.2, HALL.z0, M.hallPaint, { collide: true }); // 막다른 끝
  slab(HX, hx1 + 0.2, 0, H, HALL.z1, HALL.z1 + 0.2, M.hallPaint, { collide: true });
  slab(hx1 - 0.012, hx1, 0, 0.1, HALL.z0, HALL.z1, M.skirting, { cast: false });
  for (const z of [-9.5, -6, 6, 9.5]) slab(5.0, 5.3, H - 0.04, H, z - 0.6, z + 0.6, M.panelFrame, { cast: false });
  // 복도 바깥벽 창 (어두운 유리)
  for (const z of [-8, -2.5, 2.5, 8]) {
    slab(hx1 - 0.02, hx1, 1.0, 2.2, z - 1.0, z + 1.0, new THREE.MeshStandardMaterial({ color: 0x0b0f16, roughness: 0.1, metalness: 0.4 }), { cast: false });
    for (const dz of [-1.0, 0, 1.0]) slab(hx1 - 0.06, hx1, 1.0, 2.2, z + dz - 0.03, z + dz + 0.03, M.wood, { tile: 1, cast: false });
  }
  // 비상구 유도등 (안개에 묻히지 않고 멀리서도 보인다)
  const exitMat = new THREE.MeshBasicMaterial({ map: T.exitSignTexture(), fog: false });
  const exit = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.2, 0.06), [M.whitePlastic, M.whitePlastic, M.whitePlastic, M.whitePlastic, exitMat, M.whitePlastic]);
  exit.position.set((hx0 + hx1) / 2, 2.35, HALL.z0 + 0.04);
  scene.add(exit);
  const exitLight = new THREE.PointLight(0x30ff80, 0.6, 6, 2);
  exitLight.position.set((hx0 + hx1) / 2, 2.2, HALL.z0 + 0.4);
  scene.add(exitLight);

  // ── 창밖 밤 풍경 ──
  const city = new THREE.Mesh(
    new THREE.PlaneGeometry(140, 52),
    new THREE.MeshBasicMaterial({ map: T.nightCityTexture(), fog: false, color: 0x8a8a8a }),
  );
  city.position.set(-45, 6, 0);
  city.rotation.y = Math.PI / 2;
  scene.add(city);

  scene.updateMatrixWorld(true);
  return {
    colliders,
    lampUnits,
    update(dt) { for (const u of updaters) u(dt); },
  };
}
