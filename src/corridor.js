import * as THREE from 'three';
import { TEX as T, part, tube, merge, matrix, boxUV } from './classroom.js';

// 복도 꾸미기: 낡은 벽·바닥·천장 재질, 벽과 바닥의 금, 빠지거나 벌어진 천장 타일, 판자로 막은 창.
// 벽 세우기와 구멍 뚫기는 school.js가 하고, 여기서는 재질과 덧붙이는 것들을 만든다.

export const WALL_W = 8, WALL_H = 2.7;      // 벽 질감 한 장이 덮는 크기 (세로는 바닥부터 천장까지)
const FLOOR_W = 6, CEIL_W = 2.4, CELL = 0.6;  // 바닥 질감 6 m (타일 1 m), 천장 질감 2.4 m (타일 0.6 m)

export function corridorMaterials() {
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.9, ...o });
  const paint = std({ map: T.corridorWallTexture() });
  paint.userData.wall = true;
  const floor = T.corridorFloorTexture(), ceiling = T.corridorCeilingTexture();
  floor.repeat.setScalar(1 / FLOOR_W);
  ceiling.repeat.setScalar(1 / CEIL_W);
  // 바닥·천장은 교실 바닥·천장과 같은 높이에 겹치므로 살짝 뒤로 밀어 교실 쪽이 보이게 한다
  const back = { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 };
  return { paint, floor: std({ map: floor, roughness: 0.62, ...back }), ceiling: std({ color: 0xa4a4a0, map: ceiling, ...back }) };
}

// 벽 상자의 질감 좌표: 세로는 바닥~천장에 꼭 맞추고, 가로는 벽이 놓인 줄마다 다른 데서 시작한다.
// (같은 줄에 이어진 벽끼리는 무늬도 이어지고, 다른 벽에서는 같은 무늬가 같은 자리에 오지 않는다)
export function wallUV(geo, cx = 0, cy = 0, cz = 0) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + cx, y = p.getY(i) + cy, z = p.getZ(i) + cz;
    if (Math.abs(n.getY(i)) > 0.5) { uv.setXY(i, x / WALL_W, z / WALL_H); continue; }
    const side = Math.abs(n.getX(i)) > Math.abs(n.getZ(i)), dir = side ? n.getX(i) : n.getZ(i);
    const h = Math.sin(Math.round((side ? x : z) * 2) * 12.9898 + (side ? 3.7 : 0) + (dir > 0 ? 1.9 : 0)) * 43758.5453;
    uv.setXY(i, (side ? -z : x) * Math.sign(dir) / WALL_W + h - Math.floor(h), 0.002 + 0.996 * y / WALL_H);
  }
  return geo;
}

// 천장에서 빠지거나 벌어진 타일을 고른다. valid(x, z, pad): 복도 안쪽인지, area: [x0, x1, z0, z1]
// 돌려주는 것: { x0, z0, x1, z1, type: 'miss' | 'gap' | 'hang' }
export function planCeiling({ area, valid, rand, wish = [] }) {
  const cells = [], out = [], at = (i, j) => [i * CELL, j * CELL];
  const ok = (x, z, w = CELL) => [[0, 0], [w, 0], [0, CELL], [w, CELL], [w / 2, CELL / 2]].every(([a, b]) => valid(x + a, z + b, 0.12));
  for (let i = Math.ceil(area[0] / CELL); i * CELL < area[1]; i++) for (let j = Math.ceil(area[2] / CELL); j * CELL < area[3]; j++) {
    const [x, z] = at(i, j);
    if (ok(x, z)) cells.push([x, z]);
  }
  const add = (x, z, type, wide) => {
    if (out.some((o) => Math.hypot(o.x0 - x, o.z0 - z) < 3.4)) return;
    const w = wide && ok(x, z, CELL * 2) ? CELL * 2 : CELL;
    out.push({ x0: x, z0: z, x1: x + w, z1: z + CELL, type });
  };
  for (const [x, z, type, wide] of wish) { const c = at(Math.round(x / CELL), Math.round(z / CELL)); if (ok(...c)) add(...c, type, wide); }
  const total = Math.round(cells.length * CELL * CELL / 24);     // 24 ㎡에 한 군데쯤
  for (let k = 0; k < 4000 && out.length < total; k++) {
    const [x, z] = cells[Math.floor(rand() * cells.length)], r = rand();
    add(x, z, r < 0.42 ? 'miss' : r < 0.8 ? 'gap' : 'hang', r < 0.12);
  }
  return { spots: out, cells };
}

// (x, z)를 덮는 천장 타일 한 칸
export const tileAt = (x, z) => { const x0 = Math.floor(x / CELL) * CELL, z0 = Math.floor(z / CELL) * CELL; return { x0, z0, x1: x0 + CELL, z1: z0 + CELL }; };

// spots: planCeiling의 결과, wired: 타일이 떨어지고 전선 두 가닥이 나온 자리, faces: 복도를 향한 벽면 { alongX, s, e, face, dir }, keepOut: 창이 있는 자리
// noHang(x, z): 머리 위로 늘어지면 안 되는 자리 (복도를 걷는 사람이 지나가는 줄)
export function buildCorridor(scene, { spots, wired = [], cells, faces, keepOut, panels, rand, Y, H, ceiling, noHang }) {
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const M = {
    ceiling,
    plenum: std({ color: 0x1d1c1a, roughness: 1 }),
    pipe: std({ color: 0x5c5a55, roughness: 0.7 }),
    dark: std({ color: 0x262626, roughness: 0.6 }),
    crumb: std({ color: 0xb7b4aa, roughness: 0.95 }),
    rubber: std({ color: 0x6b6358, roughness: 0.6 }),
    copper: std({ color: 0xc07a4a, roughness: 0.4 }),
  };
  let bare = false;                        // 떨어지는 타일 자리(falltile.js): 속만 만들고 전선·조각은 넣지 않는다 (난수는 똑같이 써서 다른 곳은 그대로)
  const bins = {}, put = (k, geo, at) => { if (bare && k !== 'plenum') return; if (at) geo.applyMatrix4(at); (bins[k] ||= []).push(geo); };
  const tile = (w, d) => boxUV(new THREE.BoxGeometry(w, 0.014, d), w, 0.014, d, 1);
  const turn = (a) => new THREE.Matrix4().makeRotationY(a);

  // 금과 얼룩: 교실의 스티커와 같은 재질
  const offset = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
  const cracks = [1, 3, 4].map((s) => std({ map: T.crackTexture(s), transparent: true, depthWrite: false, roughness: 0.9, ...offset }));
  const stain = std({ map: T.waterStainTexture(), transparent: true, depthWrite: false, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const sticker = (mat, size, x, y, z, rx, ry, sy = 1) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateZ(rand() * 6.3).scale(1, sy, 1), mat);
    m.rotation.set(rx, ry, 0, 'YXZ');
    m.position.set(x, y, z);
    m.receiveShadow = true;
    m.renderOrder = 1;
    scene.add(m);
  };
  const crack = () => cracks[Math.floor(rand() * cracks.length)];

  // ── 천장: 뚫린 자리의 어두운 속, 벌어지거나 매달린 타일, 바닥에 떨어진 조각 ──
  const y0 = Y + H + 0.013, y1 = Y + H + 0.27, ym = (y0 + y1) / 2, hh = y1 - y0;
  const inside = (w, cx, cz) => {                                  // 뚫린 자리의 어두운 속
    put('plenum', part(w, 0.02, CELL, cx, y1, cz));
    for (const s of [-1, 1]) {
      put('plenum', part(0.012, hh, CELL, cx + s * (w / 2 - 0.006), ym, cz));
      put('plenum', part(w, hh, 0.012, cx, ym, cz + s * (CELL / 2 - 0.006)));
    }
  };
  for (const o of spots) {
    bare = !!o.falling;
    const w = o.x1 - o.x0, cx = (o.x0 + o.x1) / 2, cz = (o.z0 + o.z1) / 2;
    inside(w, cx, cz);
    if (rand() < 0.6) put('pipe', tube(0.03, CELL - 0.03, cx + (rand() - 0.5) * w * 0.5, y1 - 0.06, cz, Math.PI / 2));      // 속으로 지나가는 배관
    let type = o.type;
    if (type === 'hang' && noHang(cx, cz)) type = 'gap';
    const q = Math.floor(rand() * 4) * Math.PI / 2, S = CELL - 0.012;
    if (type !== 'miss') {
      // 한쪽 모서리는 틀에 걸려 있고 반대쪽이 처졌다
      const a = type === 'gap' ? 0.07 + rand() * 0.12 : 0.5 + rand() * 0.35;
      const at = matrix(cx, Y + H + 0.004, cz).multiply(turn(q)).multiply(matrix(-S / 2, 0, 0, 0, type === 'gap' ? 0.03 : 0.05, -a));
      put('ceiling', tile(S, S).translate(S / 2, 0, 0), at);
    } else {
      if (rand() < 0.5) {                                          // 늘어진 전선
        const l = 0.18 + rand() * 0.3, dx = (rand() - 0.5) * w * 0.6, dz = (rand() - 0.5) * 0.3;
        const c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(cx + dx, y1, cz + dz), new THREE.Vector3(cx + dx + 0.03, Y + H, cz + dz), new THREE.Vector3(cx + dx + (rand() - 0.5) * 0.2, Y + H - l, cz + dz + (rand() - 0.5) * 0.15));
        put('dark', new THREE.TubeGeometry(c, 10, 0.005, 5));
      }
      if (rand() < 0.7) {                                          // 떨어져 부서진 타일
        const fx = cx + (rand() - 0.5) * 0.4, fz = cz + (rand() - 0.5) * 0.3, r = rand() * 6.3;
        put('ceiling', tile(S, S * 0.56), matrix(fx, Y + 0.011, fz, 0.02, r, 0.015));
        put('ceiling', tile(S * 0.6, S * 0.4), matrix(fx + Math.cos(r + 1.3) * 0.42, Y + 0.009, fz - Math.sin(r + 1.3) * 0.42, 0, r + 0.5, 0));
        for (let i = 0; i < 9; i++) {
          const d = 0.15 + rand() * 0.5, a = rand() * 6.3, s = 0.012 + rand() * rand() * 0.07;
          put('crumb', part(s, 0.004 + s * 0.25, s * (0.5 + rand() * 0.6), fx + Math.cos(a) * d, Y + 0.002 + s * 0.12, fz + Math.sin(a) * d, 0, rand() * 6.3, 0));
        }
      }
    }
    if (rand() < 0.55) {                                           // 둘레에 번진 물 얼룩 (이웃 타일이 복도 안일 때만)
      const s = rand() < 0.5 ? -1 : 1, x = cx + s * (w / 2 + 0.32);
      if (cells.some(([a, b]) => Math.abs(a + 0.3 - x) < 0.31 && Math.abs(b + 0.3 - cz) < 0.31)) sticker(stain, 0.62, x, Y + H - 0.004, cz, Math.PI / 2, 0);
    }
  }
  bare = false;
  // 타일은 벌써 떨어져 바닥에 깨져 있고, 전선 두 가닥이 늘어져 있다
  for (const o of wired) {
    const r = T.rng(1030 + Math.round(o.x0 * 10)), cx = (o.x0 + o.x1) / 2, cz = (o.z0 + o.z1) / 2, S = CELL - 0.012;
    inside(CELL, cx, cz);
    const V = (x, y, z) => new THREE.Vector3(cx + x, Y + H + y, cz + z - 0.1);      // -0.1: 그 사람이 지나가는 줄에서 비켜난다
    for (const [pts, thick] of [
      // 천장 속 위쪽에서 비스듬히 나와, 아래로 갈수록 제 무게로 곧게 처진다
      [[V(0.2, 0.262, 0.09), V(0.143, 0.14, 0.066), V(0.112, -0.02, 0.054), V(0.1, -0.3, 0.05), V(0.098, -0.6, 0.05)], 0.009],
      [[V(-0.19, 0.262, -0.09), V(-0.148, 0.14, -0.062), V(-0.124, 0, -0.047), V(-0.112, -0.17, -0.04), V(-0.108, -0.35, -0.04)], 0.0075],
    ]) {
      put('rubber', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, thick, 6));
      const end = pts.at(-1), out = end.clone().sub(pts.at(-2)).normalize();      // 벗겨진 끝: 구리선 세 가닥이 벌어져 있다
      for (const [a, b] of [[0.25, 0.1], [-0.3, 0.2], [0.05, -0.3]]) {
        const tip = end.clone().add(out.clone().add(new THREE.Vector3(a, 0, b)).multiplyScalar(0.04));
        put('copper', new THREE.TubeGeometry(new THREE.LineCurve3(end, tip), 1, 0.0022, 5));
      }
    }
    // 바닥: 갈라진 큰 조각 셋과 부스러기
    put('ceiling', tile(S, S * 0.52), matrix(cx + 0.04, Y + 0.011, cz - 0.05, 0.02, 0.5, 0.012));
    put('ceiling', tile(S * 0.56, S * 0.42), matrix(cx - 0.3, Y + 0.009, cz + 0.3, 0, 1.15, 0));
    put('ceiling', tile(S * 0.34, S * 0.4), matrix(cx + 0.27, Y + 0.02, cz + 0.27, 0.05, 0.15, -0.06));
    for (let i = 0; i < 26; i++) {
      const d = 0.12 + r() * 0.62, a = r() * 6.3, s = 0.008 + r() * r() * 0.06;
      put('crumb', part(s, 0.004 + s * 0.25, s * (0.5 + r() * 0.6), cx + Math.cos(a) * d, Y + 0.002 + s * 0.12, cz + 0.08 + Math.sin(a) * d, 0, r() * 6.3, 0));
    }
  }
  for (const [k, list] of Object.entries(bins)) {
    const m = new THREE.Mesh(merge(list), M[k]);
    m.castShadow = k === 'plenum' || k === 'ceiling';
    m.receiveShadow = true;
    scene.add(m);
  }

  // ── 바닥의 금 ── (12 ㎡에 하나쯤)
  for (let i = 0, n = Math.round(cells.length * CELL * CELL / 12); i < n; i++) {
    const [x, z] = cells[Math.floor(rand() * cells.length)];
    sticker(crack(), 0.6 + rand() * rand() * 1.1, x + 0.3, Y + 0.003, z + 0.3, -Math.PI / 2, 0);
  }
  // ── 벽의 금 ── 간격과 높이, 크기를 제각각으로
  for (const f of faces) {
    for (let u = f.s + 0.3 + rand() * 2; ;) {
      const size = 0.6 + rand() * 0.95, sy = 0.8 + rand() * 0.5, half = size * 0.62, hv = half * sy;
      if (u + half * 2 > f.e) break;
      const c = u + half, y = Math.min(H - hv, Math.max(0.08 + hv, 0.4 + rand() * 2.1));
      const hit = keepOut.some((k) => k.alongX === f.alongX && Math.abs(k.face - f.face) < 0.3 && c + half > k.s && c - half < k.e && y + hv > k.y0 && y - hv < k.y1);
      const v = f.face + f.dir * 0.004;
      if (!hit && f.gone) { crack(); rand(); }           // 창이 들어서서 없어진 벽: 난수만 똑같이 써서 다른 곳의 금은 그대로 둔다
      else if (!hit) sticker(crack(), size, f.alongX ? c : v, Y + y, f.alongX ? v : c, 0, f.alongX ? (f.dir > 0 ? 0 : Math.PI) : f.dir * Math.PI / 2, sy);
      u = c + half + 0.4 + rand() * rand() * 5;
    }
  }
  // ── 교실 칸막이 아래쪽 벽 (복도 쪽 면) ── panels: 교실마다 at(u) = 월드 좌표 { x, z }, ry. us: 금이 갈 자리들 (교실보다 긴 칸막이)
  for (const p of panels) {
    for (const u of p.us?.(rand) || [-1.9 + rand() * 1.4, 0.5 + rand() * 1.4]) {
      if (rand() < 0.25) continue;
      const { x, z } = p.at(u);
      sticker(crack(), 0.5 + rand() * 0.12, x, Y + 0.44 + rand() * 0.06, z, 0, p.ry);
    }
  }
}

// 판자로 막은 창: 1-11 창과 같은 틀·돌 창턱·엇갈린 판자·안전봉 두 줄.
// 원점 = 벽 안쪽 면의 바닥, +z = 복도 쪽. 벽에는 폭 w, 높이 y0~y1의 구멍이 뚫려 있다
export function buildBoardedWindow(parent, { w, y0, y1, depth, wood, rand }) {
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const M = {
    wood,
    stone: std({ map: T.terrazzoTexture(), color: 0x9a948a, roughness: 0.4 }),
    night: std({ color: 0x0b0f16, roughness: 0.1, metalness: 0.4, emissive: 0x16243a, emissiveIntensity: 0.12 }),   // 어두운 유리: 판자 틈으로 밤하늘이 겨우 보인다
    alu: std({ color: 0xa8aaa8, metalness: 0.6, roughness: 0.5 }),
    dark: std({ color: 0x262626, roughness: 0.6 }),
  };
  const planks = [111, 113].map((s) => std({ map: T.plankTexture(s), roughness: 0.85 }));
  const add = (geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m; };
  const slab = (x0, x1, a, b, z0, z1, mat) => add(boxUV(new THREE.BoxGeometry(x1 - x0, b - a, z1 - z0), x1 - x0, b - a, z1 - z0, 1).translate((x0 + x1) / 2, (a + b) / 2, (z0 + z1) / 2), mat);
  const L = -w / 2, R = w / 2, f0 = -Math.min(0.16, depth - 0.02), f1 = -0.04;
  slab(L, R, y0, y1, -depth, f0 + 0.01, M.night).castShadow = false;
  slab(L - 0.05, R + 0.05, y0 - 0.04, y0 + 0.002, -0.02, 0.13, M.stone);
  slab(L, R, y0 - 0.001, y0 + 0.002, -depth, 0, M.stone);
  slab(L, R, y0, y0 + 0.06, f0, f1, M.wood); slab(L, R, y1 - 0.06, y1, f0, f1, M.wood);
  for (let k = 0; k <= 3; k++) { const x = L + 0.03 + (w - 0.06) * k / 3; slab(x - 0.035, x + 0.035, y0, y1, f0, f1, M.wood); }
  slab(L, R, 1.62, 1.66, f0, f1, M.wood);
  const nails = [];
  const plank = (len, h, x, y, z, tilt) => {
    const at = matrix(x, y, z, 0, 0, tilt);
    add(new THREE.BoxGeometry(len, h, 0.025).applyMatrix4(at), planks[Math.floor(rand() * 2)]);
    for (const e of [-1, 1]) for (const dy of [-0.25, 0.25]) if (rand() > 0.12) nails.push(tube(0.007, 0.008, e * (len / 2 - 0.05 - rand() * 0.04), dy * h, 0.014, Math.PI / 2).applyMatrix4(at));
  };
  let y = y0 + 0.02;
  for (let k = 0; y < y1 - 0.08; k++) {
    const h = 0.14 + rand() * 0.07;
    if (k === 4) {                                                 // 한쪽 못만 남아 비스듬히 늘어진 판자
      const len = w + 0.1, th = -0.3;
      plank(len, h, L - 0.06 + Math.cos(th) * len / 2, y + h / 2 + Math.sin(th) * len / 2, 0.042, th);
    } else if (k !== 2) plank(w + 0.2 + rand() * 0.14, h, (rand() - 0.5) * 0.1, y + h / 2, 0.0125, (rand() - 0.5) * 0.05);
    y += h + 0.03 + rand() * 0.07;
  }
  plank(Math.hypot(w, y1 - y0) * 0.9, 0.16, 0.05, (y0 + y1) / 2 + 0.03, 0.0675, Math.atan2(y1 - y0, w) * 0.85);    // 덧댄 대각선 판자
  add(merge(nails), M.dark, false);
  for (const by of [1.12, 1.33]) {                                  // 안전봉 두 줄
    add(tube(0.016, w + 0.3, 0, by, 0.12, 0, 0, Math.PI / 2), M.alu);
    for (const x of [L - 0.1, R + 0.1]) slab(x - 0.015, x + 0.015, by - 0.015, by + 0.015, 0, 0.12, M.alu);
  }
}
