import * as THREE from 'three';
import { TEX as T, part, tube, merge, matrix, boxUV } from './classroom.js';
import { FRONT_SHEET } from './textures.js';

// 교무실 앞면 (복도 쪽): 스테인리스 틀에 유리를 끼운 벽과 유리문. 실제 교무실 사진을 보고 만들었다.
// 맵의 방에 "front": "glass"가 있으면 school.js가 그 벽을 비우고 이걸 세운다.
//
// 좌표는 office.js와 같다 (원점 = 안쪽 벽 가운데, +z = 복도 쪽). 복도에서 볼 때 왼쪽이 -x다.
//   [문 1 m][안이 보이는 유리 0.6 m][유리 뒤에 두께 30 cm 벽 …………………]  그 앞 복도에 카트와 수납장 두 개
const P = 0.07, DOOR = 1.0, HEAD = 2.1, RAIL = 0.93, SEE = 0.62;   // 틀 굵기, 문 폭, 문 높이, 가운데 가로대, 안이 보이는 폭
const FROST = [[0.42, 0.72], [0.735, 1.32], [1.335, 1.65]];         // 불투명 시트를 붙인 높이. 사이사이는 가는 투명 줄
const OPEN = 1.42;                                                  // 문이 열리는 각도

export function buildOfficeFront(parent, { W, D, H, wall, skirting }) {
  const L = -W / 2, R = W / 2, Z = D + 0.05;                        // Z = 유리 면
  const rand = T.rng(52), colliders = [];
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const push = { polygonOffset: true, polygonOffsetFactor: 1 };      // 가려진 옆면이 점선처럼 비치지 않게 (office.js)
  const M = {
    steel: std({ color: 0xaaa39b, metalness: 0.5, roughness: 0.34, ...push }),
    glass: std({ color: 0x2a3644, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.3, depthWrite: false, side: THREE.DoubleSide }),
    frost: std({ color: 0xdfe8e5, transparent: true, opacity: 0.66, roughness: 0.6, depthWrite: false, side: THREE.DoubleSide }),
    back: std({ color: 0x565d5b, roughness: 0.16 }),                 // 뒤가 벽인 유리
    backFrost: std({ color: 0x70797a, roughness: 0.3 }),             // 뒤가 벽인 불투명 시트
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
  const NO_CAST = new Set(['glass', 'frost', 'sheet', 'back', 'backFrost', 'clock', 'skirting']);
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

  // ── 틀 ──
  const door0 = L + P, door1 = door0 + DOOR, mid0 = door1 + P, see = mid0 + SEE, mid1 = mid0 + 1.58, right0 = mid1 + P, right1 = R - P;
  for (const [a, b] of [[L, door0], [door1, mid0], [mid1, right0], [right1, R]]) put('steel', slab(a, b, 0, H, D, D + 0.1));
  for (const [a, b] of [[door0, door1], [mid0, mid1], [right0, right1]]) {
    put('steel', slab(a, b, H - 0.05, H, D + 0.005, D + 0.095));
    put('steel', slab(a, b, HEAD, HEAD + P, D + 0.005, D + 0.095));
    if (a === door0) continue;
    put('steel', slab(a, b, RAIL, RAIL + 0.05, D + 0.01, D + 0.09));
    put('steel', slab(a, b, 0, 0.09, D + 0.005, D + 0.095));
  }
  // ── 유리 ──
  const rows = [[0.09, RAIL], [RAIL + 0.05, HEAD], [HEAD + P, H - 0.05]];
  glaze(door0, door1, HEAD + P, H - 0.05, false);
  for (const [a, b] of rows) { glaze(mid0, see, a, b, false); glaze(see, mid1, a, b, true); glaze(right0, right1, a, b, true); }
  put('sheet', print('paper', 0.24, 0.42, mid0 + 0.25, 1.22, Z + 0.004));
  put('white', pane(-0.12, 0.12, -0.21, 0.21, 0).rotateY(Math.PI).translate(mid0 + 0.25, 1.22, Z - 0.003));
  // ── 유리 뒤의 벽 (두께 30 cm) ──
  const w0 = D - 0.255, w1 = D + 0.045;
  put('wall', boxUV(new THREE.BoxGeometry(R - see, H, w1 - w0), R - see, H, w1 - w0, wall.userData.tile || 1).translate((see + R) / 2, H / 2, (w0 + w1) / 2));
  put('skirting', slab(see - 0.012, R, 0, 0.1, w0 - 0.012, D - 0.002));
  colliders.push({ x: (see + R) / 2, z: (w0 + D + 0.1) / 2, hx: (R - see) / 2, hz: (D + 0.1 - w0) / 2, rot: 0 });
  // 안이 보이는 유리: low = 손전등 빛과 눈길이 지나간다
  colliders.push({ x: (door1 + see) / 2, z: Z, hx: (see - door1) / 2, hz: 0.06, rot: 0, low: true }, { x: L + P / 2, z: Z, hx: P / 2, hz: 0.06, rot: 0 });
  // 도어락 (문 오른쪽 기둥): 부서져서 아래 나사가 빠지고, 전선에 기울어진 채 매달려 있다
  {
    const x = door1 + P / 2, y = 1.44, z = D + 0.1;
    put('alu', slab(x - 0.021, x + 0.021, y - 0.085, y + 0.085, z, z + 0.004));               // 기둥에 남은 받침판
    put('dark', slab(x - 0.011, x + 0.011, y - 0.03, y + 0.04, z + 0.004, z + 0.0055));        // 뜯긴 구멍
    for (const s of [-1, 1]) put('dark', tube(0.004, 0.004, x, y + s * 0.068, z + 0.005, Math.PI / 2));
    const hang = matrix(x + 0.045, y - 0.185, z + 0.03, 0.12, 0.1, 0.52);                        // 매달린 몸통
    put('dark', part(0.052, 0.185, 0.026, 0, 0, 0), hang);
    put('alu', part(0.056, 0.189, 0.006, 0, 0, -0.013), hang);
    put('alu', part(0.034, 0.014, 0.003, 0, -0.072, 0.0135), hang);
    for (let r = 0; r < 4; r++) for (let q = 0; q < 3; q++) if (r * 3 + q !== 7) put('steel', part(0.009, 0.009, 0.003, (q - 1) * 0.013, 0.05 - r * 0.018, 0.0135), hang);
    [[-0.008, 0.02, 0.012], [0.004, 0.03, -0.006], [0.01, 0.012, 0.004]].forEach(([dx, sag, tx], i) => {       // 전선 세 가닥
      const end = new THREE.Vector3(tx, 0.088, 0).applyMatrix4(hang), a = new THREE.Vector3(x + dx, y - 0.01 + i * 0.01, z + 0.005);
      const mid = a.clone().lerp(end, 0.5).add(new THREE.Vector3(-0.012 + i * 0.012, -sag, 0.022));
      const g = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, end), 10, 0.0022, 5);
      put(['wire', 'dark', 'alu'][i], g);
    });
  }

  // ── 유리 너머로 보이는 벽시계 (안쪽 벽, 1-11 시계와 같은 4시 44분) ──
  const cx = L + 1.32, cy = 2.36;
  put('dark', tube(0.17, 0.035, cx, cy, 0.018, Math.PI / 2));
  put('clock', new THREE.CircleGeometry(0.16, 32).translate(cx, cy, 0.037));
  for (const [len, w, turn, z] of [[0.085, 0.013, (4 + 44 / 60) / 12, 0.04], [0.13, 0.008, 44 / 60, 0.043]]) {
    put('dark', new THREE.BoxGeometry(w, len, 0.003).translate(0, len / 2 - 0.015, 0).rotateZ(-turn * Math.PI * 2).translate(cx, cy, z));
  }

  // ── 복도에 놓인 수납장 두 개 ──
  const CW = 0.98, CH = 1.05, c0 = D + 0.13, c1 = D + 0.55;
  const cabs = [right1 + 0.03 - CW * 2, right1 + 0.03 - CW];
  cabs.forEach((x, i) => {
    const m = x + CW / 2;
    put('dark', slab(x + 0.004, x + CW - 0.004, 0.02, CH - 0.03, c0, c1 - 0.02));
    put('cabinet', slab(x + 0.002, x + 0.02, 0, CH - 0.03, c0, c1 - 0.018));
    put('cabinet', slab(x + CW - 0.02, x + CW - 0.002, 0, CH - 0.03, c0, c1 - 0.018));
    put('edge', slab(x, x + CW, CH - 0.03, CH, c0 - 0.01, c1 + 0.008));
    put('cabinet', slab(x + 0.012, x + CW - 0.012, CH, CH + 0.002, c0, c1 - 0.004));
    put('cabinet', slab(x + 0.004, m - 0.004, 0.035, CH - 0.036, c1 - 0.018, c1));
    put('cabinet', slab(m + 0.004, x + CW - 0.004, 0.035, CH - 0.036, c1 - 0.018, c1));
    for (const s of [-1, 1]) {
      put('alu', slab(m + s * 0.05 - 0.028, m + s * 0.05 + 0.028, 0.79, 0.95, c1, c1 + 0.005));
      put('dark', slab(m + s * 0.05 - 0.014, m + s * 0.05 + 0.014, 0.815, 0.925, c1 + 0.005, c1 + 0.0065));
    }
    put('alu', tube(0.012, 0.008, m + 0.035, 0.72, c1 + 0.003, Math.PI / 2));
    put('dark', slab(m + 0.034, m + 0.036, 0.714, 0.726, c1 + 0.007, c1 + 0.0078));
    put('sheet', print(`no${i}`, 0.036, 0.018, x + 0.035, CH - 0.055, c1 + 0.001));
  });
  colliders.push({ x: cabs[0] + CW, z: (c0 + c1) / 2, hx: CW, hz: (c1 - c0) / 2, rot: 0, low: true });

  // 수납장 위: 비닐 뭉치, 종이 상자, 엎어 둔 휴지통
  const crumple = (w, h, d, x, y, z, seed) => {                      // 구겨진 비닐
    const g = new THREE.IcosahedronGeometry(0.5, 4), p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize();
      const n = Math.sin(v.x * 9 + seed) * Math.sin(v.y * 11 + seed * 2) + 0.7 * Math.sin(v.z * 17 + v.x * 13 + seed) + 0.5 * Math.sin(v.y * 29 + v.z * 23 + seed * 3);
      const k = 0.5 * (1 + 0.1 * n) / Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)) ** 0.55;
      p.setXYZ(i, v.x * k * w, Math.max(-0.5, v.y * k) * h, v.z * k * d);
    }
    g.computeVertexNormals();
    return g.translate(x, y + h / 2, z);
  };
  const b = cabs[1], zc = (c0 + c1) / 2;
  put('bag', crumple(0.5, 0.1, 0.34, b + 0.1, CH, zc, 1));
  put('bag', crumple(0.48, 0.1, 0.33, b + 0.09, CH + 0.08, zc + 0.01, 4));
  put('bag', crumple(0.47, 0.13, 0.3, b + 0.11, CH + 0.15, zc, 7));
  put('white', slab(b + 0.36, b + 0.72, CH, CH + 0.26, zc - 0.13, zc + 0.13));
  put('sheet', print('box', 0.36, 0.26, b + 0.54, CH + 0.13, zc + 0.131));
  put('bag', crumple(0.38, 0.24, 0.25, b + 0.55, CH + 0.24, zc, 11));
  put('white', new THREE.CylinderGeometry(0.115, 0.118, 0.03, 28).translate(b + 0.85, CH + 0.015, zc));
  put('bin', new THREE.CylinderGeometry(0.118, 0.105, 0.33, 28).translate(b + 0.85, CH + 0.195, zc));

  // ── 회색 플라스틱 카트 (문 옆, 유리 앞) ──
  const cart = matrix(mid0 + 0.6, 0, D + 0.42, 0, 0.1, 0), TW = 0.62, TD = 0.42;
  for (const y of [0.13, 0.48, 0.83]) {
    put('cart', part(TW, 0.018, TD, 0, y, 0), cart);
    for (const s of [-1, 1]) {
      put('cart', part(TW, 0.055, 0.016, 0, y + 0.012, s * (TD / 2 - 0.008)), cart);
      put('cart', part(0.016, 0.055, TD, s * (TW / 2 - 0.008), y + 0.012, 0), cart);
    }
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * (TW / 2 - 0.035), z = sz * (TD / 2 - 0.035);
    put('cart', tube(0.018, 0.75, x, 0.465, z), cart);
    put('alu', part(0.02, 0.05, 0.02, x, 0.095, z), cart);
    put('dark', tube(0.045, 0.026, x, 0.046, z, 0, rand() * 3, Math.PI / 2), cart);
  }
  for (const s of [-1, 1]) put('cart', tube(0.016, 0.15, -TW / 2 - 0.035, 0.9, s * 0.15, 0, 0, 0.5), cart);
  put('cart', tube(0.019, 0.33, -TW / 2 - 0.07, 0.965, 0, Math.PI / 2), cart);
  colliders.push({ x: mid0 + 0.58, z: D + 0.42, hx: TW / 2 + 0.05, hz: TD / 2, rot: 0.1, low: true });
  flush(parent);

  // ── 유리문: 왼쪽 경첩, 안쪽으로 열린다 ── (원점 = 경첩, 문짝은 +x로 뻗는다)
  const leaf = new THREE.Group(), LW = DOOR - 0.012;
  leaf.position.set(door0 + 0.006, 0, Z);
  leaf.userData.dynamic = true;
  for (const [a, b2, y0, y1] of [[0, 0.055, 0.012, HEAD - 0.008], [LW - 0.055, LW, 0.012, HEAD - 0.008], [0.055, LW - 0.055, 0.012, 0.11], [0.055, LW - 0.055, HEAD - 0.088, HEAD - 0.008]]) {
    put('steel', slab(a, b2, y0, y1, -0.02, 0.02));
  }
  glaze(0.055, LW - 0.055, 0.11, HEAD - 0.088, false, 0);
  put('sheet', print('sign', 0.31, 0.24, 0.47, 1.5, 0.006));
  put('white', pane(-0.155, 0.155, -0.12, 0.12, 0).rotateY(Math.PI).translate(0.47, 1.5, -0.002));
  for (const s of [-1, 1]) {
    put('steel', tube(0.014, 0.6, LW - 0.1, 0.98, s * 0.062));
    for (const y of [0.76, 1.2]) put('steel', tube(0.009, 0.05, LW - 0.085, y, s * 0.038, Math.PI / 2));
  }
  flush(leaf);
  parent.add(leaf);

  const shutBox = { x: door0 + DOOR / 2, z: Z, hx: DOOR / 2, hz: 0.05, rot: 0, low: true };
  colliders.push(shutBox);
  let k = 0, to = 0, sec = 1;                                         // 열린 정도 0..1
  const box = new THREE.Box3();
  // 지금 문짝이 있는 자리에 맞춰 충돌 상자와 바라보는 판정을 옮긴다 (움직이는 동안은 지나갈 수 있다)
  const settle = () => {
    const a = k * OPEN, mx = leaf.position.x + Math.cos(a) * LW / 2, mz = Z - Math.sin(a) * LW / 2;
    box.setFromCenterAndSize(new THREE.Vector3(mx, HEAD / 2, mz), new THREE.Vector3(Math.max(0.12, Math.cos(a) * LW), HEAD, Math.max(0.12, Math.sin(a) * LW)));
    const c = shutBox.world || shutBox, moving = k !== to;
    if (!moving) { const v = new THREE.Vector3(mx, 0, mz); if (shutBox.world) v.applyMatrix4(parent.matrixWorld); c.x = v.x; c.z = v.z; c.rot = (shutBox.turn || 0) + a; }
    c.hx = moving ? -1 : LW / 2; c.hz = moving ? -1 : 0.05;
  };
  settle();
  const door = {
    kind: 'swing', box, frame: parent, position: new THREE.Vector3(door0 + DOOR / 2, 1.1, Z),
    get label() { return to ? '문 닫기' : '문 열기'; },
    get opened() { return to === 1; },
    toggle(s) { if (k !== to) return false; to = 1 - to; sec = s; settle(); return true; },
    inside: (x, z) => x > L - 1 && x < see + 1 && z > D - 2.5 && z < D + 2.5,
  };
  const update = (dt) => {
    if (k === to) return;
    k = to ? Math.min(1, k + dt / sec) : Math.max(0, k - dt / sec);
    leaf.rotation.y = OPEN * k * k * (3 - 2 * k);
    if (k === to) settle();
  };
  return { colliders, interactables: [door], update };
}
