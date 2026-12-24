import * as THREE from 'three';
// 교무실의 괴물이 문틀을 양손으로 붙잡고 복도로 몸을 빼낸다 (rise.js의 걸음이 문 앞 자리에 닿으면 이어받고, 다 나오면 돌려준다)
//   왼손이 문틀 위쪽, 오른손이 반대편(경첩 쪽) 아래쪽을 감싸 쥔다. 플레이어가 달아나는 서쪽에서는 경첩 쪽이 기둥에 가려 왼손만 보인다 → 문틀 밑으로 머리를 들이밀고 잠깐 멈춰 플레이어를 돌아본다 → 두 팔로 당겨 한 번에 빠져나온다. 손은 끝까지 쥐고 있다가 하나씩 놓는다
//   달려왔으면(rush) 그 힘 그대로 두 손으로 문틀을 치며 멈춘다. 손을 뻗고 머리를 들이미는 데까지가 더 빠르다
//   문이 닫혀 있으면 먼저 손잡이를 잡아채 안쪽으로 열어젖힌다
// 좌표는 교무실 좌표 (+z = 복도 쪽, 문의 경첩은 -x 쪽). 시간은 손을 뻗기 시작한 때부터 잰 초 (문을 여는 동안은 0보다 작다)
export const POST = 4.78;                          // 문 앞에 서는 자리 (z). 문짝이 안쪽으로 열리는 범위 밖이다
const GRIP = { L: [0, 0.46], R: [0.24, 0.68] }, OFF = { L: 2.3, R: 2.06 }, FADE = 0.5;      // 손이 문틀에 닿기까지, 손을 놓는 때, 놓은 손이 늘어지는 시간
const HOLD = 1.28, PULL = 1.32, END = 2.85;        // 머리를 내밀고 멈춰 있는 때 (앞을 막고 있으면 여기서 기다린다), 당기기 시작하는 때, 다 나온 때
const YANK = 0.72, OPEN = 0.36;                   // 닫힌 문: 손잡이로 손을 뻗어 열기까지, 문짝이 젖혀지는 시간
const AT = { R: 1.12, L: 1.68 };                    // 문틀을 쥐는 높이
const FIST = [[1.45, 0.3, 0.35], [1.35, 0.25, 0.4], [1.5, 0.2, 0.3], [1.4, 0.35, 0.3], [0.1, 0.3, 0.3]], LOOSE = [[0.1, 0.2, 0.15], [0.05, 0.25, 0.2], [0.12, 0.2, 0.2], [0.18, 0.25, 0.2], [0, 0.1, 0.1]];
const BODY = {      // [때, 값 …]
  waist: [[0, 0.16], [0.3, 0.2], [1.02, 0.78], [1.55, 0.86], [END, 0.16]], chest: [[0, 0.3], [1.02, 0.5], [1.6, 0.5], [END, 0.3]], neck: [[0, -0.3], [1.02, -0.72], [1.5, -0.8], [END, -0.3]],
  low: [[0, 0], [1.02, 0.14], [1.6, 0.2], [END, 0]], twist: [[0.3, 0], [1.02, 0.16], [1.4, 0.22], [2.05, -0.2], [END, 0]], roll: [[0.3, 0], [1.02, 0.1], [1.8, 0.06], [END, 0]],
};

const { min, max, sin, cos } = Math, clamp = (v, a, b) => min(b, max(a, v)), mix = (a, b, k) => a + (b - a) * k, sign = (S) => (S === 'L' ? 1 : -1);
const ease = (t, a, b) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const track = (keys, t) => { let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++; return mix(keys[i][1], keys[i + 1][1], ease(t, keys[i][0], keys[i + 1][0])); };
const V = (x, y, z) => new THREE.Vector3(x, y, z), toward = (a, b, k) => a.clone().lerp(b, k).normalize();

export class Doorway {
  // cx: 문 가운데 x, half: 문 폭의 절반, D: 문틀의 안쪽 면 (z) · open(초): 문짝을 연다 · grab(pos, 세기), free(pos): 손이 문틀에 닿았다 / 떨어졌다 · pull(pos): 몸을 당긴다 (교무실 좌표)
  constructor({ cx, half, D, open, grab, free, pull }) {
    Object.assign(this, { cx, half, D, open, grab, free, pull }); this.on = this.out = false;
    // 손목은 문틀 안쪽에 두고, 손가락이 바깥 면으로 넘어가 감싼다. 경첩 쪽(오른손)은 열린 문짝만큼 비켜 잡는다
    this.hold = {
      R: { at: V(cx - half + 0.075, AT.R, D - 0.03), palm: V(-1, 0, 0), fingers: V(0, 0.12, 1).normalize() },
      L: { at: V(cx + half - 0.04, AT.L, D - 0.02), palm: V(1, 0, 0), fingers: V(0, -0.08, 1).normalize() },
    };
  }
  reset() { this.on = this.out = false; }

  // side: 플레이어가 있는 쪽 (-1 / 1), shut: 문이 닫혀 있다, rush: 달려왔다
  start(rise, side, shut, rush = false) {
    this.on = true; this.t = shut ? -YANK : 0; this.side = side; this.from = { ...rise.pos, yaw: rise.yaw }; this.done = new Set(); this.twist = { L: {}, R: {} }; this.shut = shut; this.rush = rush; this.speed = { ...rise.speed }; rise.pace = 0.6;
  }
  // 시간이 흐르는 빠르기: 달려왔으면 손을 뻗는 것은 빠르게, 머리를 내밀고 쳐다보는 동안은 느리게
  rate(t) { return !this.rush ? 1 : t < 0 ? 1.5 : mix(mix(1.75, 0.5, ease(t, 0.75, 1.08)), 1, ease(t, 1.2, 1.5)); }
  // 달려온 빠르기에서 시작해 to에 부드럽게 멎는다 (a에서 b까지)
  glide(k, t, a, b, to) {
    const u = clamp((t - a) / (b - a), 0, 1), d = to - this.from[k], m = this.speed[k] * (b - a) / this.rate(a), v = clamp(m * Math.sign(d), 0, 2.5 * Math.abs(d)) * Math.sign(d);
    return this.from[k] + v * (u - 2 * u * u + u ** 3) + d * (3 * u * u - 2 * u ** 3);
  }
  once(name, t, f) { if (this.t >= t && !this.done.has(name)) { this.done.add(name); f(); } }

  // 이 순간의 자세. clear: 나갈 자리가 비어 있다
  update(dt, rise, clear) {
    const { side, from, cx } = this, was = this.t; this.t += dt * this.rate(was);
    if (!clear && was <= HOLD) this.t = min(this.t, HOLD);
    const t = this.t, mid = cx + 0.05, X1 = cx + side * 0.22, Z0 = this.D - 0.5, Z1 = this.D + 0.82, u = clamp((t - PULL) / (END - PULL), 0, 1), far = u * u * (2 - u) + 0.03 * sin(u * 4 * Math.PI) * sin(u * Math.PI);      // mid: 열린 문짝 쪽 팔이 들어갈 만큼 비켜 선다. 한 번에 매끈하게 나오지 않고 두 번에 나눠 끌려 나온다
    const t0 = this.shut ? -YANK : 0, stand = POST - 0.06;      // stand: 문짝이 안쪽으로 열리는 동안 서 있는 자리
    let x0, z0;
    if (!this.rush) { x0 = mix(from.x, mid, ease(t, 0.1, 1)); z0 = mix(from.z, Z0, ease(t, 0.3, 1.05)); }
    else if (this.shut) { x0 = this.glide('x', t, t0, t0 + 0.55, mid); z0 = mix(this.glide('z', t, t0, t0 + 0.55, stand), Z0, ease(t, 0.05, 1)); }
    else { x0 = this.glide('x', t, 0, 1, mid); z0 = this.glide('z', t, 0, 1, Z0); }
    const x = mix(x0, X1, far), z = mix(z0, Z1, far), yaw = mix(from.yaw * (1 - ease(t, t0, t0 + 0.6)), side * 0.95, ease(t, 1.75, END));

    // ── 발 ── 한 발을 문턱 앞에 디디고, 당기면서 두 발을 차례로 문밖에 내놓는다
    const step = (S, time, fx, fz, fy) => { rise.side = S; const a = { ...((this.rush && rise.foot[S]) || rise.footAt(S)) }; rise.heel[S] = 0; rise.step = { S, u: 0, rest: 0, time: time / this.rate(t), from: { x, z, yaw }, to: { x, z, yaw }, a, b: { x: fx, z: fz, y: min(a.y, 0.1), yaw: fy, pitch: 0 } }; };
    if (this.rush) {      // 달려온 발을 차례로 문턱 앞에 디디며 선다. 뒤에 처져 있던 발부터
      const near = { R: () => step('R', 0.4, cx - 0.1, this.shut ? stand : this.D - 0.4, 0), L: () => step('L', 0.4, cx + 0.1, this.shut ? stand : this.D - 0.85, 0) };
      this.once('0', t0, () => { this.late = rise.side; near[rise.side === 'L' ? 'R' : 'L'](); });
      this.once('0b', t0 + 0.42, () => near[this.late]());
    }
    if (!this.rush || this.shut) this.once('1', 0.36, () => step('R', 0.46, cx - 0.1, this.D - 0.4, 0));
    this.once('2', PULL, () => step('L', 0.6, cx + 0.1 + side * 0.12, this.D + 0.38, side * 0.3));
    this.once('3', PULL + 0.72, () => step('R', 0.62, X1 + side * 0.18 - 0.07 * cos(side * 0.95), Z1 + 0.16 + 0.07 * sin(side * 0.95), side * 0.95));
    this.once('trip', PULL + 0.73, () => { rise.step.trip = 0.8; rise.wob.late = true; });      // 빠져나온 발이 휘청인다

    // ── 소리 ── 
    for (const S of ['L', 'R']) { this.once('grab' + S, GRIP[S][1] - 0.03, () => this.grab(this.hold[S].at, (S === 'L' ? 1 : 0.8) * (this.rush ? 1.35 : 1))); this.once('free' + S, OFF[S], () => this.free(this.hold[S].at)); }
    this.once('pull', PULL - 0.04, () => this.pull(V(x, 1.2, z)));
    if (this.shut) this.once('open', -YANK + 0.34, () => this.open(OPEN));

    const g = this.g = { x, z, yaw, low: track(BODY.low, t), strain: ease(t, 0.9, PULL + 0.1) * (1 - ease(t, 2, END)), fast: ease(t, 2.1, END) * 0.5, hand: { R: this.hand('R', t), L: this.hand('L', t) } };
    g.waist = [track(BODY.waist, t) + 0.28 * ease(t, -YANK, -0.4) * (1 - ease(t, -0.4, 0)), side * track(BODY.twist, t), 0.02 - side * track(BODY.roll, t)]; g.chest = [track(BODY.chest, t), 0.02 + side * track(BODY.twist, t) * 0.6, -0.03]; g.neck = [track(BODY.neck, t), 0, 0.04];
    if (t >= END) { this.on = false; this.out = true; rise.pos = { x, z }; rise.yaw = yaw; rise.pace = 0.5; rise.wait = 0; }
    return g;
  }

  // 손이 갈 자리와, 늘어뜨린 팔에서 그쪽으로 얼마나 가 있는지 (k). loose: 손을 놓았다 (그 순간의 팔에서 늘어뜨린 팔로 풀린다)
  hand(S, t) {
    const [a, b] = GRIP[S], s = sign(S), { at, palm, fingers } = this.hold[S];
    // 닫힌 문: 왼손이 손잡이를 잡아채 당기고, 문짝이 반쯤 열리면 놓고 곧장 문틀로 옮겨 간다
    const yank = S === 'L' && this.shut, LET = -YANK + 0.52, q = clamp((min(t, LET) + YANK - 0.34) / OPEN, 0, 1), r = 1.42 * q * q * (3 - 2 * q), w = this.half * 2 - 0.1, hx = this.cx - this.half;
    const bar = yank && { at: V(hx + w * cos(r) + 0.03 * sin(r), 1.12, this.D - 0.03 - w * sin(r)), palm: V(sin(r), 0, cos(r)), fingers: V(-cos(r), 0.1, sin(r)).normalize() };
    if ((!yank && t < a) || t > OFF[S] + FADE) return null;
    // 문틀 안쪽에서 손가락을 편 채 뻗어 나와, 바깥 면을 더듬듯 감싸 쥔다
    const k = yank ? ease(t, -YANK, -YANK + 0.3) : ease(t, a, a + 0.3), over = yank ? ease(t, LET, 0.18) : 1, go = ease(t, a + 0.12, b), shut = ease(t, b - 0.12, b + 0.08), off = ease(t, OFF[S], OFF[S] + FADE), past = ease(t, PULL + 0.1, PULL + 0.8);
    const pre = V(at.x - s * 0.12, at.y + 0.1, at.z - 0.3), fist = yank ? max(shut, 1 - ease(t, LET, LET + 0.12)) : shut, curl = FIST.map((f, i) => f.map((v, j) => mix(LOOSE[i][j], v, fist)));
    let p0 = V(s * 0.5, -0.8, 0.2), f0 = V(0, 0.25, 1);
    if (yank) { pre.copy(bar.at.clone().lerp(pre, over)); p0 = toward(bar.palm, p0, over); f0 = toward(bar.fingers, f0, over); }
    return { k: k * (1 - off), loose: t >= OFF[S], at: pre.lerp(at, go), palm: toward(p0, palm, go), fingers: toward(f0, fingers, go), curl, hinge: true, last: this.twist[S],
      elbow: S === 'R' ? [mix(0.12, -0.4, ease(t, 1.58, 1.95)), -0.4, -0.9] : [0.1, mix(-0.4, -0.95, past), mix(-0.9, -0.2, past)] };      // 팔꿈치는 두 팔 다 몸 옆에서 뒤로 뺀다. 몸이 지나가면 높이 쥔 왼팔은 아래로 처진다
  }
}
