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

  // 지금 자리에서 to까지 책상·벽을 피해 가는 길 [{x, z}, …] (컷신용). 길이 없으면 null
  findPath(to) {
    const C = 0.1, M = 5, R = this.radius * 0.95;
    const x0 = Math.min(this.pos.x, to.x) - M, z0 = Math.min(this.pos.z, to.z) - M;
    const w = Math.ceil((Math.abs(this.pos.x - to.x) + M * 2) / C), h = Math.ceil((Math.abs(this.pos.z - to.z) + M * 2) / C);
    const near = this.colliders.filter((b) => {
      const r = Math.hypot(b.hx, b.hz) + R;
      return b.x > x0 - r && b.x < x0 + w * C + r && b.z > z0 - r && b.z < z0 + h * C + r;
    });
    const free = (x, z) => near.every((b) => {
      const dx = x - b.x, dz = z - b.z, cs = Math.cos(b.rot), sn = Math.sin(b.rot);
      return Math.hypot(Math.max(0, Math.abs(dx * cs - dz * sn) - b.hx), Math.max(0, Math.abs(dx * sn + dz * cs) - b.hz)) >= R;
    });
    const at = (i) => ({ x: x0 + (i % w + 0.5) * C, z: z0 + (Math.floor(i / w) + 0.5) * C });
    const cell = (p) => Math.floor((p.x - x0) / C) + Math.floor((p.z - z0) / C) * w;
    // 목적지에서부터 물결처럼 퍼져 나가며 다음 칸을 적어 둔다 (너비 우선 탐색)
    const next = new Int32Array(w * h).fill(-1);
    const goal = cell(to), start = cell(this.pos), queue = [goal];
    next[goal] = goal;
    for (let q = 0; q < queue.length && next[start] < 0; q++) {
      const i = queue[q], cx = i % w;
      for (const [k, ok] of [[i - 1, cx > 0], [i + 1, cx < w - 1], [i - w, i >= w], [i + w, i < w * (h - 1)]]) {
        if (!ok || next[k] >= 0) continue;
        const p = at(k);
        // 벽에 바짝 붙어 서 있으면 지금 칸이 막힌 것으로 나올 수 있어 바로 옆은 봐준다
        if (!free(p.x, p.z) && Math.hypot(p.x - this.pos.x, p.z - this.pos.z) > C * 1.5) continue;
        next[k] = i;
        queue.push(k);
      }
    }
    if (next[start] < 0) return null;
    const cells = [{ x: this.pos.x, z: this.pos.z }];
    for (let i = start; i !== goal; i = next[i]) cells.push(at(next[i]));
    cells.splice(cells.length > 2 ? -2 : -1, 2, { x: to.x, z: to.z });   // 마지막은 칸 가운데가 아니라 정확한 자리로
    // 곧장 갈 수 있는 구간은 한 번에 (계단처럼 꺾인 길을 펴 준다)
    const clear = (a, b) => {
      const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.05);
      for (let k = 1; k < n; k++) if (!free(a.x + (b.x - a.x) * k / n, a.z + (b.z - a.z) * k / n)) return false;
      return true;
    };
    const path = [cells[0]];
    for (let i = 0; i < cells.length - 1;) {
      let j = cells.length - 1;
      while (j > i + 1 && !clear(cells[i], cells[j])) j--;
      path.push(cells[i = j]);
    }
    return path;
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
