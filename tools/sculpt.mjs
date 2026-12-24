// 괴물의 몸을 조각해 models/ 에 굽는다: node tools/sculpt.mjs   (npm i --no-save meshoptimizer 가 필요하다)
//
// 뼈를 하나씩 붙이고 파낸 덩어리(거리장)에서 겉면을 뜨고, 살빛을 칠하고, 면을 줄이고, 관절을 넣는다. 게임은 구워 둔 파일만 읽는다.
// 서 있는 자세. 좌표(cm): 원점 = 두 발 사이의 바닥, +y 위, +z 앞, +x 그 사람의 왼쪽
//   말라붙은 가죽 위로 뼈가 그대로 드러난 몸. 갈비뼈 사이는 검붉게 꺼졌고, 어깨뼈와 골반은 가죽 밖으로 나와 있다. 머리는 이를 드러낸 해골이다
// 몸, 머리, 두 손은 따로 뜬다: 코앞에서 보는 머리와 손은 더 촘촘하게. 이음매는 머리뼈 밑과 손목 속에 묻힌다
import { writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const { hypot, sin, cos, abs, max, min, exp, PI, sqrt, floor, round, sign } = Math;
const soft = (t) => { t = min(1, max(0, t)); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
let seed = 4242; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647, near = (a) => (rand() * 2 - 1) * a;

// ── 덩어리 ── 순서대로 붙이고(add) 파낸다(cut). k: 이어지는 살의 부드러움
// set: 파낼 때 서로 건드리지 않는 묶음 · group: 가죽을 함께 씌울 묶음 (null이면 씌우지 않는다) · tone: 살빛 · jaw: 아래턱을 따라 움직인다
const parts = []; let set = 'body', group = null, tone = 'skin', jaw = 0;
const put = (shape, k, cut = false) => { parts.push({ ...shape, k, cut, group, set, tone, jaw }); return shape; };
const cut = (shape, k) => put(shape, k, true);
const as = (t, f) => { const o = tone; tone = t; f(); tone = o; };
// 타원체. turn: x축으로 돌린 각도 (앞뒤로 눕힌다)
const ell = (a, b, c, p, q, r, turn = 0) => {
  const C = cos(turn), S = sin(turn), m = min(p, q, r), M = max(p, q, r);
  return { at: [a, b, c], R: max(p, q, r), f(x, y, z) { x -= a; y -= b; z -= c; const Y = y * C + z * S, Z = z * C - y * S, X = x / p, V = Y / q, W = Z / r, k = sqrt(X * X + V * V + W * W), g = sqrt((X / p) ** 2 + (V / q) ** 2 + (W / r) ** 2); return g < 1e-6 ? -m : max(k * (k - 1) / g, hypot(x, y, z) - M); } };
};
const cap = (a, b, r, s = r) => {
  const X = b[0] - a[0], Y = b[1] - a[1], Z = b[2] - a[2], L = X * X + Y * Y + Z * Z || 1e-9;
  return { at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], R: sqrt(L) / 2 + max(r, s), f(x, y, z) { const t = min(1, max(0, ((x - a[0]) * X + (y - a[1]) * Y + (z - a[2]) * Z) / L)); return hypot(x - a[0] - X * t, y - a[1] - Y * t, z - a[2] - Z * t) - r - (s - r) * t; } };
};
// 얇은 판 (삼각형)
const tri = (a, b, c, r) => {
  const sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]], dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2], cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const ba = sub(b, a), cb = sub(c, b), ac = sub(a, c), n = cross(ba, ac), nn = dot(n, n), E = [[ba, a], [cb, b], [ac, c]].map(([e, o]) => [e, o, cross(e, n), dot(e, e)]), at = [0, 1, 2].map((i) => (a[i] + b[i] + c[i]) / 3);
  return { at, R: max(...[a, b, c].map((p) => hypot(...sub(p, at)))) + r, f(x, y, z) { let inside = 0, best = 1e9; for (const [e, o, m, l] of E) { const px = x - o[0], py = y - o[1], pz = z - o[2]; inside += sign(m[0] * px + m[1] * py + m[2] * pz); const t = min(1, max(0, (px * e[0] + py * e[1] + pz * e[2]) / l)); best = min(best, (px - e[0] * t) ** 2 + (py - e[1] * t) ** 2 + (pz - e[2] * t) ** 2); } if (inside >= 2) { const h = n[0] * (x - a[0]) + n[1] * (y - a[1]) + n[2] * (z - a[2]); best = h * h / nn; } return sqrt(best) - r; } };
};
// 모서리를 굴린 상자 (이). yaw: 위에서 본 방향, roll: 좌우로 기운 각도
const box = (c, [p, q, r], e, yaw, roll) => { const C = cos(yaw), S = sin(yaw), A = cos(roll), B = sin(roll); return { at: c, R: hypot(p, q, r), f(x, y, z) { x -= c[0]; y -= c[1]; z -= c[2]; const u = x * C - z * S, w = x * S + z * C, X = abs(u * A + y * B) - p + e, Y = abs(y * A - u * B) - q + e, Z = abs(w) - r + e; return hypot(max(X, 0), max(Y, 0), max(Z, 0)) + min(0, max(X, Y, Z)) - e; } }; };
const ball = (p, r) => ell(...p, r, r, r);
const chain = (pts, rs, k, neg = false) => { for (let i = 0; i < pts.length - 1; i++) put(cap(pts[i], pts[i + 1], rs[i] ?? rs, rs[i + 1] ?? rs), k, neg); };
const lerp = (a, b, t) => a.map((v, i) => mix(v, b[i], t)), plus = (a, x, y, z) => [a[0] + x, a[1] + y, a[2] + z];
const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k / 4; };
// 휘어진 대롱 하나. chain은 토막마다 살이 번져 부풀지만 이것은 전체가 한 덩어리로 붙는다
const tube = (pts, rs, soften = 0.12) => { const list = pts.slice(1).map((b, i) => cap(pts[i], b, rs[i], rs[i + 1])), at = [0, 1, 2].map((i) => (min(...pts.map((p) => p[i])) + max(...pts.map((p) => p[i]))) / 2); return { at, R: max(...list.map((c) => hypot(c.at[0] - at[0], c.at[1] - at[1], c.at[2] - at[2]) + c.R)), f(x, y, z) { let d = 30; for (const c of list) d = smin(d, c.f(x, y, z), soften); return d; } }; };
const JOIN = 0.7;
function evaluate(list, x, y, z) {
  let all = 30, d = 30, s = null;
  for (const p of list) { if (p.set !== s) { all = smin(all, d, JOIN); d = 30; s = p.set; } const e = p.f(x, y, z); d = p.cut ? -smin(-d, e, p.k) : smin(d, e, p.k); }
  return smin(all, d, JOIN);
}
const along = (pts, t) => { const n = pts.length - 1, f = min(n - 1e-6, max(0, t * n)), i = floor(f), u = f - i, p = pts[max(0, i - 1)], a = pts[i], b = pts[i + 1], q = pts[min(n, i + 2)]; return a.map((_, k) => 0.5 * (2 * a[k] + (b[k] - p[k]) * u + (2 * p[k] - 5 * a[k] + 4 * b[k] - q[k]) * u * u + (3 * a[k] - p[k] - 3 * b[k] + q[k]) * u ** 3)); };
const curve = (pts, rs, k, n = pts.length * 3, neg = false) => { const a = [], b = []; for (let i = 0; i <= n; i++) { a.push(along(pts, i / n)); const f = i / n * (rs.length - 1), j = min(rs.length - 2, floor(f)); b.push(mix(rs[j], rs[j + 1], f - j)); } chain(a, b, k, neg); return a; };

// ── 뼈대 ──
const NECK = [0.2, 195.5, -9.5], SKULL = [0.3, 217.5, 19];
const LEFT = { sh: [25.5, 192, -5.5], el: [32, 138, -13], wr: [34, 83.5, -1] }, RIGHT = { sh: [-25, 188, -4], el: [-32.5, 137, -11], wr: [-34, 86, 2] };
const spine = [[0, 124, -8], [0.3, 134, -7.5], [0.4, 145, -9], [0.2, 157, -13], [0.4, 170, -16.5], [0.6, 182, -17], [0.4, 191, -14], NECK];
const spineAt = (y) => { let lo = 0, hi = 1; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (along(spine, m)[1] < y) lo = m; else hi = m; } return along(spine, lo); };

// ── 몸통 ── 갈비뼈 안쪽의 꺼진 살을 먼저 놓고 명치 아래를 파낸다
as('flesh', () => {
  put(ell(0, 179, -4.2, 14.3, 13, 10.4), 3); put(ell(0, 166, -4.2, 16.5, 13, 11.0), 3); put(ell(0, 155, -6, 14.3, 10.8, 9.8), 3);
  cut(ell(0, 149.5, 8, 9.2, 15, 10.5), 2.5);
});
// 배: 등뼈에 들러붙었고 골반 안으로 처졌다
put(ell(0, 148, -5.6, 8.8, 15, 5.6), 3.5); put(ell(0, 131.5, -0.8, 12.6, 12, 7.6), 3.5); put(ell(-0.4, 138, 0.8, 7.6, 14, 4.8), 5);
as('hole', () => { cut(ell(-0.9, 138.6, 6.5, 0.3, 0.45, 1.3), 0.4); });
for (const s of [-1, 1]) { cut(ell(s * 10.6, 146, 5.0, 2.8, 8, 4.0), 3); }

// 갈비뼈. 등에서 비스듬히 내려와 옆구리 앞에서 가장 낮고, 가슴뼈 쪽으로 도로 올라간다
// [옆구리에서의 높이, 폭, 깊이, 가운데 z, 등에서 내려오는 길이, 앞끝 [x, y, z]]
const RIBS = [
  [187.5, 10.5, 8.0, -4.2, 4, [2.6, 187.5, 6.8]], [183.0, 13.2, 9.6, -3.8, 6, [2.4, 183.6, 8.0]], [178.4, 15.4, 10.9, -3.7, 8, [2.2, 179.4, 8.8]], [173.6, 16.8, 11.6, -3.6, 10, [2.0, 175.4, 9.3]], [169.0, 17.4, 11.9, -3.6, 11, [2.0, 171.4, 9.6]],
  [164.6, 17.5, 11.9, -3.7, 11, [1.9, 167.8, 9.6]], [160.2, 17.0, 11.6, -4.1, 11, [2.0, 164.8, 9.2]], [155.8, 16.0, 11.0, -5.0, 10.5, [5.6, 157.4, 7.4]], [151.8, 14.6, 10.2, -6.0, 9.5, [7.4, 152.6, 5.4]], [148.0, 12.9, 9.2, -7.0, 8.5, [9.0, 147.6, 2.6]],
];
for (const s of [-1, 1]) RIBS.forEach(([y, a, b, c, drop, [ex, ey, ez]], i) => {
  const N = 15, pts = [], rs = [], up = s > 0 ? 0.9 : -0.6, y0 = y + up * (i < 4 ? 1.4 : 0.6) + near(0.35), last = i < 7 ? 2.98 : 2.72;
  for (let j = 0; j <= N; j++) {
    const u = j / N, th = mix(0.2, last, u), low = -2.6 * soft((th - 1.2) / 0.9), back = drop * (1 - soft(th / 1.75)), t = soft((u - 0.7) / 0.3);
    const p = [s * a * sin(th) * (1 + 0.05 * sin(th * 2) ** 2), y0 + back + low, c - b * cos(th)];
    pts.push([mix(p[0], s * ex, t), mix(p[1], ey, t), mix(p[2], ez, t)]); rs.push(mix(1.36, 1.22, u) * (i > 7 ? 0.9 : 1) * (1 + near(0.05)));
  }
  const at = floor(N * 0.8);
  as('rib', () => chain(pts.slice(0, at + 1), rs.slice(0, at + 1), 1.0)); as('cartilage', () => chain(pts.slice(at), rs.slice(at), 1.0));
});
as('cartilage', () => { for (const s of [-1, 1]) curve([[s * 1.6, 164.6, 9.0], [s * 5.4, 157.6, 7.3], [s * 7.4, 152.4, 5.3], [s * 9.4, 147.4, 2.3], [s * 11.4, 146.0, -1.5]], [1.2, 1.35, 1.3, 1.2, 0.95], 1.0); });
// 가슴뼈: 마디마다 갈비뼈가 물린 자국
as('bone', () => {
  put(ell(0.2, 187.6, 7.2, 3.0, 2.6, 1.7), 1.4); chain([[0.2, 187, 7.4], [0.3, 177, 9.2], [0.2, 166.5, 9.9]], [1.5, 1.5, 1.75], 1.2);
  for (const [, , , , , [, y, z]] of RIBS.slice(1, 7)) put(ell(0.2, y, z + 0.6, 2.25, 0.85, 1.35), 0.8);
  chain([[0.2, 165.6, 9.8], [0.1, 163.2, 9.4], [0.5, 160.6, 8.7]], [1.3, 0.7, 0.4], 0.7);
});
// 윗가슴을 덮은 얇은 가죽
group = 'yoke';
for (const s of [-1, 1]) { const u = s > 0 ? 2.4 : 0; put(ell(s * 9.6, 183.6 + u * 0.6, 2.2, 11.5, 9.0, 3.9, 0.2), 4); put(ell(s * 17.5, 184.5 + u, -0.6, 8, 6.6, 3.7), 3.5); }
put(ell(0, 189, -5.5, 15, 6.6, 7.4), 4);
// 빗장뼈
as('bone', () => {
  curve([[2.4, 188.4, 8.0], [9.5, 190.2, 9.0], [17.2, 194.0, 5.4], [26.6, 196.6, -3.4]], [1.75, 1.2, 1.25, 1.7], 1.0); put(ell(27, 196.6, -4.4, 2.4, 1.5, 2.4), 1);
  curve([[-2.2, 187.4, 8.0], [-10.5, 187.4, 9.2], [-17.6, 190.6, 5.2], [-26.4, 191.4, -2.4]], [1.75, 1.25, 1.2, 1.7], 1.0); put(ell(-26.8, 191.4, -3.4, 2.4, 1.5, 2.4), 1);
});
group = null;
for (const s of [-1, 1]) cut(ell(s * 9.5, s > 0 ? 195 : 192.5, 3.2, 4.4, 4.2, 2.6), 2.4);       // 빗장뼈 위의 우묵한 자리

// 어깨뼈: 가죽 밖으로 드러난 세모난 판. 가장자리가 도톰하고 위쪽에 등성이가 있다
const blade = (s, d) => {
  const a = [s * 7.8, 192.4 + d, -18.8], b = [s * 12.4, 168.5 + d, -20.6], c = [s * 23.2, 187 + d, -11.4], o = [s * 26.6, 195.4 + d, -6.4], m = [s * 8.2, 189 + d, -19.4];
  as('bone', () => {
    put(tri(a, b, c, 0.55), 0.8); put(tri(a, c, [s * 19, 195.5 + d, -12.8], 0.55), 0.8);
    curve([a, m, lerp(m, b, 0.5), b, plus(b, s * 1.6, 1.2, 0.8)], [0.75, 0.8, 0.85, 1.2, 0.9], 1.5); curve([plus(b, s * 1.6, 1.2, 0.8), lerp(b, c, 0.5), c], [1.0, 0.75, 1.4], 1.5);
    { const t = [s * 14, 195.4 + d, -16], u = [s * 19, 195.0 + d, -13.2], w = [s * 15, 191 + d, -18.0]; put(tri(a, t, w, 0.6), 1); put(tri(t, u, w, 0.6), 1); put(tri(u, [s * 21.5, 194 + d, -14], w, 0.6), 1); put(tri(a, m, w, 0.6), 1); }
    curve([plus(m, 0, 0, -0.4), [s * 15, 191 + d, -19.0], [s * 21.5, 194.6 + d, -14.0], o], [0.8, 0.95, 1.2, 1.9], 1.4); chain([a, [s * 14, 196.5 + d, -16], [s * 19, 195.5 + d, -12.8]], [0.7, 0.65, 0.75], 1.2);
  });
  as('flesh', () => put(cap([s * 12, 186 + d, -13.8], [s * 18, 186 + d, -9.5], 3.4, 3.4), 2));
};
blade(1, 1.4); blade(-1, -1.8);

// 등뼈: 기왓장처럼 겹쳐 뒤로 솟은 마디와 옆 돌기
{ const pts = Array.from({ length: 13 }, (_, i) => plus(along(spine, i / 12), 0, 0, 1.6)); as('flesh', () => chain(pts, 2.9, 2)); }
as('bone', () => {
  for (let y = 134, i = 0; y < 196; y += 3.25 - 0.5 * soft((y - 150) / 40), i++) {
    const p = spineAt(y), q = spineAt(y + 1), o = spineAt(y - 1), dy = q[1] - o[1], dz = q[2] - o[2], l = hypot(dy, dz), ny = dz / l, nz = -dy / l, big = 0.8 + 0.35 * exp(-(((y - 176) / 16) ** 2)), side = near(0.35);
    put(ell(p[0], p[1], p[2] - 0.4, 2.0, 1.35, 1.8), 0.8);
    chain([[p[0], p[1] + 0.5, p[2] - 0.8], [p[0] + side * 0.5, p[1] + ny * 2.6 * big - 0.5, p[2] + nz * 2.8 * big], [p[0] + side, p[1] + ny * 4.0 * big - 2.3 * big, p[2] + nz * 4.4 * big]], [1.3, 1.05, 0.5], 0.7);
    const w = mix(4.6, 5.4, soft((y - 150) / 30)); for (const s of [-1, 1]) { chain([[p[0] + s * 1.2, p[1] + 0.2, p[2] - 0.6], [p[0] + s * (w + near(0.3)), p[1] + 0.7 + near(0.3), p[2] - 1.5]], [1.0, 0.55], 0.7); put(ell(p[0] + s * 1.7, p[1] - 1.5, p[2] - 1.5, 0.8, 1.2, 0.8), 0.6); }
  }
});

// ── 골반 ── 배 밖으로 드러난 뼈
for (const s of [-1, 1]) as('bone', () => {
  const crest = [[s * 15.6, 129.2, 9.6], [s * 17.2, 132.6, 7.0], [s * 15.8, 136.8, 1.6], [s * 11.4, 138.4, -4.4], [s * 6.8, 136.0, -9.4], [s * 5.6, 130.6, -11.4]], hub = [s * 10.2, 122.0, 0.8];
  const pts = curve(crest, [1.55, 1.6, 1.35, 1.3, 1.45, 1.6], 1.0, 15); for (let i = 0; i < pts.length - 1; i++) put(tri(pts[i], pts[i + 1], hub, 0.75), 0.9);
  curve([crest[0], [s * 13.4, 124.4, 8.6], [s * 8.2, 120.4, 10.4], [s * 1.4, 118.8, 12.0]], [1.5, 1.15, 1.3, 1.6], 1.0); put(ball(plus(crest[0], s * 0.3, -0.6, 0.6), 1.7), 1);
  curve([[s * 2.0, 118, 11.0], [s * 5.4, 113.2, 5.0], [s * 6.4, 111.5, -2.5], [s * 7.4, 116, -5]], [1.3, 1.1, 1.8, 1.8], 1.2);
  put(ell(s * 10.2, 121.4, 0.4, 3.6, 3.8, 3.8), 1.6);
});
as('bone', () => { put(tri([4.6, 133, -10.6], [-4.6, 133, -10.6], [0, 119, -11.2], 1.5), 1.4); for (let i = 0; i < 5; i++) { put(ell(0, 132 - i * 2.8, -12.7 - 0.3 * sin(i), 1.0, 1.15, 1.0), 0.7); for (const s of [-1, 1]) put(ell(s * (3.0 - i * 0.42), 131.6 - i * 2.7, -12.2, 0.8, 0.95, 0.7), 0.6); } chain([[0, 119.4, -11.6], [0.2, 116.4, -10.6], [0, 114.6, -8.8]], [1.1, 0.8, 0.5], 0.8); });
as('hole', () => { for (let i = 0; i < 4; i++) for (const s of [-1, 1]) cut(ell(s * (2.05 - i * 0.24), 130.2 - i * 2.7, -12.4, 0.42, 0.5, 0.9), 0.4); });

// ── 목 ── 어깨에서 앞으로 뻗은 뻣뻣한 목. 등뼈가 이어지고, 굵은 힘줄 사이가 깊게 꺼졌다
group = 'yoke';
{
  const d = [0, SKULL[1] - NECK[1], SKULL[2] - NECK[2]], len = hypot(...d), T = d.map((v) => v / len), U = [0, T[2], -T[1]];
  const N = (x, y, z) => { const h = 1.6 * (z < len * 0.46 ? max(0, z) / (len * 0.46) : max(0, len - z) / (len * 0.54)); return [mix(NECK[0], SKULL[0], z / len) + x, NECK[1] + T[1] * z + U[1] * (y + h), NECK[2] + T[2] * z + U[2] * (y + h)]; };
  const run = (pts, rs, k) => chain(pts.map((p) => N(...p)), rs, k);
  run([[0, -1, -3], [0, -1, len * 0.46], [0, -0.6, len + 1]], [4.0, 3.3, 3.5], 2.4);
  as('bone', () => { for (let i = 0; i < 9; i++) { const z = len * (0.02 + i * 0.112) + near(0.3), k = 1.0 + near(0.12); put(cap(N(0, 2.4, z), N(near(0.3), 5.2 * k, z - 1.7), 1.25, 0.55), 0.8); for (const s of [-1, 1]) put(cap(N(s * 1, 2.2, z), N(s * 3.5, 2.0, z - 0.6), 0.95, 0.6), 0.8); } });
  run([[0, -4.4, -3], [0, -4.6, len * 0.46], [0, -4.2, len - 1]], [1.7, 1.5, 1.5], 1.0); for (let i = 0; i < 8; i++) put(ell(...N(0, -5.0, len * (0.12 + i * 0.085)), 1.55, 1.0, 0.5), 0.5); put(ell(...N(0.1, -6.0, len * 0.62), 1.2, 1.5, 1.6), 1.0);
  for (const s of [-1, 1]) {
    const y = s > 0 ? 3 : 0, notch = [s * 2.2, 188.6 + y * 0.2, 7.6];
    chain([N(s * 5.0, 0.6, len - 1), N(s * 4.7, -1.8, len * 0.62), N(s * 3.9, -4.4, len * 0.26), notch], [1.35, 1.3, 1.15, 0.8], 0.9);      // 귀 뒤에서 빗장뼈로 내려오는 힘줄
    chain([N(s * 4.8, 0.2, len * 0.72), N(s * 4.9, -2.4, len * 0.3), [s * 8.5, 190.5 + y, 5]], [0.8, 0.8, 0.7], 0.8);
    chain([N(s * 3.0, 2.0, len), N(s * 4.2, 1.6, len * 0.55), N(s * 6.6, 0.2, len * 0.1), [s * 14, 194.5 + y, -9.5], [s * 24, 193.6 + y * 0.9, -7]], [1.6, 1.7, 2.0, 1.9, 1.6], 1.8);      // 목덜미에서 어깨로
  }
}
group = null;

// ── 머리 ── 얼굴 좌표는 두 눈 사이가 원점이고 단위는 HS(cm). 이를 드러낸 해골에 마른 가죽이 조금 남았다
const HS = 0.31, EYES = [0.3, 220.5, 24.4], F = (x, y, z) => [EYES[0] + x * HS, EYES[1] + y * HS, EYES[2] + z * HS], toFace = (x, y, z) => [(x - EYES[0]) / HS, (y - EYES[1]) / HS, (z - EYES[2]) / HS];
const fe = (x, y, z, p, q, r, t = 0) => ell(...F(x, y, z), p * HS, q * HS, r * HS, t), fc = (a, b, r, s = r) => cap(F(...a), F(...b), r * HS, s * HS), fchain = (pts, r, k) => put(tube(pts.map((p) => F(...p)), pts.map(() => r * HS)), k * HS), fcurve = (pts, rs, k, n = pts.length * 3) => { const a = [], b = []; for (let i = 0; i <= n; i++) { a.push(F(...along(pts, i / n))); const f = i / n * (rs.length - 1), j = min(rs.length - 2, floor(f)); b.push(mix(rs[j], rs[j + 1], f - j) * HS); } put(tube(a, b), k * HS); };
const both = (f) => { f(1); f(-1); };
const HOLE = { 1: { x: 16.4, y: -0.8, p: 7.1, q: 6.9 }, '-1': { x: -16.2, y: -0.1, p: 6.8, q: 6.5 } };      // 눈구멍은 조금 짝짝이다
const CRACKS = [], UP = { y: -37.4, front: 35, slope: 0.42 }, DOWN = { y: -43.0, front: 30.6, slope: 0.6 };      // 윗니와 아랫니의 끝: 앞에서의 높이, 뒤로 갈수록 올라가는 정도
set = 'head'; tone = 'skull';
{
  const k = (v) => v * HS;
  put(fe(0, 14, -4, 30, 30, 30), k(4)); put(fe(0, 10, 16, 25, 22, 26.5), k(12));                              // 뒤통수, 앞으로 뻗은 이마
  put(fe(0, -2, 19, 26, 15, 21.5), k(7)); put(fe(0, -14, 20, 14.5, 19, 18), k(8));                            // 눈 둘레, 위턱
  both((s) => {
    put(fe(s * 20.5, -12, 26.5, 6.6, 4.4, 6.6), k(7)); put(fc([s * 11, -19, 30], [s * 21, -13.5, 25.5], 2.0, 2.8), k(8));      // 광대. 아래 가장자리가 코 옆까지 비스듬히 내려온다
    cut(fe(s * 34.5, 6, 11, 6.4, 12, 12), k(7)); cut(fe(s * 26, -7, 5, 4.2, 6.5, 8), k(2.5));                    // 관자놀이, 광대활 안쪽
  });
  both((s) => fcurve([[s * 3.5, 9.4, 39.4], [s * 14, 9.8, 37], [s * 22, 7.0, 32], [s * 25.0, 0, 28], [s * 23.0, -8, 28], [s * 16, -12, 33]], [2.0, 2.5, 2.4, 2.1, 2.4, 2.0], 6, 20));      // 눈썹뼈에서 눈 바깥쪽을 돌아 광대로
  as('hollow', () => both((s) => { cut(fe(s * 24.5, -27.5, 19, 11, 9.4, 13.5), k(3)); }));                          // 광대 밑은 새까맣게 꺼져 있다
  both((s) => { for (const [y, q] of [[1.6, 1], [-1.6, 1.05]]) fcurve([[s * 22, -11 + y, 24], [s * 26.6, -8 + y, 14], [s * 28.0, -4.4 + y, 5], [s * 24.6, -3.2 + y, -6]], [2.8 * q, 1.7 * q, 1.5 * q, 2.0 * q], 4); });      // 광대활
  put(fc([0, 3, 40.4], [0, -7.5, 43], 2.8, 1.8), k(5)); both((s) => put(fc([s * 2.2, -8, 41.6], [s * 4.9, -20, 38.4], 1.0, 1.2), k(5)));      // 코뼈와 코 구멍의 가장자리
  as('socket', () => both((s) => { const o = HOLE[s]; cut(fe(o.x, o.y, 39, o.p, o.q, 18), k(2.2)); cut(fe(o.x + s * 1.2, o.y - 2.0, 38, o.p * 0.88, o.q * 0.86, 16), k(2.4)); }));
  as('nose', () => { both((s) => cut(fe(s * 1.95, -17.4, 41, 1.75, 4.9, 9), k(0.9))); cut(fe(0, -12, 42, 1.9, 4.0, 8), k(1.0)); });

  // 턱: 귀 앞에서 내려와 앞으로 꺾인다
  jaw = 1;
  both((s) => {
    put(tri(F(s * 26, -7, 4), F(s * 24.5, -8, -6), F(s * 20, -36, -3), k(2.4)), k(3)); put(tri(F(s * 25.6, -8, 3), F(s * 19.6, -34, 7.5), F(s * 20, -36, -3), k(2.4)), k(2)); put(tri(F(s * 19.4, -33, 7), F(s * 19.6, -36, -3), F(s * 14.6, -46, 11), k(2.5)), k(3)); put(fe(s * 25.4, -5.8, -2.5, 3.0, 2.8, 3.4), k(2));
    fcurve([[s * 20, -35, -2.5], [s * 16.2, -44, 8], [s * 10.8, -53, 18], [s * 5.0, -59, 25]], [2.8, 2.8, 3.0, 3.4], 5);
    put(tri(F(s * 18.6, -35.5, 8), F(s * 13.0, -50.5, 16), F(s * 12.4, -46, 20), k(2.5)), k(3)); put(tri(F(s * 12.4, -46, 20), F(s * 12, -52, 18), F(s * 4.6, -56, 26.5), k(2.8)), k(5));
  });
  put(fe(0, -57, 24.8, 9.2, 7.2, 5.0), k(7)); put(fe(0, -60, 27.6, 5.4, 3.8, 3.0), k(4)); both((s) => put(fe(s * 4.6, -61, 26.8, 3.6, 3.0, 3.2), k(3.5)));
  jaw = 0;

  // 입안을 비우고 이를 심는다. 입꼬리는 뺨 뒤쪽 위까지 찢어져 있다
  as('mouth', () => { cut(fe(0, -38, 13, 11.4, 9.6, 17), k(2)); both((s) => cut(fc([s * 10.5, -38, 22], [s * 15.6, -27.5, 12.5], 3.6, 2.4), k(1.6))); jaw = 1; cut(fe(0, -45, 12, 9.4, 6.4, 13.5), k(2)); jaw = 0; });
  const arch = (w, d, n, { y, front, slope }) => { const z0 = front - d, at = (t) => [w * sin(t), 0, z0 + d * cos(t)], fine = [[-1.42, 0]]; for (let t = -1.42, l = 0; t < 1.42;) { const a = at(t); t += 0.01; const b = at(t); l += hypot(b[0] - a[0], b[2] - a[2]); fine.push([t, l]); } const L = fine.at(-1)[1]; return Array.from({ length: n }, (_, i) => { const l = (i + 0.5) / n * L, t = fine.find((o) => o[1] >= l)[0], p = at(t); return { p: [p[0], y + (front - p[2]) * slope, p[2]], yaw: Math.atan2(sin(t) / w, cos(t) / d), w: L / n / 2 }; }); };
  const upper = arch(12.6, 21, 16, UP), lower = arch(11.6, 18.5, 14, DOWN);
  as('lip', () => { fchain(upper.map(({ p }) => [p[0] * 0.97, p[1] + 7.2, p[2] - 1.0]), 3.2, 7); jaw = 1; fchain(lower.map(({ p }) => [p[0] * 1.0, p[1] - 6.8, p[2] - 0.2]), 2.9, 5); jaw = 0; });
  as('tooth', () => {
    const plant = (list, dir, gone) => list.forEach(({ p, yaw, w }, i) => {
      if (gone.includes(i)) return; const n = list.length, side = min(i, n - 1 - i), dog = side === n / 2 - 3 ? 1.0 : 0, back = side < 2, L = 3.9 + near(0.3), W = w * (side === n / 2 - 1 && dir > 0 ? 0.98 : 0.86) * (1 + near(0.08)), tip = p[1] - dir * (dog + near(0.55)), D = back ? 1.7 : 1.35;
      put(box(F(p[0] + near(0.15), tip + dir * L, p[2] + near(0.25)), [W * HS, L * HS, D * HS], min(W, D) * 0.86 * HS, yaw + near(0.12), near(0.07)), k(0.3));
    });
    plant(upper, 1, [12]); jaw = 1; plant(lower, -1, [4]); jaw = 0;
  });
  // 볼: 광대에서 턱으로 이어지는 마른 힘줄만 남고 그 사이는 비었다. 입가에는 찢어지고 남은 살이 늘어져 있다
  jaw = 0.5;
  as('hollow', () => both((s) => put(tri(F(s * 13, -17, 14), F(s * 18, -14, 2), F(s * 14.5, -35, 3), k(1.2)), k(3))));
  as('dry', () => both((s) => {
    for (const [z, r, x] of [[16.5, 0.42, 16.2], [14, 0.55, 16.8], [11.5, 0.5, 17.2], [9.5, 0.6, 17.4]]) fcurve([[s * (x + 2.5), -14.5, z + 3], [s * (x - 0.5 + near(0.6)), -24, z + near(0.8)], [s * (x - 1.6), -35, z - 2.5]], [r * 2.2, r, r * 2.4], 1.4, 6);
    for (const [z, r, a, b] of [[15.0, 0.42, -29, -40], [12.0, 0.6, -26, -37.5]]) fcurve([[s * 14.6, a, z], [s * (14.4 + near(0.5)), (a + b) / 2, z - 0.8], [s * 15.0, b, z - 0.6]], [r * 1.9, r, r * 1.8], 1.4, 5);
  }));
  jaw = 0;
  put(fe(0, -20, 4, 17, 11, 16), k(6)); as('mouth', () => { put(fe(0, -28.5, -2.5, 14, 9.5, 4), k(3)); jaw = 1; put(fe(0, -38, 3.5, 13, 7, 3.6), k(3)); put(fe(0, -46, 13, 10.4, 3.2, 10), k(3)); jaw = 0; });        // 머리뼈 밑, 목구멍
  both((s) => { put(fe(s * 28.6, -6.4, -6.5, 2.4, 4.6, 3.2), k(4)); as('hole', () => cut(fe(s * 31, -8.2, -5.4, 1.3, 1.1, 0.9), k(1.2))); put(fe(s * 22, -9, -13, 4.6, 7.0, 5), k(5)); });      // 문드러진 귀, 귀 뒤의 뼈
  as('eye', () => both((s) => { const o = HOLE[s]; put(fe(o.x * 0.92, o.y - 0.2, 24.6, 6.7, 6.8, 7.0), k(0.4)); }));

  // 머리뼈가 맞물린 금과 갈라진 금
  const skull = parts.filter((p) => p.set === 'head'), hit = (dir, u, v) => { for (let d = 50; d > 0; d -= 0.25) { const p = dir === 'x' ? [d, u, v] : dir === '-x' ? [-d, u, v] : dir === '-z' ? [v, u, -d] : dir === 'z' ? [v, u, d] : [v, d, u]; if (evaluate(skull, ...F(...p)) < 0) return p; } return null; };
  const crack = (dir, pts, r) => { const fine = [pts[0]]; for (let i = 1; i < pts.length; i++) { const [a, b] = pts[i - 1], [c, e] = pts[i], n = max(1, round(hypot(c - a, e - b) / 1.7)); for (let j = 1; j <= n; j++) fine.push([mix(a, c, j / n) + near(0.62), mix(b, e, j / n) + near(0.62)]); } const on = fine.map(([u, v]) => hit(dir, u, v)).filter(Boolean); for (let i = 1; i < on.length; i++) { const w = r * (0.35 + rand() * 0.5), c = fc(on[i - 1], on[i], w); CRACKS.push({ ...c, k: 0 }); } };
  const Y = (y) => 44 - (y - 30) * 0.973, side = (pts) => pts.map(([x, y]) => [Y(y), 790 - x]);
  for (const [dir, m] of [['x', 0], ['-x', 2.5]]) {
    crack(dir, side([[766 + m, 51], [775, 49], [784, 50.5], [793, 48]]), 0.5); crack(dir, side([[793, 48], [795, 43], [800 + m, 40], [808, 41], [815, 45]]), 0.6); crack(dir, side([[793, 48], [794, 53], [799, 56 + m], [807, 57], [815, 60]]), 0.6);
    crack(dir, side([[782, 50], [776, 56], [772, 63], [771, 69], [774, 74], [781, 74.5], [788, 71], [792, 65]]), 0.45); crack(dir, side([[784, 50], [781, 44], [782 + m, 38]]), 0.35);
  }
  crack('-z', [[33, 0], [26, 0.6], [20, 0]], 0.6); crack('-z', [[20, 0], [16, 7], [9, 15], [2, 22]], 0.65); crack('-z', [[20, 0], [15, -8], [9, -14], [1, -23]], 0.65);
  crack('z', [[22, 9], [16, 11], [12, 9.5], [9, 11]], 0.36); crack('z', [[25, -13], [20, -10], [17, -11]], 0.3);
}
tone = 'skin';

// ── 팔 ── s: 왼쪽 1, 오른쪽 -1
const bones = [], bone = (name, parent, a, b, r, w) => { bones.push({ name, parent: parent === null ? -1 : bones.findIndex((o) => o.name === parent), a, b, r, w }); };
bone('hips', null, [0, 124, -1], [0, 136, -2], 10, 4); bone('waist', 'hips', [0, 141, -4], [0.3, 157, -8], 8, 4); bone('chest', 'waist', [0.4, 159, -7], [0.4, 190, -6], 14, 4);
bone('neck', 'chest', NECK, lerp(NECK, SKULL, 0.9), 4, 2.5); bone('head', 'neck', SKULL, plus(SKULL, 0, 4, 6), 9, 1.6); bone('jaw', 'head', F(0, -6, -2), F(0, -58, 26), 3, 1);
for (const [s, { sh, el, wr }, S] of [[1, LEFT, 'L'], [-1, RIGHT, 'R']]) {
  bone('shoulder' + S, 'chest', [s * 6, sh[1] - 1, -5], plus(sh, -s * 3, 0, 0), 4, 3); bone('arm' + S, 'shoulder' + S, sh, el, 3.8, 2.8); bone('fore' + S, 'arm' + S, el, wr, 3.0, 2);
  // 어깨: 둥근 뼈끝 위로 가죽이 팽팽하고, 앞뒤로 겨드랑이의 힘줄이 가슴에 이어진다
  set = 'body'; group = 'yoke'; put(ell(...plus(sh, s * 0.4, 0, 0), 4.6, 5.0, 5.0), 2); put(cap(sh, lerp(sh, el, 0.16), 4.4, 4.0), 2);
  curve([[s * 9, sh[1] - 9, 5.6], [s * 17, sh[1] - 9.5, 3.0], plus(sh, -s * 0.6, -9, 0.6), plus(sh, s * 0.6, -14, 0.4)], [1.5, 1.7, 1.5, 0.9], 2.4); curve([[s * 13.5, 172, -12], [s * 19, 178, -9.5], plus(sh, -s * 0.6, -10, -2.6)], [1.0, 1.5, 1.3], 2.2);
  group = 'arm' + S; put(ell(...plus(sh, s * 0.4, 0, 0), 4.6, 5.0, 5.0), 2);
  const A = (t, x = 0, z = 0) => plus(lerp(sh, el, t), x + s * 0.5 * sin(t * PI), 0, z), B = (t, x = 0, z = 0) => plus(lerp(el, wr, t), x + s * 0.6 * sin(t * PI), 0, z);
  chain([sh, A(0.2), A(0.5), A(0.8), el], [4.3, 3.7, 3.1, 2.7, 2.9], 2);
  curve([A(0.1, s * 1.0, 1.6), A(0.34, s * 0.4, 2.3), A(0.62, 0, 2.2), A(0.94, -s * 0.8, 2.6)], [2.4, 1.9, 1.5, 0.9], 1.0); curve([A(0.14, s * 1.4, -2.0), A(0.4, s * 0.9, -2.2), A(0.7, s * 0.4, -2.0), A(0.96, 0, -2.6)], [2.3, 1.8, 1.4, 1.0], 1.0);      // 말라붙은 근육 두 가닥
  as('joint', () => { put(ell(...plus(el, s * 2.0, 0.8, 0.6), 2.5, 3.0, 2.8), 1.2); put(ell(...plus(el, -s * 2.4, 0.4, 0.6), 2.2, 2.6, 2.4), 1.2); curve([plus(el, 0, -4.5, -2.0), plus(el, 0, -0.5, -3.6), plus(el, s * 0.3, 3.4, -4.2)], [1.5, 1.8, 1.5], 1.0); });      // 팔꿈치
  curve([B(0.03, s * 1.0, 1.5), B(0.25, s * 1.5, 1.8), B(0.6, s * 0.8, 1.5), B(0.98, s * 0.2, 1.7)], [2.5, 2.3, 1.7, 1.65], 0.9); curve([B(0.02, -s * 0.4, -1.8), B(0.3, s * 0.4, -2.3), B(0.65, s * 0.4, -1.9), B(0.98, s * 0.2, -1.7)], [2.0, 1.75, 1.4, 1.5], 0.9);      // 두 뼈가 갈라져 비친다
  curve([B(0.05, -s * 1.6, 0.4), B(0.3, -s * 1.5, 0.2), B(0.7, -s * 0.9, 0.1)], [2.3, 1.9, 0.9], 1.0);
  as('joint', () => { put(ell(...plus(wr, s * 0.4, 1.4, -1.9), 1.75, 1.7, 1.45), 0.8); put(ell(...plus(wr, s * 0.1, 1.2, 1.7), 1.85, 1.8, 1.75), 0.8); });

  // ── 손 ── 손바닥은 몸 쪽, 엄지는 앞. 손가락은 길고 마디가 굵고, 끝에는 검은 손톱이 붙어 있다
  set = 'hand' + S; group = null;
  const n = -s, long = s > 0 ? 1.06 : 1; bone('hand' + S, 'fore' + S, wr, plus(wr, 0, -11 * long, 0), 2.4, 1.3);
  as('skin', () => { put(cap(plus(wr, 0, 2.4, 0), plus(wr, 0, -1, 0), 1.9, 2.1), 1); put(ell(...plus(wr, n * 0.3, -4.6, 0.1), 1.25, 5.2, 3.1), 1.4); });
  as('bone', () => { for (const [y, z] of [[-0.6, 1.9], [-0.8, 0.2], [-0.6, -1.6], [-2.4, 1.4], [-2.6, -0.3], [-2.3, -1.9]]) put(ell(...plus(wr, s * 0.9, y, z), 0.95, 1.05, 1.0), 0.5); });      // 손목의 잔뼈
  [[2.3, 4.2, 16.5, 0.6], [0.8, 1.45, 19, 0.1], [-0.7, -1.35, 17.5, -0.35], [-2.0, -3.9, 13.5, -1.0]].forEach(([z0, z1, L, fan], i) => {
    L *= long; const K = plus(wr, s * 0.25, -11 * long + (i === 3 ? 1.2 : 0), z1), bend = [0.5, 0.2, 0.9, 0.35][s > 0 ? i : 3 - i], twist = s > 0 && i === 2 ? 0.8 : s < 0 && i === 0 ? 0.6 : 0;
    as('finger', () => { const w = plus(wr, s * 0.45, -2.2, z0); chain([w, lerp(w, K, 0.5), K], [0.98, 0.72, 0.95], 0.7); });
    const p1 = plus(K, n * bend * 0.8, -L * 0.45, fan * 0.8 + twist * 0.5), p2 = plus(p1, n * bend * 2.0, -L * 0.3, fan * 0.5 - twist), p3 = plus(p2, n * bend * 2.2, -L * 0.25, fan * 0.2 - twist * 0.6);
    as('finger', () => { for (const [a, b, r, q] of [[K, p1, 0.86, 0.62], [p1, p2, 0.74, 0.52], [p2, p3, 0.6, 0.42]]) chain([a, lerp(a, b, 0.5), b], [r, q, r * 0.92], 0.4); });
    as('joint', () => { put(ell(...plus(K, s * 0.4, 0, 0), 1.2, 1.25, 1.2), 0.5); put(ball(plus(p1, s * 0.15, 0, 0), 1.02), 0.4); put(ball(plus(p2, s * 0.1, 0, 0), 0.82), 0.35); });
    as('nail', () => chain([plus(p3, s * 0.28, 1.0, 0), plus(p3, s * 0.12, -1.0, 0), plus(p3, n * 0.8, -3.4, 0)], [0.42, 0.42, 0.09], 0.2));
    for (const [j, a, b, r] of [[1, K, p1, 0.8], [2, p1, p2, 0.66], [3, p2, plus(p3, n * 0.6, -3, 0), 0.52]]) bone(`f${i}${j}${S}`, j === 1 ? 'hand' + S : `f${i}${j - 1}${S}`, a, b, r, 0.7);
  });
  const t0 = plus(wr, n * 0.5, -2.6, 2.6), t1 = plus(wr, n * 1.8, -7.2, 5.6), t2 = plus(wr, n * 2.4, -12.4, 7.4), t3 = plus(wr, n * 2.6, -16.4, 8.0);
  as('finger', () => { put(cap(t0, t1, 1.25, 1.0), 0.8); for (const [a, b, r, q] of [[t1, t2, 0.92, 0.66], [t2, t3, 0.72, 0.5]]) chain([a, lerp(a, b, 0.5), b], [r, q, r * 0.9], 0.4); }); as('joint', () => { put(ball(t1, 1.22), 0.5); put(ball(t2, 0.95), 0.4); }); as('nail', () => chain([plus(t3, s * 0.1, 0.9, 0.35), plus(t3, 0, -0.9, 0.5), plus(t3, n * 0.2, -3.0, 0.7)], [0.42, 0.42, 0.1], 0.2));
  for (const [j, a, b, r] of [[1, t0, t1, 1.1], [2, t1, t2, 0.8], [3, t2, plus(t3, 0, -2.4, 0), 0.58]]) bone(`f4${j}${S}`, j === 1 ? 'hand' + S : `f4${j - 1}${S}`, a, b, r, 0.8);

  // ── 다리 ── 넓적다리뼈의 머리가 골반 옆으로 튀어나왔다
  set = 'leg' + S; group = 'leg' + S;
  const hip = [s * 9.6, 121, -0.5], kn = [s * 11.6, 67.5, 4.0], an = [s * 11.2, 10.5, -2.8], P = (t, x = 0, z = 0) => plus(lerp(hip, kn, t), s * (0.8 * sin(t * PI) + x), 0, 1.4 * sin(t * PI) + z), Q = (t, x = 0, z = 0) => plus(lerp(kn, an, t), s * x, 0, z);
  bone('thigh' + S, 'hips', hip, kn, 5.4, 3.4); bone('shin' + S, 'thigh' + S, kn, an, 3.8, 2.4); bone('foot' + S, 'shin' + S, an, plus(an, 0, -7, 17), 2.8, 1.8);
  as('bone', () => { put(cap(hip, plus(hip, s * 6.0, -1.4, -0.6), 2.4, 2.8), 1.6); put(ell(...plus(hip, s * 6.6, -0.6, -0.8), 2.6, 3.6, 3.0), 1.2); });
  put(ell(s * 8.0, 116.5, -4.0, 5.6, 7.6, 5.2), 3.5);
  chain([P(0.06, 2.4), P(0.2, 1.0), P(0.45), P(0.75), P(0.95)], [4.4, 5.2, 4.9, 4.2, 4.1], 2.4);
  curve([P(0.06, 6.0, 0.8), P(0.3, 3.4, 1.6), P(0.62, 1.9, 1.9), P(0.92, 1.6, 1.2)], [2.6, 2.5, 2.4, 1.6], 1.2); curve([P(0.1, -0.6, 2.4), P(0.35, -1.6, 2.5), P(0.66, -1.4, 2.2), P(0.94, -2.4, 1.0)], [2.2, 2.6, 2.3, 1.7], 1.2); curve([P(0.08, -3.4, -1.6), P(0.35, -2.6, -2.4), P(0.7, -1.8, -2.4), P(0.98, -3.0, -2.0)], [2.6, 2.6, 2.0, 1.3], 1.2); curve([P(0.1, 2.6, -3.2), P(0.4, 1.4, -3.2), P(0.7, 1.4, -2.6), P(0.98, 2.8, -2.2)], [2.4, 2.4, 1.9, 1.3], 1.2);
  as('joint', () => { for (const x of [-3.5, 3.5]) put(ell(...plus(kn, x, 0, -0.2), 2.6, 3.6, 3.6), 1.4); put(ell(...plus(kn, s * 0.3, 0.9, 3.8), 3.3, 3.6, 2.2), 1.6); put(ell(...plus(kn, 0, -6.4, 2.8), 1.9, 2.0, 1.7), 1.2); });
  chain([Q(0.04), Q(0.2), Q(0.5), Q(0.8), an], [3.6, 3.3, 2.7, 2.3, 2.4], 2); curve([Q(0.1, -0.4, 2.6), Q(0.45, -0.5, 2.0), Q(0.9, -0.2, 1.0)], [1.4, 1.1, 1.0], 0.9);                    // 정강이뼈의 날
  curve([Q(0.06, -1.8, -2.4), Q(0.28, -1.9, -3.4), Q(0.52, -0.9, -2.8), Q(0.9, 0, -2.9)], [1.6, 2.6, 1.6, 0.85], 1.0); curve([Q(0.06, 2.2, -2.2), Q(0.26, 2.2, -2.8), Q(0.5, 1.2, -2.4), Q(0.85, 0.2, -2.8)], [1.6, 2.3, 1.4, 0.8], 1.0); curve([Q(0.05, 3.2, -0.4), Q(0.5, 2.2, -0.2), Q(0.97, 2.0, -0.4)], [1.6, 1.1, 1.1], 0.9);
  // 발
  as('joint', () => { put(ell(...plus(an, -s * 2.3, 0.4, 0.6), 1.5, 1.8, 1.7), 0.8); put(ell(...plus(an, s * 2.6, -0.5, 0), 1.4, 1.8, 1.6), 0.8); });
  put(ell(...plus(an, 0, -6.6, -3.2), 2.8, 3.7, 3.8), 2); put(cap(plus(an, 0, -2.6, 1.0), plus(an, s * 0.8, -7.0, 12), 2.8, 2.2), 2.4); put(cap(plus(an, s * 1.2, -7.6, 1), plus(an, s * 1.4, -8.2, 12), 2.3, 2.2), 2);
  for (let i = 0; i < 5; i++) {
    const x = s * (i - 1.75) * 2.0, a = plus(an, x * 0.6, -3.6 - i * 0.55, 4.5), b = plus(an, x, -8.4, 15.0 - max(0, i - 1) * 1.0), c = plus(an, x * 1.1, -8.7, 19.6 - i * 1.2), d = plus(an, x * 1.12, -9.4, 22.6 - i * 1.35);
    as('finger', () => { chain([a, lerp(a, b, 0.55), b], [0.9, 0.72, 1.05], 0.8); chain([b, lerp(b, c, 0.5), c, d], (i ? [1.0, 0.72, 0.88, 0.7] : [1.25, 1.05, 1.3, 1.05]), 0.6); }); as('joint', () => put(ball(plus(b, 0, 0.3, 0), i ? 1.15 : 1.5), 0.6));
    as('nail', () => put(ell(...plus(d, 0, 0.55, 0.2), i ? 0.5 : 0.85, 0.3, 0.95), 0.2));
  }
}
set = 'body'; group = null;

{ const top = {}; for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.reach = top[p.set] = max(top[p.set] || 0, p.k); } }      // 이 덩어리가 겉면에 영향을 줄 수 있는 거리

// ── 겉면의 잔무늬 ── 마른 가죽의 결과 주름. 겉면 가까이에서만 더한다
const noise = (() => { const h = (x, y, z) => { let n = (x * 374761393 + y * 668265263 + z * 1274126177) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; }; return (x, y, z) => { const i = floor(x), j = floor(y), k = floor(z), u = soft(x - i), v = soft(y - j), w = soft(z - k); return mix(mix(mix(h(i, j, k), h(i + 1, j, k), u), mix(h(i, j + 1, k), h(i + 1, j + 1, k), u), v), mix(mix(h(i, j, k + 1), h(i + 1, j, k + 1), u), mix(h(i, j + 1, k + 1), h(i + 1, j + 1, k + 1), u), v), w); }; })();
const fbm = (x, y, z) => noise(x, y, z) * 0.55 + noise(x * 2.1 + 7, y * 2.1, z * 2.1) * 0.3 + noise(x * 4.3, y * 4.3 + 3, z * 4.3) * 0.15, ridge = (v) => 1 - abs(2 * v - 1);
function relief(what, x, y, z) {
  if (what === 'head') {
    const [fx, fy, fz] = toFace(x, y, z); let d = 0.09 * (fbm(x * 0.9, y * 0.9, z * 0.9) - 0.5) + 0.05 * soft((noise(x * 2.2, y * 2.2, z * 2.2) - 0.72) / 0.12);
    const lip = soft((fy + 33) / 3) * soft((-20 - fy) / 6) * soft((fz - 14) / 8) * soft((abs(fx) - 1) / 3); if (lip > 0.01) d += 0.075 * lip * sin(Math.atan2(fx, fz - 10) * 34 + 3 * noise(x, y * 0.5, z));      // 윗잇몸 위의 세로 주름
    const under = soft((-46 - fy) / 4) * soft((fy + 60) / 6) * soft((fz - 10) / 8); if (under > 0.01) d += 0.05 * under * sin(Math.atan2(fx, fz - 6) * 26 + 4 * noise(x, y * 0.5, z));
    const o = HOLE[fx > 0 ? 1 : -1], ball = hypot((fx - o.x * 0.92) / 6.7, (fy - o.y + 0.2) / 6.8, (fz - 24.6) / 7.0); return d * soft((ball - 1.03) / 0.1);      // 눈알은 매끈하다
  }
  if (what !== 'body') return 0.05 * (fbm(x * 1.4, y * 0.5, z * 1.4) - 0.5);
  const cage = abs(x) < 20 ? soft((y - 116) / 6) * soft((192 - y) / 8) : 0; let d = mix(0.26, 0.05, cage) * (ridge(noise(x * 0.62 + 5, y * 0.07, z * 0.62)) - 0.6) + 0.1 * (fbm(x * 0.8, y * 0.5, z * 0.8) - 0.5);
  if (y > 118 && y < 162 && abs(x) < 12 && z > -6) {                                                          // 배의 주름: 골반 위로 처진 U자, 옆구리의 빗금
    const r = hypot(x * 0.95, y - 140), low = soft((y - 120) / 3) * soft((132 - y) / 5), hi = soft((y - 143) / 5) * soft((162 - y) / 6); d += 0.24 * low * sin(r * 3.3 + 2 * noise(x * 0.3, y * 0.3, 1)) + 0.13 * hi * sin(y * 2.4 + abs(x) * 0.9 + 6 * noise(x * 0.3, y * 0.2, 4)) * noise(x * 0.4 + 3, y * 0.3, 2) * 1.6;
  }
  if (y > 57 && y < 80 && z > 1) for (const s of [-1, 1]) { const u = x - s * 11.6, v = y - 68.2, r = hypot(u, v * 0.92), on = soft((r - 3.4) / 1.2) * soft((8 - r) / 3) * soft((z - 3) / 3) * soft((abs(v) - 0.6) / 2.2) * (v < 0 ? 0.55 : 1); if (on > 0.01) d += 0.17 * on * sin(r * 3.7 + 5 * noise(x * 0.35, y * 0.35, 9)); }      // 무릎뼈 둘레
  return d;
}

// ── 가죽 씌우기 ── 뼈 무더기를 r만큼 부풀렸다가 도로 줄인다. 2r보다 좁은 틈만 메워져 뼈 사이에 팽팽한 가죽이 남는다
const listFor = (c, R, from = parts) => from.filter((p) => hypot(c[0] - p.at[0], c[1] - p.at[1], c[2] - p.at[2]) - p.R < R + (p.reach || p.k) + 1 && !(p.wrap && p.f(...c) > R + p.k + 1));
const wrapGrid = ({ lo, hi, n, h, r, inset, k, set }, g) => { const gr = group, st = set0; group = null; set0 = set; parts.push({ wrap: true, k, cut: false, group: null, set, tone: 'skin', jaw: 0, at: lo.map((v, i) => (v + hi[i]) / 2), R: hypot(...lo.map((v, i) => hi[i] - v)) / 2, f(x, y, z) {
  const X = (x - lo[0]) / h, Y = (y - lo[1]) / h, Z = (z - lo[2]) / h, i = floor(X), j = floor(Y), q = floor(Z); if (i < 0 || j < 0 || q < 0 || i >= n[0] - 1 || j >= n[1] - 1 || q >= n[2] - 1) return r + 3;
  const u = X - i, v = Y - j, w = Z - q, o = i + n[0] * (j + n[1] * q), b = n[0], c = n[0] * n[1];
  return inset + mix(mix(mix(g[o], g[o + 1], u), mix(g[o + b], g[o + 1 + b], u), v), mix(mix(g[o + c], g[o + 1 + c], u), mix(g[o + b + c], g[o + 1 + b + c], u), v), w);
} }); group = gr; set0 = st; };
let set0 = null;
function wrapSkin(name, r, inset, k, h, set) {
  const own = parts.filter((p) => p.group === name), lo = [0, 1, 2].map((i) => min(...own.map((p) => p.at[i] - p.R)) - r - 2 * h), hi = [0, 1, 2].map((i) => max(...own.map((p) => p.at[i] + p.R)) + r + 2 * h), n = lo.map((v, i) => Math.ceil((hi[i] - v) / h) + 1), at = (i, j, q) => i + n[0] * (j + n[1] * q), FAR = 1e9;
  const g = new Float32Array(new SharedArrayBuffer(4 * n[0] * n[1] * n[2])), b = 6;
  for (let z0 = 0; z0 < n[2]; z0 += b) for (let y0 = 0; y0 < n[1]; y0 += b) for (let x0 = 0; x0 < n[0]; x0 += b) {
    const c = [lo[0] + (x0 + b / 2) * h, lo[1] + (y0 + b / 2) * h, lo[2] + (z0 + b / 2) * h], list = listFor(c, b * h * 0.87 + r, own); if (!list.length) continue;
    for (let z = z0; z < min(n[2], z0 + b); z++) for (let y = y0; y < min(n[1], y0 + b); y++) for (let x = x0; x < min(n[0], x0 + b); x++) if (evaluate(list, lo[0] + x * h, lo[1] + y * h, lo[2] + z * h) < r) g[at(x, y, z)] = FAR;
  }
  // 부풀린 덩어리의 바깥까지의 거리 (칸 단위, 제곱)
  const line = (get, set, m) => { const f = new Float64Array(m), v = new Int32Array(m), z = new Float64Array(m + 1); for (let i = 0; i < m; i++) f[i] = get(i); let t = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity; for (let q = 1; q < m; q++) { let a; do { a = ((f[q] + q * q) - (f[v[t]] + v[t] * v[t])) / (2 * q - 2 * v[t]); } while (a <= z[t] && --t >= 0); t++; v[t] = q; z[t] = a; z[t + 1] = Infinity; } t = 0; for (let q = 0; q < m; q++) { while (z[t + 1] < q) t++; set(q, (q - v[t]) ** 2 + f[v[t]]); } };
  for (let z = 0; z < n[2]; z++) for (let y = 0; y < n[1]; y++) line((i) => g[at(i, y, z)], (i, v) => { g[at(i, y, z)] = v; }, n[0]);
  for (let z = 0; z < n[2]; z++) for (let x = 0; x < n[0]; x++) line((i) => g[at(x, i, z)], (i, v) => { g[at(x, i, z)] = v; }, n[1]);
  for (let y = 0; y < n[1]; y++) for (let x = 0; x < n[0]; x++) line((i) => g[at(x, y, i)], (i, v) => { g[at(x, y, i)] = v; }, n[2]);
  for (let i = 0; i < g.length; i++) g[i] = r - (sqrt(g[i]) - 0.5) * h;
  for (let pass = 0; pass < 2; pass++) for (const [ax, step] of [[0, 1], [1, n[0]], [2, n[0] * n[1]]]) { const src = g.slice(); for (let z = 0; z < n[2]; z++) for (let y = 0; y < n[1]; y++) for (let x = 0; x < n[0]; x++) { const c = [x, y, z][ax], o = at(x, y, z); if (c > 0 && c < n[ax] - 1) g[o] = (src[o - step] + 2 * src[o] + src[o + step]) / 4; } }      // 계단 지우기
  return [{ lo, hi, n, h, r, inset, k, set }, g];
}

// ── 겉면 뜨기 (surface nets) ── 겉면이 지나는 토막만 잘게 나눠 본다
const B = 8;
const MESHES = {      // H: 칸 크기, sets: 어느 덩어리, faces: 남길 면의 수
  body: { H: 0.27, lo: [-46, -0.6, -32], hi: [46, 224, 26], sets: ['body', 'legL', 'legR'], faces: 50000, w: 0.5 },
  head: { H: 0.145, lo: [-12, 197, 10], hi: [12.6, 236, 41], sets: ['head'], faces: 36000, w: 0.4 },
  handL: { H: 0.16, lo: [26, 40, -12], hi: [42, 88, 14], sets: ['handL'], faces: 8000, w: 0.3 }, handR: { H: 0.16, lo: [-42, 40, -10], hi: [-26, 90, 16], sets: ['handR'], faces: 8000, w: 0.3 },
};
const own = (name) => { const m = MESHES[name]; return (m.parts ||= parts.filter((p) => m.sets.includes(p.set))); };
const what = (name) => (name.startsWith('hand') ? 'hand' : name);
const dims = ({ H, lo, hi }) => { const NB = lo.map((v, i) => Math.ceil((hi[i] - v) / (H * B))); return { NB, nx: NB[0] * B + 2, ny: NB[1] * B + 2 }; };
function mesh(name, turn, of) {
  const M = MESHES[name], { H, lo: LO } = M, { NB, nx, ny } = dims(M), half = H * B / 2, RB = half * sqrt(3), keys = [], pos = [], quads = [], mine = own(name), kind = what(name); let no = 0;
  for (let bz = 0; bz < NB[2]; bz++) for (let by = 0; by < NB[1]; by++) for (let bx = 0; bx < NB[0]; bx++) {
    if (no++ % of !== turn) continue;
    const c = [LO[0] + (bx * B + B / 2) * H, LO[1] + (by * B + B / 2) * H, LO[2] + (bz * B + B / 2) * H], list = listFor(c, RB, mine);
    if (!list.length || abs(evaluate(list, ...c)) > RB * 2 + 1.5) continue;
    const v = new Float32Array((B + 1) ** 3), at = (i, j, k) => v[i + (B + 1) * (j + (B + 1) * k)]; let lo = 1, hi = -1;
    for (let k = 0, o = 0; k <= B; k++) for (let j = 0; j <= B; j++) for (let i = 0; i <= B; i++, o++) { const x = LO[0] + (bx * B + i) * H, y = LO[1] + (by * B + j) * H, z = LO[2] + (bz * B + k) * H; let d = evaluate(list, x, y, z); if (abs(d) < 1) d += relief(kind, x, y, z); v[o] = d; lo = min(lo, d); hi = max(hi, d); }
    if (lo > 0 || hi < 0) continue;
    for (let k = 0; k < B; k++) for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) {
      let n = 0, X = 0, Y = 0, Z = 0; const I = bx * B + i, J = by * B + j, K = bz * B + k;
      for (let e = 0; e < 12; e++) {
        const ax = e >> 2, u = e & 1, w = (e >> 1) & 1, a = ax === 0 ? [0, u, w] : ax === 1 ? [u, 0, w] : [u, w, 0], b = [...a]; b[ax] = 1;
        const p = at(i + a[0], j + a[1], k + a[2]), q = at(i + b[0], j + b[1], k + b[2]);
        if ((p < 0) !== (q < 0)) { const t = p / (p - q); X += a[0] + (b[0] - a[0]) * t; Y += a[1] + (b[1] - a[1]) * t; Z += a[2] + (b[2] - a[2]) * t; n++; }
      }
      if (n) { keys.push(I + nx * (J + ny * K)); pos.push(LO[0] + (I + X / n) * H, LO[1] + (J + Y / n) * H, LO[2] + (K + Z / n) * H); }
      const p = at(i, j, k) < 0;
      if (p !== at(i + 1, j, k) < 0) quads.push(I, J, K, 0, +p); if (p !== at(i, j + 1, k) < 0) quads.push(I, J, K, 1, +p); if (p !== at(i, j, k + 1) < 0) quads.push(I, J, K, 2, +p);
    }
  }
  return { keys: Float64Array.from(keys), pos: Float32Array.from(pos), quads: Int32Array.from(quads) };
}

// ── 살빛 ── 덩어리마다의 빛깔을 가까운 만큼 섞고, 그늘과 멍을 얹는다. 마지막 칸은 번들거림 (0이면 빛을 전혀 되비치지 않는다)
const TONE = { skin: [161, 150, 146, 0.34], bone: [192, 184, 176, 0.42], skull: [179, 171, 163, 0.36], rib: [178, 165, 159, 0.4], cartilage: [181, 165, 156, 0.42], flesh: [126, 82, 82, 0.42], dry: [140, 104, 100, 0.42], joint: [164, 128, 118, 0.4], finger: [156, 138, 131, 0.36], lip: [154, 134, 129, 0.4], hollow: [54, 28, 28, 0.2], mouth: [16, 6, 7, 0.1], nose: [40, 16, 17, 0.1], socket: [13, 5, 5, 0.1], hole: [46, 26, 26, 0.1], tooth: [216, 206, 184, 0.86], eye: [3, 2, 2, 1], nail: [38, 25, 22, 0.6] };
function paint(name, P) {
  const n = P.length / 3, nor = new Float32Array(n * 3), col = new Float32Array(n * 4), jw = new Float32Array(n), mine = own(name), kind = what(name), e = MESHES[name].H * 0.55;
  for (let v = 0; v < n; v++) {
    const p = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], all = listFor(p, 8), list = all.filter((o) => mine.includes(o)), D = (x, y, z) => evaluate(list, x, y, z) + relief(kind, x, y, z);
    const g = [D(p[0] + e, p[1], p[2]) - D(p[0] - e, p[1], p[2]), D(p[0], p[1] + e, p[2]) - D(p[0], p[1] - e, p[2]), D(p[0], p[1], p[2] + e) - D(p[0], p[1], p[2] - e)], l = hypot(...g) || 1, N = g.map((o) => o / l); nor.set(N, v * 3);
    let o = 0; for (const [h, k] of [[0.5, 0.36], [1.3, 0.34], [3.0, 0.28], [6.5, 0.2]]) o += k * max(0, h - evaluate(all, p[0] + N[0] * h, p[1] + N[1] * h, p[2] + N[2] * h)) / h;
    const ao = max(0, 1 - 1.12 * o), bump = -relief(kind, ...p), [fx, fy, fz] = toFace(...p);
    let c = [0, 0, 0, 0], sum = 1e-6, enamel = 0, dj = 9, du = 9, dm = 9;
    for (const q of list) { const f = q.f(...p), d = q.cut ? abs(f) : max(0, f); const w = exp(-d / 0.22) * (q.tone === 'eye' ? 60 : q.cut ? 5 : 1) * (q.wrap ? 0.35 : 1), t = TONE[q.tone]; for (let i = 0; i < 4; i++) c[i] += t[i] * w; sum += w; if (q.tone === 'tooth') enamel += w; if (!q.cut && !q.wrap) { if (q.jaw === 1) dj = min(dj, d); else if (q.jaw === 0) du = min(du, d); else dm = min(dm, d); } }
    enamel /= sum; c = c.map((b) => b / sum); const lum = (c[0] + c[1] + c[2]) / 3, dead = lum < 24;      // 눈과 입속은 그대로 둔다
    if (!dead) {
      const m1 = fbm(p[0] * 0.1, p[1] * 0.075, p[2] * 0.1), m2 = fbm(p[0] * 0.34 + 9, p[1] * 0.26, p[2] * 0.34), m3 = fbm(p[0] * 1.3, p[1] * 1.1, p[2] * 1.3 + 5), bony = soft((lum - 150) / 34), skin = 1 - enamel, atHead = kind === 'head';
      const to = (rgb, k) => { k = min(1, max(0, k)); c = c.map((b, i) => (i < 3 ? mix(b, rgb[i], k) : b)); };
      to([120, 104, 113], skin * (0.62 - 0.3 * bony) * soft((m1 - 0.46) / 0.2)); to(atHead ? [106, 91, 90] : [106, 86, 84], skin * (atHead ? 0.55 : 0.4) * soft((m2 - 0.5) / 0.2)); to([212, 205, 198], skin * (atHead ? 0.16 : 0.2 + 0.16 * bony) * soft((0.42 - m2) / 0.16));      // 보랏빛 멍, 회갈색 얼룩, 핏기 빠진 자리
      to([72, 50, 46], skin * (atHead ? 0.3 : 0.34) * soft((m3 - 0.56) / 0.16)); to([70, 38, 42], soft(-bump / 0.17 - 0.1) * 0.5);                                                                                        // 잔 때, 주름 골
      if (atHead) {
        const ex = abs(fx) - 16.5, eye = hypot(ex, fy + 0.8), u = UP.y + (UP.front - fz) * UP.slope, d = DOWN.y + (DOWN.front - fz) * DOWN.slope, mid = soft((17 - abs(fx)) / 4) * soft((fz - 5) / 8), t = fy - (u + 4.0), b = d - 3.8 - fy;      // t, b: 윗니와 아랫니의 뿌리에서 얼마나 떨어졌나
        to([140, 106, 112], skin * 0.55 * mid * max(soft((13 - t) / 9) * soft((t + 1) / 2), soft((9 - b) / 7) * soft((b + 1) / 2)) * (0.5 + m2)); to([88, 36, 42], skin * 0.72 * mid * max(soft((3.6 - t) / 3) * soft((t + 5) / 2), soft((4.2 - b) / 3.4) * soft((b + 5) / 2)));      // 입 둘레는 멍들고, 잇몸 가장자리는 검붉다
        to([104, 62, 62], 0.72 * soft((12 - eye) / 4.2) * soft((eye - 5.8) / 1.6) * soft((fz - 12) / 8) * (fy < 0 ? 1 : 0.5));                                                                  // 눈 밑이 짓물렀다
        to([88, 66, 62], 0.5 * soft((-4 - fy) / 14) * soft((fz - 2) / 10) * soft((m2 - 0.36) / 0.25) * skin); to([104, 84, 82], 0.4 * soft((fy - 3) / 5) * soft((17 - fy) / 8) * soft((fz - 12) / 12) * soft((m1 * 0.5 + m3 * 0.5 - 0.4) / 0.2));      // 얼굴 아래쪽과 눈썹 위의 찌든 때
        to([117, 107, 122], 0.55 * soft((11 - hypot(fx * 0.8, (fy - 24) * 1.3)) / 9) * soft(fz / 8)); to([116, 104, 111], 0.55 * soft((12 - hypot((fz - 21) * 0.9, fy - 8)) / 9) * soft((abs(fx) - 19) / 4));      // 이마와 관자놀이의 멍
        let near = 9; for (const q of listFor(p, 0.6, CRACKS)) near = min(near, max(0, q.f(...p))); to([92, 78, 74], 0.6 * exp(-((near / 0.085) ** 2)));                                                 // 머리뼈의 실금
        if (enamel > 0.4) to([122, 88, 64], 0.65 * max(soft((t + 3.4) / 3) * (fy > (u + d) / 2 ? 1 : 0), soft((b + 3.0) / 3) * (fy > (u + d) / 2 ? 0 : 1)) + 0.25 * soft((m3 - 0.5) / 0.2));               // 이뿌리의 때
      }
      { const grey = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11, red = soft((c[0] - c[1] - 26) / 24); to([grey, grey, grey], 0.27 * skin * (1 - 0.7 * red)); }      // 전체 색을 한 단계 뺀다. 눈가와 입가의 붉은 기는 남긴다
      to([52, 25, 26], (atHead ? 0.92 : 0.86) * (1 - 0.6 * enamel) * (1 - soft((ao - 0.05) / 0.7))); to([18, 7, 9], 1 - soft((ao + 0.08) / 0.24));                                                                                              // 그늘진 골은 검붉다
      if (!atHead) {
        let j = 9; for (const b of bones) if (/^f|^fore|^shin|^hand/.test(b.name)) j = min(j, hypot(p[0] - b.a[0], p[1] - b.a[1], p[2] - b.a[2]) / (/^f\d/.test(b.name) ? 1.5 : 6)); to([134, 74, 76], 0.34 * soft((1 - j) / 0.8) * (0.4 + 1.1 * m2));      // 마디는 벌겋다
        to([96, 70, 70], 0.5 * soft((72 - p[1]) / 22) * (abs(p[0]) > 24 ? 1 : 0) + 0.4 * soft((12 - p[1]) / 14));
      }
    }
    col.set(c, v * 4); jw[v] = du < 0.02 && dj > 0.02 ? 0 : dm < min(dj, du) ? soft((du - dj + 0.9) / 1.8) : dj < du ? 1 : 0;
  }
  return { nor, col, jw };
}

// ── 일꾼 ──
if (!isMainThread) {
  for (const [info, g] of workerData.wraps) wrapGrid(info, g);
  parentPort.on('message', ({ id, job, args }) => parentPort.postMessage({ id, out: job === 'mesh' ? mesh(...args) : paint(...args) }));
} else {
  console.time('가죽');
  const wraps = [wrapSkin('yoke', 3.4, 0.55, 1.0, 0.5, 'body')]; for (const S of ['L', 'R']) wraps.push(wrapSkin('arm' + S, 1.7, 0.42, 0.8, 0.4, 'body'), wrapSkin('leg' + S, 2.0, 0.5, 0.9, 0.46, 'leg' + S));
  for (const [info, g] of wraps) wrapGrid(info, g);
  console.timeEnd('가죽');
  const CREW = 4, crew = Array.from({ length: CREW }, () => new Worker(fileURLToPath(import.meta.url), { workerData: { wraps } })), wait = new Map(); let ids = 0;
  crew.forEach((w) => { w.on('message', ({ id, out }) => { wait.get(id)(out); wait.delete(id); }); w.on('error', (e) => { console.error(e); process.exit(1); }); });
  const ask = (i, job, ...args) => new Promise((ok) => { const id = ids++; wait.set(id, ok); crew[i].postMessage({ id, job, args }); });
  const req = createRequire(join(process.cwd(), 'x.js')), { MeshoptSimplifier } = await import(pathToFileURL(process.env.MESHOPT || req.resolve('meshoptimizer')).href); await MeshoptSimplifier.ready;

  const LO = [-48, -0.6, -34], SIZE = 250, all = { P: [], N: [], C: [], J: [], I: [], kind: [] };
  for (const name of Object.keys(MESHES)) {
    if (process.env.ONLY && !process.env.ONLY.includes(name)) continue;      // 다듬는 동안 한 부분만 굽는다
    console.time(name); const M = MESHES[name], { nx, ny } = dims(M), vert = new Map(), pos = [], idx = [], got = await Promise.all(crew.map((_, i) => ask(i, 'mesh', name, i, CREW)));
    for (const g of got) { g.keys.forEach((k, i) => vert.set(k, pos.length / 3 + i)); for (const v of g.pos) pos.push(v); }
    const cell = (i, j, k) => vert.get(i + nx * (j + ny * k)); let lost = 0;
    for (const { quads } of got) for (let o = 0; o < quads.length; o += 5) {
      const [i, j, k, ax, p] = quads.subarray(o, o + 5), q = ax === 0 ? [cell(i, j - 1, k - 1), cell(i, j, k - 1), cell(i, j, k), cell(i, j - 1, k)] : ax === 1 ? [cell(i - 1, j, k - 1), cell(i - 1, j, k), cell(i, j, k), cell(i, j, k - 1)] : [cell(i - 1, j - 1, k), cell(i, j - 1, k), cell(i, j, k), cell(i - 1, j, k)];
      if (q.some((v) => v === undefined)) { lost++; continue; } if (p) idx.push(q[0], q[1], q[2], q[0], q[2], q[3]); else idx.push(q[0], q[2], q[1], q[0], q[3], q[2]);
    }
    // 떨어져 나온 부스러기는 버린다 (이와 눈알처럼 큰 것은 둔다)
    const root = Int32Array.from({ length: pos.length / 3 }, (_, i) => i), find = (i) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; }; for (let i = 0; i < idx.length; i += 3) { root[find(idx[i])] = find(idx[i + 1]); root[find(idx[i + 1])] = find(idx[i + 2]); }
    const size = new Map(); for (let i = 0; i < root.length; i++) size.set(find(i), (size.get(find(i)) || 0) + 1); const keep = idx.filter((_, i) => size.get(find(idx[i - (i % 3)])) > 60);
    const used = new Map(), src = []; const I0 = Uint32Array.from(keep, (i) => { if (!used.has(i)) { used.set(i, src.length); src.push(i); } return used.get(i); }), P = new Float32Array(src.length * 3); src.forEach((i, o) => { for (let a = 0; a < 3; a++) P[o * 3 + a] = pos[i * 3 + a]; });
    const step = Math.ceil(src.length / 24), jobs = []; for (let a = 0, t = 0; a < src.length; a += step, t++) jobs.push(ask(t % CREW, 'paint', name, P.slice(a * 3, min(src.length, a + step) * 3)));
    const done = await Promise.all(jobs), cat = (k) => { const a = new Float32Array(done.reduce((s, d) => s + d[k].length, 0)); let o = 0; for (const d of done) { a.set(d[k], o); o += d[k].length; } return a; }, N = cat('nor'), C = cat('col'), J = cat('jw');
    // 면 줄이기: 모양과 함께 살빛과 결도 지킨다
    const A = new Float32Array(src.length * 6); for (let i = 0; i < src.length; i++) { for (let a = 0; a < 3; a++) { A[i * 6 + a] = N[i * 3 + a]; A[i * 6 + 3 + a] = C[i * 4 + a] / 255; } }
    const [small, err] = MeshoptSimplifier.simplifyWithAttributes(I0, P, 3, A, 6, [M.w, M.w, M.w, M.w, M.w, M.w], null, M.faces * 3, 0.05);
    const base = all.P.length / 3, map = new Map(); for (const i of small) { if (!map.has(i)) { map.set(i, base + map.size); all.P.push(...P.subarray(i * 3, i * 3 + 3)); all.N.push(...N.subarray(i * 3, i * 3 + 3)); all.C.push(...C.subarray(i * 4, i * 4 + 4)); all.J.push(J[i]); all.kind.push(name); } all.I.push(map.get(i)); }
    console.timeEnd(name); console.log(`  점 ${src.length} → ${map.size}, 면 ${I0.length / 3} → ${small.length / 3}, 어긋남 ${err.toFixed(4)}, 빠진 면 ${lost}, 조각 ${[...size.values()].filter((v) => v > 60).length}`);
  }
  crew.forEach((w) => w.terminate());
  const count = all.P.length / 3, I = Uint16Array.from(all.I); if (count > 65535) throw new Error('점이 너무 많다');

  // ── 관절 ── 가장 가까운 뼈와 그 앞뒤 뼈가 나눠 갖는다. 머리는 머리와 턱, 손은 손의 뼈만 본다
  const dist = (p, a, b) => { const X = b[0] - a[0], Y = b[1] - a[1], Z = b[2] - a[2], t = min(1, max(0, ((p[0] - a[0]) * X + (p[1] - a[1]) * Y + (p[2] - a[2]) * Z) / (X * X + Y * Y + Z * Z))); return hypot(p[0] - a[0] - X * t, p[1] - a[1] - Y * t, p[2] - a[2] - Z * t); };
  const nb = bones.length, id = Object.fromEntries(bones.map((b, i) => [b.name, i])), pull = new Float32Array(count * nb), trunk = new Uint8Array(count), si = new Uint8Array(count * 4), sw = new Uint8Array(count * 4);
  for (let v = 0; v < count; v++) {
    const p = all.P.slice(v * 3, v * 3 + 3), name = all.kind[v];
    if (name === 'head') { pull[v * nb + id.head] = 1 - all.J[v]; pull[v * nb + id.jaw] = all.J[v]; continue; }
    const S = name.at(-1), may = (b) => (name === 'body' ? !/^f\d|^jaw/.test(b.name) && (!/^hand/.test(b.name)) : (b.name === 'fore' + S || b.name === 'hand' + S || (/^f\d/.test(b.name) && b.name.endsWith(S))));
    const d = bones.map((b) => (may(b) ? dist(p, b.a, b.b) - b.r : 99)); if (name === 'body') { if (p[1] < 116 && abs(p[0]) < 24) for (const b of ['hips', 'waist', 'chest']) d[id[b]] += 2.2 * (116 - p[1]); if (abs(p[0]) > 24 && p[1] < 180) for (const b of ['hips', 'waist', 'chest', 'thighL', 'thighR']) d[id[b]] = 99; else if (p[1] < 181) for (const b of ['armL', 'armR', 'foreL', 'foreR']) d[id[b]] += 4; }
    let best = 0; d.forEach((q, i) => { if (q < d[best]) best = i; });
    const w = d.map((q, i) => { if (q > 90 || (i !== best && bones[i].parent !== best && bones[best].parent !== i)) return 0; return exp(-max(0, q - d[best]) / (0.5 * min(bones[i].w, bones[best].w))); }), sum = w.reduce((a, q) => a + q, 0);
    w.forEach((q, i) => { pull[v * nb + i] = q / sum; }); trunk[v] = /^(chest|waist|hips|shoulder|arm|thigh|neck)/.test(bones[best].name) ? 1 : 0;
  }
  // 관절의 영향을 살을 따라 번지게 한다: 겨드랑이나 사타구니에서 살이 찢어지지 않는다. 손가락처럼 가는 곳은 조금만
  const next = Array.from({ length: count }, () => new Set()); for (let i = 0; i < I.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { next[I[i + a]].add(I[i + b]); next[I[i + b]].add(I[i + a]); }
  for (let pass = 0; pass < 26; pass++) { const old = pull.slice(); for (let v = 0; v < count; v++) { if ((pass > 1 && !trunk[v]) || (all.kind[v] === 'head' && pass > 0)) continue; const k = next[v].size; for (let i = 0; i < nb; i++) { let s = 0; for (const u of next[v]) s += old[u * nb + i]; pull[v * nb + i] = 0.4 * old[v * nb + i] + 0.6 * s / k; } } }
  for (let v = 0; v < count; v++) { const top = Array.from(pull.subarray(v * nb, v * nb + nb), (q, i) => [q, i]).sort((a, b) => b[0] - a[0]).slice(0, 4), sum = top.reduce((a, q) => a + q[0], 0); let left = 255; top.forEach(([q, i], t) => { const r = min(left, round(q / sum * 255)); si[v * 4 + t] = i; sw[v * 4 + t] = r; left -= r; }); sw[v * 4] += left; }

  const qp = new Uint16Array(count * 3), qn = new Int8Array(count * 4), col = new Uint8Array(count * 4);
  for (let v = 0; v < count; v++) { for (let a = 0; a < 3; a++) { qp[v * 3 + a] = round((all.P[v * 3 + a] - LO[a]) / SIZE * 65535); qn[v * 4 + a] = round(all.N[v * 3 + a] * 127); col[v * 4 + a] = round(min(255, max(0, all.C[v * 4 + a]))); } col[v * 4 + 3] = round(255 * min(1, max(0, all.C[v * 4 + 3]))); }
  const head = Buffer.from(JSON.stringify({ count, index: I.length, lo: LO, size: SIZE, bones: bones.map(({ name, parent, a, b }) => ({ name, parent, a: a.map((v) => +v.toFixed(2)), b: b.map((v) => +v.toFixed(2)) })) })), pad = Buffer.alloc((4 - (head.length % 4)) % 4, 32), size = Buffer.alloc(4); size.writeUInt32LE(head.length + pad.length);
  const buf = Buffer.concat([size, head, pad, ...[qn, col, si, sw, qp, I].map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength))]), dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'models');
  mkdirSync(dir, { recursive: true }); const zip = gzipSync(buf, { level: 9 }); writeFileSync(process.env.OUT || join(dir, 'stranger5.bin'), zip);
  console.log(`점 ${count}, 면 ${I.length / 3}, 덩어리 ${parts.length}개 · models/ ${(zip.length / 1024).toFixed(0)}KB (푼 크기 ${(buf.length / 1024).toFixed(0)}KB)`);
}
