import * as THREE from 'three';
import { TEX as T, part, tube, matrix, boxUV } from './classroom.js';
import { wallUV } from './corridor.js';
import { hallWork } from './hallwork.js';
import { railWindow } from './railwindow.js';
import { steelMirror } from './mirror.js';

// 4층 홈베이스와 그 둘레: 서쪽 통로와 세면실, 꺾인 골목, 방화 셔터와 비상문, 엘리베이터 앞, 중앙 계단. 실제 사진을 보고 만들었다 (크리스마스 장식은 뺐다).
//   홈베이스  동·남·서쪽을 낮은 흰 사물함과 뿌연 칸막이가 두르고 북쪽은 트였다. 안에는 칸막이를 따라 독서실 책상, 가운데에 등을 맞댄 6자리
//   서쪽      검은 타일 통로, 문 없는 세면실, 노란 테이프가 붙은 골목(들어가서 남쪽으로 꺾이고 막혔다)
//   중앙 계단 셔터가 내려와 있을 때는 그리지 않는다. 올라갈 수는 없다
// 좌표는 세계 좌표 (층 바닥이 y = 0). 벽을 다룰 때만 at()으로 그 벽의 좌표계를 쓴다
const NONE = new THREE.Matrix4();
const south = (z) => matrix(0, 0, z), north = (z) => matrix(0, 0, z, 0, Math.PI, 0);            // 그쪽을 바라보는 면. x = 세계 x, x = -세계 x
const east = (x) => matrix(x, 0, 0, 0, Math.PI / 2, 0), west = (x) => matrix(x, 0, 0, 0, -Math.PI / 2, 0);      // x = -세계 z, x = 세계 z

// 맵에서 정해진 자리들 (세계 좌표). school.js가 바닥과 천장, 바깥벽을 뚫을 때도 쓴다
export const homePlan = (S) => ({
  wash: { x: 32.72 * S, z0: 52.55, z1: 53.75, y0: 1.16, y1: 2.62 },                              // 세면실 창
  stairs: { x0: 60.93, x1: 67.31, z0: 48.15, z1: 53.29, mid: 50.6 },                             // mid: 내려가는 쪽(북)이 끝나는 곳
});

export function buildHomeBase(scene, { scale: S, Y, CH, T: OUT, wall, wood, skirting, colliders, interactables, shards, barrier, shutter }) {
  const rand = T.rng(6500), plan = homePlan(S), ST = plan.stairs;
  const K = hallWork(scene, { Y, CH, rand, names: ['학생자치실'], zones: ['home', 'stairs'], zoneAt: (x, z) => (x > 58.02 && z < 53.31 ? 1 : 0), wall, wood, skirting, colliders, interactables });
  const { M, std, at, put, slab, old, pane, block, crack, cracks, base, cell, locker, beige, two, face, paint, print, rod } = K;
  M.lift = std({ map: T.homeSheetTexture(), metalness: 0.6, roughness: 0.2 });
  const home = (geo, name, m) => put('home', cell(geo, name), m), flat = (geo, name, m) => put('homeFront', cell(geo, name), m);
  const white = (i) => `w${(i * 7 + Math.floor(rand() * 3)) % 3}`;
  const floorCell = (name, x0, x1, z0, z1, turn = 0) => {                              // 바닥에 붙은 것
    const w = x1 - x0, d = z1 - z0, side = Math.abs(Math.sin(turn)) > 0.5;
    flat(new THREE.PlaneGeometry(side ? d : w, side ? w : d).rotateX(-Math.PI / 2).rotateY(turn).translate((x0 + x1) / 2, 0.006, (z0 + z1) / 2), name);
  };
  const solid = (x0, x1, z0, z1, foot = true) => {                                     // 벽 덩어리
    old('wall', slab(x0, x1, 0, CH, z0, z1)); block(x0, x1, z0, z1);
    if (foot) put('skirting', slab(x0 - 0.012, x1 + 0.012, 0, 0.1, z0 - 0.012, z1 + 0.012));
  };
  const blackFloor = (x0, x1, z0, z1) => { const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0.004, (z0 + z1) / 2), p = g.attributes.position; for (let i = 0; i < 4; i++) g.attributes.uv.setXY(i, p.getX(i) / 1.6, p.getZ(i) / 1.6); put('black', g); };
  const LOW = 0.96, DP = 0.45;

  // ── 서쪽 통로의 벽: 골목, 세면실, 막힌 방 ──
  const wx = 43.878, wi = wx - 0.2, nz = 48.06, ww = plan.wash.x + OUT;                 // 통로 쪽 벽면, 안쪽 면, 홈베이스 북쪽 벽, 세면실 서쪽 벽
  solid(42.24, wx, nz + 0.08, 48.53); solid(wx, 44.4, nz, 48.53);                      // 골목 북쪽 벽과 모서리 기둥
  solid(42.24, 42.44, 48.53, 51.7);                                                    // 골목 서쪽 벽
  // 달아나는 길에 사물함과 같이 통로로 넘어지는 벽 (wallfall.js): 사물함 뒤(z0 남쪽)와, 거기 이어진 골목·세면실 사이 벽의 끝(x0 동쪽). 이 부분은 따로 모아 둔다
  const F = { wx, wi, z0: 50.8, z1: 52.72, x0: 41.8, za: 51.7, zb: 51.9, stay: { x: 42.74, z: 51.2 }, wall: [], gone: [] }, loose = (fn) => F.wall.push(...K.grab(fn));
  old('wall', slab(ww, F.x0, 0, CH, F.za, F.zb)); old('wall', slab(wi, wx, 0, CH, 50.06, F.z0)); put('skirting', slab(wi - 0.012, wx + 0.012, 0, 0.1, 50.06 - 0.012, F.z1 + 0.012));
  loose(() => { old('wall', slab(F.x0, wi, 0, CH, F.za, F.zb)); old('wall', slab(wi, wx, 0, CH, F.z0, F.z1)); });
  block(ww, F.stay.x, F.za, F.zb); block(wi, wx, 50.06, F.stay.z); F.gone.push(block(F.stay.x, wi, F.za, F.zb), block(wi, wx, F.stay.z, F.z1));
  solid(wi, wx, 54.08, 56.45); solid(ww, wi, 54.35, 54.55, false); solid(ww, wx, 56.45, 56.65);
  solid(wx, 44.43, 56.08, 56.65);                                                      // 남쪽 모서리 기둥
  put('steel', slab(wi - 0.015, wx + 0.015, 0, CH, 54.04, 54.12)); loose(() => put('steel', slab(wi - 0.015, wx + 0.015, 0, CH, 52.68, 52.76)));      // 세면실 입구의 스테인리스
  for (const [k, geo] of K.grab(() => face(wx, 52.68, wx, 50.06, false))) {
    if (k === 'paint') { at(east(wx)); const strip = (a, b) => old('paint', new THREE.PlaneGeometry(b - a, CH).translate((a + b) / 2, CH / 2, K.SKIN)); strip(-F.z0, -50.06); loose(() => strip(-52.68, -F.z0)); at(NONE); }
    else if (k !== 'skirting' && geo.boundingBox.max.z > F.z0 + 0.1) F.wall.push([k, geo]);
    else put(k, geo);
  }
  face(44.4, nz, 52.94, nz, false);                 // 파랑 / 흰 줄 / 회색으로 칠한 벽
  at(east(wx)); cracks(-56.05, -54.1, 0, 1.0, CH);
  at(NONE);
  blackFloor(wx, 45.2, 48.53, 56.65); blackFloor(51.9, 52.94, 48.5, 50.12);

  // 골목: 들어가서 왼쪽(남쪽)으로 꺾인다
  floorCell('hazard', wx - 0.16, wx - 0.05, 48.98, 50.0, Math.PI / 2);
  at(south(48.53)); locker(42.46, 43.1, 0.006, DP, 1.72, 0.32, 2, two);
  at(east(42.44)); cracks(-51.6, -49.05, 0);
  at(north(51.7)); loose(() => crack(-43.0, 1.5, 0, 1.0));
  at(NONE);
  put('sheet', paint(part(0.2, 0.002, 0.145, 42.95, 0.006, 51.1, 0, 0.7), 'white'));

  // ── 세면실 ──
  const tiles = (a, b, y0 = 0, y1 = CH) => { const g = new THREE.PlaneGeometry(b - a, y1 - y0).translate((a + b) / 2, (y0 + y1) / 2, 0.006), p = g.attributes.position; for (let i = 0; i < 4; i++) g.attributes.uv.setXY(i, p.getX(i) / 2.4, p.getY(i) / 2.4); put('tile', g); };
  at(south(51.9)); tiles(ww, F.x0); loose(() => tiles(F.x0, wi)); crack(40.3, 2.0, 0.008, 0.8);
  at(north(54.35)); tiles(-wi, -ww);
  at(west(wi)); loose(() => tiles(51.9, 52.68)); tiles(54.12, 54.35);
  at(east(ww));
  { const { z0, z1, y0, y1 } = plan.wash; tiles(-54.35, -z1); tiles(-z0, -51.9); tiles(-z1, -z0, 0, y0); tiles(-z1, -z0, y1, CH); railWindow(put, { L: -z1, R: -z0, y0, y1, depth: OUT, pairs: 1, upper: true, cracks: [[1, false, 0.6, 1.2]], boards: 77 }); }
  at(south(51.9));
  {                                                                                 // 긴 스테인리스 세면대
    const a = 39.05, b = 42.55, d = 0.55, st = (...q) => put('steel', slab(...q));
    st(a, b, 0.07, 0.8, d - 0.03, d); st(a, a + 0.02, 0.07, 0.86, 0.01, d); st(b - 0.02, b, 0.07, 0.86, 0.01, d); st(a, b, 0.8, 0.86, d - 0.06, d + 0.015);
    st(a, b, 0.8, 0.9, 0.01, 0.12); st(a, b, 0.62, 0.64, 0.1, d - 0.03); st(a, b, 0.9, 1.24, 0.008, 0.022); st(a, b, 0.62, 0.82, 0.1, 0.12);
    for (let u = a + 0.7; u < b - 0.2; u += 0.7) put('dark', slab(u - 0.003, u + 0.003, 0.08, 0.8, d, d + 0.002));
    for (let i = 0; i < 7; i++) {                                                      // 수도꼭지: 둘은 떨어져 나갔다
      const u = a + 0.25 + i * 0.5;
      put('dark', tube(0.03, 0.004, u, 0.642, 0.32));
      put('alu', tube(0.032, 0.02, u, 1.05, 0.03, Math.PI / 2));
      if (i === 2 || i === 5) { put('dark', tube(0.016, 0.004, u, 1.05, 0.042, Math.PI / 2)); continue; }
      put('alu', tube(0.022, 0.09, u, 1.05, 0.075, Math.PI / 2)); put('alu', rod([u, 1.05, 0.1], [u, 1.0, 0.24], 0.011)); put('alu', part(0.02, 0.012, 0.1, u, 1.09, 0.12, -0.35, i === 3 ? 0.9 : 0));
    }
    block(a, b, 0, d + 0.02, true);
  }
  at(north(54.35)); locker(-42.0, -39.28, 0.012, DP, 1.72, 0.34, 2, two); locker(-42.96, -42.06, 0.012, DP, LOW, 0.45, 1, beige);
  at(NONE);
  floorCell('drain', 41.4, 41.56, 52.95, 53.11);

  // ── 통로와 북쪽 벽의 사물함 ──
  at(east(wx));
  F.locker = { x0: wx + 0.012, x1: wx + 0.012 + DP, z0: 51.27, z1: 52.55, h: 1.72, geos: K.grab(() => locker(-52.55, -51.27, 0.012, DP, 1.72, 0.32, 2, two)) }; F.gone.push(colliders.at(-1));
  F.book = (name, w, h, d) => paint(part(w, h, d, 0, 0, 0), name);
  F.leaf = (name, w, h) => K.grab(() => K.skin(part(0.016, h, w, 0, 0, 0), name));      // 넘어지면서 열리는 문짝
  locker(-51.22, -50.36, 0.012, 0.4, 0.98, 0.43, 1, white, 'wside'); locker(-55.98, -55.06, 0.012, DP, LOW, 0.46, 1, beige);
  at(south(nz));
  locker(44.44, 48.0, 0.012, 0.42, LOW, 0.445, 1, white, 'wside'); locker(48.04, 52.9, 0.012, 0.42, LOW, 0.445, 1, beige);
  home(slab(46.1, 49.4, 1.1, 2.26, 0.006, 0.04), 'wside'); flat(new THREE.PlaneGeometry(3.3, 1.16).translate(47.75, 1.68, 0.042), 'wboard');
  put('steel', slab(47.2, 48.3, 1.07, 1.1, 0.02, 0.1)); put('sheet', paint(part(0.13, 0.03, 0.05, 47.6, 1.115, 0.06, 0, 0.2), 'cobalt'));

  // ── 홈베이스 둘레 ── 벽면 = 사물함의 뒷면. 뒤(-z)로 칸막이와 독서실 책상이 이어진다
  const TOPW = 1.12, TOPG = 1.36;
  const screen = (a, b, gap) => {                                                      // 나무 띠와 뿌연 아크릴. gap: 아크릴이 없어진 칸
    home(slab(a, b, 0, TOPW, -0.12, 0), 'desk'); home(slab(a - 0.01, b + 0.01, TOPW, TOPW + 0.022, -0.14, 0.02), 'desk');
    const n = Math.round((b - a) / 1.1), u = (b - a) / n;
    for (let i = 0; i < n; i++) flat(new THREE.PlaneGeometry(u, TOPW - LOW).translate(a + (i + 0.5) * u, (TOPW + LOW) / 2, 0.003), 'slat');
    const m = Math.round((b - a) / 1.45), v = (b - a) / m;
    for (let i = 0; i <= m; i++) { const p = Math.min(b - 0.01, Math.max(a + 0.01, a + i * v)); put('alu', slab(p - 0.01, p + 0.01, TOPW, TOPG, -0.066, -0.05)); }
    for (let i = 0; i < m; i++) if (i !== gap) put('frost', slab(a + i * v + 0.012, a + (i + 1) * v - 0.012, TOPW + 0.022, TOPG, -0.061, -0.055));
    block(a, b, -0.12, 0, true);
  };
  const carrels = (a, b, n) => {                                                       // 독서실 책상 n칸
    const u = (b - a) / n, d0 = -0.7, d1 = -0.12;
    home(slab(a, b, 0.71, 0.74, d0, d1), 'desk'); home(slab(a, b, 1.0, 1.02, d1 - 0.24, d1), 'desk'); home(slab(a, b, 0.05, 0.71, d1 - 0.05, d1), 'desk');
    for (let i = 0; i <= n; i++) { const p = a + i * u; home(slab(p - 0.011, p + 0.011, 0, 1.16, d0 - 0.02, d1), 'desk'); }
    for (let i = 0; i < n; i++) if (rand() < 0.45) put('sheet', paint(part(0.2, 0.004, 0.28, a + (i + 0.3 + rand() * 0.4) * u, 0.744, -0.45, 0, rand() * 2 - 1), 'white'));      // 남은 종이
    block(a, b, d0, d1, true);
  };
  at(east(52.49)); locker(-55.68, -50.15, 0, DP, LOW, 0.46, 1, white, 'wside'); screen(-55.98, -50.15, 1); carrels(-55.5, -50.2, 6);
  at(south(56.27)); locker(46.35, 51.95, 0, DP, LOW, 0.467, 1, white, 'wside'); screen(46.8, 52.2, 2); carrels(46.98, 51.7, 5);
  at(west(46.8)); locker(50.5, 56.25, 0, DP, LOW, 0.46, 1, white, 'wside'); screen(50.5, 56.27, -1);
  {                                                                                 // 서쪽 칸막이에 걸쳐 놓은 누런 천
    const w = 1.9, g = new THREE.PlaneGeometry(w, 1, 34, 10), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i), v = 0.5 - p.getY(i), k = Math.sin(u * 9) * 0.5 + Math.sin(u * 17 + 1) * 0.3, drop = Math.min(1, v / 0.62), run = Math.max(0, v - 0.62) / 0.38;
      p.setXYZ(i, u + 0.05 * run * Math.sin(u * 5), TOPG + 0.03 - drop * (TOPG + 0.02 - LOW - 0.012) + 0.008 * run * (1 + k), 0.03 + 0.028 * k * drop + 0.03 * drop + run * (0.24 + 0.05 * Math.sin(u * 4)));
    }
    g.computeVertexNormals(); home(g.translate(53.1, 0, 0), 'cloth');
    home(slab(53.1 - w / 2, 53.1 + w / 2, TOPG - 0.3, TOPG + 0.032, -0.09, -0.07), 'cloth'); home(slab(53.1 - w / 2, 53.1 + w / 2, TOPG + 0.024, TOPG + 0.034, -0.09, 0.034), 'cloth');
  }
  {                                                                                 // 모서리에 비스듬히 놓인 책자 꽂이와 소화기
    const ox = 52.33, oz = 56.1, ry = Math.PI / 4, W = 1.16, H = 1.74, D = 0.3;
    at(matrix(ox, 0, oz, 0, ry, 0));
    const b = (...q) => put('sheet', paint(slab(...q), 'beige'));
    b(-W / 2, -W / 2 + 0.03, 0, H, 0, D); b(W / 2 - 0.03, W / 2, 0, H, 0, D); b(-W / 2, W / 2, H - 0.03, H, 0, D); b(-W / 2, W / 2, 0, 0.1, 0, D); b(-W / 2, W / 2, 0, H, 0, 0.015);
    const u = (W - 0.06) / 3, h = (H - 0.13) / 5;
    for (let j = 0; j < 5; j++) {
      put('dark', slab(-W / 2 + 0.03, W / 2 - 0.03, 0.1 + j * h, 0.112 + j * h, 0.03, D));
      for (let i = 0; i < 3; i++) {
        const loose = (j === 1 && i === 2) || (j === 3 && i === 0);                          // 들린 채 열린 판
        home(part(u - 0.008, h - 0.02, 0.012, 0, 0, 0), 'rack', matrix(-W / 2 + 0.03 + (i + 0.5) * u, 0.1 + (j + 0.5) * h + (loose ? 0.06 : 0), loose ? D + 0.03 : D * 0.66, loose ? -0.95 : -0.28, 0, 0));
        if (rand() < 0.3 && !loose) put('sheet', paint(part(0.17, 0.24, 0.004, 0, 0, 0), ['white', 'cobalt', 'beige'][Math.floor(rand() * 3)]), matrix(-W / 2 + 0.03 + (i + 0.5) * u, 0.09 + (j + 0.5) * h, D * 0.66 + 0.016, -0.28, 0, 0.04 * (rand() - 0.5)));
      }
    }
    colliders.push({ x: ox + Math.sin(ry) * D / 2, z: oz + Math.cos(ry) * D / 2, hx: W / 2, hz: D / 2, rot: ry });
    at(south(56.72)); K.extinguisher(51.72, 0.12, false);
    at(NONE); for (const [x, z, r] of [[52.6, 57.2, 0.4], [53.2, 56.75, 1.9], [51.2, 57.3, 2.7]]) put('sheet', paint(part(0.15, 0.002, 0.21, x, 0.006, z, 0, r), 'white'));
  }

  // ── 가운데 책상: 등을 맞댄 3칸씩 ──
  at(NONE);
  {
    const cx = 49.45, z0 = 51.0, u = 1.1, d = 0.72, z1 = z0 + 3 * u;
    home(slab(cx - 0.02, cx + 0.02, 0.32, 1.14, z0, z1), 'desk'); put('steel', slab(cx - 0.025, cx + 0.025, 1.14, 1.16, z0, z1));
    for (let i = 0; i <= 3; i++) {
      const z = z0 + i * u, end = i % 3 === 0;
      put('dark', slab(cx - 0.03, cx + 0.03, 0, 1.17, z - 0.02, z + 0.02));
      for (const s of [-1, 1]) {
        const [a, b] = [cx + s * 0.03, cx + s * d].sort((p, q) => p - q);
        put('steel', tube(0.038, 0.76, cx + s * d, 0.38, z)); put('steel', slab(a, b, 0.75, 0.77, z - 0.012, z + 0.012));
        if (end) home(slab(a, b, 0.3, 0.75, z - 0.01, z + 0.01), 'desk');
        if (i === 2 && s > 0) continue;                                 // 한 장은 깨져 없어졌다
        const g = new THREE.Shape(), w = d - 0.05, r = 0.16; g.moveTo(0, 0); g.lineTo(w, 0); g.lineTo(w, 0.36 - r); g.absarc(w - r, 0.36 - r, r, 0, Math.PI / 2, false); g.lineTo(0, 0.36); g.closePath();      // 모서리가 둥근 뿌연 유리
        put('frost', new THREE.ShapeGeometry(g, 6), matrix(cx + s * 0.03, 0.77, z, 0, s > 0 ? 0 : Math.PI, 0));
      }
    }
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) home(slab(...[cx + s * 0.02, cx + s * d].sort((p, q) => p - q), 0.71, 0.74, z0 + i * u + 0.012, z0 + (i + 1) * u - 0.012), 'desk');
    for (const [x, z, r, c] of [[48.95, 51.5, 0.3, 'white'], [49.95, 53.7, -0.4, 'white'], [50.0, 51.45, 0.9, 'grey'], [48.9, 53.9, 1.2, 'white']]) put('sheet', paint(part(0.2, 0.005, 0.28, x, 0.744, z, 0, r), c));
    for (let i = 0; i < 26; i++) { const a = rand() * 6.3, r = rand() * 0.38, q = 0.015 + rand() * 0.04; put('frost', new THREE.CircleGeometry(q, 3).rotateX(-Math.PI / 2).rotateY(rand() * 6), matrix(50.35 + Math.cos(a) * r, 0.008, z0 + 2 * u + Math.sin(a) * r)); }
    shards.push({ x: 50.45, z: z0 + 2 * u, r: 0.32 });
    block(cx - d - 0.03, cx + d + 0.03, z0 - 0.03, z1 + 0.03, true);
  }
  // ── 의자 ── m: 바닥 가운데, +z = 등받이 반대쪽(앞)
  const chair = (x, z, ry, kind, fallen) => {
    const m = matrix(x, 0, z, 0, ry, 0);
    if (fallen) m.multiply(matrix(0, 0.21, 0.1, -Math.PI / 2, 0, 0.12)).multiply(matrix(0, 0, 0.02));
    if (kind === 'net') {                                                              // 초록 천을 씌운 바퀴 의자
      home(part(0.46, 0.06, 0.44, 0, 0.45, 0.02), 'green', m); home(part(0.42, 0.4, 0.03, 0, 0.76, -0.24, 0.12), 'green', m);
      for (const s of [-1, 1]) {
        put('white', rod([s * 0.2, 0.43, -0.12], [s * 0.21, 0.94, -0.28], 0.016), m); put('white', rod([s * 0.06, 0.42, 0], [s * 0.25, 0.09, 0.25], 0.017), m); put('white', rod([s * 0.06, 0.42, 0], [s * 0.25, 0.09, -0.25], 0.017), m);
        put('white', rod([s * 0.21, 0.66, -0.2], [s * 0.25, 0.66, 0.1], 0.014), m); put('white', rod([s * 0.25, 0.66, 0.1], [s * 0.22, 0.45, 0.02], 0.014), m);
        for (const q of [-1, 1]) put('dark', tube(0.035, 0.03, s * 0.25, 0.036, q * 0.25, 0, 0, Math.PI / 2), m);
      }
    } else {                                                                          // 플라스틱 의자
      home(part(0.42, 0.03, 0.42, 0, 0.45, 0), kind, m); home(part(0.4, 0.13, 0.025, 0, 0.8, -0.23, 0.14), kind, m); home(part(0.4, 0.12, 0.025, 0, 0.57, -0.205, 0.14), kind, m);
      for (const s of [-1, 1]) { home(part(0.05, 0.42, 0.025, s * 0.18, 0.66, -0.215, 0.14), kind, m); put('alu', rod([s * 0.17, 0.44, 0.17], [s * 0.2, 0, 0.21], 0.013), m); put('alu', rod([s * 0.17, 0.44, -0.17], [s * 0.2, 0, -0.22], 0.013), m); }
    }
    colliders.push({ x, z, hx: 0.2, hz: fallen ? 0.32 : 0.2, rot: ry, low: true });
  };
  const E = Math.PI / 2;
  chair(48.42, 51.55, E, 'net'); chair(48.3, 53.75, E + 0.5, 'net'); chair(50.55, 52.3, -E - 0.4, 'net'); chair(50.42, 51.4, -E, 'lime');
  chair(51.55, 50.7, E + 0.1, 'dark'); chair(51.5, 53.3, E - 0.2, 'net'); chair(51.55, 54.3, E, 'dark');
  chair(47.5, 55.25, 0.1, 'dark'); chair(49.2, 55.2, -0.15, 'dark'); chair(50.35, 55.05, 0.5, 'lime'); chair(47.6, 52.6, 2.3, 'lime', true);

  // ── 천장: 갓이 겹친 조명 9개(모두 꺼졌다)와 에어컨 ──
  const shade = (() => {
    const pts = [[0.02, 0.3], [0.05, 0.3], [0.09, 0.275], [0.09, 0.262], [0.075, 0.262], [0.075, 0.24], [0.135, 0.215], [0.17, 0.175], [0.165, 0.17], [0.13, 0.195], [0.12, 0.165], [0.2, 0.13], [0.255, 0.06], [0.25, 0.055], [0.19, 0.11], [0.06, 0.13]];
    return pts.reverse().map(([x, y]) => new THREE.Vector2(x, y));
  })();
  const lamp = (x, z, tilt, bulb) => {
    const m = matrix(x, CH, z, 0, 0, tilt), drop = 0.34;
    put('white', new THREE.LatheGeometry(shade, 18).translate(0, -drop - 0.3, 0), m); put('white', tube(0.006, drop, 0, -drop / 2, 0), m); put('white', tube(0.045, 0.04, 0, -0.02, 0), m);
    put('dark', tube(0.052, 0.07, 0, -drop - 0.21, 0), m);
    if (bulb) { put('alu', tube(0.066, 0.05, 0, -drop - 0.265, 0), m); put('white', new THREE.CylinderGeometry(0.068, 0.062, 0.12, 14).translate(0, -drop - 0.35, 0), m); }
  };
  for (const [i, x] of [47.85, 49.45, 51.05].entries()) for (const [j, z] of [50.95, 52.75, 54.55].entries()) lamp(x, z, i === 1 && j === 2 ? 0.2 : (rand() - 0.5) * 0.03, !(i === 0 && j === 1) && !(i === 2 && j === 2));
  put('white', slab(49.75, 50.75, CH - 0.16, CH, 53.2, 54.2)); home(new THREE.PlaneGeometry(0.98, 0.98).rotateX(Math.PI / 2).translate(50.25, CH - 0.163, 53.7), 'grille');
  for (const s of [-1, 1]) { put('dark', slab(50.25 - 0.36, 50.25 + 0.36, CH - 0.166, CH - 0.15, 53.7 + s * 0.44 - 0.02, 53.7 + s * 0.44 + 0.02)); }

  // ── 셔터 옆 기둥(북쪽)과 복도에 매달린 유도등 ──
  const px = 48.6 * S;
  at(west(px)); old('paint', new THREE.PlaneGeometry(0.825, CH).translate(48.435, CH / 2, 0.006));
  base(48.02, 48.85, 0.008); home(slab(48.33, 48.53, 1.32, 1.54, 0.006, 0.06), 'alarm');
  put('white', slab(48.27, 48.59, 2.12, 2.26, 0.006, 0.09)); put('dark', slab(48.31, 48.55, 2.15, 2.23, 0.09, 0.092));       // 비상조명등
  for (const s of [-1, 1]) { put('white', new THREE.CylinderGeometry(0.05, 0.03, 0.07, 12).rotateX(Math.PI / 2 - 0.3).translate(48.43 + s * 0.09, 2.33, 0.07)); put('alu', new THREE.CircleGeometry(0.043, 12).rotateX(0.3).translate(48.43 + s * 0.09, 2.318, 0.108)); }
  const arrow = (u, y, d, k, dir) => { put('exit', slab(u - 0.09 * k, u + 0.05 * k, y - 0.02 * k, y + 0.02 * k, d, d + 0.003)); put('exit', new THREE.ConeGeometry(0.06 * k, 0.08 * k, 3).rotateZ(-Math.PI / 2 * dir).scale(1, 1, 0.04).translate(u + dir * 0.08 * k - (dir < 0 ? 0.04 * k : 0), y, d + 0.001)); };
  at(NONE); put('white', slab(55.0, 55.5, 2.24, 2.5, 50.98, 51.02)); put('white', slab(55.18, 55.32, 2.5, CH, 50.96, 51.04));      // 계단(동쪽)을 가리킨다
  at(south(51.02)); arrow(55.2, 2.38, 0.001, 1.1, 1); put('exit', slab(55.4, 55.46, 2.29, 2.39, 0, 0.003));
  at(north(50.98)); arrow(-55.2, 2.38, 0.001, 1.1, -1); put('exit', slab(-55.46, -55.4, 2.29, 2.39, 0, 0.003));

  // ── 비상문이 난 벽 (엘리베이터 쪽) ──
  const dz = (45.25 + 0.27) * S, [d0, d1] = [barrier.x, barrier.x + barrier.w];
  at(south(dz));
  K.steelDoor(d0, d1, '비상문', { y0: 0, y1: 2.12, depth: 0.27 * S, label: false, recess: 0.1 });
  put('steel', slab(d1 - 0.42, d1 - 0.14, 1.99, 2.04, -0.09, -0.04)); put('steel', part(0.3, 0.018, 0.02, d1 - 0.3, 2.055, -0.02, 0, 0.25));      // 닫힘 장치
  { const u = (d0 + d1) / 2 - 0.1; put('sheet', paint(slab(u - 0.14, u + 0.14, 2.26, 2.44, 0, 0.05), 'white')); arrow(u, 2.35, 0.05, 1, -1); }
  for (let i = 0; i < 6; i++) home(slab(d1 + 0.14 + i * 0.125, d1 + 0.226 + i * 0.125, 1.12, 1.22, 0, 0.012), 'switch');
  home(slab(d1 + 1.18, d1 + 1.46, 1.2, 1.6, 0, 0.018), 'panel');
  cracks(d1 + 0.1, 61.2, 0, 0.1, 1.1);

  // ── 엘리베이터 ── 벽 전체가 거울 같은 스테인리스 (비치는 것은 mirror.js), 문짝은 흐릿하게만 비친다
  const lx = 61.24, L = { z0: dz, z1: 56.745, a: 54.64, b: 55.85, top: 2.12 }, liftBox = (name, ...q) => put('lift', cell(slab(...q), name));
  at(west(lx));
  liftBox('mirror', L.z0, L.a, 0, CH, -0.27, 0); liftBox('mirror', L.b, L.z1, 0, CH, -0.27, 0); liftBox('mirror', L.a, L.b, L.top, CH, -0.27, 0);
  for (const [u, s] of [[L.a, 1], [L.b, -1]]) put('steel', slab(...[u - s * 0.012, u + s * 0.03].sort((p, q) => p - q), 0, L.top, -0.2, 0.014));
  put('steel', slab(L.a, L.b, L.top - 0.03, L.top + 0.012, -0.2, 0.014));
  const lm = (L.a + L.b) / 2;
  put('dark', slab(L.a, L.b, 0, L.top, -0.27, -0.24)); liftBox('lift0', L.a, lm - 0.006, 0.01, L.top, -0.22, -0.18); liftBox('lift1', lm + 0.009, L.b, 0.01, L.top, -0.23, -0.19);
  for (const [k, u, d] of [['stick0', lm - 0.072, -0.1755], ['stick1', lm + 0.075, -0.1855]]) flat(new THREE.PlaneGeometry(0.122, 0.16).rotateZ(k === 'stick1' ? -0.015 : 0.01).translate(u, 1.29, d), k);      // 주의 스티커 (비치는 막보다 앞)
  put('alu', slab(L.a, L.b, 0, 0.012, -0.24, 0));
  home(slab(56.1, 56.21, 0.98, 1.36, 0, 0.035), 'call'); put('exit', slab(56.14, 56.17, 1.19, 1.22, 0.035, 0.037));
  block(L.z0, L.z1, -0.27, 0);
  for (const [a, b, c, e] of [[L.z0, L.z0 + 0.012, 0, CH], [L.a - 0.014, L.a - 0.01, L.top, CH], [L.b + 0.01, L.b + 0.014, L.top, CH], [L.z0, L.z1, CH - 0.012, CH]]) put('dark', slab(a, b, c, e, 0, 0.004));      // 판과 판 사이
  put('steel', slab(L.z1 - 0.016, L.z1 + 0.003, 0, CH, -0.05, 0.006));
  const shine = (z0, z1, y0, y1, dx = -0.002, satin = false) => ({ z0, z1, y0: Y + y0, y1: Y + y1, x: lx + dx, satin });
  const mirror = steelMirror({ x: lx, rect: { z0: L.z0, z1: L.z1, y0: Y, y1: Y + CH }, panes: [
    shine(L.z0, L.a - 0.012, 0, CH), shine(L.b + 0.012, L.z1, 0, CH), shine(L.a - 0.012, L.b + 0.012, L.top + 0.012, CH),
    shine(L.a + 0.03, lm - 0.006, 0.012, L.top - 0.03, 0.178, true), shine(lm + 0.009, L.b - 0.03, 0.012, L.top - 0.03, 0.188, true),
  ] });
  at(NONE);
  solid(lx + 0.05, 57.16 * S, 56.54, 56.74);                                                 // 엘리베이터 옆, 복도를 따라 이어지는 벽
  floorCell('floorsign', lx - 0.14, lx - 0.03, L.a + 0.02, L.b - 0.02, -Math.PI / 2);
  for (const z of [55.98, 56.29]) floorCell('dots', lx - 0.52, lx - 0.21, z, z + 0.31);

  // ── 학생자치실 앞: 이름표와 우산꽂이 ──
  at(north(51.64 * S)); K.plate(-48.6, '학생자치실');
  at(matrix(54.85, 0, 60.42, 0, 0.12, 0));
  for (const [a, b, c, d] of [[-0.31, 0.31, -0.19, -0.17], [-0.31, 0.31, 0.17, 0.19], [-0.31, -0.29, -0.17, 0.17], [0.29, 0.31, -0.17, 0.17]]) put('sheet', paint(slab(a, b, 0, 0.4, c, d), 'black'));
  put('sheet', paint(slab(-0.3, 0.3, 0.3, 0.31, -0.18, 0.18), 'grey')); for (let i = -2; i < 3; i++) put('sheet', paint(slab(i * 0.12 - 0.008, i * 0.12 + 0.008, 0.31, 0.4, -0.18, 0.18), 'black'));
  put('home', cell(new THREE.ConeGeometry(0.035, 0.6, 8).rotateX(Math.PI).rotateZ(0.12).translate(0.17, 0.5, 0.02), 'lime')); put('dark', rod([0.13, 0.78, 0.02], [0.115, 0.92, 0.02], 0.009)); put('dark', new THREE.TorusGeometry(0.035, 0.009, 6, 10, Math.PI).translate(0.08, 0.92, 0.02));
  at(NONE); colliders.push({ x: 54.85, z: 60.42, hx: 0.31, hz: 0.19, rot: 0.12, low: true });

  // ── 중앙 계단 ── 북쪽 반은 내려가고 남쪽 반은 올라간다. 층 높이 3.6 m, 11단씩 꺾인다
  {
    const { x0, x1, z0, z1, mid } = ST, R = 3.6 / 22, G = 0.33, N = 11, xl = x0 + N * G, gap = mid + 0.24, half = N * R, len = Math.hypot(N * G, half), tilt = Math.atan2(half, N * G);
    const stone = (...q) => { const [a, b, c, d, e, f] = q, g = slab(...q); put('stone', boxUV(g, b - a, d - c, f - e, 1.2)); };
    const flight = (y, up, a, b) => {                                                  // up: 1 = 동쪽으로 오른다, -1 = 동쪽으로 내려간다, 2 = 서쪽으로 오른다
      for (let i = 0; i < N; i++) {
        const l = up === 2 ? xl - (i + 1) * G : x0 + i * G, top = up === -1 ? y - (i + 1) * R : y + (i + 1) * R;
        stone(l, l + G, top - 0.2, top, a, b);
        const e = up === 2 ? l + G : up === -1 ? l + G : l; put('dark', slab(e - (e > l ? 0.05 : -0.02), e - (e > l ? 0.02 : -0.05), top, top + 0.003, a + 0.02, b - 0.02));      // 미끄럼 방지 띠
      }
      const s = up === 1 ? 1 : -1, c = up === -1 ? y - half / 2 : y + half / 2;
      const g = part(len + 0.1, 0.14, b - a, 0, 0, 0).applyMatrix4(matrix((x0 + xl) / 2, c - 0.2, (a + b) / 2, 0, 0, s * tilt)); wallUV(g); put('wall', g);
    };
    flight(0, 1, gap, z1); flight(half, 2, z0, mid); flight(0, -1, z0, mid);
    stone(x0 - 0.02, x0, -0.2, 0.001, z0, mid);
    stone(xl, x1, half - 0.2, half, z0, z1); stone(xl, x1, -half - 0.2, -half, z0, z1);
    // 계단통의 벽 (복도 천장 위와 바닥 아래)
    const w = (m, a, b, y0, y1) => { at(m); old('wall', new THREE.PlaneGeometry(b - a, y1 - y0).translate((a + b) / 2, (y0 + y1) / 2, 0)); at(NONE); }, HI = 5.4;
    w(south(z0), x0, x1, -half - 0.1, 0); w(south(z0), x0, x1, CH, HI); w(north(z1), -x1, -x0, CH, HI); w(west(x1), z0, z1, -half - 0.1, HI); w(east(x0), -z1, -z0, CH + 0.29, HI);
    w(north(mid + 0.02), -xl, -x0, -half, 0); w(east(xl), -z1, -mid, -half, 0);
    put('dark', new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(Math.PI / 2).translate((x0 + x1) / 2, HI, (z0 + z1) / 2));
    // 가운데 스테인리스 난간
    const rail = (z, x, y, s, n = 11) => {                                             // (x, y)에서 한 단에 s만큼 오르내린다
      const X = (i) => x + i * G, H = (i) => y + i * s;
      put('steel', rod([X(0), H(0) + 0.9, z], [X(n), H(n) + 0.9, z], 0.024)); put('steel', rod([X(0), H(0) + 0.65, z], [X(n), H(n) + 0.65, z], 0.016));
      for (let i = 0; i <= n; i++) put('steel', tube(i % n ? 0.009 : 0.024, 0.9, X(i), H(i) + 0.45, z));
    };
    rail(gap - 0.06, x0 + 0.05, R, R); rail(mid + 0.06, x0 + 0.05, 0, -R); rail(mid + 0.06, x0 + 0.05, half * 2, -R);
    for (const y of [0.9, 0.65]) put('steel', rod([x0 + 0.05, y, mid + 0.06], [x0 + 0.05, y + (y > 0.8 ? R : R), gap - 0.06], 0.02));
    // 벽의 나무색 손잡이
    const grip = (pts) => { for (let i = 1; i < pts.length; i++) put('wood', rod(pts[i - 1], pts[i], 0.021)); for (const [x, y, z] of pts) put('dark', part(0.03, 0.05, 0.05, x, y - 0.04, z)); };
    grip([[x0 - 0.25, 0.86, z1 - 0.07], [x0 + 0.1, 0.9, z1 - 0.07], [xl, half + 0.9, z1 - 0.07], [x1 - 0.07, half + 0.9, z1 - 0.07], [x1 - 0.07, half + 0.9, z0 + 0.07]]);
    grip([[x0 - 0.25, 0.9, z0 + 0.07], [x0 + 0.05, 0.86, z0 + 0.07], [xl, -half + 0.88, z0 + 0.07]]);
    for (let z = z0 + 0.15; z < z1 - 0.3; z += 0.31) if (z + 0.31 < mid || z > gap) floorCell('dots', x0 - 0.42, x0 - 0.11, z, z + 0.31);
    // 남쪽 벽의 칠과 층 표시, 비상문 둘레
    at(north(45.25 * S)); flat(new THREE.PlaneGeometry(1.9, 2.6).translate(-(d1 + 0.08) - 0.95, 1.4, 0.006), 'mural');
    base(-x0, -(d1 + 0.02), 0.002);
    at(NONE);
    block(x0 - 0.05, x0 + 0.1, z0, z1);                                                // 아직 오르내릴 수는 없다
  }

  K.flush();
  mirror.mesh.position.y = -K.roots[0].position.y; K.roots[0].add(mirror.mesh);          // 세계 좌표로 만들었다
  const near = { x0: 38.7, x1: 61.3, z0: 48, z1: 60.9 };
  return {
    extras: [{ name: '홈베이스', cluster: 'home', ...near }, { name: '중앙 계단', cluster: 'stairs', x0: px, x1: ST.x1, z0: ST.z0, z1: ST.z1, show: () => shutter.open }],
    mirror, wallFall: { ...F, M },
    update: (dt) => { for (const u of K.updates) u(dt); },
  };
}
