import * as THREE from 'three';

// 1인칭 이동: WASD, Shift 달리기, 마우스 시점(포인터 잠금).
// 눈높이와 몸 폭은 조절 패널에서 바꾼다 (eye, radius).
export const WALK = 1.9;   // m/s
const RUN = 3.45;   // 처음 4.3에서 20% 늦춤
const CROUCH = 1.0;     // 앉아서 걷기 (m/s)
const CROUCH_DROP = 0.42; // 앉으면 눈높이가 이만큼(비율) 낮아진다
const ACCEL = 10;
const SENS = 0.0022;

export class Player {
  constructor(camera, dom, colliders) {
    this.camera = camera;
    this.dom = dom;
    this.colliders = colliders;
    this.pos = new THREE.Vector3(0, 0, 2.8);
    this.vel = new THREE.Vector2();
    this.yaw = 0;          // 0 = -z(북쪽, 문 방향)
    this.pitch = 0;
    this.keys = new Set();
    this.bobPhase = 0;
    this.bob = 0;
    this.locked = false;
    this.eye = 1.14;      // 눈높이 (m)
    this.radius = 0.2;    // 몸 반지름 (m) — 벽·책상과 이만큼 떨어진다
    this.onStep = null;
    this.groundY = 0;     // 바닥 높이 (학교 맵의 층 높이)
    this.crouch = false;  // C키: 앉아서 이동 (머리 흔들림·발소리 없음, 달리기 안 됨)
    this.crouchK = 0;     // 앉은 정도 0..1 (부드럽게 바뀜)
    this.noclip = false;  // 벽 통과 (맵 둘러보기용)   // 발이 바닥에 닿을 때마다 불린다 ({ running })

    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.yaw -= e.movementX * SENS;
      this.pitch -= e.movementY * SENS;
      this.pitch = THREE.MathUtils.clamp(this.pitch, -1.45, 1.45);
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.dom;
      if (!this.locked) this.keys.clear();
    });
  }

  lock() { this.dom.requestPointerLock?.(); }

  // e.code를 쓰므로 한글 입력 상태여도 WASD가 그대로 동작한다.
  keyDown(code) { this.keys.add(code); }
  keyUp(code) { this.keys.delete(code); }

  update(dt) {
    const k = this.keys;
    let fx = 0, fz = 0;
    if (k.has('KeyW')) fz -= 1;
    if (k.has('KeyS')) fz += 1;
    if (k.has('KeyA')) fx -= 1;
    if (k.has('KeyD')) fx += 1;
    const running = !this.crouch && (k.has('ShiftLeft') || k.has('ShiftRight'));
    const speed = this.crouch ? CROUCH : running ? RUN : WALK;
    this.crouchK += ((this.crouch ? 1 : 0) - this.crouchK) * (1 - Math.exp(-dt * 9));

    const len = Math.hypot(fx, fz) || 1;
    fx /= len; fz /= len;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    // 카메라 기준 방향을 세계 좌표로
    const wx = fx * c + fz * s;
    const wz = -fx * s + fz * c;
    const tx = wx * speed, tz = wz * speed;
    const a = 1 - Math.exp(-ACCEL * dt);
    this.vel.x += (tx - this.vel.x) * a;
    this.vel.y += (tz - this.vel.y) * a;

    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.y * dt;
    if (!this.noclip) for (let i = 0; i < 3; i++) this._collide();

    // 걸을 때 머리가 살짝 흔들림
    const v = this.vel.length();
    const prevStep = Math.floor(this.bobPhase / Math.PI);
    this.bobPhase += dt * v * (running ? 2.6 : 3.2);
    // 머리 흔들림 한 번(위상 π) = 한 걸음. 머리가 가장 낮아질 즈음 발소리를 낸다.
    if (Math.floor(this.bobPhase / Math.PI) !== prevStep && v > 0.35 && !this.crouch) this.onStep?.({ running: running && v > WALK + 0.2 });
    const amp = this.crouch ? 0 : Math.min(v / RUN, 1) * (running ? 0.045 : 0.03);
    this.bob += (Math.sin(this.bobPhase * 2) * amp - this.bob) * Math.min(1, dt * 12);

    this.camera.position.set(this.pos.x, this.groundY + this.eye * (1 - CROUCH_DROP * this.crouchK) + this.bob, this.pos.z);
    this.camera.rotation.set(this.pitch, this.yaw, Math.sin(this.bobPhase) * amp * 0.15, 'YXZ');
    this.speed = v;
    this.running = running && v > WALK + 0.2;
  }

  // (x, z)에서 (dx, dz) 방향(길이 1)으로 max미터 안에 처음 닿는 벽까지의 거리 (책상처럼 낮은 것은 뺀다). 없으면 max
  clearance(x, z, dx, dz, max) {
    let best = max;
    for (const b of this.colliders) {
      const ox = x - b.x, oz = z - b.z;
      if (b.low || b.hx < 0 || Math.abs(ox) > b.hx + b.hz + max || Math.abs(oz) > b.hx + b.hz + max) continue;
      const cs = Math.cos(b.rot), sn = Math.sin(b.rot);
      let t0 = 0, t1 = best;
      for (const [o, d, h] of [[ox * cs - oz * sn, dx * cs - dz * sn, b.hx], [ox * sn + oz * cs, dx * sn + dz * cs, b.hz]]) {
        if (Math.abs(d) < 1e-6) { if (Math.abs(o) > h) t1 = -1; continue; }
        const a = (-h - o) / d, c = (h - o) / d;
        t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c));
      }
      if (t0 <= t1) best = Math.min(best, t0);
    }
    return best;
  }

  // 원(플레이어)과 회전된 직사각형(벽, 상자)의 충돌을 밀어내기로 해결
  _collide() {
    const p = this.pos;
    const RADIUS = this.radius;
    for (const b of this.colliders) {
      const dx = p.x - b.x, dz = p.z - b.z;
      const cs = Math.cos(b.rot), sn = Math.sin(b.rot);
      const lx = dx * cs - dz * sn;
      const lz = dx * sn + dz * cs;
      if (Math.abs(lx) > b.hx + RADIUS || Math.abs(lz) > b.hz + RADIUS) continue;
      const qx = THREE.MathUtils.clamp(lx, -b.hx, b.hx);
      const qz = THREE.MathUtils.clamp(lz, -b.hz, b.hz);
      let ox = lx - qx, oz = lz - qz;
      const d = Math.hypot(ox, oz);
      let px, pz;
      if (d > 1e-6) {
        if (d >= RADIUS) continue;
        const push = RADIUS - d;
        px = ox / d * push; pz = oz / d * push;
      } else {
        // 중심이 상자 안: 가장 얕은 쪽으로 꺼낸다
        const ex = b.hx - Math.abs(lx), ez = b.hz - Math.abs(lz);
        if (ex < ez) { px = Math.sign(lx || 1) * (ex + RADIUS); pz = 0; }
        else { px = 0; pz = Math.sign(lz || 1) * (ez + RADIUS); }
      }
      p.x += px * cs + pz * sn;
      p.z += -px * sn + pz * cs;
    }
  }
}
