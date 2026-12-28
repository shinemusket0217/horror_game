import * as THREE from 'three';
import { bendLeg } from './limbs.js';
import { Wobble } from './wobble.js';
// 교무실의 괴물이 불빛 속에서 몸을 일으켜 걸어 나온다 (lurker.js의 몸을 움직인다)
//   불이 켜졌을 때는 이미 이쪽으로 몸을 기울여 오는 중이다. 얼굴을 코앞까지 들이민 다음, 허리 → 등 → 목 순서로 천천히 펴면서 짚었던 손을 하나씩 떼고, 플레이어 쪽으로 한 발씩 다가온다. 다 일어서고 나면 보폭이 커지면서 성큼성큼 빨라진다
//   플레이어가 교무실을 나가 버리면(bolt) 천천히 일어나던 것을 그만두고 벌떡 일어나 달려온다. 달릴 때는 뒷발이 먼저 떨어져 두 발이 다 떠 있는 순간이 있다
//   발은 디딘 자리에 붙어 있고(다리는 발에 맞춰 굽는다), 한 걸음마다 다음 디딜 자리를 새로 정한다
// 좌표는 교무실 좌표. 시간은 불이 켜진 뒤부터 잰 초
export const RISE = { still: 1.5, up: 4.6, walk: 2.6, off: { R: 2.3, L: 3.2 }, drop: 1.7 };      // 일어나기 시작하는 때, 일어나는 데 걸리는 시간, 첫걸음, 손을 떼는 때, 손이 내려오는 시간
const PUSH = { from: -0.1, to: 0.24, time: 1.75, slow: 1.7, waist: 0.6, chest: 0.2, neck: -0.45 };      // 얼굴 들이밀기: 숙인 자세(lurker.lean)의 얼굴에서 눈 쪽으로 이만큼(m) 떨어진 데서 시작해 이만큼 다가온다. 1m마다 더 숙이는 각도
const STEP = { len: 0.4, time: 1.0, rest: 0.14, lift: 0.07, wide: 0.1, turn: 0.5 }, STOP = 0.95, ANKLE = 0.1;      // 걸음: 길이, 시간, 쉬는 시간, 드는 높이, 벌린 폭, 한 걸음에 도는 각도. 플레이어 앞에서 멈추는 거리
// 다 일어선 뒤의 걸음 (초속 len / time = 2.4 m. 플레이어는 걸으면 1.9, 달리면 3.45). 발을 빨리 놀리기보다 보폭을 크게 늘린다. steps 걸음에 걸쳐 조금씩 빨라진다
//   after: 다 일어서기 이만큼 전부터, reach: 디디는 발이 몸보다 앞서는 정도, heel: 뒷발 뒤꿈치가 들리는 각도, low: 큰 보폭에 몸이 출렁이지 않게 낮추는 높이
const FAST = { len: 1.2, time: 0.5, rest: 0, lift: 0.1, wide: 0.07, turn: 0.85, after: -0.3, steps: 4, lean: 0.13, swing: 0.4, reach: 0.42, heel: 0.8, low: 0.07 }, SOLE = 0.16, REACH = 0.6;      // SOLE: 발목에서 발볼까지, REACH: 몸이 디딘 발(뒤꿈치를 든)에서 멀어질 수 있는 거리
// 달리기 (초속 len / time = 4.2 m). steps 걸음 만에 다 빨라진다. bob: 몸이 뛰어오르는 높이, bend: 굽힌 팔꿈치, twist: 어깨가 엇갈려 도는 각도
const RUN = { len: 1.5, time: 0.36, rest: 0, lift: 0.3, wide: 0.06, turn: 1.1, reach: 0.3, steps: 2, lean: 0.42, swing: 0.8, low: 0.13, bob: 0.045, bend: 0.75, twist: 0.2 }, BOLT = 0.5;      // BOLT: 벌떡 일어나는 데 걸리는 시간
// 일어서는 소리 [때, 소리, 나는 자리]: 허리가 당겨지고, 손이 하나씩 떨어지고, 등과 목까지 끌려 올라간다
const CUES = [[RISE.still, 'body_up1', 'waist'], [RISE.off.R, 'hand_lift1', 'handR'], [RISE.off.L, 'hand_lift2', 'handL'], [3.3, 'body_up2', 'chest']];
const TALL = { waist: [0.16, 0, 0.02], chest: [0.3, 0.02, -0.03], neck: [-0.3, 0, 0.04], y: -0.05 };      // 다 일어선 자세 (조금 구부정하다)
const DUCK = { waist: 0.44, chest: 0.22, neck: -0.4, low: 0.12, arm: -0.34 }, TUCK = { in: 0.1, fore: 0.3, swing: 0.75, bend: 0.45, still: 0.75 };      // 좁은 데를 지날 때 (squeeze.js): 더 숙이는 만큼 / 팔을 안으로 모으고 덜 흔든다. still: 흔들림이 줄어드는 정도
// 두 팔을 앞으로 뻗고 달려들 때. arm: 위팔이 앞으로 들린 각도 (아래로 늘어뜨린 데서부터, 몸이 숙인 만큼은 따로 뺀다), fore: 굽힌 팔꿈치, pump: 달리는 박자에 번갈아 더 내미는 정도, beat: 가장 빠를 때 한 걸음에 걸리는 시간의 비율, late: 왼팔이 늦게 올라오는 정도
const CLAW = { arm: 1.32, fore: -0.3, hand: -0.25, in: 0.05, pump: 0.2, beat: 0.7, late: 0.35, up: 1.7, down: 5, curl: [[-0.1, 0.5, 0.45], [-0.15, 0.55, 0.5], [-0.1, 0.5, 0.45], [0, 0.55, 0.5], [0.05, 0.3, 0.3]] };
const HANG = { arm: -0.22, out: -0.03, fore: -0.42, hand: 0.1, curl: [[0.2, 0.4, 0.25], [0.25, 0.45, 0.3], [0.3, 0.5, 0.3], [0.32, 0.55, 0.35], [0.1, 0.25, 0.2]] };      // 늘어뜨린 팔

const { min, max, sin, cos, PI, hypot, sqrt } = Math, clamp = (v, a, b) => min(b, max(a, v)), mix = (a, b, k) => a + (b - a) * k, wrap = (a) => Math.atan2(sin(a), cos(a));
const ease = (t, a, b) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const other = (S) => (S === 'L' ? 'R' : 'L'), sign = (S) => (S === 'L' ? 1 : -1);      // 몸의 +x가 왼쪽

export class Rise {
  // route(a, b): a에서 b까지 가구를 피해 가는 길 [{x, z}, …] (없으면 null) · step(pos, pace): 발을 디뎠다 (교무실 좌표, 빠른 정도 0~1) · cue(소리, pos): 일어서는 소리 (월드) · land(pos): 달리다가 한 발을 디뎠다 (문틀로 넘어갈 때) · gap(pos, yaw): 좁은 데를 지나고 있으면 { duck: 숙이는 정도, tuck: 팔을 모으는 정도 }
  constructor(lurker, { route, step, cue, land, gap }) {
    this.lurker = lurker; this.gap = gap; this.duck = this.tuck = this.claw = this.haste = 0; this.grasp = false; this.route = route; this.onStep = step; this.onCue = cue; this.onLand = land; this.on = false; this.wob = new Wobble();
    this.bones = {}; for (const S of ['L', 'R']) this.bones[S] = ['arm' + S, 'fore' + S, 'hand' + S, ...[0, 1, 2, 3, 4].flatMap((i) => [1, 2, 3].map((j) => `f${i}${j}${S}`))];
    this.kept = {}; this.held = {}; for (const S of ['L', 'R']) for (const n of this.bones[S]) { this.kept[n] = new THREE.Quaternion(); this.held[n] = new THREE.Quaternion(); }
    this._v = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler();
  }
  // 다 일어서서 p에 와 있는가
  arrived(p) { return this.done && !this.step && hypot(this.pos.x - p.x, this.pos.z - p.z) < 0.24 && Math.abs(this.yaw) < 0.6; }
  // 다 일어선 채 p에 서 있는 것으로 건너뛴다 (장면 다시 보기)
  skip(p) {
    this.t = RISE.still + RISE.up + 1; this.cue = CUES.length; this.step = null; this.pos = { ...p }; this.yaw = 0;
    for (const S of ['L', 'R']) this.feet[S] = { x: p.x + sign(S) * STEP.wide, z: p.z, y: ANKLE, yaw: 0, pitch: 0 };
  }
  // p에서 yaw 쪽을 보고 선 채로 이어서 걷는다 (기어 내려온 뒤, 장면 보기). feet: 디디고 있는 발
  resume(p, yaw, feet = null) {
    this.on = true; this.t = RISE.still + RISE.up + 1; this.cue = CUES.length; this.step = null; this.side = 'R'; this.wait = this.run = this.swing = this.lope = 0; this.pace = this.pose = 0.6; this.rush = false; this.hurry = 1; this.pos = { ...p }; this.yaw = yaw; this.y0 = 0;
    this.heel = { L: 0, R: 0 }; this.foot = {}; this.speed = { x: 0, z: 0 }; this.shift = new THREE.Vector3(); this.head = new THREE.Vector3(); this.toEye = new THREE.Vector3(0, 0, 1); this.wob.reset(); this.feet = {};
    for (const S of ['L', 'R']) this.feet[S] = { x: feet?.[S].x ?? p.x + sign(S) * STEP.wide * cos(yaw), z: feet?.[S].z ?? p.z - sign(S) * STEP.wide * sin(yaw), y: ANKLE, yaw, pitch: 0 };
  }
  // 벌떡 일어나 달린다 / 다시 걷는다. cap: 달리는 빠르기를 정한다 (초속 m, hunt.js). 발을 딛는 박자는 그대로 두고 보폭만 바뀐다
  bolt() {
    if (!this.on || this.rush) return;
    this.rush = true; this.wait = 0; if (this.step) { const s = this.step; s.time = min(s.time, 0.22 / max(0.2, 1 - s.u)); s.rest = 0; }
    if (this.done) return;
    this.hurry = max(1, (RISE.still + RISE.up - this.t) / BOLT); this.cue = CUES.length; this.onCue?.('bolt', this.lurker.joint.waist.getWorldPosition(new THREE.Vector3()));
  }
  calm() { this.rush = false; }
  // 첫걸음부터 다 빨라진 채로 달린다
  sprint() { this.bolt(); this.pace = this.run = 1; }
  // 두 팔을 앞으로 뻗는다 (on), haste: 발을 놀리는 박자가 빨라진 정도 (0~1)
  lunge(on, haste = 0) { this.grasp = on; this.haste = haste; }
  // 몸을 다 일으켰는가
  get done() { return this.on && this.t > RISE.still + RISE.up; }

  // 허리를 숙이고 있는 자세(lurker.lean)에서 시작한다. eye: 플레이어의 눈 (월드)
  start(eye) {
    const { body, joint: J, root } = this.lurker, p = body.position;
    this.on = true; this.t = 0; this.wait = 0; this.step = null; this.side = 'R'; this.pace = this.run = this.swing = this.pose = this.lope = this.cue = 0; this.heel = { L: 0, R: 0 }; this.rush = false; this.hurry = 1; this.foot = {}; this.speed = { x: 0, z: 0 }; this.wob.reset();
    this.pos = { x: p.x, z: p.z }; this.yaw = body.rotation.y; this.y0 = p.y;
    this.feet = {};
    for (const S of ['L', 'R']) {
      const v = root.worldToLocal(J['foot' + S].getWorldPosition(this._v));
      this.feet[S] = { x: v.x, z: v.z, y: ANKLE, yaw: this.yaw, pitch: 0 };
    }
    this.head = root.worldToLocal(J.head.getWorldPosition(new THREE.Vector3())); this.toEye = root.worldToLocal(eye.clone()).sub(root.worldToLocal(this.lurker.face)).normalize(); this.shift = new THREE.Vector3();
  }
  stop() { this.on = false; }

  // 걸음의 값: 느린 걸음, 빠른 걸음, 달리기 사이
  gait(k) { return mix(mix(STEP[k], FAST[k], this.pace), RUN[k], this.run); }
  // 한 걸음에 걸리는 시간 (쉬는 시간 포함). 한 걸음마다 같은 비율로 짧아져야 갑자기 빨라지는 느낌이 없다
  beat() { const slow = STEP.time + STEP.rest; return slow * (FAST.time / slow) ** this.pace * (RUN.time / FAST.time) ** this.run * mix(1, CLAW.beat, this.haste * this.run); }
  // 디딘 발의 발목 자리. 뒤꿈치가 들리면 발볼을 축으로 돈다
  footAt(S, p = this.heel[S]) {
    const f = this.feet[S]; if (p < 1e-3) return f;
    const d = SOLE * (1 - cos(p)) + ANKLE * sin(p);
    return { x: f.x + d * sin(f.yaw), z: f.z + d * cos(f.yaw), y: f.y + SOLE * sin(p) - ANKLE * (1 - cos(p)), yaw: f.yaw, pitch: p };
  }

  // 다음 걸음: goal 쪽으로 한 발. 다 왔으면 look 쪽으로 몸만 돌린다
  plan(goal, stop, look) {
    const { pos } = this, to = { ...pos }, far = hypot(goal.x - pos.x, goal.z - pos.z) - stop > 0.1;
    if (this.rush && far) { this.pace = 1; this.run = min(1, this.run + 1 / RUN.steps); } else this.run = max(0, this.run - 0.5);
    if (this.t > RISE.still + RISE.up + FAST.after && far) this.pace = min(1, this.pace + 1 / FAST.steps);
    const odd = far ? this.wob.step(sign(other(this.side)), mix(0.6, 1, this.pace)) : { len: 1, time: 1, side: 0, turn: 0, trip: 0 };      // 걸음마다 조금씩 다르다 (wobble.js)
    const cap = this.rush && this.cap, long = cap ? min(cap * this.beat(), this.gait('len') * 1.2) : this.gait('len'); let left = min(long * odd.len, hypot(goal.x - pos.x, goal.z - pos.z) - stop);
    const path = left > 0.1 ? this.route(pos, goal) : null, face = path ? (path[2] && hypot(path[1].x - pos.x, path[1].z - pos.z) < 0.3 ? path[2] : path[1]) : look, aim = wrap(Math.atan2(face.x - pos.x, face.z - pos.z) - this.yaw); let turn = aim;
    left *= 1 - this.pace * 0.55 * ease(Math.abs(turn), 0.5, 1.6);      // 빨리 걸을 때 크게 꺾으려면 보폭을 줄이고 돈다
    if (path && path[2]) { const d = hypot(path[1].x - pos.x, path[1].z - pos.z); if (d > left * 0.5) left = min(left, d); }      // 모퉁이를 가로질러 벽에 스치지 않게, 모퉁이에서 한 번 디딘다
    const stood = this.footAt(this.side, FAST.heel * this.pace), walk = (left) => {      // 길을 따라 left만큼 간 자리
      const at = { ...pos };
      for (let i = 1; i < path.length && left > 0; i++) { const dx = path[i].x - at.x, dz = path[i].z - at.z, d = hypot(dx, dz), k = d > left ? left / d : 1; at.x += dx * k; at.z += dz * k; left -= d * k; }
      return at;
    };
    if (path) for (Object.assign(to, walk(left)); left > 0.15 && hypot(to.x - stood.x, to.z - stood.z) > mix(REACH, 1.35, this.run); Object.assign(to, walk(left))) left *= 0.92;      // 뒤에 남는 발이 닿는 만큼만 (넘으면 주저앉는다)
    const go = left;
    if (path?.tight && path[2] && hypot(to.x - path[1].x, to.z - path[1].z) < 0.2) turn = wrap(Math.atan2(path[2].x - path[1].x, path[2].z - path[1].z) - this.yaw);      // 좁은 데의 앞뒤에서는 디디면서 다음에 갈 쪽으로 돌아선다
    else if (path?.tight) { const f = this.gap?.(to, Math.atan2(to.x - pos.x, to.z - pos.z))?.face; if (f) turn = wrap(Math.atan2(f.x, f.z) - this.yaw); }
    if (!path && Math.abs(turn) < 0.55) { this.wait = 0.2; this.pace = max(0, this.pace - 0.3); return; }
    const S = this.side = other(this.side), most = path?.tight ? 1.7 : this.gait('turn'), yaw = this.yaw + clamp(turn, -most, most) + odd.turn * (path?.tight ? 0.2 : 1), c = cos(yaw), s = sin(yaw), x = sign(S) * this.gait('wide') + odd.side, z = path ? go * mix(mix(0.5, FAST.reach, this.pace), RUN.reach, this.run) : 0, rest = this.gait('rest'), a = { ...((this.run && this.foot[S]) || this.footAt(S)) };
    this.heel[S] = 0;
    this.step = { S, u: 0, rest, trip: odd.trip, time: (this.beat() * odd.time - rest) * (path ? mix(1, clamp(go / long, 0.9, 1), this.pace) : 1), from: { ...pos, yaw: this.yaw }, to: { ...to, yaw }, a, b: { x: to.x + x * c + z * s, z: to.z - x * s + z * c, y: ANKLE, yaw: yaw + sign(S) * 0.12, pitch: 0 } };
  }

  // gate: 문틀을 빠져나가는 동안은 doorway.js가 몸과 발의 자리를 정한다
  // goal: 다가갈 자리, stop: 그 앞에서 멈추는 거리, look: 다 와서 바라볼 자리
  update(dt, goal, stop = STOP, look = goal) {
    if (!this.on) return;
    const t = this.t += dt * (this.done ? 1 : this.hurry);
    const L = this.lurker, { body, joint: J, root } = L, set = (n, x, y = 0, z = 0) => J[n].rotation.set(x, y, z), at = (n) => (t - RISE.still) / RISE.up - n, push = mix(PUSH.from, PUSH.to, 1 - (1 - clamp(t / PUSH.time, 0, 1)) ** PUSH.slow);

    // ── 걸음 ──
    const g = this.gate?.on ? this.gate.update(dt, this) : null; let over = 0;      // over: 걸음이 끝나고 남은 시간. 다음 걸음에 이어 붙여야 화면이 느려도 빠르기가 그대로다
    if (this.step) {
      const s = this.step; s.u += dt / s.time;
      if (s.u >= 1) {
        over = (s.u - 1) * s.time; this.speed = { x: (s.to.x - s.from.x) / s.time, z: (s.to.z - s.from.z) / s.time }; this.feet[s.S] = s.b; if (!g) { this.pos = { x: s.to.x, z: s.to.z }; this.yaw = s.to.yaw; } this.step = null; this.wait = s.rest; this.wob.land(sign(s.S), max(this.pace, this.run * 1.3), s.trip || 0); this.onStep(s.b, this.pace);
        if (!g && this.rush && this.done && this.onLand?.(this.pos)) this.gate.t += over;
      }
    } else if (t > RISE.walk) this.wait -= dt;
    if (!g && !this.gate?.on && !this.step && t > RISE.walk && this.wait <= 0) { this.plan(goal, stop, look); if (this.step && !this.step.rest) this.step.u = min(0.5, max(over, min(dt, -this.wait)) / this.step.time); }      // 빠른 걸음은 쉬지 않고 이어진다
    this.pose += ((g ? g.fast : this.step ? this.pace : 0) - this.pose) * (1 - Math.exp(-dt * 6)); const fast = this.pose;
    this.lope += ((g ? g.run : this.step ? this.run : 0) - this.lope) * (1 - Math.exp(-dt * 9)); const run = this.lope;
    const s = this.step, u = s ? s.u : 0, go = mix(u, ease(u, 0, 1), 0.7 * (1 - this.pace)), arc = sin(PI * u), side = s ? sign(s.S) : 0;
    const x = g ? g.x : s ? mix(s.from.x, s.to.x, go) : this.pos.x, z = g ? g.z : s ? mix(s.from.z, s.to.z, go) : this.pos.z, yaw = g ? g.yaw : s ? mix(s.from.yaw, s.to.yaw, go) : this.yaw;
    const nar = !g && this.gap?.({ x, z }, yaw), soft = 1 - Math.exp(-dt * 14); this.duck += ((nar?.duck || 0) - this.duck) * soft; this.tuck += ((nar?.tuck || 0) - this.tuck) * soft; const { duck, tuck } = this, calm = 1 - TUCK.still * tuck;
    if (s) { const { a, b } = s, p = this.pace, w = clamp((u - 0.08 * (1 - p)) / (0.88 + 0.12 * p), 0, 1), k = mix(w, ease(w, 0, 1), 1 - 0.3 * p), f = this.feet[s.S]; f.x = mix(a.x, b.x, k); f.z = mix(a.z, b.z, k); f.yaw = mix(a.yaw, b.yaw, k); f.y = mix(a.y, b.y, k) + this.gait('lift') * arc; f.pitch = a.pitch * (1 - ease(u, 0, 0.7)) + mix(0.5, 0.3, this.pace) * arc * (1 - u) - 0.25 * this.pace * ease(u, 0.5, 0.8) * (1 - ease(u, 0.85, 1)); }
    for (const S of ['L', 'R']) if (!s) this.heel[S] *= Math.exp(-dt * 8); else if (s.S !== S) this.heel[S] = max(this.heel[S] * Math.exp(-dt * 8), FAST.heel * this.pace * ease(u, 0.35 - 0.15 * run, 1 - 0.25 * run));      // 몸이 지나가면 뒷발은 뒤꿈치부터 들린다

    // ── 몸 ── 허리, 등, 목이 차례로 펴진다. 디딘 발 쪽으로 무게가 실린다
    const P = L.pose, kw = ease(at(0), 0, 0.85), kc = ease(at(0.12), 0, 0.85), kn = ease(at(0.25), 0, 0.75), lerp = (a, b, k) => a.map((v, i) => mix(v, b[i], k)), sway = -side * arc * (1 - 0.4 * run), wake = ease(t, RISE.still, RISE.still + 1), breath = sin(t * 1.7) * 0.012 * wake;
    body.rotation.set(0, yaw, 0);      // 기다가 이어서 걸을 때 (crawl.js) 엎드렸던 기울기가 남지 않게 셋 다 정한다
    body.position.set(x + sway * 0.03 * cos(yaw), mix(this.y0, TALL.y, kw) - mix(FAST.low * fast, RUN.low, run) + RUN.bob * run * cos(PI * 2 * (u - 0.9)) - (g ? g.low : 0) - DUCK.low * duck - 0.012 * (1 - arc) * wake, z - sway * 0.03 * sin(yaw));
    set('hips', 0, side * 0.07 * sin(PI * 2 * u) * 0.5, sway * 0.045);
    const w = g ? g.waist : lerp(P.waist, TALL.waist, kw), c = g ? g.chest : lerp(P.chest, TALL.chest, kc), n = g ? g.neck : lerp(P.neck, TALL.neck, kn);
    this.swing += ((s ? -side * cos(PI * u) : this.rush && this.gate?.on ? sign(this.side) : 0) - this.swing) * (1 - Math.exp(-dt * 16));      // 빠른 걸음: 팔이 앞뒤로 이어서 흔들린다 (+: 왼팔이 뒤로)
    const o = this.wob.update(dt, wake * mix(0.7, 1, max(fast, run)), g ? g.strain : 0, max(this.rush ? fast : 0, run)); L.tilt = o.neck[2] * 0.7;      // 흔들림과 휘청임
    if (tuck > 0.001) { for (const q of [o.waist, o.chest, o.neck]) for (const i of [0, 1, 2]) q[i] *= calm; o.x *= calm; }
    body.position.x += o.x * cos(yaw); body.position.z -= o.x * sin(yaw); body.position.y += o.y;
    const lean = push * (1 - kw), tip = mix(FAST.lean * fast, RUN.lean, run), twist = this.swing * RUN.twist * run; set('waist', w[0] + breath + PUSH.waist * lean + tip + DUCK.waist * duck + o.waist[0], w[1] + twist * 0.4 + o.waist[1], w[2] - sway * 0.05 + o.waist[2]); set('chest', c[0] + breath + PUSH.chest * lean + DUCK.chest * duck + o.chest[0], c[1] - side * 0.05 * arc * (1 - run) + twist + o.chest[1], c[2] - sway * 0.03 + o.chest[2]); set('neck', n[0] + PUSH.neck * lean - tip * mix(0.6, 0.85, run) + DUCK.neck * duck + o.neck[0], n[1] - twist + o.neck[1], n[2] + o.neck[2]);
    set('shoulderL', mix(-0.05, 0, kc), 0, mix(0.1, 0, kc)); set('shoulderR', mix(0.05, 0, kc), 0, mix(0.06, 0, kc));

    // ── 다리 ── 발이 디딘 자리에 닿도록 엉덩이를 낮추고 무릎을 굽힌다
    root.updateWorldMatrix(true, false); body.updateMatrixWorld(true);
    if (!kw) this.shift.copy(this.head).addScaledVector(this.toEye, push).sub(root.worldToLocal(J.head.getWorldPosition(this._v)));      // 얼굴이 눈 쪽으로 똑바로 들어오도록 엉덩이를 옮긴다
    body.position.addScaledVector(this.shift, 1 - kw); body.updateMatrixWorld(true);
    const full = (S) => (J['shin' + S].position.length() + J['foot' + S].position.length()) * 0.992, hip = (S) => root.worldToLocal(J['thigh' + S].getWorldPosition(this._v));
    let drop = 0;
    for (const S of ['L', 'R']) {      // 달릴 때는 몸을 받치고 있는 발만 (떠 있는 발에 맞춰 주저앉지 않게)
      const f = this.footAt(S), h = hip(S), hold = !s ? 1 - run * (S !== this.side) : 1 - run * (s.S === S ? 1 - ease(u, 0.7, 1) : ease(u, 0.45, 0.7));
      drop = max(drop, hold * max(0, h.y - f.y - sqrt(max(0.01, full(S) ** 2 - (h.x - f.x) ** 2 - (h.z - f.z) ** 2))));
    }
    body.position.y -= drop; body.updateMatrixWorld(true);
    for (const S of ['L', 'R']) {      // 다리가 다 펴진 뒷발은 바닥에서 떨어져 따라온다
      const f = { ...this.footAt(S) }, h = hip(S), d = hypot(f.x - h.x, f.y - h.y, f.z - h.z), k = min(1, full(S) / d);
      if (run > 0.01 && k < 1) { f.x = mix(h.x, f.x, k); f.y = mix(h.y, f.y, k); f.z = mix(h.z, f.z, k); }
      this.foot[S] = f; this.leg(S, f);
    }

    // ── 팔 ── 짚었던 손을 떼고 늘어뜨린다. 걸을 때는 반대쪽 다리를 따라 힘없이 흔들린다
    this.claw = clamp(this.claw + dt * (this.grasp && !g ? CLAW.up : -CLAW.down), 0, 1 + CLAW.late); const stoop = J.waist.rotation.x + J.chest.rotation.x;      // stoop: 몸이 앞으로 숙은 각도
    for (const S of ['L', 'R']) {
      const k = ease(t, RISE.off[S], RISE.off[S] + RISE.drop), names = this.bones[S], sgn = sign(S), swing = mix(side * sgn * arc * 0.09, sgn * this.swing * mix(FAST.swing, RUN.swing, run) * o.arm[S], fast) * (1 - TUCK.swing * tuck) - o.chest[0] * 0.8, loose = 0.5 + 0.5 * o.arm[S];      // 두 팔이 따로 논다
      if (k < 1) { L.reach(S, L.hold[S]); for (const b of names) this.kept[b].copy(J[b].quaternion); }
      set('arm' + S, HANG.arm + swing - min(w[0], 0.5) * 0.5 + DUCK.arm * duck, 0, sgn * (HANG.out - TUCK.in * tuck) - o.chest[2] * 0.7); set('fore' + S, HANG.fore + swing * 0.6 - 0.35 * sin(PI * k) - RUN.bend * run * loose * (1 - TUCK.bend * tuck), 0, -sgn * TUCK.fore * tuck); set('hand' + S, HANG.hand + o.shake * 4, 0, 0); L.curl(S, HANG.curl);
      const q = ease(this.claw - (S === 'L' ? CLAW.late : 0), 0, 1);      // 앞으로 뻗은 팔. 몸이 출렁여도 손은 앞을 향한다
      if (q > 0) {
        const push = sgn * this.swing * CLAW.pump * run, to = (n, x, z) => { const r = J[n].rotation; r.set(mix(r.x, x, q), 0, mix(r.z, z, q)); };
        to('arm' + S, -CLAW.arm - stoop - push + o.shake * 3, -sgn * (CLAW.in + 0.12 * tuck) - o.chest[2] * 0.7); to('fore' + S, CLAW.fore + push * 1.4, -sgn * 0.06 * tuck); to('hand' + S, CLAW.hand + o.shake * 6, 0); L.curl(S, HANG.curl.map((f, i) => f.map((v, j) => mix(v, CLAW.curl[i][j], q))));
      }
      if (k < 1) for (const b of names) J[b].quaternion.copy(this._q.copy(this.kept[b]).slerp(J[b].quaternion, k));
      const h = g?.hand[S];      // 문틀을 쥔 손
      if (h) {
        for (const b of names) this.kept[b].copy(J[b].quaternion);
        if (!h.loose) { L.reach(S, h); for (const b of names) this.held[b].copy(J[b].quaternion); }
        for (const b of names) J[b].quaternion.copy(this._q.copy(this.kept[b]).slerp(this.held[b], h.k));
      }
    }
    body.updateMatrixWorld(true);
    for (; CUES[this.cue] && t >= CUES[this.cue][0]; this.cue++) this.onCue?.(CUES[this.cue][1], J[CUES[this.cue][2]].getWorldPosition(new THREE.Vector3()));
    L.moveBlock(body.position.x, body.position.z, mix(0.55, 0.28, kw));
  }

  // 발목을 f에 두고 무릎을 앞으로 굽힌다
  leg(S, f) {
    const { joint, body, root } = this.lurker;
    bendLeg(body, joint, S, body.worldToLocal(root.localToWorld(new THREE.Vector3(f.x, f.y, f.z))), new THREE.Quaternion().setFromEuler(this._e.set(f.pitch, f.yaw - body.rotation.y, 0, 'YXZ')));
  }
}
