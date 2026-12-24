import * as THREE from 'three';
// 교무실의 괴물이 달려온 힘 그대로 문틀을 양손으로 치며 붙잡고, 몸을 확 숙여 복도로 쑥 빠져나온다 (rise.js의 걸음이 문 앞에 닿으면 이어받고, 다 나오면 달리기로 돌려준다)
//   왼손이 문틀 위쪽, 오른손이 반대편(경첩 쪽) 아래쪽을 감싸 쥔다. 플레이어가 달아나는 서쪽에서는 경첩 쪽이 기둥에 가려 왼손만 보인다 → 멈추지 않고 문틀 밑으로 머리부터 빠져나오며, 뒤에 남은 두 팔로 몸을 밀어낸다 → 손이 하나씩 떨어지고 그대로 달린다
//   문이 닫혀 있으면 먼저 손잡이를 잡아채 안쪽으로 열어젖힌다
// 좌표는 교무실 좌표 (+z = 복도 쪽, 문의 경첩은 -x 쪽). 시간은 엉덩이가 문턱(SILL)을 지나는 때가 0인 초
export const POST = 4.78;                          // 문 앞에 서는 자리 (z). 문짝이 안쪽으로 열리는 범위 밖이다
const SILL = -0.12, PASS = 2.35, LEAD = [0.4, 0.55], END = 0.45, LEAVE = [2.4, 1.8];      // 문턱 (문틀 안쪽 면에서), 거기를 지나는 빠르기 (초속 m), 문턱까지 걸리는 시간의 범위, 다 나온 때, 그때의 빠르기 [옆으로, 앞으로]
const GRIP = { L: -0.18, R: -0.1 }, OFF = { L: 0.22, R: 0.12 }, FADE = 0.3;      // 손이 문틀에 닿는 때, 손을 놓는 때, 놓은 손이 늘어지는 시간
const YANK = 0.52, PULL = 0.2, OPEN = 0.3;        // 닫힌 문: 멈춰 서서 여는 시간, 손잡이를 쥐고 당기기 시작하기까지, 문짝이 젖혀지는 시간
const AT = { R: 0.8, L: 1.68 };                    // 문틀을 쥐는 높이
const FIST = [[1.45, 0.3, 0.35], [1.35, 0.25, 0.4], [1.5, 0.2, 0.3], [1.4, 0.35, 0.3], [0.1, 0.3, 0.3]], LOOSE = [[0.1, 0.2, 0.15], [0.05, 0.25, 0.2], [0.12, 0.2, 0.2], [0.18, 0.25, 0.2], [0, 0.1, 0.1]];
const BODY = {      // [때, 값 …]
  waist: [[-0.52, 0.16], [-0.24, 0.74], [0.12, 0.8], [END, 0.16]], chest: [[-0.52, 0.3], [-0.24, 0.5], [0.15, 0.5], [END, 0.3]], neck: [[-0.52, -0.3], [-0.24, -0.76], [0.12, -0.8], [END, -0.3]],
  low: [[-0.52, 0], [-0.24, 0.16], [0.12, 0.2], [END, 0]], twist: [[-0.3, 0], [-0.08, 0.16], [0.05, 0.2], [0.28, -0.2], [END, 0]], roll: [[-0.3, 0], [-0.05, 0.08], [0.2, 0.06], [END, 0]],
  run: [[-0.5, 1], [-0.2, 0.25], [0.12, 0.25], [END, 0.6]],      // 달리는 자세가 섞이는 정도
};

const { min, max, sin, cos } = Math, clamp = (v, a, b) => min(b, max(a, v)), mix = (a, b, k) => a + (b - a) * k, sign = (S) => (S === 'L' ? 1 : -1);
const ease = (t, a, b) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const track = (keys, t) => { let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++; return mix(keys[i][1], keys[i + 1][1], ease(t, keys[i][0], keys[i + 1][0])); };
// a에서 b까지: p에서 빠르기 v로 출발해 q에 빠르기 w로 닿는다. 되돌아가거나 지나치지 않게 빠르기를 묶는다
const glide = (t, a, b, p, q, v, w) => { const T = b - a, u = clamp((t - a) / T, 0, 1), d = q - p, lim = (m) => clamp(m * T * Math.sign(d), 0, 2.6 * Math.abs(d)) * Math.sign(d); return p + lim(v) * (u - 2 * u * u + u ** 3) + d * (3 * u * u - 2 * u ** 3) + lim(w) * (u ** 3 - u * u); };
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

  // side: 플레이어가 있는 쪽 (-1 / 1), shut: 문이 닫혀 있다. rise.speed: 달려온 빠르기
  start(rise, side, shut) {
    const { pos, yaw, speed } = rise, way = this.D + SILL - (shut ? POST - 0.06 : pos.z);
    this.lead = clamp(2 * way / (PASS + (shut ? 0 : max(1, speed.z))), ...LEAD); this.first = -this.lead - (shut ? YANK : 0);      // first: 시작하는 때
    this.on = true; this.t = this.first; this.side = side; this.shut = shut; this.from = { ...pos, yaw }; this.speed = { ...speed }; this.done = new Set(); this.twist = { L: {}, R: {} }; this.foot = rise.side === 'L' ? 'R' : 'L';      // foot: 뒤에 처져 있는 발
  }
  once(name, t, f) { if (this.t >= t && !this.done.has(name)) { this.done.add(name); f(); } }
  // 이 순간의 엉덩이 자리. 달려온 빠르기에서 문턱까지, 문턱에서 복도까지 끊기지 않고 이어진다
  path(t) {
    const { from: f, speed: v, side, cx, D, shut, first, lead } = this, mid = cx + 0.05, stand = POST - 0.06, sill = D + SILL;      // mid: 열린 문짝 쪽 팔이 들어갈 만큼 비켜 선다
    if (t >= 0) return { x: glide(t, 0, END, mid, cx + side * 0.42, 0, side * LEAVE[0]), z: glide(t, 0, END, sill, D + 0.8, PASS, LEAVE[1]) };
    if (!shut) return { x: glide(t, first, first * 0.4, f.x, mid, v.x, 0), z: glide(t, first, 0, f.z, sill, v.z, PASS) };
    return { x: glide(t, first, first + 0.35, f.x, mid, v.x, 0), z: t < -lead ? glide(t, first, first + 0.35, f.z, stand, v.z, 0) : glide(t, -lead, 0, stand, sill, 0, PASS) };
  }

  // 이 순간의 자세
  update(dt, rise) {
    const { side, from, cx, D, first, lead, shut } = this, t = this.t = min(this.t + dt, END), { x, z } = this.path(t), Y1 = side * 0.95, yaw = mix(mix(from.yaw, Math.atan2(cx + 0.05 - x, max(0.6, D + 0.5 - z)), ease(t, first, first + 0.2)), Y1, ease(t, 0.05, END));      // 비스듬히 달려왔어도 문 가운데로 머리를 들이민다

    // ── 발 ── 달려온 발을 번갈아 문턱 앞, 문밖에 내디딘다. to: 발이 닿는 때
    const step = (S, to, fx, fz, fy) => { rise.side = S; const a = { ...(rise.foot[S] || rise.footAt(S)) }; rise.heel[S] = 0; rise.step = { S, u: 0, rest: 0, time: to - this.t, from: { x, z, yaw }, to: { x, z, yaw }, a, b: { x: fx, z: fz, y: min(a.y, 0.1), yaw: fy, pitch: 0 } }; };
    const A = this.foot, B = A === 'L' ? 'R' : 'L', off = (S) => sign(S) * 0.1;
    if (shut) { this.once('a', first, () => step(A, first + 0.24, cx + off(A), POST, 0)); this.once('b', first + 0.25, () => step(B, first + YANK - 0.01, cx + off(B), POST - 0.12, 0)); }
    this.once('1', -lead, () => step(A, -0.19, cx + off(A), D - 0.24, 0));
    this.once('2', -0.18, () => step(B, 0.13, cx + off(B) + side * 0.06, D + 0.44, side * 0.3));
    this.once('3', 0.14, () => { step(A, END - 0.02, cx + side * 0.42 + off(A) * 0.7 * cos(Y1) + 0.3 * sin(Y1), D + 0.8 - off(A) * 0.7 * sin(Y1) + 0.3 * cos(Y1), Y1); rise.step.trip = 0.5; });      // 빠져나온 발이 조금 휘청인다

    // ── 소리 ── 
    for (const S of ['L', 'R']) { this.once('grab' + S, GRIP[S] - 0.02, () => this.grab(this.hold[S].at, S === 'L' ? 1.35 : 1.1)); this.once('free' + S, OFF[S], () => this.free(this.hold[S].at)); }
    this.once('pull', -0.1, () => this.pull(V(x, 1.2, z)));
    if (shut) this.once('open', first + PULL, () => this.open(OPEN));

    const g = this.g = { x, z, yaw, low: track(BODY.low, t), run: track(BODY.run, t), strain: ease(t, -0.25, 0) * (1 - ease(t, 0.2, END)), fast: 1, hand: { R: this.hand('R', t), L: this.hand('L', t) } }, tw = side * track(BODY.twist, t);
    g.waist = [track(BODY.waist, t) + (shut ? 0.28 * ease(t, first, first + 0.2) * (1 - ease(t, first + 0.35, -lead + 0.2)) : 0), tw, 0.02 - side * track(BODY.roll, t)]; g.chest = [track(BODY.chest, t), 0.02 + tw * 0.6, -0.03]; g.neck = [track(BODY.neck, t), 0, 0.04];
    // 다 나왔다. 나오던 빠르기에서 두 걸음 만에 다시 다 빨라진다
    if (t >= END) { this.on = false; this.out = true; rise.pos = { x, z }; rise.yaw = yaw; rise.speed = { x: side * LEAVE[0], z: LEAVE[1] }; rise.pace = 1; rise.run = 0; rise.wait = 0; }
    return g;
  }

  // 손이 갈 자리와, 늘어뜨린 팔에서 그쪽으로 얼마나 가 있는지 (k). loose: 손을 놓았다 (그 순간의 팔에서 늘어뜨린 팔로 풀린다)
  hand(S, t) {
    const b = GRIP[S], a = max(b - 0.3, this.first), s = sign(S), { at, palm, fingers } = this.hold[S];
    // 닫힌 문: 왼손이 손잡이를 잡아채 당기고, 문짝이 반쯤 열리면 놓고 곧장 문틀로 옮겨 간다
    const yank = S === 'L' && this.shut, on = this.first, LET = on + PULL + 0.13, q = clamp((min(t, LET) - on - PULL) / OPEN, 0, 1), r = 1.42 * q * q * (3 - 2 * q), w = this.half * 2 - 0.1, hx = this.cx - this.half;
    const bar = yank && { at: V(hx + w * cos(r) + 0.03 * sin(r), 1.12, this.D - 0.03 - w * sin(r)), palm: V(sin(r), 0, cos(r)), fingers: V(-cos(r), 0.1, sin(r)).normalize() };
    if ((!yank && t < a) || t > OFF[S] + FADE) return null;
    // 문틀 안쪽에서 손가락을 편 채 뻗어 나와, 바깥 면을 후려치듯 감싸 쥔다
    const k = yank ? ease(t, on, on + 0.18) : ease(t, a, a + 0.2), over = yank ? ease(t, LET, LET + 0.3) : 1, go = ease(t, a + 0.08, b), shut = ease(t, b - 0.08, b + 0.05), off = ease(t, OFF[S], OFF[S] + FADE), past = ease(t, -0.08, 0.2);
    const pre = V(at.x - s * 0.12, at.y + 0.1, at.z - 0.3), fist = yank ? max(shut, 1 - ease(t, LET, LET + 0.1)) : shut, curl = FIST.map((f, i) => f.map((v, j) => mix(LOOSE[i][j], v, fist)));
    let p0 = V(s * 0.5, -0.8, 0.2), f0 = V(0, 0.25, 1);
    if (yank) { pre.copy(bar.at.clone().lerp(pre, over)); p0 = toward(bar.palm, p0, over); f0 = toward(bar.fingers, f0, over); }
    return { k: k * (1 - off), loose: t >= OFF[S], at: pre.lerp(at, go), palm: toward(p0, palm, go), fingers: toward(f0, fingers, go), curl, hinge: true, last: this.twist[S],
      elbow: S === 'R' ? [mix(-0.75, -0.3, ease(t, -0.2, 0)), -0.4, -0.9] : [mix(0.7, 0.1, ease(t, -0.35, -0.1)), mix(-0.4, -0.95, past), mix(-0.9, -0.2, past)] };      // 팔꿈치는 두 팔 다 몸 옆에서 뒤로 뺀다. 몸이 지나가면 높이 쥔 왼팔은 아래로 처진다
  }
}
