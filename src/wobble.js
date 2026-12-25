// 괴물의 몸이 규칙적으로 움직이지 않게 한다 (rise.js가 허리·가슴·목의 자세에 더한다)
//   충격(kick): 발을 디디거나 휘청일 때 허리 → 가슴 → 목이 저마다 다른 박자로 출렁이다 가라앉는다. 목은 한 박자 늦게 반대로 꺾인다
//   잔떨림: 가만히 있어도 몸이 조금씩 기울고, 이따금 부르르 떤다 · 꺾임(jerk): 고개가 홱 꺾였다가 천천히 돌아온다
//   걸음(step): 걸음마다 길이와 디디는 자리가 다르다. 몇 걸음에 한 번은 발을 헛디뎌 휘청이고, 다음 발을 크게 내딛는다
const PARTS = [{ w: 9, kick: 1, idle: 0.035 }, { w: 7.2, kick: 1.15, idle: 0.045 }, { w: 6, kick: -1.7, idle: 0.07 }], DAMP = 0.24;      // 허리, 가슴, 목: 출렁이는 빠르기, 충격을 받는 정도, 가만히 있을 때 기우는 정도 (라디안)
const TREMOR = 0.014, JERK = { every: [0.8, 2.4], hold: [0.06, 0.24], roll: 0.42, yaw: 0.3 };
const LIMIT = { roll: [[0.34, 0.09], [0.34, 0.08], [0.6, 0.14]], pitch: [[0.5, 0.13], [0.5, 0.13], [0.6, 0.2]] };      // 허리, 가슴, 목이 기울 수 있는 한도 [느릴 때, 달릴 때] (라디안). 충격이 겹쳐도 넘어질 듯 쏠리지 않게
const STEP = { len: 0.3, time: 0.05, side: 0.1, turn: 0.14 }, TRIP = { every: [3, 6], len: 0.78, time: 1, side: 0.13, kick: 1.5, dip: 0.09 }, CATCH = { len: 1.2, time: 1 };      // 걸음마다 달라지는 폭, 헛디디는 걸음, 그다음 크게 딛는 걸음. 발소리는 고르게 들리도록 걸리는 시간(time)은 거의 바꾸지 않는다

const { sin, exp, max, min } = Math, r = Math.random, pick = ([a, b]) => a + (b - a) * r(), both = (a) => (r() - 0.5) * 2 * a;
const soft = (v, m) => m * Math.tanh(v / m);      // 작은 흔들림은 그대로, 큰 것은 m에서 부드럽게 막힌다
const drift = (t, i) => sin(t * 1.31 + i * 2.1) * 0.5 + sin(t * 2.17 + i * 4.7) * 0.32 + sin(t * 3.73 + i * 1.3) * 0.18;

export class Wobble {
  constructor() { this.reset(); }
  reset() {
    this.t = r() * 100; this.parts = PARTS.map(() => ({ p: 0, r: 0, vp: 0, vr: 0 })); this.dip = this.vdip = 0; this.count = Math.round(pick(TRIP.every)); this.late = false;
    this.jerk = { in: pick(JERK.every), hold: 0, roll: 0, yaw: 0, toRoll: 0, toYaw: 0 }; this.arm = { L: 1, R: 1 }; this.armTo = { L: 1, R: 1 };
    this.out = { waist: [0, 0, 0], chest: [0, 0, 0], neck: [0, 0, 0], x: 0, y: 0, arm: this.arm, shake: 0 };
  }
  // roll: 왼쪽(+x)으로 기우는 쪽이 음수, pitch: 앞으로 숙이는 쪽이 양수 (초속 라디안)
  kick(roll, pitch = 0) { this.parts.forEach((a, i) => { a.vr += roll * PARTS[i].kick; a.vp += pitch * PARTS[i].kick; }); }

  // 다음 걸음을 얼마나 다르게 디딜지. S: 디디는 발의 부호 (왼발 1), k: 세기 (느린 걸음은 약하게)
  step(s, k) {
    for (const S of ['L', 'R']) this.armTo[S] = 1 + both(0.45);
    if (this.late) { this.late = false; return { len: CATCH.len, time: CATCH.time, side: both(0.04), turn: both(STEP.turn), trip: 0 }; }
    if (--this.count <= 0) { this.count = Math.round(pick(TRIP.every)); this.late = true; return { len: 1 + (TRIP.len - 1) * k, time: TRIP.time, side: s * (r() < 0.6 ? 1 : -0.8) * TRIP.side * k, turn: both(STEP.turn * 1.5), trip: k }; }
    return { len: 1 + both(STEP.len / 2) * k, time: 1 + both(STEP.time / 2), side: both(STEP.side / 2) * k, turn: both(STEP.turn / 2), trip: 0 };
  }
  // 발이 바닥에 닿았다. trip: 헛디딘 정도
  land(s, k, trip) {
    this.kick(-s * (0.28 + 0.3 * k) * (0.6 + r() * 0.8), (0.25 + 0.45 * k) * (0.5 + r()));
    if (trip) { this.kick(-s * TRIP.kick * trip * (r() < 0.75 ? 1 : -1), TRIP.kick * 0.8 * trip); this.vdip += TRIP.dip * 14 * trip; this.jerk.in = min(this.jerk.in, 0.12); }
  }

  // k: 세기 (0 = 가만히), strain: 힘을 주어 떠는 정도 (문틀을 당길 때), fast: 달리는 정도 (빠를수록 덜 기운다)
  update(dt, k, strain = 0, fast = 0) {
    for (let left = min(dt, 0.1); left > 1e-6; left -= 1 / 90) {
      const h = min(left, 1 / 90);
      this.parts.forEach((a, i) => { const { w } = PARTS[i]; a.vp += (-w * w * a.p - 2 * DAMP * w * a.vp) * h; a.vr += (-w * w * a.r - 2 * DAMP * w * a.vr) * h; a.p += a.vp * h; a.r += a.vr * h; });
      this.vdip += (-100 * this.dip - 14 * this.vdip) * h; this.dip += this.vdip * h;
    }
    const t = this.t += dt, j = this.jerk, burst = max(0, sin(t * 0.9) * sin(t * 2.3 + 1)) ** 2, shake = (sin(t * 61) * 0.6 + sin(t * 83 + 1) * 0.4) * TREMOR * k * (0.25 + burst * 1.6 + strain * 1.3);
    if (j.hold > 0) { j.hold -= dt; if (j.hold <= 0) j.toRoll = j.toYaw = 0; }
    else if ((j.in -= dt) <= 0) { j.in = pick(JERK.every); j.hold = pick(JERK.hold); j.toRoll = (r() < 0.5 ? -1 : 1) * JERK.roll * (0.5 + r() * 0.5) * k; j.toYaw = both(JERK.yaw) * k; }
    const q = 1 - exp(-dt * (j.hold > 0 ? 34 : 4.5)); j.roll += (j.toRoll - j.roll) * q; j.yaw += (j.toYaw - j.yaw) * q;
    for (const S of ['L', 'R']) this.arm[S] += (this.armTo[S] - this.arm[S]) * (1 - exp(-dt * 5));
    const o = this.out, [a, b, c] = this.parts, idle = (i, n) => drift(t, i) * PARTS[n].idle * k;
    o.waist = [a.p * k + idle(0, 0) * 0.6, idle(1, 0), a.r * k + idle(2, 0)]; o.chest = [b.p * k + idle(3, 1) * 0.6 + shake, idle(4, 1), b.r * k + idle(5, 1) + shake * 0.6];
    o.neck = [c.p * k + idle(6, 2) * 0.5 - shake, idle(7, 2) + j.yaw, c.r * k + idle(8, 2) + j.roll]; const cap = (v, n, i) => soft(v, LIMIT[n][i][0] + (LIMIT[n][i][1] - LIMIT[n][i][0]) * fast);
    // 달릴 때는 목이 몸이 기운 만큼 되돌아와서, 한쪽으로 겹쳐 쏠리지 않는다
    [o.waist, o.chest, o.neck].forEach((q, i) => { q[0] = cap(q[0], 'pitch', i); q[2] = cap(q[2], 'roll', i); }); o.neck[2] -= (o.waist[2] + o.chest[2]) * 0.6 * fast; o.x = -soft(a.r * k, 0.3) * 0.3 + drift(t, 9) * 0.012 * k; o.y = -this.dip * k; o.shake = shake;
    return o;
  }
}
