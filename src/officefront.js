import * as THREE from 'three';
import { TEX as T, part, tube, merge, matrix } from './classroom.js';
import { FRONT_SHEET, CABINET_SHEET } from './textures.js';
import { P, DOOR, HEAD, RAIL, SEE, glassKit, glassDoor } from './glasskit.js';
import { wallUV } from './corridor.js';
import { tornPlane } from './torn.js';
import { SparkShower } from './lamps.js';

// 교무실 앞면 (복도 쪽): 스테인리스 틀에 유리를 끼운 벽과 유리문. 실제 교무실 사진을 보고 만들었다.
// 맵의 방에 "front": "glass"가 있으면 school.js가 그 벽을 비우고 이걸 세운다.
//
// 좌표는 office.js와 같다 (원점 = 안쪽 벽 가운데, +z = 복도 쪽). 복도에서 볼 때 왼쪽이 -x다.
// 오래 버려진 모습: 유리는 깨져 파편이 바닥에 흩어졌고, 카트는 넘어졌고, 복사용지는 찢어져 떨어졌다.
//   [문 1 m][안이 보이는 유리 0.6 m][유리 뒤에 두께 30 cm 벽 …………………]  그 앞 복도에 카트와 수납장 두 개

export function buildOfficeFront(parent, { W, D, H, wall, skirting }) {
  const L = -W / 2, R = W / 2, Z = D + 0.05;                        // Z = 유리 면
  const rand = T.rng(52), colliders = [];
  const { put, flush, slab, pane, print, glaze, shatter, chunk, spill } = glassKit({ Z, wall, skirting, rand });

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
  // 아래 줄은 멀쩡하고, 가운데 줄은 크게 깨졌고, 오른쪽 위 창은 금만 갔다
  glaze(mid0, see, ...rows[0], false); glaze(see, mid1, ...rows[0], true); glaze(right0, right1, ...rows[0], true);
  glaze(mid0, see, ...rows[2], false); glaze(see, mid1, ...rows[2], true);
  shatter(mid0, mid1, ...rows[1], [mid0 + 0.7, 1.62], { spokes: 15, hole: 0.36, seed: 5, regions: [[mid0, see, false], [see, mid1, true]] });
  shatter(right0, right1, ...rows[1], [right0 + 0.62, 1.72], { spokes: 13, hole: 0.2, seed: 23, regions: [[right0, right1, true]] });
  shatter(right0, right1, ...rows[2], [right1 - 0.4, 2.3], { spokes: 9, hole: 0, seed: 31, regions: [[right0, right1, true]] });
  spill(mid0 + 0.05, mid0 + 1.35, D + 0.14, D + 1.25, 20, 75);        // 복도 쪽
  spill(mid0 + 0.05, see - 0.05, D - 0.7, D - 0.05, 6, 26);           // 교무실 안쪽
  spill(door1 - 0.55, door1, D - 0.6, D - 0.1, 3, 22);                // 유리문 구멍 아래
  spill(right0 + 0.2, right1, D + 0.81, D + 1.06, 3, 22);              // 수납장 앞
  for (const [x, s, t] of [[mid0 + 0.22, 0.42, 1.2], [mid0 + 1.05, 0.34, 1.9]]) {      // 틀에 기대선 큰 조각
    chunk(s, matrix(x, s * 0.42, D + 0.14, -0.2, 0, 0).multiply(new THREE.Matrix4().makeRotationZ(t)), false);
  }
  put('sheet', print('paper', 0.24, 0.42, mid0 + 0.25, 1.22, Z + 0.004, 'notice'));
  put('white', tornPlane(0.24, 0.42, 'notice', true).translate(mid0 + 0.25, 1.22, Z - 0.003));
  // ── 유리 뒤의 벽 (두께 30 cm) ──
  const w0 = D - 0.255, w1 = D + 0.045;
  put('wall', wallUV(new THREE.BoxGeometry(R - see, H, w1 - w0).translate((see + R) / 2, H / 2, (w0 + w1) / 2)));
  put('skirting', slab(see - 0.012, R, 0, 0.1, w0 - 0.012, D - 0.002));
  colliders.push({ x: (see + R) / 2, z: (w0 + D + 0.1) / 2, hx: (R - see) / 2, hz: (D + 0.1 - w0) / 2, rot: 0 });
  // 안이 보이는 유리: low = 손전등 빛과 눈길이 지나간다
  colliders.push({ x: (door1 + see) / 2, z: Z, hx: (see - door1) / 2, hz: 0.06, rot: 0, low: true }, { x: L + P / 2, z: Z, hx: P / 2, hz: 0.06, rot: 0 });
  const sparkAt = new THREE.Vector3();                                // 끊어진 전선 끝: 여기서 가끔 약하게 '파직'
  // 도어락 (문 오른쪽 기둥): 부서져서 아래 나사가 빠지고, 전선에 기울어진 채 매달려 있다
  {
    const x = door1 + P / 2, y = 1.44, z = D + 0.1;
    put('alu', slab(x - 0.021, x + 0.021, y - 0.085, y + 0.085, z, z + 0.004));               // 기둥에 남은 받침판
    put('dark', slab(x - 0.011, x + 0.011, y - 0.03, y + 0.04, z + 0.004, z + 0.0055));        // 뜯긴 구멍
    for (const s of [-1, 1]) put('dark', tube(0.004, 0.004, x, y + s * 0.068, z + 0.005, Math.PI / 2));
    const hang = matrix(x + 0.045, y - 0.185, z + 0.03, 0.12, 0.1, 0.52);                        // 매달린 몸통
    sparkAt.set(0, 0.095, 0.004).applyMatrix4(hang);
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

  // ── 복도에 놓인 낡은 수납장 두 개 ──
  const CW = 0.98, CH = 1.05, c0 = D + 0.13, c1 = D + 0.76;
  const cabs = [right1 + 0.03 - CW * 2, right1 + 0.03 - CW];
  const worn = (name, w, h) => {                                      // 낡은 판 한 면 (가운데가 원점)
    const [sx, sy, sw, sh] = CABINET_SHEET.cells[name], g = pane(-w / 2, w / 2, -h / 2, h / 2, 0), uv = g.attributes.uv;
    for (let i = 0; i < 4; i++) uv.setXY(i, (sx + 1 + uv.getX(i) * (sw - 2)) / CABINET_SHEET.w, 1 - (sy + 1 + (1 - uv.getY(i)) * (sh - 2)) / CABINET_SHEET.h);
    return g;
  };
  cabs.forEach((x, i) => {
    const m = x + CW / 2, open = i === 0;                             // 왼쪽 수납장의 왼쪽 문은 경첩이 빠져 벌어져 있다
    put('dark', slab(open ? m : x + 0.004, x + CW - 0.004, 0.02, CH - 0.03, c0, c1 - 0.02));
    if (open) {                                                        // 속: 뒤판, 바닥, 기운 선반, 남은 서류철
      put('dark', slab(x + 0.004, m, 0.02, CH - 0.03, c0, c0 + 0.012));
      put('dark', slab(x + 0.004, m, 0.02, 0.05, c0, c1 - 0.02));
      put('cabinet', part(CW / 2 - 0.03, 0.016, c1 - c0 - 0.06, x + CW / 4 + 0.005, 0.5, (c0 + c1) / 2 - 0.01, 0, 0, -0.13));
      for (let f = 0; f < 5; f++) put(['white', 'bin', 'cart'][f % 3], part(0.035, 0.29, 0.22, x + 0.17 + f * 0.045, 0.2, c0 + 0.19, 0, 0, f > 2 ? 0.28 : 0.03));
    }
    for (const [a, b] of [[x + 0.002, x + 0.02], [x + CW - 0.02, x + CW - 0.002]]) put('cabinet', slab(a, b, 0, CH - 0.03, c0, c1 - 0.018));
    if (open) put('worn', worn('side', c1 - c0 - 0.018, CH - 0.03).rotateY(-Math.PI / 2).translate(x - 0.001, (CH - 0.03) / 2, (c0 + c1) / 2 - 0.009));
    put('edge', slab(x, x + CW, CH - 0.03, CH, c0 - 0.01, c1 + 0.008));
    put('worn', worn(`top${i}`, CW - 0.004, c1 - c0 + 0.014).rotateX(-Math.PI / 2).translate(m, CH + 0.003, (c0 + c1) / 2));
    for (const s of [-1, 1]) {                                        // 문짝: 원점 = 경첩 쪽 아래 모서리
      const w = CW / 2 - 0.008, h = CH - 0.071, loose = open && s < 0, d = -s;
      const at = matrix(m + s * (CW / 2 - 0.004), 0.035, c1 - 0.018, 0, loose ? -0.62 : 0, 0);
      if (loose) at.multiply(new THREE.Matrix4().makeRotationZ(-0.045)).multiply(new THREE.Matrix4().makeTranslation(0, 0.012, 0));
      put('cabinet', part(w, h, 0.017, d * w / 2, h / 2, 0.0085), at);
      put('worn', worn(`d${i * 2 + (s > 0 ? 1 : 0)}`, w, h).translate(d * w / 2, h / 2, 0.019), at);
      const hx = d * (w - 0.046), drop = i === 1 && s > 0;             // 오른쪽 끝 손잡이는 나사가 빠져 돌아가 있다
      const grip = at.clone().multiply(matrix(hx, 0.835, 0.019, 0, 0, drop ? 0.5 : 0));
      put('alu', part(0.056, 0.16, 0.005, 0, 0, 0.0025), grip);
      put('dark', part(0.028, 0.11, 0.0015, 0, 0, 0.0058), grip);
      if (s > 0) {
        put('alu', tube(0.012, 0.008, hx - 0.015, 0.685, 0.021, Math.PI / 2), at);
        put('dark', part(0.002, 0.012, 0.0008, hx - 0.015, 0.685, 0.0254), at);
      } else put('sheet', print(`no${i}`, 0.036, 0.018, 0.031, h - 0.02, 0.021), at);
    }
  });
  colliders.push({ x: cabs[0] + CW, z: (c0 + c1) / 2, hx: CW, hz: (c1 - c0) / 2, rot: 0, low: true });

  // ── 종이: 몇 묶음은 수납장 위에 그대로, 나머지는 찢어진 채 바닥에 ──
  const pile = (n, at, mess) => {                                      // 흐트러진 A4 더미
    for (let i = 0; i < n; i++) {
      const k = mess * (0.3 + i / n), g = at.clone().multiply(matrix((rand() - 0.5) * 0.05 * k, 0.006 + i * 0.011, (rand() - 0.5) * 0.05 * k, 0, (rand() - 0.5) * 0.3 * k, 0));
      put('white', part(0.21, 0.0095, 0.297, 0, 0, 0), g);
    }
  };
  const torn = (x, z, { y = 0.004, ry = rand() * 6.3, keep = 0.35 + rand() * 0.5, seed = rand() * 99 } = {}) => {       // 찢어진 종이 한 장: 한쪽 끝이 들쭉날쭉하고 살짝 말렸다
    const N = 12, w = 0.21, l = 0.297, rnd = T.rng(1 + Math.floor(seed * 1000)), slope = (rnd() - 0.5) * 0.45, curl = 0.1 + rnd() * 0.35;
    const v = [], uv = [], [sx, sy, sw, sh] = FRONT_SHEET.cells.sheet, S = FRONT_SHEET.size;
    const end = Array.from({ length: N + 1 }, (_, i) => Math.min(1, Math.max(0.1, keep + slope * (i / N - 0.5) + (rnd() - 0.5) * 0.09)));
    const P = (i, t) => {
      const a = i / N, b = t * end[i], px = (a - 0.5) * w, pz = (b - keep / 2) * l;
      v.push(px, curl * (px * px * 1.5 + Math.max(0, b - 0.4 * keep) ** 2 * 0.16), pz);
      uv.push((sx + 1 + a * (sw - 2)) / S, 1 - (sy + 1 + b * (sh - 2)) / S);
    };
    for (let i = 0; i < N; i++) for (let j = 0; j < 5; j++) for (const [a, b] of [[0, 0], [0, 1], [1, 0], [1, 0], [0, 1], [1, 1]]) P(i + a, (j + b) / 5);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    put('sheet', g, matrix(x, y, z, 0, ry, 0));
  };
  const ball = (r, x, z, seed) => {                                    // 구겨 던진 종이
    const g = new THREE.IcosahedronGeometry(r, 3), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [a, b, c] = [p.getX(i) / r, p.getY(i) / r, p.getZ(i) / r], k = 1 + 0.16 * Math.sin(a * 7 + seed) * Math.sin(b * 9 + seed * 2) + 0.12 * Math.sin(c * 13 + a * 5 + seed);
      p.setXYZ(i, a * k * r, b * k * r * 0.85, c * k * r);
    }
    g.computeVertexNormals();
    put('white', g.translate(x, r * 0.8, z));
  };
  const b = cabs[1], zc = (c0 + c1) / 2;
  pile(16, matrix(b - 0.1, CH + 0.002, zc, 0, Math.PI / 2 + 0.06, 0), 0.7);
  pile(9, matrix(b + 0.17, CH + 0.002, zc + 0.01, 0, 0.12, 0), 1.2);
  put('white', slab(b + 0.36, b + 0.72, CH, CH + 0.26, zc - 0.13, zc + 0.13));
  put('sheet', print('box', 0.36, 0.26, b + 0.54, CH + 0.13, zc + 0.131));
  pile(6, matrix(b + 0.55, CH + 0.26, zc, 0, Math.PI / 2 - 0.15, 0), 1.3);
  torn(b - 0.32, c1 - 0.05, { y: CH + 0.004, ry: 0.5, keep: 0.6, seed: 3 });
  put('white', new THREE.CylinderGeometry(0.115, 0.118, 0.03, 28).translate(b + 0.85, CH + 0.015, zc));
  put('bin', new THREE.CylinderGeometry(0.118, 0.105, 0.33, 28).translate(b + 0.85, CH + 0.195, zc));
  // 떨어져 옆구리가 터진 복사용지 상자 (인쇄면이 위를 본다)
  const bx = b + 0.12, bz = c1 + 0.42, drop = matrix(bx, 0.13, bz, 0, 0.38, 0);
  for (const [w, h, d, x, y, z, rz] of [[0.36, 0.008, 0.26, 0, -0.126, 0, 0], [0.36, 0.26, 0.008, 0, 0, -0.126, 0], [0.36, 0.26, 0.008, 0, 0, 0.126, 0], [0.008, 0.26, 0.26, 0.176, 0, 0, 0], [0.24, 0.008, 0.26, 0.06, 0.126, 0, 0], [0.13, 0.006, 0.24, -0.235, -0.1, 0, 0.32]]) {
    put('white', part(w, h, d, x, y, z, 0, 0, rz), drop);
  }
  put('sheet', print('box', 0.36, 0.26, 0, 0, 0.1305), drop);
  put('dark', part(0.004, 0.24, 0.24, 0.0, 0, 0), drop);
  pile(13, drop.clone().multiply(matrix(-0.1, -0.12, 0, 0, Math.PI / 2, 0)), 0.5);
  for (let i = 0; i < 9; i++) pile(1, matrix(bx - 0.3 - i * 0.035, 0.001 + (8 - i) * 0.0022, bz + 0.1 + i * 0.012, 0, 1.2 + i * 0.09, 0), 0.4);
  colliders.push({ x: bx, z: bz, hx: 0.19, hz: 0.14, rot: 0.38, low: true });
  // 찢어진 종이들
  for (const [x, z] of [[-0.95, 0.3], [-0.72, 0.62], [-0.5, 0.2], [-0.42, 0.78], [-0.2, 0.75], [0.45, 0.3], [0.62, 0.62], [0.8, 0.2], [0.3, 0.85], [-1.35, 0.75], [-1.2, 1.0], [-0.05, 1.1], [0.72, 1.0], [-1.75, 1.05]]) {
    torn(b + x + (rand() - 0.5) * 0.08, c1 + z, { y: 0.004 + rand() * 0.004 });
  }
  ball(0.045, b + 0.5, c1 + 0.14, 2); ball(0.038, b - 0.28, c1 + 0.95, 5); ball(0.05, b - 1.05, c1 + 0.72, 8);

  // ── 넘어진 회색 플라스틱 카트 (유리 앞): 옆으로 누웠고 바퀴 하나가 빠져 굴러갔다 ──
  const TW = 0.62, TD = 0.42, yaw = 1.02, qx = mid0 + 0.4, qz = D + 0.42;
  const cart = matrix(qx, TD / 2 + 0.002, qz, 0, yaw, 0).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
  for (const y of [0.13, 0.48, 0.83]) {
    put('cart', part(TW, 0.018, TD, 0, y, 0), cart);
    for (const s of [-1, 1]) {
      put('cart', part(TW, 0.055, 0.016, 0, y + 0.012, s * (TD / 2 - 0.008)), cart);
      put('cart', part(0.016, 0.055, TD, s * (TW / 2 - 0.008), y + 0.012, 0), cart);
    }
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * (TW / 2 - 0.035), z = sz * (TD / 2 - 0.045);
    put('cart', tube(0.018, 0.75, x, 0.465, z), cart);
    put('alu', part(0.02, 0.05, 0.02, x, 0.095, z), cart);
    if (sx > 0 && sz < 0) continue;
    put('dark', tube(0.045, 0.026, x, 0.046, z, 0, rand() * 3, Math.PI / 2), cart);
  }
  put('dark', tube(0.045, 0.026, qx - 0.5, 0.013, qz + 0.62));          // 빠진 바퀴
  put('alu', tube(0.012, 0.03, qx - 0.5, 0.015, qz + 0.62));
  for (const s of [-1, 1]) put('cart', tube(0.016, 0.15, -TW / 2 - 0.035, 0.9, s * 0.15, 0, 0, 0.5), cart);
  put('cart', tube(0.019, 0.33, -TW / 2 - 0.07, 0.965, 0, Math.PI / 2), cart);
  // 누운 카트가 바닥에서 차지하는 자리 (카트의 높이 방향이 바닥을 따라 눕는다)
  colliders.push({ x: qx + Math.sin(yaw) * 0.46, z: qz + Math.cos(yaw) * 0.46, hx: TW / 2 + 0.03, hz: 0.46, rot: yaw, low: true });
  flush(parent);

  const { door, update: swing } = glassDoor({ put, flush, slab, pane, print, shatter }, parent, colliders, { door0, D, Z });
  // ── 도어락 스파크: 몇 초에 한 번, 아주 약하게 ── (조명을 새로 켜지 않는다: 빛 개수가 바뀌면 셰이더를 다시 만든다)
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.sparkTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, fog: false }));
  glow.position.copy(sparkAt).z += 0.012;
  glow.userData.dynamic = true;
  glow.visible = false;
  parent.add(glow);
  const shower = new SparkShower(parent, 0.4);
  shower.points.userData.dynamic = true;
  let wait = 2, flashes = 0, blink = 0, lit = false;
  const spark = (dt, env) => {
    if (!env) return;
    wait -= dt;
    if (wait <= 0 && !flashes) {
      flashes = 2 + Math.floor(Math.random() * 3);
      wait = 2.2 + Math.random() * 5.5;
      env.sound(parent.localToWorld(sparkAt.clone()), 0.35);
    }
    if (flashes && (blink -= dt) <= 0) {
      lit = !lit;
      blink = lit ? 0.03 + Math.random() * 0.04 : 0.03 + Math.random() * 0.09;
      if (lit) shower.emit(glow.position, 2 + Math.floor(Math.random() * 3), { force: 0.45, drop: sparkAt.y - 0.01 });
      else flashes--;
      glow.visible = lit;
      glow.material.opacity = 0.35 + Math.random() * 0.3;
      glow.material.color.setScalar(1.1 * env.gain);
      glow.scale.setScalar(0.07 + Math.random() * 0.08);
    }
    shower.points.visible = shower.alive > 0;
    shower.update(dt, env.gain * 0.6, env.px);
  };
  const update = (dt, env) => {
    spark(dt, env);
    swing(dt);
  };
  const shards = [{ x: mid0 + 0.7, z: D + 0.7, r: 0.7 }, { x: mid0 + 0.32, z: D - 0.38, r: 0.4 }, { x: door1 - 0.28, z: D - 0.35, r: 0.3 }];   // 밟으면 '자글'
  return { colliders, interactables: [door], update, shards };
}
