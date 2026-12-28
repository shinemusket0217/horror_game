import * as THREE from 'three';
import { TEX as T, part, tube, merge, matrix } from './classroom.js';
import { FRONT_SHEET } from './textures.js';

// 스테인리스 틀에 끼운 유리벽과 유리문에 쓰는 도구. 교무실(officefront.js), 학생자치실(glassfront.js), 1학년부(northhall.js)가 같이 쓴다.
// 좌표: +z = 복도 쪽, 바닥 y = 0. Z = 유리 면
export const P = 0.07, DOOR = 1.0, HEAD = 2.1, RAIL = 0.93, SEE = 0.62;   // 틀 굵기, 문 폭, 문 높이, 가운데 가로대, 안이 보이는 폭
export const FROST = [[0.42, 0.72], [0.735, 1.32], [1.335, 1.65]];         // 불투명 시트를 붙인 높이. 사이사이는 가는 투명 줄
const OPEN = 1.42;                                                         // 문이 열리는 각도

export function glassKit({ Z, wall, skirting, rand }) {
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const push = { polygonOffset: true, polygonOffsetFactor: 1 };      // 가려진 옆면이 점선처럼 비치지 않게 (office.js)
  const M = {
    steel: std({ color: 0xaaa39b, metalness: 0.5, roughness: 0.34, ...push }),
    glass: std({ color: 0x2a3644, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.3, depthWrite: false, side: THREE.DoubleSide }),
    frost: std({ color: 0xdfe8e5, transparent: true, opacity: 0.66, roughness: 0.6, depthWrite: false, side: THREE.DoubleSide }),
    back: std({ color: 0x565d5b, roughness: 0.16 }),                 // 뒤가 벽인 유리
    backFrost: std({ color: 0x70797a, roughness: 0.3 }),             // 뒤가 벽인 불투명 시트
    rim: std({ color: 0xc3d6d0, roughness: 0.25 }),                   // 깨진 유리의 모서리와 금
    worn: std({ map: T.cabinetTexture(), roughness: 0.65 }),
    cabinet: std({ color: 0xc6b99f, roughness: 0.5 }),
    edge: std({ color: 0xa07c52, roughness: 0.5 }),
    cart: std({ color: 0x9b9da2, roughness: 0.55 }),
    bag: std({ color: 0xcdd4d4, roughness: 0.3 }),
    bin: std({ color: 0x3b2a22, roughness: 0.35 }),
    sheet: std({ map: T.officeFrontTexture(), roughness: 0.7 }),
    clock: std({ map: T.clockFaceTexture(), roughness: 0.3 }),
    wire: std({ color: 0x9a1f1a, roughness: 0.5 }),
    alu: std({ color: 0xa8aaa8, metalness: 0.6, roughness: 0.5 }),
    dark: std({ color: 0x262626, roughness: 0.6 }),
    white: std({ color: 0xd9d4c4, roughness: 0.55 }),
    wall, skirting,
  };
  const NO_CAST = new Set(['glass', 'frost', 'sheet', 'back', 'backFrost', 'clock', 'skirting', 'rim']);
  let bins = {};
  const put = (mat, geo, at) => { if (at) geo.applyMatrix4(at); (bins[mat] ||= []).push(geo); };
  const flush = (to) => {
    for (const [k, list] of Object.entries(bins)) {
      const m = new THREE.Mesh(merge(list), M[k]);
      m.castShadow = !NO_CAST.has(k);
      m.receiveShadow = true;
      if (k === 'glass' || k === 'frost') m.renderOrder = k === 'frost' ? 2 : 1;
      to.add(m);
    }
    bins = {};
  };
  const slab = (x0, x1, y0, y1, z0, z1) => part(x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const pane = (x0, x1, y0, y1, z) => new THREE.PlaneGeometry(x1 - x0, y1 - y0).translate((x0 + x1) / 2, (y0 + y1) / 2, z);
  const print = (name, w, h, x, y, z) => {
    const [sx, sy, sw, sh] = FRONT_SHEET.cells[name], S = FRONT_SHEET.size, g = pane(x - w / 2, x + w / 2, y - h / 2, y + h / 2, z), uv = g.attributes.uv;
    for (let i = 0; i < 4; i++) uv.setXY(i, (sx + 1 + uv.getX(i) * (sw - 2)) / S, 1 - (sy + 1 + (1 - uv.getY(i)) * (sh - 2)) / S);
    return g;
  };
  // 유리 한 장. backed: 뒤가 벽이라 안이 안 보인다
  const glaze = (x0, x1, y0, y1, backed, z = Z) => {
    put(backed ? 'back' : 'glass', pane(x0, x1, y0, y1, z));
    for (const [a, b] of FROST) {
      const f0 = Math.max(a, y0), f1 = Math.min(b, y1);
      if (f1 > f0) put(backed ? 'backFrost' : 'frost', pane(x0, x1, f0, f1, z + 0.002));
    }
  };

  // ── 깨진 유리 ──
  // 맞은 자리에서 사방으로 갈라진 조각(모두 볼록 다각형)으로 유리를 나누고, 가운데 조각은 떨어져 나간다.
  const cut = (poly, nx, ny, d) => {                                 // nx*x + ny*y >= d 쪽만 남긴다
    const out = [];
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length], da = a[0] * nx + a[1] * ny - d, db = b[0] * nx + b[1] * ny - d;
      if (da >= 0) out.push(a);
      if (da * db < 0) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    });
    return out.length > 2 ? out : [];
  };
  const crop = (p, x0, x1, y0, y1) => { for (const [nx, ny, d] of [[1, 0, x0], [-1, 0, -x1], [0, 1, y0], [0, -1, -y1]]) p = cut(p, nx, ny, d); return p; };
  const flat = (poly, z = 0, back = false) => {                      // 볼록 다각형 → 면
    const g = new THREE.BufferGeometry(), v = [], q = back ? [...poly].reverse() : poly;
    for (let i = 1; i < q.length - 1; i++) for (const p of [q[0], q[i], q[i + 1]]) v.push(p[0], p[1], z);
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(v.map((_, i) => (i % 3 === 2 ? (back ? -1 : 1) : 0)), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(v.length / 3 * 2).fill(0), 2));
    return g;
  };
  const rims = (poly, w, skip, emit) => poly.forEach((a, i) => {     // 조각의 가장자리: 밝게 빛나는 유리 단면
    const b = poly[(i + 1) % poly.length], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    if (l < 0.004 || skip(a, b)) return;
    const nx = -dy / l * w, ny = dx / l * w;
    emit([a, b, [b[0] + nx, b[1] + ny], [a[0] + nx, a[1] + ny]]);
  });
  // regions: [[x0, x1, backed]…] 뒤가 벽인 부분과 안이 보이는 부분. hole: 뚫린 구멍의 대략 반지름 (0 = 금만)
  const shatter = (x0, x1, y0, y1, [ix, iy], { spokes, hole, seed, regions, z = Z, line = 0.0028 }) => {
    const rnd = T.rng(seed), rect = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], keep = [], a0 = rnd() * 6.3;
    const ang = Array.from({ length: spokes }, (_, i) => a0 + (i + (rnd() - 0.5) * 0.75) / spokes * Math.PI * 2);
    ang.forEach((a, i) => {
      const b = i + 1 < spokes ? ang[i + 1] : ang[0] + Math.PI * 2, m = (a + b) / 2;
      let p = cut(rect, -Math.sin(a), Math.cos(a), -Math.sin(a) * ix + Math.cos(a) * iy);
      p = cut(p, Math.sin(b), -Math.cos(b), Math.sin(b) * ix - Math.cos(b) * iy);
      const split = (r, tilt) => {                                    // 맞은 자리에서 r만큼 떨어진 곳을 비스듬히 자른다
        const n = m + tilt, nx = Math.cos(n), ny = Math.sin(n), d = (ix + Math.cos(m) * r) * nx + (iy + Math.sin(m) * r) * ny;
        const inner = cut(p, -nx, -ny, -d);
        p = cut(p, nx, ny, d);
        return inner;
      };
      const tilt = () => (rnd() < 0.5 ? -1 : 1) * (0.35 + rnd() * 0.65);
      if (hole) split(hole * (0.55 + rnd() * 0.9), tilt());
      for (let r = (hole || 0.12) * 1.5, k = 0; k < 2; k++, r *= 1.9) if (rnd() < 0.6) keep.push(split(r * (0.8 + rnd() * 0.5), tilt() * 0.7));
      keep.push(p);
    });
    const onEdge = (a, b) => [[0, x0], [0, x1], [1, y0], [1, y1]].some(([k, v]) => Math.abs(a[k] - v) < 1e-4 && Math.abs(b[k] - v) < 1e-4);
    for (const p of keep) {
      if (p.length < 3) continue;
      for (const [r0, r1, backed] of regions) {
        const q = crop(p, r0, r1, y0, y1);
        if (!q.length) continue;
        put(backed ? 'back' : 'glass', flat(q, z));
        for (const [a, b] of FROST) { const f = crop(q, r0, r1, a, b); if (f.length) put(backed ? 'backFrost' : 'frost', flat(f, z + 0.002)); }
      }
      rims(p, line, onEdge, (q) => { put('rim', flat(q, z + 0.0035)); put('rim', flat(q, z - 0.0035, true)); });
    }
  };
  // 떨어진 유리 조각: 길쭉하고 뾰족한 다각형 (at: 놓을 자리, 조각은 xy 평면)
  const chunk = (size, at, clear) => {
    const n = 3 + Math.floor(rand() * 3), sq = 0.35 + rand() * 0.45, a0 = rand() * 6.3;
    const p = Array.from({ length: n }, (_, i) => { const a = a0 + (i + (rand() - 0.5) * 0.7) / n * Math.PI * 2; return [Math.cos(a) * size / 2, Math.sin(a) * size / 2 * sq]; });
    put(clear ? 'glass' : 'frost', flat(p), at);
    rims(p, Math.min(0.004, size * 0.05), () => false, (q) => put('rim', flat(q, 0.0012), at));
  };
  const spill = (x0, x1, z0, z1, big, small) => {
    for (let i = 0; i < big + small; i++) {
      const s = i < big ? 0.12 + rand() * 0.22 : 0.02 + rand() * 0.04, x = x0 + rand() * (x1 - x0), z = z0 + rand() * (z1 - z0);
      const at = matrix(x, 0.005 + (i % 7) * 0.0012, z, -Math.PI / 2 + (rand() - 0.5) * 0.04, 0, 0).multiply(new THREE.Matrix4().makeRotationZ(rand() * 6.3));
      if (i < big) chunk(s, at, rand() < 0.35);
      else put('rim', flat([[-s / 2, -s * 0.2], [s / 2, -s * (0.1 + rand() * 0.3)], [s * (rand() - 0.5), s * 0.4]]), at);
    }
  };

  return { M, put, flush, slab, pane, print, glaze, flat, shatter, chunk, spill };
}

// ── 유리문: 왼쪽 경첩, 안쪽으로 열린다 ── (원점 = 경첩, 문짝은 +x로 뻗는다). door0 = 문간의 왼쪽 끝
// right: 경첩이 오른쪽(손잡이가 왼쪽), whole: 손잡이 옆이 깨지지 않은 문, pad: 도어락 숫자판 자리 (잠겨 있는 동안 여기를 봐도 걸린다)
export function glassDoor(kit, parent, colliders, { door0, D, Z, seed = 12, sign = true, lock = false, right = false, whole = false, pad = null }) {
  const { put, flush, slab, pane, print, shatter } = kit, door1 = door0 + DOOR;
  const leaf = new THREE.Group(), LW = DOOR - 0.012;
  const X = (a, b) => (right ? [-b, -a] : [a, b]);          // 문짝 좌표: 경첩에서 손잡이 쪽으로 잰 거리 → x
  leaf.position.set(right ? door1 - 0.006 : door0 + 0.006, 0, Z);
  leaf.userData.dynamic = true;
  for (const [a, b2, y0, y1] of [[0, 0.055, 0.012, HEAD - 0.008], [LW - 0.055, LW, 0.012, HEAD - 0.008], [0.055, LW - 0.055, 0.012, 0.11], [0.055, LW - 0.055, HEAD - 0.088, HEAD - 0.008]]) {
    put('steel', slab(...X(a, b2), y0, y1, -0.02, 0.02));
  }
  // 손잡이 옆이 깨져 있다 (누가 손을 넣어 열려고 한 듯한 구멍)
  const [g0, g1] = X(0.055, LW - 0.055), way = right ? -1 : 1;
  if (whole) kit.glaze(g0, g1, 0.11, HEAD - 0.088, false, 0);
  else shatter(g0, g1, 0.11, HEAD - 0.088, [way * (LW - 0.2), 1.1], { spokes: 12, hole: 0.11, seed, regions: [[g0, g1, false]], z: 0, line: 0.0024 });
  if (sign) put('sheet', print('sign', 0.31, 0.24, way * 0.47, 1.5, 0.006));
  if (sign) put('white', pane(-0.155, 0.155, -0.12, 0.12, 0).rotateY(Math.PI).translate(way * 0.47, 1.5, -0.002));
  for (const s of [-1, 1]) {
    put('steel', tube(0.014, 0.6, way * (LW - 0.1), 0.98, s * 0.062));
    for (const y of [0.76, 1.2]) put('steel', tube(0.009, 0.05, way * (LW - 0.085), y, s * 0.038, Math.PI / 2));
  }
  flush(leaf);
  return hinged(leaf, parent, colliders, { door0, LW, D, Z, lock, right, pad });
}

// 여닫이문의 움직임, 충돌, 상호작용. 문짝(leaf)은 경첩이 원점이고, 안쪽(-z)으로 열린다. LW: 문짝 폭, right: 경첩이 오른쪽
export function hinged(leaf, parent, colliders, { door0, LW, D, Z, lock = false, right = false, pad = null }) {
  const way = right ? -1 : 1, door1 = door0 + LW + 0.012;
  parent.add(leaf);

  const shutBox = { x: door0 + LW / 2, z: Z, hx: LW / 2, hz: 0.05, rot: 0, low: true };
  colliders.push(shutBox);
  let k = 0, to = 0, sec = 1;                                         // 열린 정도 0..1
  const box = new THREE.Box3();
  // 지금 문짝이 있는 자리에 맞춰 충돌 상자와 바라보는 판정을 옮긴다 (움직이는 동안은 지나갈 수 있다)
  const settle = () => {
    const a = k * OPEN, mx = leaf.position.x + way * Math.cos(a) * LW / 2, mz = Z - Math.sin(a) * LW / 2;
    box.setFromCenterAndSize(new THREE.Vector3(mx, HEAD / 2, mz), new THREE.Vector3(Math.max(0.12, Math.cos(a) * LW), HEAD, Math.max(0.12, Math.sin(a) * LW)));
    const c = shutBox.world || shutBox, moving = k !== to;
    if (!moving) { const v = new THREE.Vector3(mx, 0, mz); if (shutBox.world) v.applyMatrix4(parent.matrixWorld); c.x = v.x; c.z = v.z; c.rot = (shutBox.turn || 0) + way * a; }
    c.hx = moving ? -1 : LW / 2; c.hz = moving ? -1 : 0.05;
  };
  settle();
  // 열려 있을 때: 문이 움직이는 범위(경첩을 중심으로 한 부채꼴)를 바라보면 닫을 수 있다. 시선이 닿는 거리를 준다
  // 그 범위 안에 들어서 있을 때는 어디를 봐도 걸리므로, 문짝이나 빈 문간을 볼 때만
  const gap = new THREE.Box3(new THREE.Vector3(door0, 0, Z - 0.06), new THREE.Vector3(door1, HEAD, Z + 0.06)), at = new THREE.Vector3();
  const swept = (p) => {
    const dx = way * (p.x - leaf.position.x), dz = Z - p.z;
    return p.y > 0 && p.y < HEAD && dz > 0 && Math.hypot(dx, dz) < LW && Math.atan2(dz, dx) < OPEN;
  };
  const reach = (ray, far) => {
    let d = Infinity;
    if (pad && door.locked && ray.intersectBox(pad, at)) d = at.distanceTo(ray.origin);
    for (const b of to || k ? [box, gap] : [box]) if (ray.intersectBox(b, at)) d = Math.min(d, at.distanceTo(ray.origin));
    if ((to || k) && !swept(ray.origin)) for (let t = 0.04; t < Math.min(d, far); t += 0.04) if (swept(ray.at(t, at))) d = t;
    return d;
  };
  let shake = 0, blow = 0, since = 1, ajar = 0, slam = -1, swing = 0, from = 0;
  const door = {
    kind: 'swing', box, reach, frame: parent, position: new THREE.Vector3(door0 + LW / 2, 1.1, Z),
    lock, locked: lock,                            // 잠긴 문: 여는 열쇠의 이름(items.js)
    get label() { return this.locked === 'code' ? '비밀번호 누르기' : to ? '문 닫기' : '문 열기'; },
    get opened() { return to === 1; },
    toggle(s) { if (k !== to || slam >= 0) return false; to = 1 - to; sec = s; settle(); return true; },
    set(open) { k = to = open ? 1 : 0; since = 1; ajar = 0; slam = -1; leaf.rotation.y = way * OPEN * k; settle(); },      // 소리도 움직임도 없이 그 상태로
    rattle() { shake = 0.4; },               // 잠긴 문을 당겨 본다
    bang(s, gap = 0) { if (k || to) return; blow = s; since = 0; ajar = gap; },      // 닫힌 문을 밖에서 들이받는다: 틈이 벌어졌다가 gap(라디안)만 남기고 닫힌다
    burst(s) { from = Math.min(1, Math.abs(leaf.rotation.y) / OPEN); to = 1; k = 0; since = 1; ajar = 0; slam = 0; swing = s; settle(); },      // 밖에서 박차고 들어온다: s초 만에 끝까지 젖혀져 벽을 치고 되튄다
    // 열린 문간 한가운데 서 있을 때는 닫지 못한다 (몸이 끼지 않게)
    inside: (x, z) => x > door0 - (right ? 1.7 : 1.1) && x < door1 + (right ? 1.1 : 1.7) && z > D - 2.5 && z < D + 2.5 && !(to && Math.abs(z - Z) < 0.24 && x > door0 - 0.2 && x < door1 + 0.2),
  };
  const update = (dt) => {
    if (shake > 0) { shake = Math.max(0, shake - dt); leaf.rotation.y = 0.007 * Math.sin(shake * 62) * shake / 0.4; }
    if (since < 1) { since = Math.min(1, since + dt); if (!k) leaf.rotation.y = way * (ajar + (since < 1 ? blow * 0.15 * (since < 0.045 ? since / 0.045 : Math.exp((0.045 - since) * 7) * (0.75 + 0.25 * Math.cos((since - 0.045) * 40))) : 0)); }
    if (slam >= 0) {
      const t = (slam += dt) - swing;
      leaf.rotation.y = way * OPEN * (t < 0 ? from + (1 - from) * slam / swing : 1 - 0.24 * Math.abs(Math.sin(t * 8.5)) * Math.exp(-t * 4.2));
      if (t > 1.1) { slam = -1; k = 1; leaf.rotation.y = way * OPEN; settle(); }
      return;
    }
    if (k === to) return;
    k = to ? Math.min(1, k + dt / sec) : Math.max(0, k - dt / sec);
    leaf.rotation.y = way * OPEN * k * k * (3 - 2 * k);
    if (k === to) settle();
  };
  return { door, update };
}
