import * as THREE from 'three';
import { TEX as T, part, tube, merge, matrix, boxUV } from './classroom.js';

// 복도의 큰 창: 나무색 틀, 아래는 미닫이, 위는 작은 창, 돌 창턱, 앞에 안전봉 두 줄. 낡은 판자를 못질해 막았다. 실제 복도 사진을 보고 만들었다.
// 복도 끝(corridorend.js)은 두 칸짜리, 기둥 사이 벽(맵의 "corridorBays")은 네 칸짜리를 쓴다.
export const RAIL_WINDOW = { w: 3.5, gap: 1.1, margin: 0.54, y0: 1.16, y1: 2.62 };     // 네 칸짜리의 폭, 두 창 사이, 기둥과의 사이, 높이

export function railWindowMaterials(wood) {
  const std = (o) => new THREE.MeshStandardMaterial(o);
  return {
    wood,
    night: std({ color: 0x0b0f16, roughness: 0.1, metalness: 0.4, emissive: 0x16243a, emissiveIntensity: 0.12 }),     // 어두운 유리: 바깥은 밤이다
    stone: std({ map: T.terrazzoTexture(), color: 0x9a948a, roughness: 0.4 }),
    alu: std({ color: 0xa8aaa8, metalness: 0.6, roughness: 0.5 }),
    plankA: std({ map: T.plankTexture(111), roughness: 0.85 }), plankB: std({ map: T.plankTexture(113), roughness: 0.85 }),
    nail: std({ color: 0x262626, roughness: 0.6 }),
    crack: std({ map: T.glassCrackTexture(), transparent: true, depthWrite: false, roughness: 0.15, metalness: 0.2, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  };
}

// put(재질 이름, 지오메트리). 좌표: x = 벽을 따라, y = 바닥에서부터, z = 벽면에서 복도 쪽. 벽에는 L~R, y0~y1의 구멍이 뚫려 있다
// pairs: 미닫이 두 짝씩 몇 벌, upper: 위 칸도 미닫이인지, cracks: 금 간 유리 [칸 번호(왼쪽부터), 위 칸인지, 크기, 돌린 각도]
export function railWindow(put, { L, R, y0, y1, depth, pairs = 1, upper = false, cracks = [], boards = 0 }) {
  const F = 0.07, S = 0.045, tr = y0 + (y1 - y0) * 0.68, f0 = -0.15, f1 = -0.05, step = (R - L - F) / pairs;
  const slab = (x0, x1, a, b, z0, z1) => part(x1 - x0, b - a, z1 - z0, (x0 + x1) / 2, (a + b) / 2, (z0 + z1) / 2);
  const wood = (x0, x1, a, b, z0 = f0, z1 = f1) => put('wood', boxUV(slab(x0, x1, a, b, z0, z1), x1 - x0, b - a, z1 - z0, 1));
  put('night', slab(L, R, y0, y1, -depth, f0 + 0.03));
  put('stone', slab(L - 0.04, R + 0.04, y0 - 0.04, y0 + 0.002, -0.02, 0.05)); put('stone', slab(L, R, y0 - 0.001, y0 + 0.002, -depth, 0));
  wood(L, R, y0, y0 + F); wood(L, R, y1 - F, y1); wood(L, R, tr, tr + F);
  for (let i = 0; i <= pairs; i++) wood(L + i * step, L + i * step + F, y0 + F, y1 - F);
  for (let i = 0; i < pairs; i++) {
    const a = L + i * step + F, b = L + (i + 1) * step, c = (a + b) / 2;
    for (const [q0, q1, sliding] of [[y0 + F, tr, true], [tr + F, y1 - F, upper]]) {
      if (!sliding) { wood(c - F / 2, c + F / 2, q0, q1); continue; }
      for (const [s0, s1, d] of [[a, c + 0.03, 0.02], [c - 0.03, b, 0]]) {           // 창짝 두 장이 서로 다른 레일에 있다
        const z0 = f0 + 0.035 + d, z1 = z0 + 0.03;
        wood(s0, s1, q0, q0 + S, z0, z1); wood(s0, s1, q1 - S, q1, z0, z1);
        wood(s0, s0 + S, q0 + S, q1 - S, z0, z1); wood(s1 - S, s1, q0 + S, q1 - S, z0, z1);
      }
      put('alu', slab(c - 0.012, c + 0.012, (q0 + q1) / 2 - 0.03, (q0 + q1) / 2 + 0.03, f0 + 0.08, f0 + 0.1));     // 걸쇠
    }
  }
  const pane = step / 2;
  for (const [i, up, size, turn] of cracks) put('crack', new THREE.PlaneGeometry(size, size).rotateZ(turn).translate(L + F / 2 + (i + 0.5) * pane, up ? (tr + F + y1 - F) / 2 : (y0 + F + tr) / 2, f0 + 0.036));
  const c = (L + R) / 2, disc = (r, len, x, y, z) => tube(r, len, x, y, z + len / 2, Math.PI / 2);
  for (const y of [1.4, 1.62]) {
    put('alu', tube(0.014, R - L + 0.1, c, y, 0.12, 0, 0, Math.PI / 2));
    for (const x of [L - 0.05, R + 0.05]) { put('alu', disc(0.026, 0.008, x, y, 0)); put('alu', disc(0.011, 0.13, x, y, 0)); }
    if (pairs > 1) { put('alu', tube(0.02, 0.07, c, y, 0.12, 0, 0, Math.PI / 2)); put('alu', disc(0.009, 0.16, c, y, -0.05)); }       // 가운데 이음쇠
  }
  if (boards) boardUp(put, { L, R, y0, y1, pairs, seed: boards });
}

// 판자: 벽에 못질해 막았다. 군데군데 빠지고, 한쪽 못만 남아 늘어진 것도 있어서 그 틈으로 깜깜한 유리가 보인다. seed마다 다르다
function boardUp(put, { L, R, y0, y1, pairs, seed }) {
  const rand = T.rng(8800 + seed * 37), half = (R - L) / 2, c = (L + R) / 2;
  const plank = (len, h, x, y, z, tilt, loose) => {
    const at = matrix(x, y, z, 0, 0, tilt);
    put(rand() < 0.5 ? 'plankA' : 'plankB', new THREE.BoxGeometry(len, h, 0.024).applyMatrix4(at));
    for (const e of loose ? [-1] : [-1, 1]) for (const dy of [-0.25, 0.25]) if (rand() > 0.12) put('nail', tube(0.007, 0.008, e * (len / 2 - 0.05 - rand() * 0.04), dy * h, 0.014, Math.PI / 2).applyMatrix4(at));
  };
  // 창 하나에 두 짝짜리 창(약 1.7~2.4 m)마다 판자 한 벌. 넓은 창은 가운데 창살에서 서로 겹친다
  for (let k = 0; k < pairs; k++) {
    const w = pairs > 1 ? half : R - L, m = pairs > 1 ? c + (k ? 0.5 : -0.5) * half : c, z = 0.014 + k * 0.026;
    const skip = 1 + Math.floor(rand() * 3), hang = 4 + Math.floor(rand() * 2);
    let y = y0 + 0.02;
    for (let i = 0; y < y1 - 0.1; i++) {
      const h = Math.min(0.14 + rand() * 0.07, y1 + 0.03 - y), len = w + 0.2 + rand() * 0.14;
      if (i === hang) { const t = (rand() < 0.5 ? -1 : 1) * (0.16 + rand() * 0.12), e = t < 0 ? 0 : Math.PI, l = w * 0.92, x0 = m + (t < 0 ? -1 : 1) * (w / 2 + 0.04); plank(l, h, x0 + Math.cos(t + e) * l / 2, y + h / 2 - Math.abs(Math.sin(t)) * l / 2, z + 0.028, t + e, true); }
      else if (i !== skip) plank(len, h, m + (rand() - 0.5) * 0.1, y + h / 2, z, (rand() - 0.5) * 0.05);
      y += h + 0.03 + rand() * 0.08;
    }
    const s = rand() < 0.5 ? -1 : 1;                                                 // 덧댄 대각선 판자
    plank(Math.hypot(w, y1 - y0) * 0.88, 0.16, m, (y0 + y1) / 2 + 0.02, z + 0.054, s * Math.atan2(y1 - y0, w) * 0.85);
  }
}

// 기둥 사이 벽 한 칸(맵의 corridorBays: x, w = 기둥 사이, z = 벽면, windows = 창 개수)에 창이 놓일 자리
export function bayWindows(bay) {
  const { w, gap, margin, y0, y1 } = RAIL_WINDOW, n = bay.windows;
  const first = n > 1 ? bay.x + (bay.w - n * w - (n - 1) * gap) / 2 : bay.x + margin;
  return Array.from({ length: n }, (_, i) => ({ L: first + i * (w + gap), R: first + i * (w + gap) + w, z: bay.z, y0, y1 }));
}

const CRACKS = [[[2, false, 0.7, 0.4]], [], [[0, false, 0.62, 2.1], [3, true, 0.4, 0.9]], [[1, true, 0.42, 1.4]], [[3, false, 0.74, 2.8]]];
export function buildBayWindows(scene, bays, { Y, depth, wood }) {
  const M = railWindowMaterials(wood), bins = {};
  bays.flatMap(bayWindows).forEach((w, i) => {
    const at = matrix(0, 0, w.z);
    railWindow((k, geo) => (bins[k] ||= []).push(geo.applyMatrix4(at)), { ...w, depth, pairs: 2, upper: true, cracks: CRACKS[i % CRACKS.length], boards: i + 11 });
  });
  for (const [k, list] of Object.entries(bins)) {
    const m = new THREE.Mesh(merge(list), M[k]);
    m.position.y = Y;
    m.castShadow = k === 'wood' || k === 'alu' || k.startsWith('plank');
    m.receiveShadow = true;
    scene.add(m);
  }
}
