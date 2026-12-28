import * as THREE from 'three';
import { rng, woodTexture, fireDoorTexture, shutterTexture, SHUTTER_SLATS } from './textures.js';
import { buildClassroom, boxUV, cityBackdrop, FOOTPRINT, SPAWN as CLASS_SPAWN, MOON as CLASS_MOON } from './classroom.js';
import { breachTunnel } from './ruin.js';
import { buildOffice } from './office.js';
import { buildOfficeFront } from './officefront.js';
import { buildPlainRoom } from './plainroom.js';
import { OPENING, CRACK_OFF } from './breakout.js';
import { buildArtPrep } from './artprep.js';
import { buildArtRoom, ART_WINDOWS } from './artroom.js';
import { buildGlassFront } from './glassfront.js';
import { buildNorthHall } from './northhall.js';
import { buildHomeBase, homePlan } from './homebase.js';
import { buildRestFront } from './restroom.js';
import { buildStairDoors } from './firedoors.js';
import { buildCorridorEnd } from './corridorend.js';
import { RAIL_WINDOW, bayWindows, buildBayWindows } from './railwindow.js';
import { FALL_SPOT } from './falltile.js';
import { corridorMaterials, wallUV, planCeiling, tileAt, buildCorridor, buildBoardedWindow } from './corridor.js';

// 학교 맵(maps/school-map.json)의 한 층을 회색 상자로 세운다.
//
//   outline        바깥벽 (선의 안쪽으로 wallThickness만큼)
//   rooms          방. 벽은 방 사각형 안쪽으로 두께의 절반만큼 세워서,
//                  붙어 있는 두 방의 벽이 등을 맞대면 한 장의 벽 두께가 된다.
//                  kind: open → 벽 없음, void → 바닥(과 천장) 없음
//   빈 곳          복도
//   doors          방 벽에 문 구멍 (side 쪽 벽, x/z가 문 가운데)
//   wallHoles      from~to 사이 벽에 구멍 (h = 높이). "broken": true면 두 교실의 벽까지 뚫고, between의 뒤쪽 교실을 달아나는 길로 꾸민다 (ruin.js)
//   innerDoors     방과 방 사이 문 구멍
//   walls, pillars, barriers, elevator, breakableWalls, collapsed, fireAlarm, stairs도 세운다
//   prefab         방에 "prefab": "classroom"이 있거나 kind가 classroom이면 회색 상자 대신 직접 만든
//                  교실을 넣는다. 교실 크기는 그대로 두고, 가장 좁은 교실에도 들어가도록 층 평면 전체를
//                  같은 비율로 키운다. (문 너비·벽 두께·높이는 그대로) 교실의 복도 쪽 칸막이가 방의
//                  문 쪽 벽 자리에 오게 돌려서 붙이고, 옆으로 남는 틈은 벽으로 채운다.
//   interior       방에 "interior": "office"가 있으면 회색 상자 방 안을 교무실로 채운다 (office.js). "council"(학생자치실), "grade"(1학년부)는 필요한 것만 둔다 (plainroom.js). "artprep"은 미술 교과실 (artprep.js), "artroom"은 미술실 (artroom.js. 북쪽 바깥 창은 ART_WINDOWS)
//   restFront      1-7 맞은편 화장실의 앞벽 (restroom.js). 그 방들은 "front": "rest", 문의 "was"는 예전 자리(금의 난수에만 쓴다)
//   front          "glass"면 문이 있는 벽을 유리벽과 유리문으로 바꾼다 (교무실은 officefront.js, 나머지는 glassfront.js).
//   lock           유리문이 잠겨 있다: 여는 열쇠의 이름(items.js). sign: 문에 '관계자외 출입금지'
//   windows        판자로 막은 창 { x, z, side, width } (바깥벽 위의 점)
//   pillars        "late": true면 나중에 세운 기둥. 천장 타일과 금의 자리를 고를 때 세지 않아서 다른 곳은 그대로 남는다
//   corridorEnd    1-11 앞 복도 끝의 칠한 벽·소화전함·창·청소도구 (corridorend.js). x + w = 막다른 벽면, z = 계단 쪽 벽면
//   corridorBays   기둥 사이 벽에 큰 창을 낸다 { x, w = 기둥 사이, z = 벽면, windows = 1이면 왼쪽 기둥 옆에 하나 } (railwindow.js)
//   northHall      북쪽 복도 (northhall.js). 방의 "hall": "e" | "w" = 그쪽 벽은 northhall.js가 세운다. "kind": "alley" = 벽이 없는 골목
//                  west, east = 벽을 북쪽부터 나눈 조각들 { t: 종류, z, d }, windows = 바깥벽의 큰 창
//                  was = 고치기 전의 방들: 세우지 않고, 금의 난수만 똑같이 써서 다른 곳의 금을 그대로 둔다
//   homeBase       홈베이스, 세면실, 엘리베이터 앞, 중앙 계단을 homebase.js가 꾸민다
//   was            방에 true면 고치기 전의 방: 세우지 않고 금의 난수만 쓴다. 벽·기둥 등에는 옮기기 전의 자리 { x, z, w, d } (천장 타일과 금의 자리를 고를 때 쓴다)
//   closed         막은 구멍 (wallHoles). 벽은 채우고 금의 자리만 그대로 둔다
//   noWindows      이 사각형 안의 바깥벽에는 저절로 생기는 어두운 창을 내지 않는다
//   caveIn         달아날 때 무너지는 복도 천장 { x, z, w, d, room: 뒷문이 부서질 교실 } (cavein.js)
//   pillarFall     그 뒤에 부러지는 기둥 둘레의 천장 { x, z, w, d, wide: 잔해가 메우는 [서쪽 끝, 동쪽 끝] }. 안에 든 기둥이 부러진다 (pillarfall.js)
//   ceilingDamage  천장 타일이 꼭 빠져 있을 자리 { x, z, type: miss | gap | hang | wires } (나머지는 알아서 흩는다. wires = 떨어져 깨진 타일과 늘어진 전선 두 가닥)
//   벽             오래된 페인트 + 걸레받이 (corridor.js). 복도를 향한 바깥벽에는 어두운 창.
//
// 좌표는 전부 파일에서 읽는다. 파일에 없는 값(문 높이 등)만 아래 기본값을 쓰고,
// meta에 같은 이름의 값이 있으면 그 값을 쓴다.
const DEFAULTS = {
  doorHeight: 2.1,      // 문 구멍 높이
  holeHeight: 1.9,      // 벽에 뚫린 구멍 높이
  plateWidth: 1.0,      // 방 이름표 크기
  plateHeight: 0.26,
};
const TOL = 0.3;        // 문·구멍이 이만큼 가까운 벽만 뚫는다 (m)

// 방 안에 넣을 수 있는 직접 만든 공간들.
// 교실은 지역 좌표에서 +x 쪽이 복도(문 두 개 달린 칸막이), -x 쪽이 창, -z 쪽이 칠판이다.
const PREFABS = {
  classroom: {
    footprint: FOOTPRINT,
    build: (parent, opts) => buildClassroom(parent, opts),
    spawn: CLASS_SPAWN,
    moon: CLASS_MOON,
  },
};
// 문이 있는 쪽(side)으로 교실의 +x(복도 쪽)를 돌리는 각도
const SIDE_ROT = { e: 0, n: Math.PI / 2, w: Math.PI, s: -Math.PI / 2 };
const prefabRot = (r) => SIDE_ROT[r.doors?.[0]?.side] ?? 0;
const prefabOf = (r) => PREFABS[r.prefab] || (r.kind === 'classroom' ? PREFABS.classroom : null);
function rotatedSize(fp, rot) {
  const w = fp.x1 - fp.x0, d = fp.z1 - fp.z0;
  return Math.abs(Math.sin(rot)) > 0.5 ? [d, w] : [w, d];
}

// 평면 좌표(x, z, w, d와 점 목록)만 s배. 높이(y), 문 너비(width)는 그대로.
const POINT_KEYS = new Set(['outline', 'from', 'to', 'fireAlarm']);
function scaleFloor(F, s) {
  const walk = (v, key) => {
    if (Array.isArray(v)) {
      if (POINT_KEYS.has(key) && v.length === 2 && typeof v[0] === 'number') return [v[0] * s, v[1] * s];
      return v.map((x) => walk(x, key));
    }
    if (v && typeof v === 'object') {
      const out = {};
      for (const [k, x] of Object.entries(v)) out[k] = (k === 'x' || k === 'z' || k === 'w' || k === 'd' || k === 'was') && typeof x === 'number' ? x * s : walk(x, k);
      return out;
    }
    return v;
  };
  return walk(F, '');
}

// 회색 상자용 재질 (밝기만 조금씩 달리해서 구분)
function materials() {
  const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...extra });
  const { paint, floor, ceiling } = corridorMaterials();      // 낡은 벽·바닥·천장 (corridor.js)
  const wood = new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.6 });
  wood.userData.tile = 1;
  return {
    floor,
    ceiling,
    wall: paint,
    outer: paint,
    pillar: paint,
    skirting: new THREE.MeshStandardMaterial({ color: 0x6c6e70, roughness: 0.6 }),
    window: new THREE.MeshStandardMaterial({ color: 0x0b0f16, roughness: 0.1, metalness: 0.4 }),
    wood,
    door: std(0x6f7375, { roughness: 0.6 }),            // 방화문 틀
    fireDoor: std(0xffffff, { map: fireDoorTexture(), roughness: 0.55 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x262626, roughness: 0.6 }),
    doorMetal: std(0xa9adae, { roughness: 0.35 }),      // 손잡이, 경첩
    shutter: std(0xffffff, { map: shutterTexture(), roughness: 0.5 }),
    elevator: std(0x96999c, { roughness: 0.4, metalness: 0.4 }),
    breakable: std(0x9b8f84),
    debris: std(0x6e6a66),
    stairs: std(0x5a5a5a),
    alarm: std(0xb02020, { emissive: 0x300000 }),
  };
}

// 아직 꾸미지 않은 층: 전부 흰색. 바닥에만 1 m 격자
function plainMaterials() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#c4c4c4';
  g.fillRect(0, 0, 128, 2);
  g.fillRect(0, 0, 2, 128);
  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  const M = { floor: new THREE.MeshStandardMaterial({ map, roughness: 0.9 }), ceiling: white.clone(), stairs: new THREE.MeshStandardMaterial({ color: 0xc8c8c8, roughness: 0.9 }) };
  for (const k of ['wall', 'outer', 'pillar', 'door', 'elevator', 'breakable', 'debris', 'alarm']) M[k] = white;
  return M;
}

// 방 이름표 (글자 길이에 맞춰 줄여 쓴다)
function plateTexture(text) {
  const w = 512, h = 128;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#d6d6d0';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#555';
  g.lineWidth = 6;
  g.strokeRect(3, 3, w - 6, h - 6);
  g.fillStyle = '#1d1d1d';
  let size = 78;
  const font = (s) => `bold ${s}px system-ui, "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`;
  g.font = font(size);
  while (g.measureText(text).width > w - 40 && size > 20) g.font = font(--size);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2 + 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function insidePolygon(pts, x, z) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i], [xj, zj] = pts[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export async function loadSchoolMap(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
}

export function buildFloor(scene, map, floorNo) {
  const meta = map.meta;
  let F = map.floors.find((f) => f.floor === floorNo);
  if (!F) throw new Error(`${floorNo}층이 맵 파일에 없습니다`);
  // 직접 적은 "prefab"이 하나도 없는 층은 아직 꾸미지 않은 층: 문 구멍만 뚫린 흰 상자로 세운다
  const isPlain = (f) => !f.rooms.some((r) => r.prefab);
  const plain = isPlain(F);
  const prefabIn = (r) => (plain ? null : prefabOf(r));
  // 직접 만든 교실이 들어갈 방이 있으면, 교실이 꼭 맞도록 층 전체를 키운다.
  // 흰 상자 층은 꾸민 층(4층)과 같은 배율로 키워, 계단과 바깥벽이 위아래로 맞게 한다
  let scale = 0;
  for (const r of (plain ? map.floors.find((f) => !isPlain(f)) || F : F).rooms) {
    if (!prefabOf(r)) continue;
    const [fw, fd] = rotatedSize(prefabOf(r).footprint, prefabRot(r));
    scale = Math.max(scale, fw / r.w, fd / r.d);
  }
  scale ||= 1;
  if (scale !== 1) F = scaleFloor(F, scale);
  const opt = { ...DEFAULTS };
  for (const k of Object.keys(DEFAULTS)) if (typeof meta[k] === 'number') opt[k] = meta[k];
  const T = meta.wallThickness;
  const CH = meta.ceilingHeight;
  const Y = F.y;
  const M = plain ? plainMaterials() : materials();
  const colliders = [];
  const rand = rng(4040 + floorNo);
  const shutter = { open: false, set() {} };      // 중앙 계단의 방화셔터 (장면 보기에서 올리고 내린다)

  // 바닥 높이 Y 위에 상자 하나 (x0..x1, y0..y1 은 바닥 기준, z0..z1)
  function box(x0, x1, y0, y1, z0, z1, mat, { collide = false, cast = true } = {}) {
    const w = x1 - x0, h = y1 - y0, d = z1 - z0;
    if (w <= 0.001 || h <= 0.001 || d <= 0.001) return null;
    const geo = new THREE.BoxGeometry(w, h, d);
    if (mat.userData.wall) wallUV(geo, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    else if (mat.userData.tile) boxUV(geo, w, h, d, mat.userData.tile);
    const m = new THREE.Mesh(geo, mat);
    m.position.set((x0 + x1) / 2, Y + (y0 + y1) / 2, (z0 + z1) / 2);
    m.castShadow = cast;
    m.receiveShadow = true;
    scene.add(m);
    if (collide) colliders.push({ x: m.position.x, z: m.position.z, hx: w / 2, hz: d / 2, rot: 0 });
    return m;
  }
  // 걸레받이: 벽 아래 10 cm를 사방으로 1.2 cm 두껍게 감싼다
  const skirting = (x0, x1, z0, z1) => !plain && box(x0 - 0.012, x1 + 0.012, 0, 0.1, z0 - 0.012, z1 + 0.012, M.skirting, { cast: false });

  // ── 벽 목록 만들기 (나중에 문 구멍을 뚫고 한꺼번에 세운다) ──
  const walls = [];   // { x0, x1, z0, z1, mat }

  // 바깥벽: outline 각 변에서 안쪽으로 T 두께
  const outline = F.outline.slice();
  const last = outline[outline.length - 1];
  if (last[0] === outline[0][0] && last[1] === outline[0][1]) outline.pop();
  const n = outline.length;
  const edges = outline.map((p, i) => {
    const q = outline[(i + 1) % n];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const dx = (q[0] - p[0]) / len, dz = (q[1] - p[1]) / len;
    // 안쪽 방향: 변 가운데에서 살짝 옆을 찍어 다각형 안인지 본다
    let nx = -dz, nz = dx;
    const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
    if (!insidePolygon(outline, mx + nx * 0.05, mz + nz * 0.05)) { nx = -nx; nz = -nz; }
    return { p, q, dx, dz, nx, nz, ext0: 0, ext1: 0 };
  });
  // 안으로 꺾인 모서리(270°)에서는 두 벽을 T만큼 늘려야 안쪽 모서리에 틈이 안 생긴다
  for (let i = 0; i < n; i++) {
    const a = edges[i], b = edges[(i + 1) % n];
    if (b.dx * a.nx + b.dz * a.nz < -0.5) { a.ext1 = T; b.ext0 = T; }
  }
  for (const e of edges) {
    const ax = e.p[0] - e.dx * e.ext0, az = e.p[1] - e.dz * e.ext0;
    const bx = e.q[0] + e.dx * e.ext1, bz = e.q[1] + e.dz * e.ext1;
    const cx = ax + e.nx * T, cz = az + e.nz * T;
    const xs = [ax, bx, cx], zs = [az, bz, cz];
    if (Math.abs(e.dx) > 1e-6 && Math.abs(e.dz) > 1e-6) {
      // 비스듬한 변: 문 구멍 없이 돌린 상자로
      const len = Math.hypot(bx - ax, bz - az);
      const m = new THREE.Mesh(wallUV(new THREE.BoxGeometry(len, CH, T), 0, CH / 2, 0), M.outer);
      m.position.set((ax + bx) / 2 + e.nx * T / 2, Y + CH / 2, (az + bz) / 2 + e.nz * T / 2);
      m.rotation.y = -Math.atan2(e.dz, e.dx);
      m.castShadow = m.receiveShadow = true;
      scene.add(m);
      colliders.push({ x: m.position.x, z: m.position.z, hx: len / 2, hz: T / 2, rot: m.rotation.y });
      continue;
    }
    walls.push({ x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), mat: M.outer, inward: [e.nx, e.nz] });
  }

  // 방 벽: 방 사각형 안쪽으로 T/2
  const t2 = T / 2;
  const roomWalls = (r, mat, more) => {
    const x0 = r.x, x1 = r.x + r.w, z0 = r.z, z1 = r.z + r.d, side = !plain && r.hall;
    const along = { x0: side === 'w' ? x0 + t2 : x0, x1: side === 'e' ? x1 - t2 : x1 };      // northhall.js가 세운 벽에 닿는 데까지만
    walls.push({ ...along, z0, z1: z0 + t2, mat, ...more });                      // n
    walls.push({ ...along, z0: z1 - t2, z1, mat, ...more });                      // s
    if (side !== 'w') walls.push({ x0, x1: x0 + t2, z0: z0 + t2, z1: z1 - t2, mat, ...more });    // w
    if (side !== 'e') walls.push({ x0: x1 - t2, x1, z0: z0 + t2, z1: z1 - t2, mat, ...more });    // e
  };
  // 북쪽 복도: old = 고치기 전의 방과 벽(금의 난수에만 쓴다), quiet = 새 벽(금과 저절로 생기는 창이 없다)
  const hall = plain ? null : F.northHall;
  if (hall) {
    for (const w of [...walls]) if (w.x0 < hall.east.x + 1 && w.x1 > hall.west.x && (w.x1 - w.x0 > 1 ? w.z1 < 3 : w.inward[0] < 0 && w.z1 < 49)) { walls.push({ ...w, quiet: true }); w.old = true; }
    for (const r of hall.was) roomWalls(r, M.wall, { old: true });
  }
  const home = !plain && F.homeBase ? homePlan(scale) : null, rest = plain ? null : F.restFront;
  if (home) for (const w of [...walls]) if (!w.old && w.inward?.[0] > 0 && Math.abs(w.x0 - home.wash.x) < 0.02 && w.z0 < home.wash.z0 && w.z1 > home.wash.z1) { walls.push({ ...w, quiet: true }); w.old = true; }
  for (const r of F.rooms) if (r.kind !== 'open' && r.kind !== 'alley' && !prefabIn(r)) roomWalls(r, M.wall, !plain && (r.was ? { old: true } : r.hall && { quiet: true }));
  if (rest) for (const w of walls) if (Math.abs(w.z1 - rest.z) < 0.01 && w.x0 > rest.parts[0].x - 0.2 && w.x1 < rest.parts.at(-1).x + 2) w.old = true;      // 화장실 앞벽은 restroom.js가 세운다

  // ── 직접 만든 교실 넣기 ──
  // 천장 등은 맵에 "prefab": "classroom"이 직접 적힌 교실(4층 1-11)에서만 켜진다.
  // kind만 classroom인 나머지 복사본은 등이 죽어 있다 (점광원을 교실마다 두면 너무 무겁다).
  const prefabs = [];
  const carves = [];     // 교실 창 쪽 바깥벽 자리: 맵 벽을 빼서 창으로 바깥이 보이고 달빛이 들게 한다
  const fillers = [];    // 교실 옆으로 남는 틈을 메우는 벽
  let mirror = null;                                   // 엘리베이터의 거울 같은 벽 (mirror.js)
  const lampUnits = [], shards = [], updaters = [], interactables = [];
  const UP = new THREE.Vector3(0, 1, 0);
  for (const r of F.rooms) {
    const P = prefabIn(r);
    if (!P) continue;
    const gi = prefabs.length;
    const rot = prefabRot(r);
    const side = r.doors?.[0]?.side;
    const fp = P.footprint;
    // 돌린 교실 바닥 범위 (그룹 원점 기준)
    const offs = [[fp.x0, fp.z0], [fp.x1, fp.z0], [fp.x1, fp.z1], [fp.x0, fp.z1]].map(([x, z]) => new THREE.Vector3(x, 0, z).applyAxisAngle(UP, rot));
    const oMinX = Math.min(...offs.map((v) => v.x)), oMaxX = Math.max(...offs.map((v) => v.x));
    const oMinZ = Math.min(...offs.map((v) => v.z)), oMaxZ = Math.max(...offs.map((v) => v.z));
    // 문 쪽 벽에 붙이고, 옆으로는 가운데
    const gx = side === 'e' ? r.x + r.w - oMaxX : side === 'w' ? r.x - oMinX : r.x + r.w / 2 - (oMinX + oMaxX) / 2;
    const gz = side === 's' ? r.z + r.d - oMaxZ : side === 'n' ? r.z - oMinZ : r.z + r.d / 2 - (oMinZ + oMaxZ) / 2;
    const g = new THREE.Group();
    g.rotation.y = rot;
    g.position.set(gx, Y, gz);
    g.userData.cluster = gi;     // 교실 단위로 합치고 숨긴다 (main.js)
    scene.add(g);
    g.updateMatrixWorld(true);
    // 등이 살아 있는 교실(1-11)에만 처음 찾을 물건(손전등·퓨즈)을 둔다
    // 옆 교실과의 벽이 뚫려 있으면 (wallHoles의 "broken"): between의 앞이 뒷벽, 뒤가 앞벽 쪽 교실. 뒤쪽 교실이 달아나는 길 (ruin.js)
    const broken = (F.wallHoles || []).find((w) => w.broken && w.between.includes(r.name)), after = broken?.between[1] === r.name;
    const breach = broken && { wall: after ? 'front' : 'back', x: new THREE.Vector3((broken.from[0] + broken.to[0]) / 2, Y, (broken.from[1] + broken.to[1]) / 2).applyMatrix4(g.matrixWorld.clone().invert()).x };
    const built = P.build(g, { story: !!PREFABS[r.prefab], breach, ruin: after });
    g.updateMatrixWorld(true);
    const toWorld = (x, z) => new THREE.Vector3(x, 0, z).applyMatrix4(g.matrixWorld);
    for (const k of built.colliders) {
      const v = toWorld(k.x, k.z);
      colliders.push(k.world = { x: v.x, z: v.z, hx: k.hx, hz: k.hz, rot: k.rot + rot, low: k.low });   // world: 문을 열 때 고칠 수 있게
    }
    for (const sh of built.shards) { const v = toWorld(sh.x, sh.z); shards.push({ x: v.x, z: v.z, r: sh.r }); }
    updaters.push(built.update);
    // E키로 쓰는 것들: 세계 좌표로 옮기고, 어느 교실 것인지(등이 있는 교실인지) 붙인다
    const toLocal = new THREE.Matrix4().copy(g.matrixWorld).invert();
    for (const it of built.interactables) {
      const { inside, near } = it;
      if (near) it.near = (x, z) => { const v = new THREE.Vector3(x, Y, z).applyMatrix4(toLocal); return near(v.x, v.z); };
      interactables.push(Object.assign(it, {
        position: g.localToWorld(it.position.clone()),
        room: r.name,
        inside: (x, z) => { const v = new THREE.Vector3(x, Y, z).applyMatrix4(toLocal); return inside(v.x, v.z); },
      }));
    }

    // 천장 등
    const lit = !!PREFABS[r.prefab];
    for (const it of interactables) if (it.room === r.name) it.lit = lit;   // 등이 살아 있는 교실(이야기가 진행되는 방)인지
    if (lit) {
      for (const u of built.lampUnits) {
        // 스파크 빛은 교실 그룹 밖으로 꺼내 둔다 (교실을 숨길 때 빛 개수가 바뀌면 셰이더가 다시 컴파일된다)
        if (u.spark) { scene.attach(u.spark.light); scene.attach(u.spark.sprite); }
        lampUnits.push({ ...u, position: g.localToWorld(u.position.clone()) });
      }
    } else {
      for (const u of built.lampUnits) if (u.spark) { u.spark.light.removeFromParent(); u.spark.sprite.removeFromParent(); }
    }

    const corners = offs.map((v) => new THREE.Vector3(v.x + gx, 0, v.z + gz));
    const xs = corners.map((v) => v.x), zs = corners.map((v) => v.z);
    const k = { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
    // 옆으로 남는 틈 (방 사각형 - 교실 바닥 범위)을 방 깊이 전체만큼 벽으로 메운다
    const latX = side === 'n' || side === 's' || !side;
    if (latX) {
      fillers.push({ x0: r.x, x1: k.x0, z0: r.z, z1: r.z + r.d }, { x0: k.x1, x1: r.x + r.w, z0: r.z, z1: r.z + r.d });
    } else {
      fillers.push({ x0: r.x, x1: r.x + r.w, z0: r.z, z1: k.z0 }, { x0: r.x, x1: r.x + r.w, z0: k.z1, z1: r.z + r.d });
    }
    // 창 쪽(지역 -x)으로는 방 사각형 너머 바깥벽까지 맵 벽을 뺀다. 다른 쪽 맵 벽은 교실 벽과 등을 맞대고 그대로 둔다
    const wx = -Math.cos(rot), wz = Math.sin(rot), grow = T + 0.05;
    const carve = { ...k };
    if (wx < -0.5) carve.x0 = Math.min(k.x0, r.x) - grow; else if (wx > 0.5) carve.x1 = Math.max(k.x1, r.x + r.w) + grow;
    if (wz < -0.5) carve.z0 = Math.min(k.z0, r.z) - grow; else if (wz > 0.5) carve.z1 = Math.max(k.z1, r.z + r.d) + grow;
    carves.push(carve);
    const S0 = built.spawn || P.spawn;   // 교실이 정한 시작 자리 (의자에서 깨어남)
    const sp = toWorld(S0.x, S0.z);
    const seat = S0.seat && toWorld(S0.seat.x, S0.seat.z);
    const moonPos = g.localToWorld(new THREE.Vector3(...P.moon.position));
    const moonTarget = g.localToWorld(new THREE.Vector3(...P.moon.target));
    const reach = Math.hypot(fp.x1 - fp.x0, fp.z1 - fp.z0) / 2;
    prefabs.push({
      room: r,
      group: g,
      lit,
      footprint: k,
      rot,
      window: [wx, wz],
      zone: { x0: r.x, x1: r.x + r.w, z0: r.z, z1: r.z + r.d },
      spawn: { x: sp.x, z: sp.z, yaw: S0.yaw + rot, seat: seat && { x: seat.x, z: seat.z, yaw: S0.seat.yaw + rot } },
      // 달빛은 교실에만 닿도록 멀리서 교실을 비추는 좁은 원뿔 빛으로 (방향광은 층 전체를 비춰 버린다)
      moonSpot: { position: moonPos, target: moonTarget, angle: Math.atan(reach / moonPos.distanceTo(moonTarget)) + 0.04 },
    });
  }
  // 두 교실 사이의 뚫린 벽 속: 어느 쪽 교실에 있든 옆 교실까지 보이도록 서로 이어 둔다 (link)
  for (const w of (F.wallHoles || []).filter((o) => o.broken)) {
    const [a, b] = w.between.map((n) => prefabs.findIndex((p) => p.room.name === n)); if (a < 0 || b < 0) continue;
    prefabs[a].link = b; prefabs[b].link = a;
    breachTunnel(prefabs[b].group, { x0: prefabs[a].footprint.x1 - 0.2, x1: prefabs[b].footprint.x0 + 0.2, z: (w.from[1] + w.to[1]) / 2, Y, wall: M.wall, colliders });
  }
  // 유리벽으로 바꿀 구간 (문이 난 벽을 따라 잰 좌표). 맵의 "glass"에 적혀 있으면 그만큼만, 없으면 벽 전체
  const frontRange = (r) => {
    const horiz = 'ns'.includes(r.doors[0].side), from = horiz ? r.x : r.z, to = from + (horiz ? r.w : r.d), k = horiz ? 0 : 1;
    const g = (F.glass || []).find((o) => o.room === r.name), [a, b] = g ? [g.from[k], g.to[k]].sort((p, q) => p - q) : [from, to];
    return { lo: Math.max(a, from + T / 2), hi: Math.min(b, to - T / 2) };
  };
  // ── 회색 상자 방 안 채우기 ──
  let caveIn = null;           // 무너질 복도 천장 (cavein.js)
  let wallFall = null;         // 홈베이스 서쪽 통로에서 사물함과 같이 넘어질 벽 (wallfall.js)
  let crackWall = null;        // 미술 교과실에서 몸으로 부수는 벽 (breakout.js)
  let pillarFall = null;       // 부러질 기둥과 그 둘레의 천장 (pillarfall.js)
  let fallTile = null;         // 다가가면 떨어지는 천장 타일의 자리 (falltile.js)
  const ceilingHoles = [];     // 타일이 아예 빠진 구멍의 가운데 (ceilinghand.js가 쓴다)
  const extras = [];     // 교실이 아닌 채운 방: 가까울 때만 그린다 (main.js)
  for (const r of plain ? [] : F.rooms) {
    const make = { office: buildOffice, council: (g, o) => buildPlainRoom(g, o, 'council'), grade: (g, o) => buildPlainRoom(g, o, 'grade') }[r.interior];
    if (!make && (!r.front || r.front === 'rest')) continue;
    const side = r.doors?.[0]?.side ?? 's', rot = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 }[side], [ox, oz] = [-Math.sin(rot), -Math.cos(rot)];
    const across = side === 's' || side === 'n';
    const W = (across ? r.w : r.d) - T, D = (across ? r.d : r.w) - T;
    const g = new THREE.Group();           // 원점 = 문 반대편 벽의 가운데, +z = 문 쪽
    g.position.set(r.x + r.w / 2 + ox * D / 2, Y, r.z + r.d / 2 + oz * D / 2);
    g.rotation.y = rot;
    g.userData.cluster = `room:${r.name}`;
    scene.add(g);
    g.updateMatrixWorld(true);
    const parts = make ? [make(g, { W, D, H: CH })] : [];
    const front = { W, D, H: CH, wall: M.wall, skirting: M.skirting };
    if (r.front === 'glass' && r.interior === 'office') parts.push(buildOfficeFront(g, front));
    else if (r.front) {                     // 문과 유리 구간의 자리를 이 방의 좌표(x)로 바꾼다
      const lx = (x, z) => g.worldToLocal(new THREE.Vector3(x, Y, z)).x, { lo, hi } = frontRange(r);
      const ends = (across ? [lx(lo, 0), lx(hi, 0)] : [lx(0, lo), lx(0, hi)]).sort((a, b) => a - b);
      const doors = r.doors.map((d) => lx(d.x, d.z));
      parts.push(buildGlassFront(g, { ...front, doors, span: ends, seed: 40 + r.name.length * 3, lock: r.lock ?? false, sign: r.sign }));
    }
    const toLocal = g.matrixWorld.clone().invert();
    for (const p of parts) {
      for (const k of p.colliders) {
        const v = new THREE.Vector3(k.x, 0, k.z).applyMatrix4(g.matrixWorld);
        colliders.push(k.world = { x: v.x, z: v.z, hx: k.hx, hz: k.hz, rot: k.rot + rot, low: k.low });
        k.turn = rot;
      }
      for (const it of p.interactables || []) {
        const inside = it.inside;
        it.position = g.localToWorld(it.position.clone());
        it.room = r.name;
        it.inside = (x, z) => { const v = new THREE.Vector3(x, Y, z).applyMatrix4(toLocal); return inside(v.x, v.z); };
        interactables.push(it);
        it.settle?.();                       // 처음부터 열려 있는 문짝도 몸에 걸리게
      }
      for (const s of p.shards || []) { const v = new THREE.Vector3(s.x, 0, s.z).applyMatrix4(g.matrixWorld); shards.push({ x: v.x, z: v.z, r: s.r }); }
      if (p.update) updaters.push(p.update);
    }
    extras.push({ name: r.name, cluster: g.userData.cluster, x0: r.x, x1: r.x + r.w, z0: r.z, z1: r.z + r.d });
  }
  for (const f of fillers) {
    if (f.x1 - f.x0 <= 0.01 || f.z1 - f.z0 <= 0.01) continue;
    const w = (F.wallHoles || []).find((o) => o.broken && o.from[0] > f.x0 - TOL && o.from[0] < f.x1 + TOL && o.from[1] > f.z0 && o.to[1] < f.z1);
    if (!w) { box(f.x0, f.x1, 0, CH, f.z0, f.z1, M.wall, { collide: true }); continue; }
    for (const [a, b] of [[f.z0, w.from[1]], [w.to[1], f.z1]]) box(f.x0, f.x1, 0, CH, a, b, M.wall, { collide: true });
    box(f.x0, f.x1, w.h, CH, w.from[1], w.to[1], M.wall);
  }

  // 창밖 밤 풍경: 같은 쪽을 보는 교실들이 판 하나를 같이 쓴다 (교실에서 창 쪽으로 45 m)
  const byWindow = new Map();
  for (const p of prefabs) {
    const key = p.window.map((v) => Math.round(v)).join(',');
    if (!byWindow.has(key)) byWindow.set(key, []);
    byWindow.get(key).push(p);
  }
  for (const list of byWindow.values()) {
    const [wx, wz] = list[0].window;
    const cs = list.map((p) => p.group.position);
    const lat = cs.map((c) => c.x * -wz + c.z * wx);       // 창과 나란한 방향 좌표
    const span = Math.max(...lat) - Math.min(...lat);
    const city = cityBackdrop(span + 140);
    const mid = (Math.max(...lat) + Math.min(...lat)) / 2;
    const depth = Math.max(...cs.map((c) => c.x * wx + c.z * wz));
    city.position.set(-wz * mid + wx * (depth + 45), Y + 6, wx * mid + wz * (depth + 45));
    city.rotation.y = list[0].rot + Math.PI / 2;
    scene.add(city);
  }

  // ── 구멍 목록 ──
  // orient: 'x' = 동서로 뻗은 벽(지도에서 가로)만, 'z' = 남북으로 뻗은 벽만, null = 둘 다
  const holes = [];
  for (const r of hall ? [...F.rooms, ...hall.was] : F.rooms) {
    const old = !!hall?.was.includes(r) || (!plain && !!r.was);
    if (r.hall && !plain) continue;
    for (const d of r.doors || []) {
      const horiz = d.side === 'n' || d.side === 's';
      if (r.front && r.front !== 'rest' && !plain) {           // 벽을 통째로 비운다
        const { lo, hi } = frontRange(r);
        holes.push({ orient: horiz ? 'x' : 'z', x: horiz ? (lo + hi) / 2 : d.x, z: horiz ? d.z : (lo + hi) / 2, half: (hi - lo) / 2, h: CH, old });
        continue;
      }
      holes.push({ orient: horiz ? 'x' : 'z', x: d.was ?? d.x, z: d.z, half: d.width / 2, h: opt.doorHeight, old });
    }
  }
  for (const w of F.wallHoles || []) {
    const [ax, az] = w.from, [bx, bz] = w.to;
    const horiz = Math.abs(bx - ax) >= Math.abs(bz - az);
    holes.push({ orient: horiz ? 'x' : 'z', x: (ax + bx) / 2, z: (az + bz) / 2, half: Math.hypot(bx - ax, bz - az) / 2, h: w.h ?? opt.holeHeight, closed: w.closed });
  }
  // 맵에 직접 적은 창: 벽에 창 높이만큼 구멍을 뚫고 판자로 막은 창을 넣는다 (side = 창이 난 바깥벽 쪽)
  const BOARD = { y0: 0.95, y1: 2.3 }, boarded = plain ? [] : (F.windows || []);
  for (const w of boarded) holes.push({ orient: w.side === 'n' || w.side === 's' ? 'x' : 'z', x: w.x, z: w.z, half: w.width / 2, h: w.y1 ?? BOARD.y1, sill: w.y0 ?? BOARD.y0 });
  const bays = plain ? [] : (F.corridorBays || []);
  for (const w of bays.flatMap(bayWindows)) holes.push({ orient: 'x', x: (w.L + w.R) / 2, z: w.z - T / 2, half: (w.R - w.L) / 2, h: w.y1, sill: w.y0 });
  const hallWins = (hall?.windows || []).map((w) => ({ side: w.side, L: w.side === 'n' ? w.x : w.z, R: w.side === 'n' ? w.x + w.w : w.z + w.d, y0: RAIL_WINDOW.y0, y1: RAIL_WINDOW.y1 }));
  hallWins.forEach((w, i) => holes.push({ orient: w.side === 'n' ? 'x' : 'z', [w.side === 'n' ? 'x' : 'z']: (w.L + w.R) / 2, [w.side === 'n' ? 'z' : 'x']: hall.windows[i][w.side === 'n' ? 'z' : 'x'], half: (w.R - w.L) / 2, h: w.y1, sill: w.y0, quiet: true }));
  const studio = plain ? null : F.rooms.find((r) => r.interior === 'artroom'), northZ = Math.min(...outline.map((p) => p[1]));      // 미술실의 바깥 창: 바깥벽과 방 벽을 같이 뚫는다
  if (studio) for (const [L, R] of ART_WINDOWS) for (const z of [northZ + T / 2, studio.z + t2 / 2]) holes.push({ orient: 'x', x: studio.x + t2 + (L + R) / 2, z, half: (R - L) / 2, h: RAIL_WINDOW.y1, sill: RAIL_WINDOW.y0, quiet: true });
  if (home) holes.push({ orient: 'z', x: home.wash.x, z: (home.wash.z0 + home.wash.z1) / 2, half: (home.wash.z1 - home.wash.z0) / 2, h: home.wash.y1, sill: home.wash.y0, quiet: true });
  for (const r of F.rooms.filter((o) => o.interior === 'artprep')) for (const x of [r.x + r.w, F.rooms.find((o) => o.name === '체육관 상부').x]) holes.push({ orient: 'z', x, z: r.z + r.d - T / 2 - CRACK_OFF, half: OPENING.half, h: OPENING.y1, sill: OPENING.y0 });      // 금 간 벽이 부서질 자리
  for (const d of F.innerDoors || []) holes.push({ orient: null, x: d.x, z: d.z, half: d.width / 2, h: d.full ? CH : opt.doorHeight });

  // 엘리베이터: 통로 벽 + 문 자리에 구멍, 문짝은 닫힌 채로
  const el = F.elevator;
  if (el) {
    roomWalls(el, M.elevator);
    if (el.door) {
      const D = el.door;
      const cx = D.x + D.w / 2, cz = D.z + D.d / 2;
      const dist = { w: Math.abs(cx - el.x), e: Math.abs(cx - (el.x + el.w)), n: Math.abs(cz - el.z), s: Math.abs(cz - (el.z + el.d)) };
      const side = Object.keys(dist).reduce((a, b) => (dist[a] <= dist[b] ? a : b));
      const horiz = side === 'n' || side === 's';
      holes.push({ orient: horiz ? 'x' : 'z', x: cx, z: cz, half: (horiz ? D.w : D.d) / 2, h: opt.doorHeight });
      if (!home) box(D.x, D.x + D.w, 0, opt.doorHeight, D.z, D.z + D.d, M.door, { collide: true });
    }
  }

  // ── 복도 쪽 바깥벽 창 (예전 복도처럼 어두운 유리 + 나무 창살 3개, 폭 2 m, 높이 1.0~2.2 m) ──
  const WIN = { w: 2.0, gap: 5.5, margin: 0.6, y0: 1.0, y1: 2.2 };
  const solids = [...(F.walls || []), ...(F.pillars || []).filter((p) => !p.late), ...(F.stairs || []), ...(F.barriers || []), ...(el ? [el] : [])].map((o) => o.was || o);
  const inRect = (o, x, z, pad = 0) => x > o.x - pad && x < o.x + o.w + pad && z > o.z - pad && z < o.z + o.d + pad;
  // 창 안쪽 바로 앞이 복도(어느 방에도, 기둥·벽·계단에도 걸리지 않는 곳)인지
  const planRooms = hall ? [...F.rooms.filter((r) => !r.hall && r.kind !== 'alley'), ...hall.was] : F.rooms;
  const corridorAt = (x, z) => !planRooms.some((r) => r.kind !== 'open' && inRect(r, x, z)) && !solids.some((o) => inRect(o, x, z, 0.15));
  const faces = [], keepOut = [];      // 금을 붙일 복도 쪽 벽면과, 창이 있어 비켜 갈 자리 (corridor.js)
  if (F.corridorEnd) {                 // 칠과 물건이 있는 복도 끝에는 금을 붙이지 않는다
    const k = F.corridorEnd, all = { y0: 0, y1: CH };
    keepOut.push({ alongX: true, face: k.z, s: k.x, e: k.x + k.w, ...all }, { alongX: false, face: k.x + k.w, s: k.z, e: k.z + k.d, ...all });
  }
  function windows(w, alongX, s, e, old) {           // old: 지금은 없는 벽. 비켜 갈 자리만 적는다
    const len = e - s;
    const n = Math.floor((len - 2 * WIN.margin - WIN.w) / WIN.gap) + 1;
    if (n < 1) return;
    const [nx, nz] = w.inward;
    const face = alongX ? (nz > 0 ? w.z1 : w.z0) : (nx > 0 ? w.x1 : w.x0);   // 복도 쪽 벽면
    const dir = alongX ? nz : nx;
    for (let i = 0; i < n; i++) {
      const c = (s + e) / 2 + (i - (n - 1) / 2) * WIN.gap;
      const probe = face + dir * 0.4;
      if (![-WIN.w / 2 - 0.1, 0, WIN.w / 2 + 0.1].every((o) => (alongX ? corridorAt(c + o, probe) : corridorAt(probe, c + o)))) continue;
      const [wx, wz] = alongX ? [c, face] : [face, c];
      if ((F.noWindows || []).some((o) => inRect(o, wx, wz))) continue;
      keepOut.push({ alongX, face, s: c - WIN.w / 2 - 0.05, e: c + WIN.w / 2 + 0.05, y0: WIN.y0, y1: WIN.y1 });
      if (old) continue;
      const pane = (a0, a1, depth, mat) => {
        const p0 = Math.min(face, face + dir * depth), p1 = Math.max(face, face + dir * depth);
        if (alongX) box(a0, a1, WIN.y0, WIN.y1, p0, p1, mat, { cast: false });
        else box(p0, p1, WIN.y0, WIN.y1, a0, a1, mat, { cast: false });
      };
      pane(c - WIN.w / 2, c + WIN.w / 2, 0.02, M.window);
      for (const o of [-WIN.w / 2, 0, WIN.w / 2]) pane(c + o - 0.03, c + o + 0.03, 0.06, M.wood);
    }
  }

  // 북쪽 복도 안의 예전 벽면. 홈베이스 쪽 면은 지금도 그대로라 금도 남긴다
  const gone = (alongX, u, face) => { const [x, z] = alongX ? [u, face] : [face, u]; return !!hall && x > hall.west.x - 0.3 && x < hall.east.x + 0.6 && z < 40.75 * scale || !!home && x > 43.8 && x < 53 && z > 48 && z < 56.6 || !!rest && alongX && Math.abs(z - rest.z) < 0.02 && x > rest.parts[0].x && x < rest.parts.at(-1).x + 2; };
  // ── 벽 세우기: 구멍 자리는 비우고, 구멍 위는 천장까지 막는다 ──
  for (const w of walls) {
    const alongX = w.x1 - w.x0 >= w.z1 - w.z0;
    const [a0, a1] = alongX ? [w.x0, w.x1] : [w.z0, w.z1];       // 벽이 뻗은 방향
    const [p0, p1] = alongX ? [w.z0, w.z1] : [w.x0, w.x1];       // 벽 두께 방향
    const cuts = [];
    // 교실 창 쪽 바깥벽: 두께 방향으로 겹치는 벽에서, 길이 방향으로 겹치는 부분을 통째로 뺀다
    for (const k of carves) {
      const [q0, q1] = alongX ? [k.z0, k.z1] : [k.x0, k.x1];
      const [c0, c1] = alongX ? [k.x0, k.x1] : [k.z0, k.z1];
      if (p1 <= q0 + 0.01 || p0 >= q1 - 0.01) continue;
      const s = Math.max(a0, c0), e = Math.min(a1, c1);
      if (e - s > 0.01) cuts.push([s, e, CH]);
    }
    for (const h of holes) {
      if (h.orient && h.orient !== (alongX ? 'x' : 'z')) continue;
      if ((h.old && !w.old) || (h.quiet && !w.quiet)) continue;
      const line = alongX ? h.z : h.x, c = alongX ? h.x : h.z;
      if (line < p0 - TOL || line > p1 + TOL) continue;
      const s = Math.max(a0, c - h.half), e = Math.min(a1, c + h.half);
      if (e - s > 0.01) cuts.push([s, e, h.h, h.sill, h.closed]);
    }
    cuts.sort((a, b) => a[0] - b[0]);
    const piece = (s, e, y0, y1, collide) => {
      if (!w.old) {
        if (alongX) box(s, e, y0, y1, w.z0, w.z1, w.mat, { collide });
        else box(w.x0, w.x1, y0, y1, s, e, w.mat, { collide });
      }
      if (y0 > 0 || e - s < 0.01) return;
      if (w.old) ; else if (alongX) skirting(s, e, w.z0, w.z1); else skirting(w.x0, w.x1, s, e);
      if (plain || w.quiet) return;
      if (w.inward) windows(w, alongX, s, e, w.old);
      if (y1 < CH) return;
      gather(s, e);
    };
    const gather = (s, e) => {                     // 금을 붙일 복도 쪽 면
      if (e - s < 1) return;
      for (const dir of [-1, 1]) {
        const face = dir < 0 ? p0 : p1, n = Math.ceil((e - s) / 0.5);
        // 복도와 맞닿은 구간만 모은다
        for (let i = 0, from = null; i <= n; i++) {
          const u = s + (e - s) * i / n, open = i < n && [0.05, 0.95].every((k) => { const v = u + (e - s) / n * k; return alongX ? corridorAt(v, face + dir * 0.3) : corridorAt(face + dir * 0.3, v); });
          if (open && from === null) from = u;
          if (!open && from !== null) { if (u - from > 1) faces.push({ alongX, s: from, e: u, face, dir, gone: gone(alongX, (from + u) / 2, face) }); from = null; }
        }
      }
    };
    let at = a0;
    for (const [s, e, hh, sill, closed] of cuts) {
      if (s > at) piece(at, s, 0, CH, true);
      if (hh < CH) piece(Math.max(s, at), e, hh, CH, false);    // 문 위 막음
      if (sill) piece(Math.max(s, at), e, 0, sill, true);       // 창 아래 벽
      if (closed) { const [q0, q1] = [Math.max(s, at), e]; if (alongX) box(q0, q1, 0, hh, w.z0, w.z1, w.mat, { collide: true }); else box(w.x0, w.x1, 0, hh, q0, q1, w.mat, { collide: true }); }
      at = Math.max(at, e);
    }
    if (at < a1) piece(at, a1, 0, CH, true);
  }

  // ── 바닥·천장: outline 모양, void 방은 구멍 ──
  const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
  const shapeC = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, z)));
  // 교실 자리는 교실 바닥·천장이 있으므로 맵 바닥·천장을 뚫어 둔다 (겹쳐 그리지 않게. 가장자리는 교실 벽이 덮는다)
  const holeRects = [
    ...F.rooms.filter((r) => r.kind === 'void'),
    ...prefabs.map(({ footprint: k }) => ({ x: k.x0 + 0.12, z: k.z0 + 0.12, w: k.x1 - k.x0 - 0.24, d: k.z1 - k.z0 - 0.24 })),
  ];
  for (const r of holeRects) {
    const rect = [[r.x, r.z], [r.x + r.w, r.z], [r.x + r.w, r.z + r.d], [r.x, r.z + r.d]];
    shape.holes.push(new THREE.Path(rect.map(([x, z]) => new THREE.Vector2(x, -z))));
    shapeC.holes.push(new THREE.Path(rect.map(([x, z]) => new THREE.Vector2(x, z))));
  }
  if (home) {                                          // 중앙 계단: 바닥은 내려가는 쪽만, 천장은 계단 전체를 뚫는다
    const { x0, x1, z0, z1, mid } = home.stairs, ring = (k, b) => new THREE.Path([[x0, z0], [x1, z0], [x1, b], [x0, b]].map(([x, z]) => new THREE.Vector2(x, k * z)));
    shape.holes.push(ring(-1, mid)); shapeC.holes.push(ring(1, z1));
  }
  // 복도 천장에서 빠지거나 벌어진 타일 자리는 실제로 뚫고, 속과 늘어진 타일을 넣는다 (corridor.js)
  if (!plain) {
    const rnd = rng(7311), xs = outline.map((p) => p[0]), zs = outline.map((p) => p[1]);
    const valid = (x, z, pad) => [[-1, -1], [1, -1], [-1, 1], [1, 1]].every(([a, b]) => insidePolygon(outline, x + a * (T + pad), z + b * (T + pad)) && corridorAt(x + a * pad, z + b * pad));
    const plan = planCeiling({ area: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)], valid, rand: rnd, wish: (F.ceilingDamage || []).filter((o) => o.type !== 'wires').map((o) => [o.x, o.z, o.type, o.wide]) });
    for (const o of plan.spots) if (o.type === 'miss' && FALL_SPOT.x > o.x0 && FALL_SPOT.x < o.x1 && FALL_SPOT.z > o.z0 && FALL_SPOT.z < o.z1) { o.falling = true; fallTile = { at: new THREE.Vector3((o.x0 + o.x1) / 2, Y + CH, (o.z0 + o.z1) / 2), height: CH, ceiling: M.ceiling }; }
    for (const o of plan.spots) if (o.type === 'miss' && !o.falling) ceilingHoles.push({ x: (o.x0 + o.x1) / 2, y: Y + CH, z: (o.z0 + o.z1) / 2, w: o.x1 - o.x0, d: o.z1 - o.z0 });
    // 무너질 천장: 타일 칸에 맞춰 뚫어 둔다. 무너지기 전에는 똑같이 생긴 판이 메우고 있다 (fall.js)
    // e: 다른 타일 구멍과 모서리가 한 줄에 놓이면 넓이 없는 삼각형이 생겨 하얀 점이 찍힌다: 1 mm쯤 어긋나게. 바로 옆에 다른 구멍이 있으면 안쪽(-)으로
    const openCeiling = (c, e) => {
      const snap = (v) => Math.round(v / 0.6) * 0.6, area = { x0: snap(c.x), x1: snap(c.x + c.w), z0: snap(c.z), z1: snap(c.z + c.d) }, x0 = area.x0 - e, x1 = area.x1 + e, z0 = area.z0 - e, z1 = area.z1 + e;
      shapeC.holes.push(new THREE.Path([[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => new THREE.Vector2(x, z))));
      return area;
    };
    if (F.caveIn) {
      const c = F.caveIn, area = openCeiling(c, 0.0013), k = prefabs.find((p) => p.room.name === c.room).footprint;
      caveIn = { area, side: [F.restFront.z, k.z0], Y, H: CH, ceiling: M.ceiling, colliders, room: c.room, exit: (F.wallHoles || []).find((w) => w.broken && w.between[1] === c.room)?.between[0] };
    }
    if (F.pillarFall) pillarFall = { area: openCeiling(F.pillarFall, -0.0013), wide: F.pillarFall.wide.map((v) => v * scale), Y, H: CH, ceiling: M.ceiling, colliders };
    const wired = (F.ceilingDamage || []).filter((o) => o.type === 'wires').map((o) => tileAt(o.x, o.z));      // 뒤에 따로 넣어서 다른 자리는 그대로
    for (const o of [...plan.spots, ...wired]) shapeC.holes.push(new THREE.Path([[o.x0, o.z0], [o.x1, o.z0], [o.x1, o.z1], [o.x0, o.z1]].map(([x, z]) => new THREE.Vector2(x, z))));
    const panels = prefabs.map((p) => ({ ry: p.rot + Math.PI / 2, at: (u) => new THREE.Vector3(FOOTPRINT.x1 + 0.013, 0, u).applyMatrix4(p.group.matrixWorld) }));
    // 교실 칸막이의 복도 쪽 면: 아래 벽과 양 끝 기둥벽에 복도와 같은 낡은 벽을 덧댄다
    prefabs.forEach((p, i) => {
      const side = Math.abs(Math.sin(p.rot)) > 0.5, k = p.footprint, z = p.zone;
      const more = Math.max(0, side ? Math.max(k.x0 - z.x0, z.x1 - k.x1) : Math.max(k.z0 - z.z0, z.z1 - k.z1)) + 0.002;     // 옆 교실과의 틈
      for (const [z0, z1, h] of [[-2.26, 2.26, 1.05], [FOOTPRINT.z0 - more, -4.14, CH], [4.14, FOOTPRINT.z1 + more, CH]]) {
      const at = p.group.matrixWorld, geo = new THREE.PlaneGeometry(z1 - z0, h).rotateY(Math.PI / 2).translate(FOOTPRINT.x1 + 0.009, h / 2, (z0 + z1) / 2);
      wallUV(geo.applyMatrix4(at), h < CH ? i * 3.1 : 0, -Y, 0);      // 교실마다 무늬가 다른 데서 시작하게
      const m = new THREE.Mesh(geo.applyMatrix4(at.clone().invert()), M.wall);
      m.receiveShadow = true;
      p.group.add(m);
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.1, z1 - z0).translate(FOOTPRINT.x1 + 0.012, 0.05, (z0 + z1) / 2), M.skirting);
      s.receiveShadow = true;
      p.group.add(s);
    } });
    // 칸막이와 천장이 만나는 모서리의 몰딩
    for (const p of prefabs) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.035, FOOTPRINT.z1 - FOOTPRINT.z0).translate(FOOTPRINT.x1 + 0.022, CH - 0.0165, (FOOTPRINT.z0 + FOOTPRINT.z1) / 2), M.skirting);
      // 교실 천장 판의 밝은 옆면은 천장 위에 있어도 복도 천장을 뚫고 비치므로 어두운 띠로 가린다
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.13, FOOTPRINT.z1 - FOOTPRINT.z0).translate(FOOTPRINT.x1 + 0.008, CH + 0.066, (FOOTPRINT.z0 + FOOTPRINT.z1) / 2), M.dark);
      m.receiveShadow = lid.receiveShadow = true;
      p.group.add(m, lid);
    }
    // 복도를 걷는 사람(intruder.js)이 지나가는 줄: 1-11 앞 복도 남쪽
    const start = prefabs.find((p) => p.room.prefab), noHang = (x, z) => start && Math.abs(z - start.group.position.z) < 6.9;
    buildCorridor(scene, { ...plan, wired, faces, keepOut, panels, rand: rnd, Y, H: CH, ceiling: M.ceiling, noHang });
    buildBayWindows(scene, bays, { Y, depth: T, wood: M.wood });
    if (hall) {
      const north = buildNorthHall(scene, { hall, scale, windows: hallWins, Y, CH, T, wall: M.wall, wood: M.wood, skirting: M.skirting, colliders, interactables, shards });
      extras.push(...north.extras); updaters.push(north.update);
      const prep = F.rooms.find((r) => r.interior === 'artprep'), inner = (F.innerDoors || []).find((d) => d.between?.includes(prep?.name));
      if (prep && inner) {
        const built = buildArtPrep(scene, { room: prep, door: inner, Y, CH, T, wall: M.wall, wood: M.wood, skirting: M.skirting, colliders, interactables });
        extras.push(...built.extras); updaters.push(built.update); crackWall = built.crackWall;
      }
    }
    if (crackWall) { const gym = F.rooms.find((r) => r.name === '체육관 상부'); Object.assign(crackWall, { x1: gym.x + T / 2, wall: M.wall, Y, H: CH, ceiling: M.ceiling, colliders }); }
    if (studio) extras.push(...buildArtRoom(scene, { room: studio, Y, CH, T, depth: studio.z + t2 - northZ, win: RAIL_WINDOW, wall: M.wall, wood: M.wood, skirting: M.skirting, colliders, interactables }).extras);
    if (home) {
      const built = buildHomeBase(scene, { scale, Y, CH, T, wall: M.wall, wood: M.wood, skirting: M.skirting, colliders, interactables, shards, barrier: F.barriers.find((b) => b.name === '비상문'), shutter });
      extras.push(...built.extras); updaters.push(built.update); mirror = built.mirror; wallFall = { plan: built.wallFall, Y, H: CH, ceiling: M.ceiling, colliders };
    }
    if (rest) { const built = buildRestFront(scene, { plan: rest, Y, CH, wall: M.wall, wood: M.wood, skirting: M.skirting, colliders, interactables }); extras.push(...built.extras); updaters.push(built.update); }
    for (const w of boarded) {
      if (w.type === 'rails') continue;                          // 복도 끝의 창 (corridorend.js)
      const [nx, nz] = { e: [-1, 0], w: [1, 0], n: [0, 1], s: [0, -1] }[w.side], g = new THREE.Group();
      g.position.set(w.x + nx * T, Y, w.z + nz * T);
      g.rotation.y = Math.atan2(nx, nz);
      scene.add(g);
      buildBoardedWindow(g, { w: w.width, ...BOARD, depth: T, wood: M.wood, rand: rnd });
    }
  }
  const floor = new THREE.Mesh(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2), M.floor);
  floor.position.y = Y;
  floor.receiveShadow = true;
  scene.add(floor);
  // 천장은 30 cm 두께 판. 빛을 막아야 높이 뜬 달빛이 교실 천장 위로 넘어가 복도·다른 방을 비추지 않는다.
  // (두께 없는 판이면 벽과 만나는 모서리 바로 아래로 빛이 가늘게 샌다)
  const CEIL_T = 0.3;
  const ceil = new THREE.Mesh(new THREE.ExtrudeGeometry(shapeC, { depth: CEIL_T, bevelEnabled: false }).rotateX(Math.PI / 2), M.ceiling);
  ceil.position.y = Y + CH + CEIL_T;
  ceil.receiveShadow = true;
  ceil.castShadow = true;
  // 빛을 향한 윗면(3.0 m)으로 그림자를 만든다 (기본은 아랫면이라 벽과 만나는 모서리로 빛이 샌다).
  // 그림자용 재질을 천장 전용으로 따로 둬야, 다른 물체와 섞여 그림자 셰이더가 나중에 새로 컴파일되지 않는다
  M.ceiling.shadowSide = THREE.FrontSide;
  ceil.customDepthMaterial = new THREE.MeshDepthMaterial();
  scene.add(ceil);

  // ── 벽 조각, 기둥, 막는 것들 ──
  const rectBox = (o, mat, h = CH, collide = true) => box(o.x, o.x + o.w, 0, h, o.z, o.z + o.d, mat, { collide });
  for (const w of F.walls || []) { rectBox(w, M.wall); skirting(w.x, w.x + w.w, w.z, w.z + w.d); }
  for (const p of F.pillars || []) {
    const mesh = rectBox(p, M.pillar), a = pillarFall?.area; skirting(p.x, p.x + p.w, p.z, p.z + p.d);
    if (a && p.x > a.x0 && p.x + p.w < a.x1 && p.z > a.z0 && p.z + p.d < a.z1) { mesh.userData.dynamic = true; pillarFall.pillar = { mesh, x0: p.x, x1: p.x + p.w, z0: p.z, z1: p.z + p.d }; }      // 부러질 기둥은 따로 둔다
  }
  // 철제 방화문: 두꺼운 틀 안쪽으로 물러나 닫힌 문짝들. 넓으면 두 짝씩, 좁으면 외짝. 양쪽 면이 같다
  const fireDoor = (b) => {
    const H = opt.doorHeight, alongX = b.w >= b.d, len = alongX ? b.w : b.d, dep = alongX ? b.d : b.w;
    colliders.push({ x: b.x + b.w / 2, z: b.z + b.d / 2, hx: b.w / 2, hz: b.d / 2, rot: 0 });
    // u = 문이 늘어선 방향, v = 문을 지나가는 방향 (둘 다 문틀 모서리에서부터)
    const part = (u0, u1, y0, y1, v0, v1, mat) => alongX
      ? box(b.x + u0, b.x + u1, y0, y1, b.z + v0, b.z + v1, mat)
      : box(b.x + v0, b.x + v1, y0, y1, b.z + u0, b.z + u1, mat);
    const F0 = 0.07, IN = Math.min(0.14, dep * 0.3);          // 틀 두께, 문짝이 물러난 깊이
    const pairs = len < 1.5 ? 0 : Math.max(1, Math.round((len - F0) / 2.05)), n = pairs || 1, step = (len - F0) / n;
    part(0, len, H - F0, H, 0, dep, M.door);
    for (let i = 0; i <= n; i++) part(i * step, i * step + F0, 0, H - F0, 0, dep, M.door);
    for (let i = 0; i < n; i++) {
      const u0 = i * step + F0, u1 = (i + 1) * step, mid = (u0 + u1) / 2, top = H - F0;
      part(u0, u1, 0, top, IN + 0.01, dep - IN - 0.01, M.door);
      for (const s of [-1, 1]) {                               // 앞면(-)과 뒷면(+)
        const v = s < 0 ? IN : dep - IN;
        const geo = new THREE.PlaneGeometry(u1 - u0, top);
        if (!pairs) { const uv = geo.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setX(k, uv.getX(k) * 0.5); }
        const m = new THREE.Mesh(geo, M.fireDoor);
        m.rotation.y = alongX ? (s < 0 ? Math.PI : 0) : (s < 0 ? -Math.PI / 2 : Math.PI / 2);
        m.position.set(alongX ? b.x + mid : b.x + v, Y + top / 2, alongX ? b.z + v : b.z + mid);
        m.receiveShadow = true;
        scene.add(m);
        const out = (a, c) => (s < 0 ? [v - c, v - a] : [v + a, v + c]);     // 문 면에서 튀어나온 만큼
        // 밀어서 여는 가로 막대와 양 끝 받침, 문짝 바깥쪽 경첩
        for (const [a, c, hinge] of pairs ? [[u0, mid, u0], [mid, u1, u1]] : [[u0, u1, u0]]) {
          part(a + 0.12, c - 0.12, 0.98, 1.03, ...out(0.05, 0.085), M.doorMetal);
          for (const e of [a + 0.12, c - 0.18]) part(e, e + 0.06, 0.95, 1.06, ...out(0, 0.06), M.doorMetal);
          const hu = hinge === u0 ? u0 : u1 - 0.03;
          for (const y of [0.25, 1.75]) part(hu, hu + 0.03, y, y + 0.12, ...out(0, 0.025), M.doorMetal);
        }
      }
    }
  };
  // 내려와 닫힌 방화셔터: 가로 살을 엮은 강판, 양옆 레일, 천장 밑 셔터함, 바닥에 닿은 막대. 양쪽 면이 같다
  const buildShutter = (b) => {
    const alongX = b.w >= b.d, len = alongX ? b.w : b.d, dep = alongX ? b.d : b.w;
    const stop = { x: b.x + b.w / 2, z: b.z + b.d / 2, hx: b.w / 2, hz: b.d / 2, rot: 0 }, wide = stop.hx;
    colliders.push(stop);
    shutter.set = (open) => { shutter.open = open; stop.hx = open ? -1 : wide; };
    extras.push({ name: '방화셔터', cluster: 'shutter', x0: b.x, x1: b.x + b.w, z0: b.z, z1: b.z + b.d, show: () => !shutter.open });
    const part = (u0, u1, y0, y1, v0, v1, mat, moves) => {          // moves: 셔터를 올리면 함께 사라지는 것 (강판과 바닥 막대)
      const m = alongX ? box(b.x + u0, b.x + u1, y0, y1, b.z + v0, b.z + v1, mat) : box(b.x + v0, b.x + v1, y0, y1, b.z + u0, b.z + u1, mat);
      if (moves) m.userData.cluster = 'shutter';
    };
    const RAIL = 0.09, IN = Math.min(0.13, dep * 0.3), top = CH - 0.36, BAR = 0.09;      // 레일 폭, 강판이 물러난 깊이, 셔터함 아랫면, 바닥 막대 높이
    part(0, len, top, CH, 0.02, dep - 0.02, M.door);                          // 셔터함
    for (const u of [0, len - RAIL]) part(u, u + RAIL, 0, top, 0, dep, M.door);
    part(RAIL, len - RAIL, 0, top, IN + 0.03, dep - IN - 0.03, M.door, true);       // 강판 뒤 (빛이 새지 않게)
    const W = len - RAIL * 2, H = top - BAR, SEG = 5;
    for (const s of [-1, 1]) {
      const v = s < 0 ? IN : dep - IN, out = (a, c) => (s < 0 ? [v - c, v - a] : [v + a, v + c]);
      // 살 하나하나가 볼록하다. 오래돼서 판이 군데군데 조금 울었다
      const geo = new THREE.PlaneGeometry(W, H, 14, SHUTTER_SLATS * SEG), p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const row = Math.floor(i / 15), k = (row % SEG) / SEG, x = p.getX(i) / W, y = row / (SHUTTER_SLATS * SEG);
        const wave = 0.008 * Math.sin(x * 9 + 1.3 * s) * Math.sin(y * 7 + 2) * Math.cos(x * Math.PI);
        p.setZ(i, (k === 0 ? 0 : 0.016 * Math.sin(Math.PI * k) ** 0.6) + wave);
      }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, M.shutter);
      m.rotation.y = alongX ? (s < 0 ? Math.PI : 0) : (s < 0 ? -Math.PI / 2 : Math.PI / 2);
      const mid = len / 2;
      m.position.set(alongX ? b.x + mid : b.x + v, Y + BAR + H / 2, alongX ? b.z + v : b.z + mid);
      m.receiveShadow = true;
      m.userData.cluster = 'shutter';
      scene.add(m);
      part(RAIL, len - RAIL, 0, BAR, ...out(-0.03, 0.035), M.doorMetal, true);      // 바닥 막대
      for (const u of [RAIL, len - RAIL - 0.025]) part(u, u + 0.025, 0, top, ...out(0, 0.05), M.skirting);     // 레일 홈
      const lip = s < 0 ? [0, 0.02] : [dep - 0.02, dep];                      // 셔터함: 아래 턱과 이음매, 점검구
      part(0, len, top, top + 0.035, ...lip, M.doorMetal);
      for (let u = len / 3; u < len - 0.1; u += len / 3) part(u - 0.006, u + 0.006, top + 0.035, CH, ...lip, M.skirting);
    }
  };
  // 도면의 폭이 양옆 벽보다 좁으면 그 사이로 안쪽이 보인다: 가까운 벽(0.8 m 안)에 닿을 때까지 넓힌다
  const fitWalls = (b) => {
    const [u, w, v, d] = b.w >= b.d ? ['x', 'w', 'z', 'd'] : ['z', 'd', 'x', 'w'], hu = u === 'x' ? 'hx' : 'hz', hv = v === 'x' ? 'hx' : 'hz';
    let lo = 0.8, hi = 0.8;
    for (const c of colliders) {
      if (c.rot || c[hu] <= 0 || c[v] + c[hv] < b[v] + 0.05 || c[v] - c[hv] > b[v] + b[d] - 0.05) continue;
      const c0 = c[u] - c[hu], c1 = c[u] + c[hu], mid = b[u] + b[w] / 2;
      if (c1 < mid) lo = Math.min(lo, Math.max(0, b[u] - c1));
      else if (c0 > mid) hi = Math.min(hi, Math.max(0, c0 - b[u] - b[w]));
    }
    if (lo >= 0.8) lo = 0;
    if (hi >= 0.8) hi = 0;
    return { ...b, [u]: b[u] - lo, [w]: b[w] + lo + hi };
  };
  let stairDoor = null;
  // E를 눌러도 꼼짝 않는 것 (방화문, 셔터): 안내 글만 뜬다. b = 막고 있는 자리, 앞뒤 어느 쪽에서든 된다
  const stuck = (b, h, label, message, on = () => true) => interactables.push({
    kind: 'stuck', label, message, get enabled() { return on(); },
    position: new THREE.Vector3(b.x + b.w / 2, Y + 1.1, b.z + b.d / 2), frame: new THREE.Object3D(),
    box: new THREE.Box3(new THREE.Vector3(b.x, Y, b.z), new THREE.Vector3(b.x + b.w, Y + h, b.z + b.d)),
    inside: (x, z) => x > b.x - 1.9 && x < b.x + b.w + 1.9 && z > b.z - 1.9 && z < b.z + b.d + 1.9,
  });
  const PUSH = ['밀어 보기', '(있는 힘껏 밀어봤지만 열리지 않는다)'];
  for (const plan of F.barriers || []) {
    const b = fitWalls(plan);
    if (plain) rectBox(b, M.door);
    else if (b.type === 'shutter') { buildShutter(b); stuck(b, CH, '들어 올리기', '(꿈쩍도 하지 않는다)', () => !shutter.open); }
    else if (home && b.name === '비상문') continue;                  // homebase.js가 단다
    else if (b.type === 'stairDoors') stairDoor = buildStairDoors(scene, b, { Y, H: CH, box, skirting, wall: M.wall, colliders });
    else {
      fireDoor(b);
      stuck(b, opt.doorHeight, ...PUSH);
      box(b.x, b.x + b.w, opt.doorHeight, CH, b.z, b.z + b.d, M.wall);
    }
  }
  if (stairDoor && !F.barriers.find((b) => b.type === 'stairDoors').open) stuck(stairDoor.leaf, stairDoor.H, ...PUSH);
  if (F.corridorEnd && stairDoor) {
    const win = F.windows.find((w) => w.type === 'rails');
    buildCorridorEnd(scene, { door: stairDoor, x1: F.corridorEnd.x + F.corridorEnd.w, Y, CH, win: { ...win, depth: T }, wall: M.wall, wood: M.wood, skirtingMat: M.skirting, colliders });
  }
  for (const b of F.breakableWalls || []) rectBox(b, M.breakable);

  // 무너진 곳: 잔해 더미 (지나갈 수 없음. 챕터 1이 끝나고 맵을 둘러볼 때만 clear로 치운다)
  let rubble = null;
  if (F.collapsed) {
    const c = F.collapsed, block = { x: c.x + c.w / 2, z: c.z + c.d / 2, hx: c.w / 2, hz: c.d / 2, rot: 0 };
    colliders.push(block);
    rubble = { cleared: false, clear(on) { this.cleared = on; block.hx = on ? -1 : c.w / 2; } };
    extras.push({ name: '잔해', cluster: 'rubble', x0: c.x, x1: c.x + c.w, z0: c.z, z1: c.z + c.d, show: () => !rubble.cleared });
    const area = c.w * c.d;
    for (let i = 0; i < Math.round(area * 1.6); i++) {
      const sx = 0.3 + rand() * 1.1, sz = 0.3 + rand() * 1.1, sy = 0.15 + rand() * 0.5;
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), M.debris);
      const u = rand(), v = rand();
      const mid = 1 - Math.abs(u - 0.5) * 1.4;                     // 가운데가 높게 쌓인다
      m.position.set(c.x + u * c.w, Y + sy / 2 + rand() * 1.3 * mid, c.z + v * c.d);
      m.rotation.set((rand() - 0.5) * 0.9, rand() * Math.PI, (rand() - 0.5) * 0.9);
      m.castShadow = m.receiveShadow = true; m.userData.cluster = 'rubble';
      scene.add(m);
    }
    // 위에서 떨어진 천장 판
    const slab = new THREE.Mesh(new THREE.BoxGeometry(c.w * 0.8, 0.12, c.d * 0.55), M.debris);
    slab.position.set(c.x + c.w * 0.5, Y + 1.0, c.z + c.d * 0.5);
    slab.rotation.set(0.35, 0.2, -0.25);
    slab.castShadow = slab.receiveShadow = true; slab.userData.cluster = 'rubble';
    scene.add(slab);
  }

  // 화재경보기 (작은 빨간 상자)
  if (F.fireAlarm) {
    const [ax, az] = F.fireAlarm;
    box(ax - 0.13, ax + 0.13, 1.3, 1.62, az - 0.05, az + 0.05, M.alarm);
  }

  // 계단과 출입구: 아직 모양은 없고, 자리만 어둡게 표시 + 바닥 글씨
  for (const s of [...(F.stairs || []), ...(F.exits || [])]) {
    if (home && s.name === '중앙 계단') continue;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.d).rotateX(-Math.PI / 2), M.stairs);
    m.position.set(s.x + s.w / 2, Y + 0.004, s.z + s.d / 2);
    m.receiveShadow = true;
    scene.add(m);
    const lab = new THREE.Mesh(
      new THREE.PlaneGeometry(Math.min(s.w, s.d) * 0.8, Math.min(s.w, s.d) * 0.2).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: plateTexture(s.up ? `${s.name} (${s.up}↑)` : s.name + (s.blocked ? ' (막힘)' : '')), roughness: 0.9 }),
    );
    lab.position.set(s.x + s.w / 2, Y + 0.008, s.z + s.d / 2);
    lab.receiveShadow = true;
    scene.add(lab);
  }

  // 방 이름표: 복도 쪽에서 첫 번째 문 위에
  const faceY = { n: Math.PI, s: 0, e: Math.PI / 2, w: -Math.PI / 2 };
  const out = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
  for (const r of F.rooms) {
    const d = (r.doors || [])[0];
    if (!d || (!plain && (r.hall || r.was || r.blade || r.front === 'rest'))) continue;             // 북쪽 복도의 이름표는 northhall.js가, 학생자치실(blade)은 homebase.js가 단다
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(opt.plateWidth, opt.plateHeight),
      new THREE.MeshStandardMaterial({ map: plateTexture(r.name), roughness: 0.7 }),
    );
    const [ox, oz] = out[d.side];
    m.position.set(d.x + ox * 0.02, Y + opt.doorHeight + 0.08 + opt.plateHeight / 2, d.z + oz * 0.02);
    m.rotation.y = faceY[d.side];
    m.receiveShadow = true;
    scene.add(m);
  }

  // ── 시작 위치: spawns의 방 가운데, 그 방 문 쪽을 바라보게 ──
  const spawns = (F.spawns || []).map((sp) => {
    const r = F.rooms.find((rr) => rr.name === sp.room);
    const pf = prefabs.find((p) => p.room === r);
    if (pf) return { ...pf.spawn, team: sp.team, label: `${sp.team} (${sp.room})`, room: r };
    const x = r.x + r.w / 2, z = r.z + r.d / 2;
    let yaw = 0;
    if (r.doors?.length) {
      const dx = r.doors.reduce((a, d) => a + d.x, 0) / r.doors.length - x;
      const dz = r.doors.reduce((a, d) => a + d.z, 0) / r.doors.length - z;
      yaw = Math.atan2(-dx, -dz);                                   // 앞 방향 = (-sin yaw, -cos yaw)
    }
    return { x, z, yaw, team: sp.team, label: `${sp.team} (${sp.room})`, room: r };
  });
  if (!spawns.length) {
    // spawns가 없는 층: 엘리베이터 앞에서 복도 쪽을 보고. 엘리베이터도 없으면 첫 번째 방 가운데
    const D = el?.door;
    const r = D ? { name: '엘리베이터 앞', x: D.x - 2.4, z: D.z + D.d / 2 - 0.5, w: 2, d: 1 } : F.rooms.find((rr) => rr.kind !== 'void') || F.rooms[0];
    spawns.push({ x: r.x + r.w / 2, z: r.z + r.d / 2, yaw: D ? Math.PI : 0, label: r.name, room: r });
  }

  if (scale !== 1) console.info(`맵 평면 ${scale.toFixed(3)}배 (교실 크기에 맞춤)`);
  scene.updateMatrixWorld(true);
  return {
    title: `${meta.name} ${floorNo}층${prefabs.length ? ` (교실 ${prefabs.length}개)` : ' (흰 상자)'}`,
    plain,
    colliders,
    lampUnits,
    interactables,
    shards,
    groundY: Y,
    spawns,
    scale,
    // 달빛은 등이 있는 교실(1-11)에만. 다른 교실·회색 상자에는 달빛이 없다
    outdoorLight: prefabs.some((p) => p.lit),
    moonSpot: prefabs.find((p) => p.lit)?.moonSpot,
    // 교실마다: 그 교실 자리(플레이어가 어느 교실에 있는지, 어느 교실을 그릴지)와 등이 있는지
    extras,
    art: F.rooms.filter((r) => (F.innerDoors || []).some((d) => d.between?.includes(r.name))).map((r) => ({ x0: r.x, x1: r.x + r.w, z0: r.z, z1: r.z + r.d })),      // 미술실과 교과실
    drips: F.rooms.filter((r) => r.name.startsWith('화장실') && r.doors?.length).map((r) => new THREE.Vector3(r.doors[0].x, Y + 0.9, r.doors[0].z)).filter((p, i, l) => !l.slice(0, i).some((q) => q.distanceTo(p) < 8)),      // 물방울 소리가 새어 나오는 화장실 문 (나란한 두 곳은 하나로)
    shutter,
    rubble,
    mirror,
    ceilingHoles,
    fallTile,
    caveIn,
    pillarFall, wallFall, crackWall,
    zones: prefabs.map((p) => ({ ...p.zone, name: p.room.name, lit: p.lit, link: p.link })),
    dustBounds(sp) {
      const r = sp.room;
      return { x0: r.x + 0.2, x1: r.x + r.w - 0.2, z0: r.z + 0.2, z1: r.z + r.d - 0.2 };
    },
    update(dt, env) { for (const u of updaters) u(dt, env); },   // env: 스파크용 { gain, px, sound }
  };
}
