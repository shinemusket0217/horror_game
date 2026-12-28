import * as THREE from 'three';

// 1인칭 이동: WASD, Shift 달리기, 마우스 시점(포인터 잠금).
// 눈높이와 몸 폭은 조절 패널에서 바꾼다 (eye, radius).
export const WALK = 1.9;   // m/s
const RUN = 3.45;   // 처음 4.3에서 20% 늦춤
const CROUCH = 1.0;     // 앉아서 걷기 (m/s)
const CROUCH_DROP = 0.42; // 앉으면 눈높이가 이만큼(비율) 낮아진다
const ACCEL = 10;
const SENS = 0.0022;
const NONE = new Set();
const LOW_TOP = 0.75;     // 낮은 가구(책상)의 높이: 이보다 높은 시선은 넘어간다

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
    this.sens = 1;        // 마우스 감도 (배율)
    this.eye = 1.14;      // 눈높이 (m)
    this.radius = 0.2;    // 몸 반지름 (m) — 벽·책상과 이만큼 떨어진다
    this.onStep = null;
    this.groundY = 0;     // 바닥 높이 (학교 맵의 층 높이)
    this.crouch = false;  // C키: 앉아서 이동 (머리 흔들림·발소리 없음, 달리기 안 됨)
    this.crouchK = 0;     // 앉은 정도 0..1 (부드럽게 바뀜)
    this.rooted = false;  // 걸음만 멈춘다 (둘러볼 수는 있다)
    this.leash = null;    // 시선을 붙들어 두는 방향 { yaw, pitch, x, y } (x, y: 벗어날 수 있는 각도)
    this.frozen = false;  // 물건을 가까이 보는 동안 (closeup.js): 시선과 걸음을 멈춘다
    this.rise = null;     // 자리마다 더 딛고 올라서는 높이 (x, z) → m. 무너진 벽의 밑동을 넘을 때
    this.lift = 0;
    this.noclip = false;  // 벽 통과 (맵 둘러보기용)   // 발이 바닥에 닿을 때마다 불린다 ({ running })

    document.addEventListener('mousemove', (e) => {
      if (!this.locked || this.frozen) return;
      this.yaw -= e.movementX * SENS * this.sens;
      this.pitch -= e.movementY * SENS * this.sens;
      this.pitch = THREE.MathUtils.clamp(this.pitch, -1.45, 1.45);
      this.tether();
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.dom;
      if (!this.locked) this.keys.clear();
    });
  }

  // leash가 있으면 그 방향에서 조금만 벗어나게 붙든다
  tether() {
    const l = this.leash; if (!l) return;
    this.yaw = l.yaw + THREE.MathUtils.clamp(Math.atan2(Math.sin(this.yaw - l.yaw), Math.cos(this.yaw - l.yaw)), -l.x, l.x);
    this.pitch = THREE.MathUtils.clamp(this.pitch, l.pitch - l.y, l.pitch + l.y);
  }

  lock() { this.dom.requestPointerLock?.()?.catch?.(() => {}); }      // Esc 직후에는 브라우저가 잠깐 거절한다: 다시 클릭하면 된다

  // e.code를 쓰므로 한글 입력 상태여도 WASD가 그대로 동작한다.
  keyDown(code) { this.keys.add(code); }
  keyUp(code) { this.keys.delete(code); }

  update(dt) {
    const k = this.frozen || this.rooted ? NONE : this.keys;
    let fx = 0, fz = 0;
    if (k.has('KeyW')) fz -= 1;
    if (k.has('KeyS')) fz += 1;
    if (k.has('KeyA')) fx -= 1;
    if (k.has('KeyD')) fx += 1;
    if (!this.crouch && this.crouchK > 0.7 && this.under()) this.crouch = true;      // 낮은 구멍 밑에서는 일어설 수 없다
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

    this.lift += ((this.rise?.(this.pos.x, this.pos.z) || 0) - this.lift) * (1 - Math.exp(-dt * 14));
    this.camera.position.set(this.pos.x, this.groundY + this.lift + this.eye * (1 - CROUCH_DROP * this.crouchK) + this.bob, this.pos.z);
    this.camera.rotation.set(this.pitch, this.yaw, Math.sin(this.bobPhase) * amp * 0.15, 'YXZ');
    this.speed = v;
    this.running = running && v > WALK + 0.2;
  }

  // (x, z)에서 (dx, dz) 방향(길이 1)으로 max미터 안에 처음 닿는 벽까지의 거리 (책상처럼 낮은 것은 뺀다). 없으면 max
  clearance(x, z, dx, dz, max) {
    let best = max;
    for (const b of this.colliders) {
      const ox = x - b.x, oz = z - b.z;
      if (b.low || b.hx < 0 || (b.crawl && this.crouchK > 0.7) || Math.abs(ox) > b.hx + b.hz + max || Math.abs(oz) > b.hx + b.hz + max) continue;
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

  // a에서 b를 볼 때 벽·가구에 가려지는지 ({x, y, z}, y = 바닥에서 높이). 책상처럼 낮은 것은 위로 넘겨다볼 수 있다
  blocked(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    return this.colliders.some((c) => {
      if (c.hx < 0 || c.crawl) return false;
      const cs = Math.cos(c.rot), sn = Math.sin(c.rot), ox = a.x - c.x, oz = a.z - c.z;
      let t0 = 0, t1 = 1;
      for (const [o, d, h] of [[ox * cs - oz * sn, dx * cs - dz * sn, c.hx], [ox * sn + oz * cs, dx * sn + dz * cs, c.hz]]) {
        if (Math.abs(d) < 1e-6) { if (Math.abs(o) > h) return false; continue; }
        const p = (-h - o) / d, q = (h - o) / d;
        t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q));
      }
      return t0 <= t1 && (!c.low || Math.min(a.y + dy * t0, a.y + dy * t1) < LOW_TOP);
    });
  }

  // from에서 to까지 책상·벽을 피해 가는 길 [{x, z}, …] (쫓아오는 사람용, R = 몸 반지름). 길이 없으면 null
  findPath(from, to, R) {
    const C = 0.12, M = 2.5;
    const x0 = Math.min(from.x, to.x) - M, z0 = Math.min(from.z, to.z) - M;
    const w = Math.ceil((Math.abs(from.x - to.x) + M * 2) / C), h = Math.ceil((Math.abs(from.z - to.z) + M * 2) / C);
    const near = this.colliders.filter((b) => {
      const r = Math.hypot(b.hx, b.hz) + R;
      return b.hx > 0 && b.x > x0 - r && b.x < x0 + w * C + r && b.z > z0 - r && b.z < z0 + h * C + r;
    });
    // 가장 가까운 벽·가구까지의 거리가 R 이상인지. 양 끝 근처는 가구에 붙어 서 있을 수 있어 봐준다 (속으로 지나가지만 않게)
    const free = (x, z) => {
      const need = Math.min(Math.hypot(x - from.x, z - from.z), Math.hypot(x - to.x, z - to.z)) < 0.4 ? 0.02 : R;
      return near.every((b) => {
        const dx = x - b.x, dz = z - b.z, cs = Math.cos(b.rot), sn = Math.sin(b.rot);
        return Math.hypot(Math.max(0, Math.abs(dx * cs - dz * sn) - b.hx), Math.max(0, Math.abs(dx * sn + dz * cs) - b.hz)) >= need;
      });
    };
    const clear = (a, b) => {
      const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.06);
      for (let k = 1; k < n; k++) if (!free(a.x + (b.x - a.x) * k / n, a.z + (b.z - a.z) * k / n)) return false;
      return true;
    };
    if (clear(from, to)) return [from, to];
    const at = (i) => ({ x: x0 + (i % w + 0.5) * C, z: z0 + (Math.floor(i / w) + 0.5) * C });
    const cell = (p) => Math.floor((p.x - x0) / C) + Math.floor((p.z - z0) / C) * w;
    // 목적지에서부터 물결처럼 퍼져 나가며 다음 칸을 적어 둔다 (너비 우선 탐색)
    const next = new Int32Array(w * h).fill(-1);
    const goal = cell(to), start = cell(from), queue = [goal];
    next[goal] = goal;
    for (let q = 0; q < queue.length && next[start] < 0; q++) {
      const i = queue[q], cx = i % w;
      for (const [k, ok] of [[i - 1, cx > 0], [i + 1, cx < w - 1], [i - w, i >= w], [i + w, i < w * (h - 1)]]) {
        if (!ok || next[k] !== -1) continue;      // -1 = 아직 안 가 봄, -2 = 막힘
        const p = at(k);
        if (k !== start && !free(p.x, p.z)) { next[k] = -2; continue; }
        next[k] = i;
        queue.push(k);
      }
    }
    if (next[start] < 0) return null;
    const cells = [from];
    for (let i = start; i !== goal; i = next[i]) cells.push(at(next[i]));
    cells[cells.length - 1] = to;            // 마지막은 칸 가운데가 아니라 정확한 자리로
    // 곧장 갈 수 있는 구간은 한 번에 (계단처럼 꺾인 길을 펴 준다)
    const path = [from];
    for (let i = 0; i < cells.length - 1;) {
      let j = cells.length - 1;
      while (j > i + 1 && !clear(cells[i], cells[j])) j--;
      path.push(cells[i = j]);
    }
    return path;
  }

  // from에서 곧장 갈 수 있는지 재는 함수를 준다 (R = 몸 반지름, reach = 잴 수 있는 거리). 여러 곳을 한 번에 견줄 때 쓴다
  sweep(from, R, reach) {
    const near = this.colliders.filter((b) => b.hx > 0 && !b.crawl && Math.hypot(b.x - from.x, b.z - from.z) < reach + R + Math.hypot(b.hx, b.hz));
    return (to) => {
      const n = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.08);
      for (let k = 1; k < n; k++) {
        const x = from.x + (to.x - from.x) * k / n, z = from.z + (to.z - from.z) * k / n, need = Math.min(k, n - k) * 0.08 < 0.3 ? 0.02 : R;      // 양 끝은 가구에 붙어 있어도 봐준다
        for (const b of near) { const dx = x - b.x, dz = z - b.z, cs = Math.cos(b.rot), sn = Math.sin(b.rot); if (Math.hypot(Math.max(0, Math.abs(dx * cs - dz * sn) - b.hx), Math.max(0, Math.abs(dx * sn + dz * cs) - b.hz)) < need) return false; }
      }
      return true;
    };
  }

  // 낮은 구멍(crawl)의 바로 밑에 있는가
  under() {
    return this.colliders.some((b) => {
      if (!b.crawl || b.hx < 0) return false;
      const dx = this.pos.x - b.x, dz = this.pos.z - b.z, cs = Math.cos(b.rot), sn = Math.sin(b.rot);
      return Math.abs(dx * cs - dz * sn) < b.hx + this.radius && Math.abs(dx * sn + dz * cs) < b.hz + this.radius;
    });
  }

  // 원(플레이어)과 회전된 직사각형(벽, 상자)의 충돌을 밀어내기로 해결
  _collide() {
    const p = this.pos;
    const RADIUS = this.radius;
    for (const b of this.colliders) {
      if (b.crawl && this.crouchK > 0.7) continue;      // 낮은 구멍(crawl)은 앉으면 지나간다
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
