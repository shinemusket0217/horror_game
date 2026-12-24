import * as THREE from 'three';
import { bendLeg } from './limbs.js';
// 교무실의 괴물이 불빛 속에서 몸을 일으켜 걸어 나온다 (lurker.js의 몸을 움직인다)
//   불이 켜졌을 때는 이미 이쪽으로 몸을 기울여 오는 중이다. 얼굴을 코앞까지 들이민 다음, 허리 → 등 → 목 순서로 천천히 펴면서 짚었던 손을 하나씩 떼고, 플레이어 쪽으로 한 발씩 다가온다. 다 일어서고 나면 두세 걸음 만에 성큼성큼 빨라진다
//   발은 디딘 자리에 붙어 있고(다리는 발에 맞춰 굽는다), 한 걸음마다 다음 디딜 자리를 새로 정한다
// 좌표는 교무실 좌표. 시간은 불이 켜진 뒤부터 잰 초
export const RISE = { still: 1.5, up: 4.6, walk: 2.6, off: { R: 2.3, L: 3.2 }, drop: 1.7 };      // 일어나기 시작하는 때, 일어나는 데 걸리는 시간, 첫걸음, 손을 떼는 때, 손이 내려오는 시간
const PUSH = { from: -0.1, to: 0.24, time: 1.75, slow: 1.7, waist: 0.6, chest: 0.2, neck: -0.45 };      // 얼굴 들이밀기: 숙인 자세(lurker.lean)의 얼굴에서 눈 쪽으로 이만큼(m) 떨어진 데서 시작해 이만큼 다가온다. 1m마다 더 숙이는 각도
const STEP = { len: 0.4, time: 1.0, rest: 0.14, lift: 0.07, wide: 0.1, turn: 0.5 }, STOP = 0.95, ANKLE = 0.1;      // 걸음: 길이, 시간, 쉬는 시간, 드는 높이, 벌린 폭, 한 걸음에 도는 각도. 플레이어 앞에서 멈추는 거리
// 다 일어선 뒤의 걸음 (초속 len / time = 2.4 m. 플레이어는 걸으면 1.9, 달리면 3.45). after: 다 일어서기 이만큼 전부터 빨라지기 시작해, gain초에 걸쳐 다 빨라진다
const FAST = { len: 0.8, time: 0.333, rest: 0, lift: 0.11, wide: 0.08, turn: 0.6, after: -0.5, gain: 1.6, lean: 0.13, swing: 0.34 };
const TALL = { waist: [0.16, 0, 0.02], chest: [0.3, 0.02, -0.03], neck: [-0.3, 0, 0.04], y: -0.05 };      // 다 일어선 자세 (조금 구부정하다)
const HANG = { arm: -0.22, out: -0.03, fore: -0.42, hand: 0.1, curl: [[0.2, 0.4, 0.25], [0.25, 0.45, 0.3], [0.3, 0.5, 0.3], [0.32, 0.55, 0.35], [0.1, 0.25, 0.2]] };      // 늘어뜨린 팔

const { min, max, sin, cos, PI, hypot, sqrt } = Math, clamp = (v, a, b) => min(b, max(a, v)), mix = (a, b, k) => a + (b - a) * k, wrap = (a) => Math.atan2(sin(a), cos(a));
const ease = (t, a, b) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const other = (S) => (S === 'L' ? 'R' : 'L'), sign = (S) => (S === 'L' ? 1 : -1);      // 몸의 +x가 왼쪽

export class Rise {
  // route(a, b): a에서 b까지 가구를 피해 가는 길 [{x, z}, …] (없으면 null) · step(pos): 발을 디뎠다 (교무실 좌표)
  constructor(lurker, { route, step }) {
    this.lurker = lurker; this.route = route; this.onStep = step; this.on = false;
    this.bones = {}; for (const S of ['L', 'R']) this.bones[S] = ['arm' + S, 'fore' + S, 'hand' + S, ...[0, 1, 2, 3, 4].flatMap((i) => [1, 2, 3].map((j) => `f${i}${j}${S}`))];
    this.kept = {}; for (const S of ['L', 'R']) for (const n of this.bones[S]) this.kept[n] = new THREE.Quaternion();
    this._v = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler();
  }
  // 몸을 다 일으켰는가
  get done() { return this.on && this.t > RISE.still + RISE.up; }

  // 허리를 숙이고 있는 자세(lurker.lean)에서 시작한다. eye: 플레이어의 눈 (월드)
  start(eye) {
    const { body, joint: J, root } = this.lurker, p = body.position;
    this.on = true; this.t = 0; this.wait = 0; this.step = null; this.side = 'R'; this.pace = this.swing = this.pose = 0;
    this.pos = { x: p.x, z: p.z }; this.yaw = body.rotation.y; this.y0 = p.y;
    this.feet = {};
    for (const S of ['L', 'R']) {
      const v = root.worldToLocal(J['foot' + S].getWorldPosition(this._v));
      this.feet[S] = { x: v.x, z: v.z, y: ANKLE, yaw: this.yaw, pitch: 0 };
    }
    this.head = root.worldToLocal(J.head.getWorldPosition(new THREE.Vector3())); this.toEye = root.worldToLocal(eye.clone()).sub(root.worldToLocal(this.lurker.face)).normalize(); this.shift = new THREE.Vector3();
  }
  stop() { this.on = false; }

  // 걸음의 값: 느린 걸음과 빠른 걸음 사이
  gait(k) { return mix(STEP[k], FAST[k], this.pace); }

  // 다음 걸음: goal 쪽으로 한 발. 다 왔으면 look 쪽으로 몸만 돌린다
  plan(goal, stop, look) {
    const { pos } = this, to = { ...pos }, stood = RISE.still + RISE.up + FAST.after;
    this.pace = ease(this.t, stood, stood + FAST.gain);
    let left = min(this.gait('len'), hypot(goal.x - pos.x, goal.z - pos.z) - stop);
    const path = left > 0.1 ? this.route(pos, goal) : null, face = path ? path[1] : look, turn = wrap(Math.atan2(face.x - pos.x, face.z - pos.z) - this.yaw);
    left *= 1 - this.pace * 0.7 * ease(Math.abs(turn), 0.5, 1.5);      // 빨리 걸을 때 크게 꺾으려면 보폭을 줄이고 돈다
    const go = left;
    if (path) for (let i = 1; i < path.length && left > 0; i++) {
      const dx = path[i].x - to.x, dz = path[i].z - to.z, d = hypot(dx, dz), k = d > left ? left / d : 1;
      to.x += dx * k; to.z += dz * k; left -= d * k;
    }
    if (!path && Math.abs(turn) < 0.55) { this.wait = 0.2; return; }
    const S = this.side = other(this.side), yaw = this.yaw + clamp(turn, -this.gait('turn'), this.gait('turn')), c = cos(yaw), s = sin(yaw), x = sign(S) * this.gait('wide'), z = path ? go / 2 : 0;
    this.step = { S, u: 0, time: path ? this.gait('time') * mix(1, max(0.7, go / this.gait('len')), this.pace) : mix(STEP.time, 0.5, this.pace), from: { ...pos, yaw: this.yaw }, to: { ...to, yaw }, a: { ...this.feet[S] }, b: { x: to.x + x * c + z * s, z: to.z - x * s + z * c, y: ANKLE, yaw: yaw + sign(S) * 0.12, pitch: 0 } };
  }

  // goal: 다가갈 자리, stop: 그 앞에서 멈추는 거리, look: 다 와서 바라볼 자리
  update(dt, goal, stop = STOP, look = goal) {
    if (!this.on) return;
    const t = this.t += dt;
    const L = this.lurker, { body, joint: J, root } = L, set = (n, x, y = 0, z = 0) => J[n].rotation.set(x, y, z), at = (n) => (t - RISE.still) / RISE.up - n, push = mix(PUSH.from, PUSH.to, 1 - (1 - clamp(t / PUSH.time, 0, 1)) ** PUSH.slow);

    // ── 걸음 ──
    if (this.step) {
      const s = this.step; s.u += dt / s.time;
      if (s.u >= 1) { this.feet[s.S] = s.b; this.pos = { x: s.to.x, z: s.to.z }; this.yaw = s.to.yaw; this.step = null; this.wait = this.gait('rest'); this.onStep(s.b, this.pace); }
    } else if (t > RISE.walk) this.wait -= dt;
    if (!this.step && t > RISE.walk && this.wait <= 0) this.plan(goal, stop, look);      // 빠른 걸음은 쉬지 않고 이어진다
    this.pose += ((this.step ? this.pace : 0) - this.pose) * (1 - Math.exp(-dt * 6)); const fast = this.pose;
    const s = this.step, u = s ? s.u : 0, go = mix(u, ease(u, 0, 1), 0.7 * (1 - this.pace)), arc = sin(PI * u), side = s ? sign(s.S) : 0;
    const x = s ? mix(s.from.x, s.to.x, go) : this.pos.x, z = s ? mix(s.from.z, s.to.z, go) : this.pos.z, yaw = s ? mix(s.from.yaw, s.to.yaw, go) : this.yaw;
    if (s) { const { a, b } = s, k = ease(u, 0.08, 0.96), f = this.feet[s.S]; f.x = mix(a.x, b.x, k); f.z = mix(a.z, b.z, k); f.yaw = mix(a.yaw, b.yaw, k); f.y = mix(a.y, b.y, k) + this.gait('lift') * arc; f.pitch = mix(0.5, 0.9, this.pace) * arc * (1 - u); }

    // ── 몸 ── 허리, 등, 목이 차례로 펴진다. 디딘 발 쪽으로 무게가 실린다
    const P = L.pose, kw = ease(at(0), 0, 0.85), kc = ease(at(0.12), 0, 0.85), kn = ease(at(0.25), 0, 0.75), lerp = (a, b, k) => a.map((v, i) => mix(v, b[i], k)), sway = -side * arc, wake = ease(t, RISE.still, RISE.still + 1), breath = sin(t * 1.7) * 0.012 * wake;
    body.rotation.y = yaw;
    body.position.set(x + sway * 0.03 * cos(yaw), mix(this.y0, TALL.y, kw) - 0.012 * (1 - arc) * wake, z - sway * 0.03 * sin(yaw));
    set('hips', 0, side * 0.07 * sin(PI * 2 * u) * 0.5, sway * 0.045);
    const w = lerp(P.waist, TALL.waist, kw), c = lerp(P.chest, TALL.chest, kc), n = lerp(P.neck, TALL.neck, kn);
    const lean = push * (1 - kw); set('waist', w[0] + breath + PUSH.waist * lean + FAST.lean * fast, w[1], w[2] - sway * 0.05); set('chest', c[0] + breath + PUSH.chest * lean, c[1] - side * 0.05 * arc, c[2] - sway * 0.03); set('neck', n[0] + PUSH.neck * lean - FAST.lean * 0.6 * fast, n[1], n[2]);
    set('shoulderL', mix(-0.05, 0, kc), 0, mix(0.1, 0, kc)); set('shoulderR', mix(0.05, 0, kc), 0, mix(0.06, 0, kc));

    // ── 다리 ── 발이 디딘 자리에 닿도록 엉덩이를 낮추고 무릎을 굽힌다
    root.updateWorldMatrix(true, false); body.updateMatrixWorld(true);
    if (!kw) this.shift.copy(this.head).addScaledVector(this.toEye, push).sub(root.worldToLocal(J.head.getWorldPosition(this._v)));      // 얼굴이 눈 쪽으로 똑바로 들어오도록 엉덩이를 옮긴다
    body.position.addScaledVector(this.shift, 1 - kw); body.updateMatrixWorld(true);
    for (const S of ['L', 'R']) {
      const f = this.feet[S], h = root.worldToLocal(J['thigh' + S].getWorldPosition(this._v)), full = (J['shin' + S].position.length() + J['foot' + S].position.length()) * 0.992;
      body.position.y -= max(0, h.y - f.y - sqrt(max(0.01, full * full - (h.x - f.x) ** 2 - (h.z - f.z) ** 2)));
    }
    body.updateMatrixWorld(true);
    for (const S of ['L', 'R']) this.leg(S, this.feet[S]);

    // ── 팔 ── 짚었던 손을 떼고 늘어뜨린다. 걸을 때는 반대쪽 다리를 따라 힘없이 흔들린다
    this.swing += ((s ? -side * cos(PI * u) : 0) - this.swing) * (1 - Math.exp(-dt * 16));      // 빠른 걸음: 팔이 앞뒤로 이어서 흔들린다 (+: 왼팔이 뒤로)
    for (const S of ['L', 'R']) {
      const k = ease(t, RISE.off[S], RISE.off[S] + RISE.drop), names = this.bones[S], sgn = sign(S), swing = mix(side * sgn * arc * 0.09, sgn * this.swing * FAST.swing, fast);
      if (k < 1) { L.reach(S, L.hold[S]); for (const b of names) this.kept[b].copy(J[b].quaternion); }
      set('arm' + S, HANG.arm + swing - w[0] * 0.5, 0, sgn * HANG.out); set('fore' + S, HANG.fore + swing * 0.6 - 0.35 * sin(PI * k)); set('hand' + S, HANG.hand, 0, 0); L.curl(S, HANG.curl);
      if (k < 1) for (const b of names) J[b].quaternion.copy(this._q.copy(this.kept[b]).slerp(J[b].quaternion, k));
    }
    body.updateMatrixWorld(true);
    L.moveBlock(body.position.x, body.position.z, mix(0.55, 0.28, kw));
  }

  // 발목을 f에 두고 무릎을 앞으로 굽힌다
  leg(S, f) {
    const { joint, body, root } = this.lurker;
    bendLeg(body, joint, S, body.worldToLocal(root.localToWorld(new THREE.Vector3(f.x, f.y, f.z))), new THREE.Quaternion().setFromEuler(this._e.set(f.pitch, f.yaw - body.rotation.y, 0, 'YXZ')));
  }
}
