import * as THREE from 'three';
import { rng } from './textures.js';
// 1-7에서 괴물이 천장을 뚫고 나올 때: 막고 있던 타일(ruin.js의 'ruinLid')이 튕겨 나오고, 부스러기와 먼지가 같이 쏟아진다 (hunt.js가 부른다)
// 좌표: 가로·세로는 월드, y는 바닥에서 높이. 재질은 무너지는 복도(fall.js)의 것을 같이 쓴다
const HOLE = { x: 69.15, z: 65.3, w: 1.3, d: 0.9, y: 2.68 }, G = 9.8, PUNCH = 2.2;      // 쏟아지는 자리, 타일이 튕겨 나오는 빠르기 (아래로 초속 m)
const { max, min, exp, sqrt, PI } = Math, ease = (t, a, b) => { const k = min(1, max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };

export class Spill {
  constructor(scene, { Y, M, puff }) {
    this._lid(scene.getObjectByName('ruinLid'));
    const r = rng(5903), g = this.root = new THREE.Group(); g.position.y = Y; g.userData.dynamic = true; g.visible = false; scene.add(g); this.t = -1;
    this.bits = Array.from({ length: 16 }, (_, i) => {
      const big = i < 5, w = big ? 0.12 + r() * 0.16 : 0.03 + r() * 0.05, d = big ? 0.1 + r() * 0.12 : 0.02 + r() * 0.05, m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.014, d), big ? M.tile : M.crumb); m.castShadow = m.receiveShadow = true; g.add(m);
      const x = HOLE.x + (r() - 0.5) * HOLE.w, z = HOLE.z + (r() - 0.5) * HOLE.d, vx = (r() - 0.4) * 1.1, vz = (r() - 0.6) * 0.9, at = (big ? r() * 0.3 : r() * 1.15), low = 0.02 + i * 0.0006;
      return { m, x, z, vx, vz, at, y1: low, spin: [(r() - 0.5) * 9, r() * 6, (r() - 0.5) * 9], hop: big ? 0.05 : 0.12 };
    });
    this.puffs = [[68.8, 2.5, 65.1, 0, -0.1], [69.5, 2.4, 65.5, 0.05, 0.2], [69.1, 1.6, 65.2, 0.3, 0.1], [68.9, 0.35, 64.9, 0.75, -0.6], [69.5, 0.3, 65.5, 0.8, 0.4]].map(([x, y, z, t0, vz], i) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: puff, color: 0x968f83, transparent: true, depthWrite: false, roughness: 1, opacity: 0 })); m.renderOrder = 5; g.add(m);
      return { m, x, y, z, t0, vz, roll: i * 1.3, dark: 0.34 + r() * 0.1, life: 2.6 + r(), size: 0.7 + r() * 0.3 };
    });
  }
  // 천장을 막은 타일. 자리는 교실의 지역 좌표 (x: 북쪽이 +, z: 동쪽이 +, 바닥이 0)
  _lid(lid) {
    const r = rng(3307), all = lid?.children || [], mid = all.reduce((a, c) => a.add(c.position), new THREE.Vector3()).divideScalar(all.length || 1);
    this.parts = all.map((m, i) => {
      const far = m.position.clone().sub(mid);
      return { m, from: m.position.clone(), turn: m.quaternion.clone(), at: 0.02 + r() * 0.16, v: PUNCH * (0.6 + r() * 0.7), vx: far.x * 0.5 + (r() - 0.5) * 0.5, vz: far.z * 0.5 + (r() - 0.5) * 0.5, low: 0.014 + i * 0.004,
        flat: new THREE.Quaternion().setFromEuler(new THREE.Euler(r() < 0.5 ? PI : 0, r() * 1.6 - 0.8, 0.02, 'YXZ')), axis: new THREE.Vector3(r() - 0.5, (r() - 0.5) * 0.4, r() - 0.5).normalize(), spin: (r() < 0.5 ? -1 : 1) * (2 + r() * 2.5) };
    });
  }
  reset() { this.t = -1; this.root.visible = this.open = false; for (const p of this.parts) { p.m.position.copy(p.from); p.m.quaternion.copy(p.turn); } }
  start() { this.t = 0; this.fresh = !this.open; this.open = this.root.visible = true; this.update(0, null); }
  // 타일: 튕겨 나와 돌며 떨어지고, 한 번 튄 뒤 납작하게 눕는다
  _fall(t) {
    for (const p of this.parts) {
      const s = max(0, t - p.at), h = p.from.y - p.low, T = (sqrt(p.v * p.v + 2 * G * h) - p.v) / G, U = 0.22, u = min(max(0, s - T), U), q = min(s, T) + u * 0.5, k = min(1, s / T);
      p.m.position.set(p.from.x + p.vx * q, s < T ? p.from.y - p.v * s - G * s * s / 2 : p.low + u * (U - u) * G / 2, p.from.z + p.vz * q);
      p.m.quaternion.copy(p.turn).premultiply((this._q ||= new THREE.Quaternion()).setFromAxisAngle(p.axis, p.spin * k)).slerp(p.flat, ease(s, T * 0.6, T + U));
    }
  }
  update(dt, eye) {
    if (this.t < 0 || this.t > 6) return;
    const t = this.t += dt; if (this.fresh && t < 2) this._fall(t);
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
