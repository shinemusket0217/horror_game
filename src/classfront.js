import * as THREE from 'three';
import { TEX as T, boxUV, doorLeaf } from './classroom.js';
import { wallUV } from './corridor.js';

// 교실과 똑같은 복도 쪽 칸막이(미닫이문 두 개, 유리창, 위쪽 채광창)를 원하는 길이로 세운다. 미술실처럼 교실보다 긴 방에 쓴다.
// 칸의 폭은 교실과 거의 같게 맞추므로, 길수록 창이 많아진다. 문은 둘 다 잠겨 있어 덜컹거리기만 한다.
// 맵의 방에 "front": "classroom"이 있으면 school.js가 부른다. 치수는 classroom.js의 칸막이와 같다.
//
// 좌표는 officefront.js와 같다 (+z = 복도 쪽, z = D ~ D + 0.1이 칸막이). doors: 문 가운데의 x들, span: 칸막이의 [왼쪽 끝, 오른쪽 끝]
const HALF = 0.9;           // 문 가운데에서 문 옆 기둥까지
const PANE = 1.15, TOP = 1.025;      // 교실의 유리 한 칸 폭: 가운데 창, 채광창

export function buildClassFront(parent, { D, H, wall, skirting, doors, span }) {
  const colliders = [], interactables = [], updates = [];
  const M = {                                            // 교실과 같은 재질 (같은 것끼리는 나중에 하나로 합쳐진다)
    white: new THREE.MeshStandardMaterial({ map: T.paintTexture('#e6e6e2', 9), roughness: 0.55 }),
    wood: new THREE.MeshStandardMaterial({ map: T.woodTexture(), roughness: 0.6 }),
    door: new THREE.MeshStandardMaterial({ map: T.doorTexture(), roughness: 0.6 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x2a3644, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.3, depthWrite: false, side: THREE.DoubleSide }),
    alu: new THREE.MeshStandardMaterial({ color: 0xa8aaa8, metalness: 0.6, roughness: 0.5 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x262626, roughness: 0.6 }),
  };
  const c = D + 0.05, F = D + 0.1;                       // 칸막이 가운데, 복도 쪽 면
  const add = (geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m; };
  const slab = (x0, x1, y0, y1, z0, z1, mat, { tile = 1, cast = true, collide = false } = {}) => {
    const w = x1 - x0, h = y1 - y0, d = z1 - z0;
    if (collide) colliders.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, hx: w / 2, hz: d / 2, rot: 0, low: y1 < 1.2 });
    return add(boxUV(new THREE.BoxGeometry(w, h, d), w, h, d, tile).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), mat, cast);
  };
  // 복도와 같은 낡은 벽: 질감 좌표는 세계 좌표로 정한다 (옆 벽과 무늬가 이어지게)
  const at = parent.matrixWorld, back = at.clone().invert(), Y = parent.position.y;
  const old = (geo) => add(wallUV(geo.applyMatrix4(at), 0, -Y, 0).applyMatrix4(back), wall);
  const pane = (x0, x1, y0, y1) => add(new THREE.PlaneGeometry(x1 - x0, y1 - y0).translate((x0 + x1) / 2, (y0 + y1) / 2, c), M.glass, false);
  const base = (x0, x1) => { for (const z of [D - 0.006, F + 0.006]) add(new THREE.BoxGeometry(x1 - x0, 0.1, 0.012).translate((x0 + x1) / 2, 0.05, z), skirting, false); };

  const [d0, d1] = [...doors].sort((a, b) => a - b), [L, R] = [d0 - HALF, d1 + HALF], [l, r] = [d0 + HALF, d1 - HALF];
  // 양 끝 벽
  for (const [x0, x1] of [[span[0], L], [R, span[1]]]) {
    old(new THREE.BoxGeometry(x1 - x0, H, 0.1).translate((x0 + x1) / 2, H / 2, c));
    base(x0, x1);
    colliders.push({ x: (x0 + x1) / 2, z: c, hx: (x1 - x0) / 2, hz: 0.05, rot: 0 });
  }
  // 기둥과 가로대
  for (const x of [L, l, r, R]) slab(x - 0.04, x + 0.04, 0, H, c - 0.07, c + 0.07, M.wood, { collide: true });
  slab(L, R, 2.1, 2.2, c - 0.07, c + 0.07, M.wood);
  slab(L, R, 2.62, H, c - 0.07, c + 0.07, M.wood);
  // 위쪽 채광창
  pane(L, R, 2.2, 2.62);
  for (let k = 1, n = Math.round((R - L) / TOP); k < n; k++) { const x = L + (R - L) * k / n; slab(x - 0.025, x + 0.025, 2.2, 2.62, c - 0.05, c + 0.05, M.wood); }
  // 가운데: 아래는 벽 (안쪽은 흰 칠, 복도 쪽은 낡은 벽), 위는 유리창
  slab(l, r, 0, 1.05, D, F, M.white, { tile: 4, collide: true });
  old(new THREE.PlaneGeometry(r - l - 0.08, 1.05).translate((l + r) / 2, 0.525, F + 0.009));
  add(new THREE.BoxGeometry(r - l - 0.08, 0.1, 0.012).translate((l + r) / 2, 0.05, F + 0.012), skirting);
  slab(l, r, 1.05, 1.12, c - 0.08, c + 0.08, M.wood);
  pane(l, r, 1.12, 2.1);
  // 문살: 교실처럼 두 칸마다 조금 굵다
  for (let k = 1, n = Math.round((r - l) / PANE); k < n; k++) { const x = l + (r - l) * k / n, t = k % 2 ? 0.03 : 0.045; slab(x - t, x + t, 1.12, 2.1, c - 0.06, c + 0.06, M.wood); }
  // 천장과 만나는 모서리의 몰딩
  add(new THREE.BoxGeometry(span[1] - span[0], 0.035, 0.05).translate((span[0] + span[1]) / 2, H - 0.0165, F + 0.022), skirting);

  // ── 미닫이문 ── 두 짝이 서로 다른 레일에 닫혀 있다
  const doorH = 2.08;
  for (const m of [d0, d1]) {
    const o0 = m - 0.86, o1 = m + 0.86, leaves = [];
    for (const [x0, x1, dz] of [[o0, m + 0.03, -0.022], [m - 0.03, o1, 0.022]]) {
      const d = add(doorLeaf(x1 - x0, doorH, 0.04), [M.door, M.wood]);
      d.position.set((x0 + x1) / 2, doorH / 2 + 0.01, c + dz);
      d.userData.dynamic = true;                         // 덜컹거리므로 정적 메시 병합에서 뺀다
      const hx = x0 < o0 + 0.01 ? x1 - 0.08 : x0 + 0.08;
      for (const s of [-1, 1]) {
        const h = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.13, 0.025), M.dark);
        h.position.set(hx - d.position.x, 1.015 - d.position.y, s * 0.0325);
        h.castShadow = true;
        d.add(h);
      }
      leaves.push({ mesh: d, x: d.position.x });
    }
    slab(o0, o1, 0, 0.012, c - 0.05, c + 0.05, M.alu, { cast: false });       // 레일
    colliders.push({ x: m, z: c, hx: 0.86, hz: 0.07, rot: 0 });
    let shake = 1;
    updates.push((dt) => {
      if (shake >= 1) return;
      shake = Math.min(1, shake + dt);
      let k = 0;                                         // 녹음에서 걸리는 때마다 문짝이 튄다 (classroom.js와 같다)
      if (shake < 1) for (const [t, a] of [[0.03, 0.006], [0.2, 0.005], [0.29, 0.008]]) if (shake > t) k += a * Math.exp((t - shake) * 14) * Math.sin((shake - t) * 70);
      leaves.forEach((f, i) => { f.mesh.position.x = f.x + (i ? -k : k); });
    });
    interactables.push({
      kind: 'door', which: 'locked', label: '문 열기', opened: false, message: '(잠겨있는 듯 하다)',
      position: new THREE.Vector3(m, 1.02, c + 0.03),
      box: new THREE.Box3(new THREE.Vector3(o0, 0, c - 0.08), new THREE.Vector3(o1, doorH, c + 0.08)), frame: parent,
      rattle() { shake = 0; },
      inside: (x, z) => x > span[0] && x < span[1] && z > 0 && z < c + 1.8,
    });
  }
  return { colliders, shards: [], interactables, update: (dt) => { for (const u of updates) u(dt); }, crackable: [l + 0.4, r - 0.4], face: F + 0.013 };
}
