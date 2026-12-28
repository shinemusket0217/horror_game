import * as THREE from 'three';
import { fuseModel } from './items.js';
import { SparkLeak } from './lamps.js';

// 1-11 앞문 옆, 전등 스위치 위의 퓨즈 상자.
// 뚜껑이 떨어져 왼쪽 아래 꼭짓점 하나에 걸린 채 매달려 있고, 안이 훤히 보인다: 퓨즈 세 자리 중 가운데가 비어 있다.
// 빈 자리에서 가끔 약하게 '파직' 한다. 퓨즈를 끼우면 (powered) 세 번째 퓨즈가 보이고 스파크가 그친다
const W = 0.26, H = 0.3, D = 0.07, T = 0.01;      // 상자의 폭, 높이, 깊이, 철판 두께
const GAP = 0.076, CLIP = 0.052;                  // 퓨즈 사이, 퓨즈 가운데에서 집게까지
export const BOX = { w: W, h: H, d: D };

// x, y: 상자 가운데, z: 벽면 (방은 +z 쪽), low: 스위치 윗면의 높이 (거기까지 전선관이 내려간다)
export function buildFuseBox({ M, add, updaters, x, y, z, low, inside }) {
  const parent = new THREE.Group(); parent.position.set(x, y, z); add(parent);
  const put = (w, h, d, px, py, pz, mat, to = parent) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(px, py, pz); m.castShadow = m.receiveShadow = true; to.add(m); return m;
  };
  const brass = new THREE.MeshStandardMaterial({ color: 0xb38b3e, metalness: 0.7, roughness: 0.4 });
  // 안쪽 판: 스파크가 튀는 순간 환해진다
  const inner = new THREE.MeshStandardMaterial({ color: 0x4b4a45, roughness: 0.8, emissive: 0xbcd4ff, emissiveIntensity: 0 });
  inner.userData.unique = true;
  put(W - T, H - T, 0.004, 0, 0, 0.004, inner);
  for (const s of [-1, 1]) { put(T, H, D, s * (W - T) / 2, 0, D / 2, M.whitePlastic); put(W, T, D, 0, s * (H - T) / 2, D / 2, M.whitePlastic); }
  put(0.026, y - H / 2 - low, 0.022, 0.07, (low - y - H / 2) / 2, 0.011, M.whitePlastic);      // 스위치로 내려가는 전선관

  // 퓨즈 세 자리: 까만 받침 위에 위아래로 놋쇠 집게
  const socket = (px) => {
    put(0.05, 0.19, 0.012, px, 0, 0.012, M.darkPlastic);
    for (const s of [-1, 1]) {
      put(0.04, 0.026, 0.004, px, s * CLIP, 0.02, brass);
      for (const e of [-1, 1]) put(0.004, 0.022, 0.026, px + e * 0.0205, s * CLIP, 0.031, brass);
      put(0.016, 0.016, 0.006, px, s * 0.083, 0.021, brass);      // 단자 나사
    }
  };
  const fuse = (px) => {
    const f = fuseModel(); f.rotation.x = Math.PI / 2; f.position.set(px, 0, 0.041);
    f.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); parent.add(f); return f;
  };
  for (const i of [-1, 0, 1]) socket(i * GAP);
  fuse(-GAP); fuse(GAP);
  const third = fuse(0); third.userData.dynamic = true; third.visible = false;

  // 뚜껑: 오른쪽 위 꼭짓점이 상자의 왼쪽 아래 모서리에 걸려, 대각선으로 늘어져 있다. 아래쪽은 벽에 기댄다
  const hang = new THREE.Group(); hang.position.set(-W / 2 + 0.008, -H / 2 + 0.004, D - 0.004); parent.add(hang);
  hang.rotation.set(0.13, 0, -Math.atan2(W, H) + 0.07, 'XYZ');
  const lid = new THREE.Group(); lid.position.set(-W / 2 + 0.01, -H / 2 + 0.01, 0); hang.add(lid);
  put(W, H, 0.006, 0, 0, 0, M.whitePlastic, lid);
  for (const s of [-1, 1]) { put(0.006, H, 0.012, s * (W / 2 - 0.003), 0, -0.008, M.whitePlastic, lid); put(W, 0.006, 0.012, 0, s * (H / 2 - 0.003), -0.008, M.whitePlastic, lid); }
  put(0.018, 0.05, 0.01, -W / 2 + 0.025, 0, 0.007, M.darkPlastic, lid);                          // 걸쇠
  const flat = (pts, mat, k) => { const m = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(pts.map(([u, v]) => new THREE.Vector2(u, v)))), mat); m.position.set(0.01, 0.01, 0.0034 + k * 0.0006); m.receiveShadow = true; lid.add(m); };
  flat([[-0.058, -0.046], [0.058, -0.046], [0, 0.056]], M.darkPlastic, 0);                        // 감전 주의: 노란 세모에 번개
  flat([[-0.047, -0.04], [0.047, -0.04], [0, 0.043]], new THREE.MeshStandardMaterial({ color: 0xd8a51c, roughness: 0.6 }), 1);
  flat([[0.008, 0.022], [-0.013, -0.009], [-0.001, -0.009], [-0.008, -0.034], [0.014, -0.001], [0.002, -0.001]], M.darkPlastic, 2);
  put(0.016, 0.016, 0.018, 0, 0, 0, M.metal, hang);                                               // 남은 경첩

  const leak = new SparkLeak(parent, new THREE.Vector3(0.004, -CLIP + 0.012, 0.036), { drop: y - 0.05, wait: [1.6, 4.4], size: [0.1, 0.12] });
  let powered = false;
  updaters.push((dt, env) => {
    leak.update(dt, env, !powered);
    inner.emissiveIntensity = leak.lit ? 0.09 * (env?.gain || 1) : 0;
  });
  return {
    kind: 'fuseBox', position: new THREE.Vector3(x, y, z + D), inside,
    get powered() { return powered; },
    set powered(on) { powered = on; third.visible = on; },
    sparkNow() { leak.now(); },
    get sparking() { return leak.lit; },
  };
}
