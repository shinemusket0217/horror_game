import * as THREE from 'three';
import { rng } from './textures.js';
// 1-7의 천장 구멍에서 괴물이 나올 때 같이 쏟아지는 타일 부스러기와 먼지 (hunt.js가 부른다)
// 좌표: 가로·세로는 월드, y는 바닥에서 높이. 재질은 무너지는 복도(fall.js)의 것을 같이 쓴다
const HOLE = { x: 75.05, z: 65.35, w: 0.42, d: 0.55, y: 2.68 }, G = 9.8, EDGE = 75.16;      // 쏟아지는 자리, 이보다 서쪽은 책상 더미 위라 높이 멎는다
const { max, min, sin, cos, exp, sqrt } = Math, ease = (t, a, b) => { const k = min(1, max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };

export class Spill {
  constructor(scene, { Y, M, puff }) {
    const r = rng(5903), g = this.root = new THREE.Group(); g.position.y = Y; g.userData.dynamic = true; g.visible = false; scene.add(g); this.t = -1;
    this.bits = Array.from({ length: 16 }, (_, i) => {
      const big = i < 5, w = big ? 0.12 + r() * 0.16 : 0.03 + r() * 0.05, d = big ? 0.1 + r() * 0.12 : 0.02 + r() * 0.05, m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.014, d), big ? M.tile : M.crumb); m.castShadow = m.receiveShadow = true; g.add(m);
      const x = HOLE.x + (r() - 0.5) * HOLE.w, z = HOLE.z + (r() - 0.5) * HOLE.d, vx = 0.1 + r() * 1.0, vz = (r() - 0.35) * 0.9, at = (big ? r() * 0.3 : r() * 1.15), low = (T) => (x + vx * T < EDGE ? 0.55 : 0.008 + i * 0.0006), T = sqrt(2 * (HOLE.y - 0.3) / G);
      return { m, x, z, vx, vz, at, y1: low(T), spin: [(r() - 0.5) * 9, r() * 6, (r() - 0.5) * 9], hop: big ? 0.05 : 0.12 };
    });
    this.puffs = [[74.95, 2.5, 65.2, 0, 0.1], [75.15, 2.35, 65.6, 0.05, 0.25], [75.3, 1.7, 65.7, 1.35, 0.5], [75.6, 0.35, 66, 1.5, 1.1], [75.5, 0.3, 65.4, 1.52, -0.5]].map(([x, y, z, t0, vz], i) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: puff, color: 0x968f83, transparent: true, depthWrite: false, roughness: 1, opacity: 0 })); m.renderOrder = 5; g.add(m);
      return { m, x, y, z, t0, vz, roll: i * 1.3, dark: 0.34 + r() * 0.1, life: 2.6 + r(), size: 0.7 + r() * 0.3 };
    });
  }
  reset() { this.t = -1; this.root.visible = false; }
  start() { this.t = 0; this.root.visible = true; this.update(0, null); }
  update(dt, eye) {
    if (this.t < 0 || this.t > 6) return;
    const t = this.t += dt;
    for (const { m, x, z, vx, vz, at, y1, spin, hop } of this.bits) {      // 떨어져 한 번 튀고 눕는다
      const s = max(0, t - at), T = sqrt(2 * (HOLE.y - y1) / G), U = sqrt(8 * hop / G), u = min(s - T, U), q = min(s, T + U * 0.8), k = min(1, s / T); m.visible = s > 0;
      m.position.set(x + vx * q, s < T ? HOLE.y - G * s * s / 2 : y1 + max(0, u * (U - u) * G / 2), z + vz * q);
      m.rotation.set(spin[0] * k * (1 - k) * 1.2, spin[1] * min(1, k), spin[2] * k * (1 - k) * 1.2);
    }
    for (const p of this.puffs) {
      const s = t - p.t0, u = s / p.life, on = s > 0 && u < 1; p.m.visible = on; if (!on) continue;
      const far = 1 - exp(-s * 1.4); p.m.position.set(p.x + 0.1 * far, p.y - (p.y > 1 ? 0.5 * far : -0.15 * far), p.z + p.vz * far); let near = 9;
      if (eye) { near = p.m.getWorldPosition(this._v ||= new THREE.Vector3()).distanceTo(eye); p.m.lookAt(eye); p.m.rotateZ(p.roll + s * 0.15); }
      p.m.scale.setScalar(p.size + 1.1 * far); p.m.material.opacity = p.dark * ease(s, 0, 0.2) * (1 - ease(u, 0.25, 1)) * ease(near, 0.5, 1.4);
    }
  }
}
