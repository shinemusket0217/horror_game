// 쫓아오는 괴물이 좁은 데를 지나는 법: 가운데로 곧장 들어가고 (thread), 그동안 몸을 숙이고 팔을 모은다 (pinch). 자세는 rise.js가 만든다
// 좌표는 월드. a, b: 지나가는 양쪽 끝의 가운데, duck: 숙이는 정도, tuck: 팔을 모으는 정도 (0~1), near: 가운데 줄에 올라서는 자리 (없으면 NEAR)
export const GATES = [
  { a: { x: 67.77, z: 63.57 }, b: { x: 66.84, z: 63.57 }, duck: 1, tuck: 1, near: 0.95 },            // 1-7과 1-6 사이의 벽 구멍 (ruin.js의 EDGE)
  { a: { x: 58.69, z: 60.96 }, b: { x: 58.69, z: 60.8 }, duck: 0.35, tuck: 1 },          // 1-6 앞문
  { a: { x: 43.2, z: 51.9 }, b: { x: 43.2, z: 51.7 }, duck: 0, tuck: 0.7 },              // 세면실과 골목 사이의 구멍 (wallfall.js)
  { a: { x: 57.55, z: 19.53 }, b: { x: 57.75, z: 19.53 }, duck: 0.35, tuck: 1 },         // 미술 교과실 문
].map((g) => { const l = Math.hypot(g.b.x - g.a.x, g.b.z - g.a.z); return { ...g, half: l / 2, c: { x: (g.a.x + g.b.x) / 2, z: (g.a.z + g.b.z) / 2 }, n: { x: (g.b.x - g.a.x) / l, z: (g.b.z - g.a.z) / l } }; });
const STEP = 0.35, NEAR = 0.68, FAR = 0.55, WIDE = 0.75;                  // 가운데 줄에 올라서는 자리와 벗어나는 자리 (양쪽 끝에서 m), 이보다 옆으로 벗어난 길은 거기를 지나는 것이 아니다
const IN = [2.0, 0.95], OUT = [-0.05, 0.8];               // 숙이기 시작하고 다 숙이는 자리 (들어가는 쪽 끝에서 m. 머리가 엉덩이보다 앞에 있다), 펴기 시작하고 다 펴는 자리 (나가는 쪽 끝에서)

const ease = (t, a, b) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
const on = (g, p) => (p.x - g.c.x) * g.n.x + (p.z - g.c.z) * g.n.z, off = (g, p) => (p.x - g.c.x) * g.n.z - (p.z - g.c.z) * g.n.x;      // 지나가는 쪽으로 잰 자리, 옆으로 벗어난 거리

// 길이 좁은 데를 지나면 그 앞뒤의 가운데를 거치게 한다 (거치면 tight)
export function thread(path) {
  const out = [path[0]], put = (p) => { out.push(p); out.tight = true; };
  for (let i = 1; i < path.length; i++) {
    const p = path[i - 1], q = path[i];
    for (const g of GATES) {
      const s0 = on(g, p), s1 = on(g, q), dir = Math.sign(s1 - s0), s = s0 * dir, e = s1 * dir; if (!dir || s > g.half || e < -g.half) continue;
      const k = Math.min(1, Math.max(0, -s / (e - s))), side = off(g, p) + (off(g, q) - off(g, p)) * k; if (Math.abs(side) > WIDE) continue;
      const at = (d) => ({ x: g.c.x + g.n.x * dir * d, z: g.c.z + g.n.z * dir * d });
      const near = g.near || NEAR; if (s < -g.half - near - 0.1) put(at(-g.half - near)); else if (s < -g.half - STEP - 0.1 && Math.abs(off(g, p)) > 0.25) put(at(-g.half - STEP));      // 이미 입구 옆까지 왔으면 바로 앞에서라도 가운데를 밟는다
      if (e > g.half + FAR) put(at(g.half + FAR)); else if (e > s + 0.1) { put(at(e)); return out; }      // 목적지가 그 속이면 가운데 줄에서 멈춘다
    }
    out.push(q);
  }
  return out;
}

// 좁은 데의 앞뒤에 있는 자리면 가운데 줄로 옮긴 자리 (플레이어는 비스듬히 스쳐 지나가도, 큰 몸은 가운데로 지나가야 한다)
export function center(p) {
  for (const g of GATES) { const s = on(g, p); if (Math.abs(s) < g.half + NEAR && Math.abs(off(g, p)) < WIDE) return { x: g.c.x + g.n.x * s, z: g.c.z + g.n.z * s }; }
  return { x: p.x, z: p.z };
}

// p에서 way 쪽으로 가고 있을 때 얼마나 숙이고 모아야 하는가. face: 바로 앞이거나 그 속이면, 똑바로 지나가려고 봐야 할 쪽 (앞으로 숙인 머리가 옆벽에 닿지 않게)
export function pinch(p, way) {
  let duck = 0, tuck = 0, face = null;
  for (const g of GATES) {
    const dir = way.x * g.n.x + way.z * g.n.z >= 0 ? 1 : -1, s = on(g, p) * dir, side = 1 - ease(Math.abs(off(g, p)), 0.6, 1.3); if (!side) continue;
    if (s > -g.half - (g.near || NEAR) - 0.3 && s < g.half + 0.1) face = { x: g.n.x * dir, z: g.n.z * dir };
    const k = side * ease(s, -g.half - IN[0], -g.half - IN[1]) * (1 - ease(s, g.half + OUT[0], g.half + OUT[1])); duck = Math.max(duck, k * g.duck); tuck = Math.max(tuck, k * g.tuck);
  }
  return { duck, tuck, face };
}
