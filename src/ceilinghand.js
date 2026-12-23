import * as THREE from 'three';
import { Arm, GrabHand, WRIST } from './figure.js';

// 복도 천장의 빠진 타일 구멍에서 나온 괴물의 팔. 구멍 옆 천장에 손바닥을 붙이고 있다가,
// 쳐다보는 순간 천장을 쓸면서 구멍 속으로 끌려 들어간다.
// 원점 = 구멍 가운데의 천장 면, +x = 손이 붙어 있는 쪽(구멍 가장자리는 x 0.3), +y 위, -z = 보는 사람 쪽.
// 어깨와 다 들어간 손은 보는 사람 쪽 천장에 가려진다
const SIZE = 1.25, HAND = 1.45;             // 팔과 손의 크기 (그 사람 몸에 맞춘 배율)
const GRIP = 0.4, PULL = 1.5;              // 들킨 뒤 멈칫하는 시간, 쓸면서 다 들어가는 데 걸리는 시간 (초)
// 들어가는 정도 → 손목 자리(x, y, z), 손끝이 들린 각도, 손가락을 오므린 정도, 어깨 자리(x, y, z)
const PATH = [
  [0.00, 0.66, -0.042, 0.24, 0.03, 0.06, 0.04, 0.2, -0.42],
  [0.10, 0.64, -0.048, 0.24, 0.03, 0.12, 0.03, 0.2, -0.42],
  [0.50, 0.32, -0.062, 0.22, 0.03, 0.16, -0.18, 0.2, -0.52],
  [0.64, 0.13, -0.014, 0.16, -0.24, 0.22, -0.26, 0.21, -0.66],
  [0.76, -0.03, 0.080, 0.03, -0.50, 0.30, -0.28, 0.23, -0.9],
  [0.88, -0.16, 0.160, -0.26, -0.40, 0.40, -0.28, 0.24, -1.24],
  [1.00, -0.18, 0.180, -0.90, 0.0, 0.45, -0.28, 0.24, -1.89],
];
const clamp01 = (t) => Math.min(1, Math.max(0, t));
// 표를 부드럽게 잇는다 (점마다 앞뒤 점으로 기울기를 정한 곡선)
const slope = (i, c) => { const a = PATH[Math.max(0, i - 1)], b = PATH[Math.min(PATH.length - 1, i + 1)]; return i ? (b[c] - a[c]) / (b[0] - a[0]) : 0; };
function along(k, out) {
  let i = 0;
  while (i < PATH.length - 2 && k > PATH[i + 1][0]) i++;
  const a = PATH[i], b = PATH[i + 1], h = b[0] - a[0], t = (k - a[0]) / h, t2 = t * t, t3 = t2 * t;
  for (let c = 1; c < a.length; c++) out[c] = (2 * t3 - 3 * t2 + 1) * a[c] + (t3 - 2 * t2 + t) * h * slope(i, c) + (3 * t2 - 2 * t3) * b[c] + (t3 - t2) * h * slope(i + 1, c);
  return out;
}
const _f = new THREE.Vector3(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _w = new THREE.Vector3(), _x = new THREE.Vector3(), _m = new THREE.Matrix4(), POLE = new THREE.Vector3(-0.1, -1, 0.25), _k = [];

export class CeilingHand {
  // at: 구멍 가운데(천장 면), yaw: +x가 손이 붙을 쪽을 향하게 돌린 각도
  constructor(scene, at, yaw, { hole, onSlip } = {}) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x353130, roughness: 0.5 });
    mat.userData.unique = true;
    this.onSlip = onSlip || (() => {});
    this.root = new THREE.Group();
    this.root.position.copy(at);
    this.root.rotation.y = yaw;
    this.arm = new Arm(1, mat);
    this.arm.mesh.scale.setScalar(SIZE);
    this.hand = new GrabHand(mat, { fine: false });
    this.hand.root.scale.setScalar(HAND);
    for (const f of this.hand.fingers) f.mesh.rotation.z = Math.PI + (f.mesh.rotation.z - Math.PI) * 1.7;      // 손가락을 더 넓게 벌려 짚는다
    this.root.add(this.arm.mesh, this.hand.root);
    this.root.traverse((o) => { o.userData.dynamic = true; });
    scene.add(this.root);
    this.root.updateMatrixWorld(true);
    // 구멍 속은 빛을 비춰도 아무것도 안 보이는 완전한 어둠.
    // 팔이 잘린 것처럼 보이지 않게, 비치는 검은 막을 겹겹이 깔아 위로 갈수록 묻히게 하고 그 위는 꽉 막는다
    if (hole) {
      const add = (h, y, o) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(hole.w - 0.002, h, hole.d - 0.002), new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 1, metalness: 1, ...o }));
        m.position.copy(at).y += y + h / 2;
        scene.add(m);
        return m;
      };
      add(0.14, 0.115).receiveShadow = true;
      for (let i = 0; i < 8; i++) add(0.0005, 0.004 + i * 0.014, { transparent: true, opacity: 0.22, depthWrite: false });      // 상자의 아랫면과 옆면만 그려진다
    }
    this.at = this.root.localToWorld(new THREE.Vector3(0.6, -0.08, 0.2));      // 손이 있는 자리 (보이는지 따질 때, 소리가 나는 곳)
    this.clock = 0;
    this.off();
  }

  off() { this.root.visible = false; this.t = -1; }
  hang() { this.root.visible = true; this.t = -1; this._pose(0); }
  get hanging() { return this.root.visible && this.t < 0; }
  slip() { if (this.hanging) { this.t = 0; this.onSlip(); } }

  update(dt) {
    if (!this.root.visible) return;
    this.clock += dt;
    if (this.t >= 0) this.t += dt;
    const k = clamp01((this.t - GRIP) / PULL);
    if (k >= 1) { this.off(); return; }
    this._pose(k);
  }

  // k: 0 = 천장을 짚고 있다, 1 = 구멍 속으로 다 들어갔다
  _pose(k) {
    const { arm, hand, clock } = this, [, x, y, z, a, curl, sx, sy, sz] = along(k, _k), tense = clamp01(this.t / 0.15);
    _s.set(sx, sy, sz);
    arm.mesh.position.copy(_s);
    arm.reach(_p.set(x, y, z).sub(_s).divideScalar(SIZE), POLE);
    _w.copy(arm.wrist).multiplyScalar(SIZE).add(_s);
    // 손바닥이 천장(위)을 보고, 손가락은 구멍 반대쪽, 보는 사람 쪽으로 비스듬히 뻗는다. 구멍에 들어갈 때는 가장자리에 걸쳤다가 넘어간다
    const yaw = -0.75 + 0.35 * clamp01((k - 0.3) / 0.35);
    _f.set(Math.cos(a) * Math.cos(yaw), Math.sin(a), Math.cos(a) * Math.sin(yaw));
    _p.set(0, 1, 0).addScaledVector(_f, -_f.y).normalize();
    hand.root.quaternion.setFromRotationMatrix(_m.makeBasis(_x.crossVectors(_f, _p), _f, _p));
    hand.root.position.copy(_w).addScaledVector(_f, -WRIST * HAND);
    hand.close(curl);
    // 짚고 있을 때는 손가락을 하나씩 들었다 놓고, 들키면 다 붙인다
    const beat = clock * 0.55 % 2;
    hand.fingers.forEach((f, i) => {
      const lift = Math.max(0, Math.sin((beat - i * 0.09) * Math.PI / 0.3)) * (beat > i * 0.09 && beat < i * 0.09 + 0.3 ? 1 : 0) * (1 - tense);
      if (lift > 0.01) f.pose([f.angles[0] + 0.3 * lift, f.angles[1], f.angles[2]]);
    });
  }
}
