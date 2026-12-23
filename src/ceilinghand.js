import * as THREE from 'three';
import { Arm, GrabHand, WRIST } from './figure.js';

// 복도 천장의 빠진 타일 구멍에서 늘어져 있던 괴물의 손이, 쳐다보는 순간 쓱 끌려 올라간다.
// 원점 = 구멍 가운데의 천장 면, +x = 보는 사람 쪽(구멍이 긴 방향), +y 위. 팔은 구멍 속 -x 쪽에서 나온다
const SIZE = 1.25, HAND = 1.2;             // 팔과 손의 크기 (그 사람 몸에 맞춘 배율)
const GRIP = 0.28, PULL = 1.15;            // 들킨 뒤 멈칫하는 시간, 다 들어가는 데 걸리는 시간 (초)
// 힘 빠진 손: 손가락(검지, 중지, 약지, 새끼, 엄지)의 마디가 손바닥 쪽으로 굽은 각도, 옆으로 벌어진 정도
const LIMP = [[0.02, 0.22, 0.16], [0.1, 0.28, 0.2], [0.18, 0.36, 0.24], [0.27, 0.44, 0.28], [0.22, 0.22, 0.2]];
const FAN = [0.06, 0.015, -0.03, -0.09, 0.28];
const TWIST = 1.05;                        // 손이 옆으로 돌아간 정도: 굽은 손가락이 옆모습으로 보이게
const clamp01 = (t) => Math.min(1, Math.max(0, t));
const ease = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };
const _f = new THREE.Vector3(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _w = new THREE.Vector3(), _x = new THREE.Vector3(), _m = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);

export class CeilingHand {
  // at: 구멍 가운데(천장 면), yaw: +x가 보는 사람 쪽을 향하게 돌린 각도
  constructor(scene, at, yaw, { hole, onSlip } = {}) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x2c2a2a, roughness: 0.5 });
    mat.userData.unique = true;
    this.onSlip = onSlip || (() => {});
    this.root = new THREE.Group();
    this.root.position.copy(at);
    this.root.rotation.y = yaw;
    this.root.userData.dynamic = true;
    this.arm = new Arm(1, mat);
    this.arm.mesh.scale.setScalar(SIZE);
    this.hand = new GrabHand(mat);
    this.hand.fingers.forEach((f, n) => { f.mesh.rotation.z = Math.PI + FAN[n]; });
    this.hand.root.scale.setScalar(HAND);
    this.root.add(this.arm.mesh, this.hand.root);
    this.root.traverse((o) => { o.userData.dynamic = true; });
    scene.add(this.root);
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
    this.at = at.clone().setY(at.y - 0.55);      // 손이 있는 자리 (보이는지 따질 때, 소리가 나는 곳)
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

  // k: 0 = 늘어져 있다, 1 = 구멍 속으로 다 들어갔다
  _pose(k) {
    const { arm, hand, clock } = this, idle = 1 - clamp01(this.t / GRIP), up = ease(k / 0.72), back = ease((k - 0.35) / 0.65);
    const sway = 0.05 * Math.sin(clock * 0.9) * idle;
    // 손목: 곧장 끌려 올라간 다음, 천장 속에서 뒤로 빠진다
    _w.set(0.16 - 0.06 * up - 1.6 * back, -0.52 + 0.66 * up, 0.04 + sway * 0.6);
    _s.set(-0.5 - 1.6 * back, 0.16, 0);
    arm.mesh.position.copy(_s);
    arm.reach(_p.copy(_w).sub(_s).divideScalar(SIZE), UP);
    _w.copy(arm.wrist).multiplyScalar(SIZE).add(_s);
    // 손은 손목에서 툭 꺾여 처진다. 끌려갈 때는 끌려가는 반대쪽으로 눕는다
    const a = -1.5 + 1.44 * ease((k - 0.25) / 0.5), flop = 0.12 * (1 - up) + 0.05 * Math.sin(clock * 0.9 - 0.8) * idle;
    _f.set(Math.cos(a), Math.sin(a), sway).normalize();
    _p.set(Math.sin(a), -Math.cos(a), 0).addScaledVector(_f, -(Math.sin(a) * _f.x - Math.cos(a) * _f.y)).normalize();
    _p.applyAxisAngle(_f, TWIST);
    _x.crossVectors(_f, _p);
    _f.applyAxisAngle(_x, flop); _p.applyAxisAngle(_x, flop);
    hand.root.quaternion.setFromRotationMatrix(_m.makeBasis(_x, _f, _p));
    hand.root.position.copy(_w).addScaledVector(_f, -WRIST * HAND);
    // 힘이 빠져 저절로 굽은 손가락. 들키면 한 번 움찔하고, 끌려 올라가면서 조금 펴진다
    const jerk = Math.sin(Math.PI * clamp01(this.t / 0.3));
    hand.fingers.forEach((f, n) => {
      const c = 1 + 0.07 * Math.sin(clock * 1.1 - n * 0.7) * idle + 0.3 * jerk - 0.35 * up;
      f.pose(LIMP[n].map((v) => -v * c));
    });
  }
}
