import * as THREE from 'three';
import { rng } from './textures.js';

// 바닥에 부딪힌 TV 화면에서 튀는 유리 파편. 한 덩어리 메시라 한 번에 그리고, 멈춘 뒤에는 바닥에 그대로 남는다.
// 튀는 모양은 늘 같다 (컷신을 건너뛰면 끝까지 계산해서 같은 자리에 놓는다)
const BIG = 44, SMALL = 116, G = 9.8, LIFE = 2.6;
const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _q = new THREE.Quaternion(), _axis = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

export class GlassBurst {
  // keepOut(자리, 속도): 벽이나 가구 속으로 들어간 파편을 바로잡는다
  constructor(parent, material, keepOut) {
    this.keepOut = keepOut;
    const r = rng(4404), N = BIG + SMALL, geo = new THREE.BufferGeometry();
    this.bits = Array.from({ length: N }, (_, i) => {
      const s = i < BIG ? 0.045 + r() * r() * 0.11 : 0.012 + r() * 0.028, a = r() * 6.3;       // 길쭉하고 뾰족한 세모
      const corner = (t, k) => new THREE.Vector3(Math.cos(a + t) * s * k, 0, Math.sin(a + t) * s * k);
      return {
        shape: [corner(0, 1), corner(2 + r() * 0.5, 0.45 + r() * 0.35), corner(3.9 + r() * 0.6, 0.5 + r() * 0.4)],
        u: r() * 2 - 1, out: 0.5 + r() ** 1.6 * 3.6, side: (r() - 0.5) * 2.6, up: 0.9 + r() * 3.4,
        tilt: new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * 0.5, 0, (r() - 0.5) * 0.5)),      // 다른 조각 위에 걸쳐 조금 기운 채 멈춘다
        spin: new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), rate: 8 + r() * 22, turn: r() * 6.3, lift: 0.004 + r() * 0.005 + s * 0.12,
        pos: new THREE.Vector3(), vel: new THREE.Vector3(), rot: new THREE.Quaternion(), flat: new THREE.Quaternion(), down: false,
      };
    });
    // 양면: 앞면과 뒤집은 뒷면
    this.at = new THREE.BufferAttribute(new Float32Array(N * 18), 3).setUsage(THREE.DynamicDrawUsage);
    this.normal = new THREE.BufferAttribute(new Float32Array(N * 18), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.at);
    geo.setAttribute('normal', this.normal);
    const m = this.mesh = new THREE.Mesh(geo, material);
    m.userData.dynamic = true;             // 정적 메시 병합에서 뺀다
    m.frustumCulled = false;
    m.receiveShadow = true;
    m.visible = false;
    parent.add(m);
    this.t = LIFE;
  }

  clear() { this.mesh.visible = false; this.t = LIFE; }

  // a, b: 바닥에 닿은 화면 모서리의 양 끝. 앞(+z)으로 퍼진다
  start(a, b) {
    this.t = 0;
    for (const s of this.bits) {
      s.pos.lerpVectors(a, b, s.u * 0.5 + 0.5).add(_v.set(0, 0.03, 0.02));
      s.vel.set(s.side + s.u * 0.9, s.up, s.out);
      s.rot.setFromAxisAngle(s.spin, s.turn);
      s.flat.setFromAxisAngle(UP, s.turn).premultiply(s.tilt);
      s.down = false;
    }
    this.mesh.visible = true;
    this.write();
  }

  finish() { while (this.t < LIFE) this.step(1 / 60); this.write(); }

  update(dt) {
    if (this.t >= LIFE) return;
    for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 60) this.step(Math.min(left, 1 / 60));
    this.write();
  }

  step(dt) {
    this.t += dt;
    for (const s of this.bits) {
      s.vel.y -= G * dt;
      s.pos.addScaledVector(s.vel, dt);
      this.keepOut(s.pos, s.vel);
      if (s.pos.y <= s.lift) {
        s.pos.y = s.lift;
        s.vel.y = s.vel.y < -0.6 ? -s.vel.y * 0.3 : 0;      // 한두 번 튀고
        s.down = true;
      }
      if (s.down) {                                          // 바닥을 미끄러지다 납작하게 눕는다
        const drag = Math.exp(-dt * (s.pos.y > s.lift ? 1 : 7));
        s.vel.x *= drag; s.vel.z *= drag;
        s.rot.slerp(s.flat, 1 - Math.exp(-dt * 14));
      } else s.rot.premultiply(_q.setFromAxisAngle(_axis.copy(s.spin), s.rate * dt));
    }
    if (this.t >= LIFE) for (const s of this.bits) s.rot.copy(s.flat);
  }

  write() {
    let i = 0;
    for (const s of this.bits) {
      _n.copy(UP).applyQuaternion(s.rot);
      for (const [order, sign] of [[[0, 2, 1], 1], [[0, 1, 2], -1]]) for (const k of order) {
        _v.copy(s.shape[k]).applyQuaternion(s.rot).add(s.pos);
        this.at.setXYZ(i, _v.x, Math.max(0.002, _v.y), _v.z);
        this.normal.setXYZ(i++, _n.x * sign, _n.y * sign, _n.z * sign);
      }
    }
    this.at.needsUpdate = this.normal.needsUpdate = true;
  }
}
