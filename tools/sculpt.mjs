// 괴물의 몸을 조각해 models/ 에 굽는다: node tools/sculpt.mjs   (npm i --no-save meshoptimizer 가 필요하다)
//
// 뼈를 하나씩 붙이고 파낸 덩어리(거리장)에서 겉면을 뜨고, 면을 줄이고, 그늘과 살빛과 관절을 넣는다. 게임은 구워 둔 파일만 읽는다.
// 서 있는 자세. 좌표(cm): 원점 = 두 발 사이의 바닥, +y 위, +z 앞, +x 그 사람의 왼쪽
//   뼈는 일부러 어긋나 있다: 굽은 등뼈, 길이와 간격이 제각각인 갈비뼈, 하나는 비고 하나는 부러져 튀어나왔다.
//   어깨뼈는 한쪽만 솟고, 오른팔은 부러졌다가 비뚤게 붙었고, 왼팔은 더 길다
import { writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const { hypot, sin, cos, abs, max, min, exp, PI, sqrt, floor, round } = Math;
const soft = (t) => { t = min(1, max(0, t)); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
let seed = 4242; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647, near = (a) => (rand() * 2 - 1) * a;

// ── 덩어리 ── 순서대로 붙이고(add) 파낸다(cut). k: 이어지는 살의 부드러움
// group: 가죽을 함께 씌울 묶음 (null이면 씌우지 않는다: 손가락, 머리)
const parts = []; let group = 'torso';
const put = (shape, k, cut = false) => { parts.push({ ...shape, k, cut, group }); return shape; };
const cut = (shape, k) => put(shape, k, true);
// 타원체. turn: x축으로 돌린 각도 (앞뒤로 눕힌다)
const ell = (a, b, c, p, q, r, turn = 0) => {
  const C = cos(turn), S = sin(turn), m = min(p, q, r);
  return { at: [a, b, c], R: max(p, q, r), f(x, y, z) { x -= a; y -= b; z -= c; const Y = y * C + z * S, Z = z * C - y * S, X = x / p, V = Y / q, W = Z / r, k = sqrt(X * X + V * V + W * W), g = sqrt((X / p) ** 2 + (V / q) ** 2 + (W / r) ** 2); return g < 1e-6 ? -m : k * (k - 1) / g; } };
};
const cap = (a, b, r, s = r) => {
  const X = b[0] - a[0], Y = b[1] - a[1], Z = b[2] - a[2], L = X * X + Y * Y + Z * Z || 1e-9;
  return { at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], R: sqrt(L) / 2 + max(r, s), f(x, y, z) { const t = min(1, max(0, ((x - a[0]) * X + (y - a[1]) * Y + (z - a[2]) * Z) / L)); return hypot(x - a[0] - X * t, y - a[1] - Y * t, z - a[2] - Z * t) - r - (s - r) * t; } };
};
const ball = (p, r) => ell(...p, r, r, r);
const chain = (pts, rs, k) => { for (let i = 0; i < pts.length - 1; i++) put(cap(pts[i], pts[i + 1], rs[i], rs[i + 1]), k); };
const lerp = (a, b, t) => a.map((v, i) => mix(v, b[i], t)), plus = (a, x, y, z) => [a[0] + x, a[1] + y, a[2] + z];
const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k / 4; };
function evaluate(list, x, y, z) {
  let d = 30;
  for (const p of list) { const e = p.f(x, y, z); d = p.cut ? -smin(-d, e, p.k) : smin(d, e, p.k); }
  return d;
}

// ── 뼈대 ──
const NECK = [0.4, 197, -9], SKULL = [0.5, 221, 20], HEAD = 1.27;
const LEFT = { sh: [26.5, 197, -6], el: [34.5, 139, -13], wr: [36.5, 83, -1] }, RIGHT = { sh: [-25, 189, -3], el: [-33.5, 137, -9], wr: [-34, 89, 4] };
const spine = [[0, 124, -2], [-1.2, 137, -1], [-0.4, 149, -4.5], [2.8, 161, -11.5], [3.8, 173, -17.5], [1.8, 185, -18.5], [0.2, 194, -14], NECK];
const along = (pts, t) => { const n = pts.length - 1, f = min(n - 1e-6, max(0, t * n)), i = floor(f), u = f - i, p = pts[max(0, i - 1)], a = pts[i], b = pts[i + 1], q = pts[min(n, i + 2)]; return a.map((_, k) => 0.5 * (2 * a[k] + (b[k] - p[k]) * u + (2 * p[k] - 5 * a[k] + 4 * b[k] - q[k]) * u * u + (3 * a[k] - p[k] - 3 * b[k] + q[k]) * u ** 3)); };
const spineAt = (y) => { let lo = 0, hi = 1; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (along(spine, m)[1] < y) lo = m; else hi = m; } return along(spine, lo); };

// ── 몸통 ── 속(허파 자리)은 갈비뼈보다 작게 두어 뼈가 비치게 하고, 배는 등뼈에 들러붙어 있다
{ const pts = Array.from({ length: 9 }, (_, i) => along(spine, i / 8)); for (let i = 0; i < 8; i++) put(cap(plus(pts[i], 0, 0, 1.5), plus(pts[i + 1], 0, 0, 1.5), i < 3 ? 3.6 : 3.2), 4); }
put(ell(1.2, 183, -6, 12.0, 12, 9.4, 0.12), 4);
put(ell(2.4, 169, -6, 11.6, 13, 9.6, -0.1), 4);
for (const q of [-1, 1]) put(ell(q * 9.5 + 0.6, q > 0 ? 190 : 185.5, -4.5, 9.5, 7.5, 6.8, 0.1), 4);      // 빗장뼈 아래
put(cap([1, 156, -6], [0, 131, 0], 5.0, 5.4), 6);
put(ell(0, 126, -0.5, 9.5, 7.5, 6.6), 4);                                       // 골반 속
cut(ell(1.8, 181, 5.4, 4.2, 12, 3.4, 0.12), 4.5);                           // 푹 꺼진 가슴 한가운데
cut(ell(0.5, 146, 10.5, 9.5, 12, 7.0), 5);                                  // 등에 들러붙은 배
for (const s of [-1, 1]) cut(ell(s * 13.5, 146, 0, 5.5, 8, 8), 4);          // 옆구리

// 갈비뼈: 높이마다의 통 크기 위에 제각각 놓는다
const cage = (y) => { const t = min(1, max(0, (y - 152) / 44)); return [mix(11.2, 15.6, soft(t / 0.45)) - 3.8 * soft((t - 0.62) / 0.4), mix(8.2, 11.2, soft(t / 0.45)) - 3.4 * soft((t - 0.6) / 0.4)]; };
const rib = (s, y0, { drop = 8, end = 2.7, flare = 0, r = 0.9, kink = 0, at = 1.6, tip = 0.7, from = 0.22 }) => {
  const pts = [], rs = [], N = 11;
  for (let i = 0; i <= N; i++) {
    const u = i / N, th = from + (end - from) * u, y = y0 + 1.6 * sin(min(1, u * 3) * PI) - drop * soft((u - 0.08) / 0.92) + kink * soft((th - at) / 0.35), [a, b] = cage(y0 - drop * 0.5), c = spineAt(max(150, y0));
    const out = 1 + (flare * soft((th - 0.7) / 0.9)) / a;
    pts.push([c[0] * 0.8 + s * a * sin(th) * out, y, c[2] + b * 0.93 - b * cos(th) * out]); rs.push(mix(r, tip, u) * (1 + near(0.16)));
  }
  chain(pts, rs, 1.5);
  return pts;
};
// 왼쪽: 대체로 벌어지고 아래가 들떠 있다. 여섯째 자리는 비었고 일곱째는 부러져 끝이 살을 밀고 나온다
group = 'torso';
rib(1, 193, { drop: 6, end: 2.65, r: 0.8 });
rib(1, 189.6, { drop: 8.5, end: 2.8, r: 1.05, kink: 1.2, at: 1.9 });
rib(1, 184.6, { drop: 7.0, end: 2.7, r: 0.95, flare: 0.8 });
rib(1, 181.6, { drop: 11.0, end: 2.75, r: 1.1, flare: 0.4, kink: -1.6, at: 1.3 });
rib(1, 175.0, { drop: 8.0, end: 2.45, r: 0.95, flare: 1.4 });
cut(ell(16.5, 162.8, -1, 4.0, 2.7, 7.5, 0.15), 2.4);
rib(1, 166.4, { drop: 6.5, end: 1.72, r: 1.15, flare: 3.4, tip: 1.05 });
rib(1, 163.4, { drop: 13.0, end: 2.35, r: 0.9, flare: 1.2, kink: 1.5, at: 1.7 });
rib(1, 156.6, { drop: 7.5, end: 1.55, r: 0.85, flare: 2.2, tip: 0.6 });
// 오른쪽: 눌려 촘촘하고, 두 대가 엇갈려 붙었다
rib(-1, 191.5, { drop: 5, end: 2.6, r: 0.85 });
rib(-1, 186.4, { drop: 6.5, end: 2.75, r: 0.9, flare: -0.6 });
rib(-1, 183.6, { drop: 12.5, end: 2.7, r: 1.15, flare: 0.9 });
rib(-1, 178.2, { drop: 5.0, end: 2.55, r: 0.95, flare: 0.5, kink: 1.8, at: 1.5 });
rib(-1, 173.0, { drop: 9.0, end: 2.6, r: 1.0, flare: 0.2 });
rib(-1, 170.2, { drop: 9.5, end: 2.3, r: 0.75, flare: 1.0, kink: -2.0, at: 1.2 });
rib(-1, 163.0, { drop: 8.5, end: 2.2, r: 1.15, flare: 1.6 });
rib(-1, 159.4, { drop: 11.0, end: 1.8, r: 0.8, flare: 0.6 });
// 가슴뼈는 비뚤고, 빗장뼈는 한쪽이 꺾였다
chain([[1.4, 193, 3.6], [2.0, 185, 5.2], [3.2, 176, 6.6], [2.6, 170.5, 8.2]], [1.5, 1.2, 1.3, 0.9], 1.8);
chain([[2.6, 193.5, 3.8], [10, 197.5, 5.6], [17.5, 197.5, 3.0], [26, 202, -5]], [1.2, 0.95, 1.05, 1.3], 1.3);
chain([[-0.4, 192.5, 3.8], [-8, 193.5, 6.2], [-11.5, 196.8, 5.6], [-25, 197.5, -2.5]], [1.25, 1.0, 1.3, 1.2], 1.3);

// 등뼈 마디: 가운데로 갈수록 길게 솟고, 크기와 기운 쪽이 제각각이다
for (let t = 0.05, i = 0; t < 0.985; t += 0.043 + rand() * 0.018, i++) {
  const p = along(spine, t), q = along(spine, min(1, t + 0.02)), o = along(spine, max(0, t - 0.02)), dy = q[1] - o[1], dz = q[2] - o[2], l = hypot(dy, dz), ny = dz / l, nz = -dy / l;      // 등 쪽
  const big = 0.55 + 0.75 * exp(-(((t - 0.62) / 0.27) ** 2)) * (0.75 + rand() * 0.5), L = 2.4 + 2.6 * big, side = near(0.9);
  put(cap(plus(p, 0, 0, 0), [p[0] + side, p[1] + ny * L - 0.8 * big, p[2] + nz * L], 1.35, 0.62 * big + 0.25), 1.5);
  for (const s of [-1, 1]) put(ell(p[0] + s * (2.5 + near(0.4)), p[1] + near(0.5), p[2] - 0.9, 1.5, 0.95, 1.2), 1.4);
}
// 등 근육이 있던 자리의 골
for (const s of [-1, 1]) cut(cap([s * 3.6, 150, -9.5], [s * 4.4 + 2, 176, -19.5], 0.9), 2.6);

// 어깨뼈: 왼쪽은 날개처럼 들려 있다
const blade = (s, out, lift) => {
  const a = [s * 8.5, 192 + lift, -18 - out * 0.6], b = [s * 7.0, 171.5 + lift, -18.5 - out], c = [s * 23, 195 + lift, -10];
  chain([a, lerp(a, b, 0.55), b], [1.0, 1.15, 1.35], 1.6); put(cap(b, c, 1.2, 1.4), 1.8);
  put(cap(plus(a, s * 1, -3, -0.6), [s * 26, 199 + lift, -7.5], 1.1, 1.5), 1.6);                                // 어깨뼈의 등성이
  put(ell(s * 13.5, 185 + lift, -14.6 - out * 0.5, 7.5, 9.5, 2.6), 3);
};
blade(1, 3.4, 1.5); blade(-1, 0.6, -2);

// ── 골반 ── 왼쪽이 들렸다
for (const s of [-1, 1]) {
  const h = s > 0 ? 2.2 : 0;
  chain([[s * 4, 134 + h, -7.5], [s * 10, 138 + h, -6], [s * 14.4, 136.5 + h, -0.5], [s * 12.6, 129.5 + h, 6.6]], [1.5, 1.5, 1.6, 1.8], 2.2);
  cut(ell(s * 6.4, 133 + h, 7.5, 4.2, 5, 4.2), 3.5);
  put(cap([s * 12.2, 128.5 + h, 6.4], [s * 2.5, 120.5, 5.6], 0.9, 1.4), 2.4);
  put(ell(s * 6.2, 121, -4.6, 4.2, 6.5, 3.6), 4);
}
put(ell(0, 119.5, 3.6, 3.6, 3.6, 3.2), 3);

// ── 목 ── 어깨에서 앞으로 뻗은 뻣뻣한 목. 가죽 아래로 마디, 힘줄, 숨통이 비친다
{
  const d = [0, SKULL[1] - NECK[1], SKULL[2] - NECK[2]], len = hypot(...d), T = d.map((v) => v / len), U = [0, T[2], -T[1]];
  const N = (x, y, z) => { const h = 2.0 * (z < len * 0.46 ? max(0, z) / (len * 0.46) : max(0, len - z) / (len * 0.54)); return [NECK[0] * (1 - z / len) + x, NECK[1] + T[1] * z + U[1] * (y + h), NECK[2] + T[2] * z + U[2] * (y + h)]; };
  const run = (pts, rs, k, neg) => { for (let i = 0; i < pts.length - 1; i++) (neg ? cut : put)(cap(N(...pts[i]), N(...pts[i + 1]), rs[i], rs[i + 1]), k); };
  run([[0, -0.6, -3], [0, -0.6, len * 0.46], [0, -0.7, len + 3]], [3.3, 2.9, 2.9], 3);
  for (let i = 0; i < 7; i++) { const z = len * (0.06 + i * 0.145) + near(0.5), k = 1 + near(0.25); put(cap(N(0, 0.6, z), N(near(0.5), 3.3 * k, z - 0.8), 1.2, 0.72 * k), 1.2); for (const s of [-1, 1]) put(ell(...N(s * 2.6, 0.5, z), 0.95, 0.85, 1.0), 1.2); }
  run([[0, -3.3, -4], [0, -3.4, len * 0.46], [0, -2.9, len + 2]], [1.2, 1.05, 1.1], 1.4);
  for (let i = 0; i < 9; i++) put(ell(...N(0, -3.6, len * (0.05 + i * 0.075)), 1.15, 0.8, 0.45), 0.7);
  put(ell(...N(0.2, -4.6, len * 0.66), 1.0, 1.4, 1.2), 1.3);
  for (const s of [-1, 1]) {
    const y = s > 0 ? 0.3 : 0;
    run([[s * 1.4 + 0.6, -6.2, -7], [s * 2.4, -3.6, len * 0.4], [s * 3.7, 0.4, len + 2]], [0.75, 0.62, 0.85], 0.9);            // 귀 뒤에서 가슴뼈로 내려오는 힘줄
    chain([N(s * 2.6, 1.4 + y, len * 0.72), N(s * 4.6, 0.6, len * 0.2), s > 0 ? [18, 201.5, -9] : [-17, 197, -8]], [0.6, 1.0, 1.3], 2.0);      // 목덜미에서 어깨로
  }
}

group = null;
// ── 머리 ── (얼굴 좌표는 두 눈 사이가 원점. HEAD배로 키워 목 끝에 얹는다)
const EYE = { x: 4.05, y: 0, z: 6.4 }, MOUTH = { y: -8.5, w: 2.6 }, PIVOT = [0, -3, -4.6];
const toFace = (x, y, z) => { x = (x - SKULL[0]) / HEAD + PIVOT[0]; y = (y - SKULL[1]) / HEAD + PIVOT[1]; z = (z - SKULL[2]) / HEAD + PIVOT[2]; x += 0.35 * sin(y * 0.2 + 0.6) - 0.12; return [x, y + 0.045 * x, z]; };      // 좌우가 조금 어긋난 머리
{
  const list = [], face = (sh, k, mirror, neg = false) => list.push({ sh, k: k * HEAD, mirror, neg });
  face({ f: (x, y, z) => { const v = z + 2.4, w = y - 4.6; return ell(0, 0, 0, 6.9, 5.9, 9.0).f(x, w * 0.92 + v * 0.39, v * 0.92 - w * 0.39); } }, 1);      // 이마에서 뒤쪽 위로 누운 머리뼈
  face(ell(0, -4.4, 1.5, 5.5, 9.6, 6.3), 3); face(ell(0, -0.6, 0.9, 7.1, 6.4, 6.1), 2.5);
  face(cap([4.1, -7.4, 0.4], [1.3, -13.6, 6.4], 1.5, 1.2), 2.8, true); face(ell(0, -13.6, 7.2, 1.9, 1.7, 1.5), 3.4);              // 턱
  face(ell(4.3, -3.4, 4.4, 1.9, 1.3, 2.3), 3.6, true); face(cap([0.6, 2.4, 6.7], [5.4, 2.5, 4.2], 0.7, 0.6), 3.4, true);         // 광대, 눈썹뼈
  face(ell(0, -8.6, 5.4, 3.3, 3.6, 3.4), 2);
  face(ell(9.5, 4.2, 2.6, 2.3, 3.2, 4.0), 3.4, true, true); face(ell(6.3, -7.0, 5.6, 2.3, 3.8, 3.2), 2.6, true, true); face(ell(4.4, 12.4, -3.5, 3.6, 2.1, 4.4), 3, false, true);      // 관자놀이, 볼, 내려앉은 정수리
  face(ell(EYE.x, EYE.y - 0.1, EYE.z + 1.4, 1.75, 1.75, 5.0), 1.9, true, true);
  face(ell(0, -3.6, 6.3, 2.0, 3.6, 1.5), 2.6);                                                                               // 코뼈는 없다. 있던 자리만 밋밋하게 나와 있다
  face(ell(0, MOUTH.y, 9.6, MOUTH.w, 0.8, 1.0), 2.2, false, true);                                                             // 입이 있던 자리의 옅은 골 (그늘은 stranger.js가 칠한다)
  face(cap([6.6, -1.2, -1.0], [6.4, -3.6, -0.4], 0.7, 0.5), 1.0, true);                                                         // 문드러진 귀
 
  put({ at: [0, SKULL[1] + 1, SKULL[2] + 5], R: 21, f(x, y, z) { [x, y, z] = toFace(x, y, z); let d = 30; for (const p of list) { const e = p.sh.f(p.mirror ? abs(x) : x, y, z) * HEAD; d = p.neg ? -smin(-d, e, p.k) : smin(d, e, p.k); } return d; } }, 1.6);
}

// ── 팔 ── 가죽 아래로 두 뼈가 갈라져 보이는 긴 팔. s: 왼쪽 1, 오른쪽 -1
const bones = [], bone = (name, parent, a, b, r, w) => { bones.push({ name, parent: parent === null ? -1 : bones.findIndex((o) => o.name === parent), a, b, r, w }); };
bone('hips', null, [0, 124, -1], [0, 138, -1], 10, 4); bone('waist', 'hips', [-0.8, 142, -2], [1.5, 158, -8], 7, 4); bone('chest', 'waist', [1.8, 160, -7], [0.6, 192, -6], 12.5, 4);
bone('neck', 'chest', NECK, lerp(NECK, SKULL, 0.9), 3, 2.5); bone('head', 'neck', SKULL, plus(SKULL, 0, 4, 6), 9, 1.6);
for (const [s, { sh, el, wr }, S] of [[1, LEFT, 'L'], [-1, RIGHT, 'R']]) {
  bone('shoulder' + S, 'chest', [s * 6, sh[1] - 1, -5], plus(sh, -s * 3, 0, 0), 4, 3); bone('arm' + S, 'shoulder' + S, sh, el, 2.6, 2.6); bone('fore' + S, 'arm' + S, el, wr, 2.4, 1.8);
  group = 'torso'; put(ell(...plus(sh, s * 0.6, 0.6, 0), 3.4, 3.6, 3.7), 2); put(cap(sh, lerp(sh, el, 0.12), 2.5, 2.4), 2.4); group = 'arm' + S; put(ball(plus(sh, s * 0.6, 0, 0), 3.2), 2);
  put(cap(sh, el, 2.5, 1.9), 2.4);
  put(cap(plus(sh, s * 0.4, -5, 2.0), plus(lerp(sh, el, 0.86), 0, 0, 1.9), 1.5, 0.9), 1.6); put(cap(plus(sh, s * 0.8, -6, -2.0), plus(el, 0, 5, -2.2), 1.3, 0.8), 1.6);      // 말라붙은 근육
  group = 'torso'; put(cap([s * 7.5, sh[1] - 12, 2.6], plus(sh, -s * 1.8, -6, 1.2), 1.1, 1.2), 3.2); put(cap([s * 12, 173, -14], plus(sh, -s * 1.4, -9, -2.4), 1.0, 1.1), 3.2); group = 'arm' + S;      // 겨드랑이 앞뒤의 힘줄
  for (const z of [-2.3, 2.3]) put(ell(...plus(el, s * 0.3, 0.6, z), 2.0, 2.3, 1.6), 1.3);
  put(cap(plus(el, 0, -0.5, -2.8), plus(el, s * 0.8, 3.6, s > 0 ? -7.2 : -5.4), 1.35, 0.5), 1.3);             // 뒤로 뻗친 팔꿈치
  const A = plus(el, 0, -1, 1.8), B = plus(wr, 0, 1, 1.8), C = plus(el, 0, -1, -1.9), D = plus(wr, 0, 1, -1.7);
  if (s > 0) { chain([A, plus(lerp(A, B, 0.5), 0.9, 0, 0.9), B], [1.35, 1.15, 1.25], 1.7); chain([C, plus(lerp(C, D, 0.5), -0.4, 0, -0.8), D], [1.35, 1.0, 1.0], 1.7); }
  else {                                                                                                       // 부러졌다가 비뚤게 붙은 자리
    const m = plus(lerp(A, B, 0.42), -1.9, 0, 1.6), n = plus(lerp(C, D, 0.5), -2.4, 0, -0.8);
    chain([A, m, plus(m, 0.9, -2.6, -0.4), B], [1.35, 1.5, 1.2, 1.2], 1.6); chain([C, n, D], [1.35, 1.35, 1.0], 1.6);
    put(ball(plus(m, -0.4, 0, 0.3), 1.9), 1.6); put(cap(n, plus(n, -1.8, 2.6, -1.2), 1.2, 0.45), 1.1);
  }
  put(ell(...plus(wr, s * 0.7, 1.2, -2.0), 1.15, 1.3, 1.1), 0.9);

  // 손: 손바닥은 몸 쪽, 엄지는 앞. 손가락은 길고 마디가 굵고, 제각각 비틀렸다
  const n = -s, long = s > 0 ? 1.08 : 1; bone('hand' + S, 'fore' + S, wr, plus(wr, 0, -11 * long, 0), 2.2, 1.3);
  put(ell(...plus(wr, 0, -4, 0.1), 1.35, 4.4, 2.8), 1.4);
  group = null;
  [[2.3, 4.0, 16.5, 0.6], [0.8, 1.35, 19, 0.1], [-0.7, -1.3, 17.5, -0.35], [-2.0, -3.7, 13.5, -1.0]].forEach(([z0, z1, L, fan], i) => {
    L *= long; const K = plus(wr, s * 0.25, -11 * long + (i === 3 ? 1.2 : 0), z1), bend = [0.5, 0.2, 0.9, 0.35][s > 0 ? i : 3 - i], twist = s > 0 && i === 2 ? 1.5 : s < 0 && i === 0 ? 1.1 : 0;
    put(cap(plus(wr, s * 0.35, -1, z0), K, 0.8, 0.85), 1.0); put(ell(...plus(K, s * 0.35, 0, 0), 1.1, 1.15, 1.05), 0.7);
    const p1 = plus(K, n * bend * 0.8, -L * 0.45, fan * 0.8 + twist * 0.5), p2 = plus(p1, n * bend * 2.0, -L * 0.3, fan * 0.5 - twist), p3 = plus(p2, n * bend * 2.2, -L * 0.25, fan * 0.2 - twist * 0.6);
    chain([K, p1, p2, p3], [0.8, 0.68, 0.55, 0.42], 0.45); put(ball(plus(p1, s * 0.12, 0, 0), 0.98), 0.5); put(ball(plus(p2, s * 0.1, 0, 0), 0.8), 0.45);
    put(cap(plus(p3, s * 0.15, 0.6, 0), plus(p3, n * 0.7, -2.6, 0), 0.42, 0.12), 0.25);                        // 손톱
    for (const [j, a, b, r] of [[1, K, p1, 0.75], [2, p1, p2, 0.62], [3, p2, plus(p3, n * 0.6, -2.4, 0), 0.5]]) bone(`f${i}${j}${S}`, j === 1 ? 'hand' + S : `f${i}${j - 1}${S}`, a, b, r, 0.7);
  });
  const t0 = plus(wr, n * 0.5, -2.6, 2.6), t1 = plus(wr, n * 1.8, -7.2, 5.6), t2 = plus(wr, n * 2.4, -12.4, 7.4), t3 = plus(wr, n * 2.6, -16.4, 8.0);
  chain([t0, t1, t2, t3], [1.2, 0.9, 0.66, 0.46], 0.7); put(ball(t1, 1.12), 0.6); put(ball(t2, 0.88), 0.45); put(cap(plus(t3, 0, 0.5, 0.2), plus(t3, 0, -2.2, 0.4), 0.42, 0.13), 0.25);
  for (const [j, a, b, r] of [[1, t0, t1, 1.0], [2, t1, t2, 0.75], [3, t2, plus(t3, 0, -2, 0), 0.55]]) bone(`f4${j}${S}`, j === 1 ? 'hand' + S : `f4${j - 1}${S}`, a, b, r, 0.8);

  // ── 다리 ──
  group = 'leg' + S;
  const hip = [s * 9, 121.5, -0.5], kn = [s * (s > 0 ? 11.8 : 10.4), 66 + (s > 0 ? 1.5 : 0), 4.5], an = [s * 11, 8, -3];
  bone('thigh' + S, 'hips', hip, kn, 4.4, 3.4); bone('shin' + S, 'thigh' + S, kn, an, 2.8, 2.2); bone('foot' + S, 'shin' + S, an, plus(an, 0, -6, 17), 2.4, 1.6);
  group = 'torso'; put(ell(...plus(hip, s * 5.2, 0, 0), 2.3, 3.4, 2.8), 2.6); put(cap(hip, lerp(hip, kn, 0.1), 3.7, 3.6), 3); group = 'leg' + S; put(ell(...plus(hip, s * 5.2, 0, 0), 2.3, 3.4, 2.8), 2.6);
  { const bow = (t, x = 0, z = 0) => plus(lerp(hip, kn, t), s * 1.9 * sin(t * PI) + x, 0, 2.6 * sin(t * PI) + z);
    chain([hip, bow(0.3), bow(0.62), kn], [3.0, 2.4, 1.9, 2.4], 2.4);
    put(ell(...bow(0.17, -s * 1.2, -0.8), 3.9, 11, 4.0), 4);                                                    // 사타구니 쪽에만 남은 살
    chain([plus(hip, -s * 1, -3, 4.2), bow(0.5, s * 0.6, 2.3), plus(kn, s * 0.4, 5, 3.0)], [1.5, 1.15, 0.8], 1.6); chain([plus(hip, s * 4.6, -4, 0.5), bow(0.55, s * 2.6, -0.4), plus(kn, s * 3.0, 3, -0.4)], [1.5, 0.95, 0.75], 1.6);
    chain([plus(hip, -s * 2.5, -9, -2.6), bow(0.6, -s * 2.0, -2.0), plus(kn, -s * 2.8, 1, -2.8)], [1.5, 0.95, 0.75], 1.6); chain([plus(hip, s * 1.5, -8, -4), bow(0.6, s * 1.2, -2.8), plus(kn, s * 2.4, 1, -3.2)], [1.5, 0.95, 0.75], 1.6); }
  put(ell(...plus(kn, 0, 0.8, 3.6), 2.6, 3.0, 1.9), 1.0); for (const x of [-3.1, 3.1]) put(ell(...plus(kn, x, -0.6, 0), 2.0, 2.9, 3.0), 1.4); put(ball(plus(kn, -s * 0.5, -6.6, 3.4), 1.25), 1.2);
  put(cap(plus(kn, -s * 0.4, -4, 0.8), an, 1.9, 1.35), 2); chain([plus(kn, -s * 0.3, -5, 3.4), plus(lerp(kn, an, 0.45), -s * 0.4, 0, 3.4), plus(an, 0, 7, 1.4)], [0.8, 0.6, 0.6], 1.3);
  put(cap(plus(kn, s * 3.3, -4.5, -1.6), plus(an, s * 2.3, 1, -0.6), 1.15, 0.9), 1.6); put(ell(...plus(lerp(kn, an, 0.26), s * 0.2, 0, -3.4), 2.0, 9.5, 1.9), 3); put(cap(plus(lerp(kn, an, 0.5), 0, 0, -3.4), plus(an, 0, -2, -3.4), 0.7, 0.8), 1.2);
  put(ell(...plus(an, -s * 1.9, 0.8, 0.4), 1.2, 1.5, 1.4), 1); put(ell(...plus(an, s * 2.4, -0.4, 0), 1.2, 1.5, 1.4), 1);
  put(ell(...plus(an, 0, -5, -2.6), 2.3, 2.8, 3.2), 2); put(cap(plus(an, 0, -2.4, 1.5), plus(an, s * 0.6, -5.6, 14), 1.9, 1.5), 2.4);
  for (let i = 0; i < 5; i++) { const x = s * (i - 1.7) * 1.55, a = plus(an, x * 0.7, -4.2 - i * 0.2, 7), b = plus(an, x * 1.15, -6.0, 15.4 - abs(i - 1) * 0.8), c = plus(an, x * 1.35 + near(0.3), -6.8, 21 - i * 1.0 + near(0.6)); chain([a, b, c], [0.8, 0.85, 0.5], 0.8); put(ball(plus(lerp(b, c, 0.45), 0, 0.35, 0), 0.8), 0.5); }
}

// ── 가죽 씌우기 ── 뼈 무더기를 r만큼 부풀렸다가 도로 줄인다. 2r보다 좁은 틈만 메워져 뼈 사이에 팽팽한 가죽이 남는다
const listFor = (c, R, from = parts) => from.filter((p) => hypot(c[0] - p.at[0], c[1] - p.at[1], c[2] - p.at[2]) - p.R < R + p.k + 1 && !(p.wrap && p.f(...c) > R + p.k + 1));
function wrapSkin(name, r, inset, k, h) {
  const own = parts.filter((p) => p.group === name), lo = [0, 1, 2].map((i) => min(...own.map((p) => p.at[i] - p.R)) - r - 2 * h), hi = [0, 1, 2].map((i) => max(...own.map((p) => p.at[i] + p.R)) + r + 2 * h), n = lo.map((v, i) => Math.ceil((hi[i] - v) / h) + 1), at = (i, j, q) => i + n[0] * (j + n[1] * q), F = 1e9;
  const g = new Float32Array(n[0] * n[1] * n[2]).fill(0), b = 6;
  for (let z0 = 0; z0 < n[2]; z0 += b) for (let y0 = 0; y0 < n[1]; y0 += b) for (let x0 = 0; x0 < n[0]; x0 += b) {
    const c = [lo[0] + (x0 + b / 2) * h, lo[1] + (y0 + b / 2) * h, lo[2] + (z0 + b / 2) * h], list = listFor(c, b * h * 0.87 + r, own); if (!list.length) continue;
    for (let z = z0; z < min(n[2], z0 + b); z++) for (let y = y0; y < min(n[1], y0 + b); y++) for (let x = x0; x < min(n[0], x0 + b); x++) if (evaluate(list, lo[0] + x * h, lo[1] + y * h, lo[2] + z * h) < r) g[at(x, y, z)] = F;
  }
  // 부풀린 덩어리의 바깥까지의 거리 (칸 단위, 제곱)
  const line = (get, set, m) => { const f = new Float64Array(m), v = new Int32Array(m), z = new Float64Array(m + 1); for (let i = 0; i < m; i++) f[i] = get(i); let t = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity; for (let q = 1; q < m; q++) { let a; do { a = ((f[q] + q * q) - (f[v[t]] + v[t] * v[t])) / (2 * q - 2 * v[t]); } while (a <= z[t] && --t >= 0); t++; v[t] = q; z[t] = a; z[t + 1] = Infinity; } t = 0; for (let q = 0; q < m; q++) { while (z[t + 1] < q) t++; set(q, (q - v[t]) ** 2 + f[v[t]]); } };
  for (let z = 0; z < n[2]; z++) for (let y = 0; y < n[1]; y++) line((i) => g[at(i, y, z)], (i, v) => { g[at(i, y, z)] = v; }, n[0]);
  for (let z = 0; z < n[2]; z++) for (let x = 0; x < n[0]; x++) line((i) => g[at(x, i, z)], (i, v) => { g[at(x, i, z)] = v; }, n[1]);
  for (let y = 0; y < n[1]; y++) for (let x = 0; x < n[0]; x++) line((i) => g[at(x, y, i)], (i, v) => { g[at(x, y, i)] = v; }, n[2]);
  for (let i = 0; i < g.length; i++) g[i] = r - (sqrt(g[i]) - 0.5) * h;
  for (let pass = 0; pass < 2; pass++) for (const [ax, step] of [[0, 1], [1, n[0]], [2, n[0] * n[1]]]) { const src = g.slice(); for (let z = 0; z < n[2]; z++) for (let y = 0; y < n[1]; y++) for (let x = 0; x < n[0]; x++) { const c = [x, y, z][ax], o = at(x, y, z); if (c > 0 && c < n[ax] - 1) g[o] = (src[o - step] + 2 * src[o] + src[o + step]) / 4; } }      // 계단 지우기
  put({ wrap: true, at: lo.map((v, i) => (v + hi[i]) / 2), R: hypot(...lo.map((v, i) => hi[i] - v)) / 2, f(x, y, z) {
    const X = (x - lo[0]) / h, Y = (y - lo[1]) / h, Z = (z - lo[2]) / h, i = floor(X), j = floor(Y), q = floor(Z); if (i < 0 || j < 0 || q < 0 || i >= n[0] - 1 || j >= n[1] - 1 || q >= n[2] - 1) return r + 3;
    const u = X - i, v = Y - j, w = Z - q, o = at(i, j, q), a = 1, b = n[0], c = n[0] * n[1];
    return inset + mix(mix(mix(g[o], g[o + a], u), mix(g[o + b], g[o + a + b], u), v), mix(mix(g[o + c], g[o + a + c], u), mix(g[o + b + c], g[o + a + b + c], u), v), w);
  } }, k);
}
console.time('가죽'); group = null;
wrapSkin('torso', 5.2, 0.62, 1.3, 0.55);
for (const S of ['L', 'R']) { wrapSkin('arm' + S, 2.0, 0.42, 0.9, 0.42); wrapSkin('leg' + S, 2.6, 0.5, 1.1, 0.5); }
console.timeEnd('가죽');

// ── 겉면 뜨기 (surface nets) ── 겉면이 지나는 토막만 잘게 나눠 본다
const H = 0.3, B = 8, LO = [-48, -0.6, -34], SIZE = [96, 250, 78], NB = SIZE.map((v) => Math.ceil(v / (H * B)));
const nx = NB[0] * B + 2, ny = NB[1] * B + 2, cell = (i, j, k) => i + nx * (j + ny * k);
const vert = new Map(), pos = [], quads = [];
const blocks = [], half = H * B / 2, RB = half * sqrt(3);
console.time('겉면');
for (let bz = 0; bz < NB[2]; bz++) for (let by = 0; by < NB[1]; by++) for (let bx = 0; bx < NB[0]; bx++) {
  const c = [LO[0] + (bx * B + B / 2) * H, LO[1] + (by * B + B / 2) * H, LO[2] + (bz * B + B / 2) * H], list = listFor(c, RB);
  if (!list.length || abs(evaluate(list, ...c)) > RB * 2 + 1.5) continue;
  const v = new Float32Array((B + 1) ** 3), at = (i, j, k) => v[i + (B + 1) * (j + (B + 1) * k)];
  let lo = 1, hi = -1;
  for (let k = 0, o = 0; k <= B; k++) for (let j = 0; j <= B; j++) for (let i = 0; i <= B; i++, o++) { const d = evaluate(list, LO[0] + (bx * B + i) * H, LO[1] + (by * B + j) * H, LO[2] + (bz * B + k) * H); v[o] = d; lo = min(lo, d); hi = max(hi, d); }
  if (lo > 0 || hi < 0) continue;
  blocks.push([bx, by, bz]);
  for (let k = 0; k < B; k++) for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) {
    let n = 0, X = 0, Y = 0, Z = 0; const I = bx * B + i, J = by * B + j, K = bz * B + k;
    for (let e = 0; e < 12; e++) {
      const ax = e >> 2, u = e & 1, w = (e >> 1) & 1, a = ax === 0 ? [0, u, w] : ax === 1 ? [u, 0, w] : [u, w, 0], b = [...a]; b[ax] = 1;
      const p = at(i + a[0], j + a[1], k + a[2]), q = at(i + b[0], j + b[1], k + b[2]);
      if ((p < 0) !== (q < 0)) { const t = p / (p - q); X += a[0] + (b[0] - a[0]) * t; Y += a[1] + (b[1] - a[1]) * t; Z += a[2] + (b[2] - a[2]) * t; n++; }
    }
    if (n) { vert.set(cell(I, J, K), pos.length / 3); pos.push(LO[0] + (I + X / n) * H, LO[1] + (J + Y / n) * H, LO[2] + (K + Z / n) * H); }
    const p = at(i, j, k) < 0;
    if (p !== at(i + 1, j, k) < 0) quads.push([I, J, K, 0, p]); if (p !== at(i, j + 1, k) < 0) quads.push([I, J, K, 1, p]); if (p !== at(i, j, k + 1) < 0) quads.push([I, J, K, 2, p]);
  }
}
const idx = []; let lost = 0;
for (const [i, j, k, ax, p] of quads) {
  const c = ax === 0 ? [[i, j - 1, k - 1], [i, j, k - 1], [i, j, k], [i, j - 1, k]] : ax === 1 ? [[i - 1, j, k - 1], [i - 1, j, k], [i, j, k], [i, j, k - 1]] : [[i - 1, j - 1, k], [i, j - 1, k], [i, j, k], [i - 1, j, k]], q = c.map((o) => vert.get(cell(...o)));
  if (q.some((o) => o === undefined)) { lost++; continue; }
  if (p) idx.push(q[0], q[1], q[2], q[0], q[2], q[3]); else idx.push(q[0], q[2], q[1], q[0], q[3], q[2]);
}
console.timeEnd('겉면'); console.log(`점 ${pos.length / 3}, 면 ${idx.length / 3}, 빠진 면 ${lost}`);

// 떨어져 나온 부스러기는 버린다
{
  const root = Int32Array.from({ length: pos.length / 3 }, (_, i) => i), find = (i) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; };
  for (let i = 0; i < idx.length; i += 3) { root[find(idx[i])] = find(idx[i + 1]); root[find(idx[i + 1])] = find(idx[i + 2]); }
  const n = new Map(); for (let i = 0; i < root.length; i++) n.set(find(i), (n.get(find(i)) || 0) + 1);
  const main = [...n].sort((a, b) => b[1] - a[1])[0][0]; if (n.size > 1) console.log('부스러기', [...n].filter(([k]) => k !== main).map(([k, c]) => `${c}개 (${pos.slice(k * 3, k * 3 + 3).map((v) => v.toFixed(0))})`).join(' ').slice(0, 300));
  let o = 0; for (let i = 0; i < idx.length; i += 3) if (find(idx[i]) === main) { idx[o++] = idx[i]; idx[o++] = idx[i + 1]; idx[o++] = idx[i + 2]; } idx.length = o;
}

// ── 면 줄이기 ──
const req = createRequire(join(process.cwd(), 'x.js'));
const { MeshoptSimplifier } = await import(pathToFileURL(process.env.MESHOPT || req.resolve('meshoptimizer')).href);
await MeshoptSimplifier.ready;
const P = Float32Array.from(pos), TARGET = 62000;
const [small, err] = MeshoptSimplifier.simplify(Uint32Array.from(idx), P, 3, TARGET * 3, 0.01);
const remap = new Map(), out = []; for (const i of small) { if (!remap.has(i)) { remap.set(i, out.length); out.push(i); } }
const count = out.length, I = Uint16Array.from(small, (i) => remap.get(i));
console.log(`줄인 뒤: 점 ${count}, 면 ${I.length / 3}, 어긋남 ${(err * 250).toFixed(2)}cm`);
if (count > 65535) throw new Error('점이 너무 많다');

// ── 점마다: 법선, 그늘과 살빛, 관절 ──
console.time('살빛');
const noise = (() => { const h = (x, y, z) => { let n = (x * 374761393 + y * 668265263 + z * 1274126177) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; }; return (x, y, z) => { const i = floor(x), j = floor(y), k = floor(z), u = soft(x - i), v = soft(y - j), w = soft(z - k); let r = 0; for (let c = 0; c < 8; c++) r += h(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2)) * (c & 1 ? u : 1 - u) * (c & 2 ? v : 1 - v) * (c & 4 ? w : 1 - w); return r; }; })();
const fbm = (x, y, z) => noise(x, y, z) * 0.55 + noise(x * 2.1 + 7, y * 2.1, z * 2.1) * 0.3 + noise(x * 4.3, y * 4.3 + 3, z * 4.3) * 0.15;
const dist = (p, a, b) => { const X = b[0] - a[0], Y = b[1] - a[1], Z = b[2] - a[2], t = min(1, max(0, ((p[0] - a[0]) * X + (p[1] - a[1]) * Y + (p[2] - a[2]) * Z) / (X * X + Y * Y + Z * Z))); return hypot(p[0] - a[0] - X * t, p[1] - a[1] - Y * t, p[2] - a[2] - Z * t); };
const qp = new Uint16Array(count * 3), qn = new Int8Array(count * 4), col = new Uint8Array(count * 4), si = new Uint8Array(count * 4), sw = new Uint8Array(count * 4);
const pull = new Float32Array(count * bones.length), trunk = new Uint8Array(count);
const knuckles = bones.filter((b) => /^f|^fore|^shin|^arm|^hand/.test(b.name));
for (let v = 0; v < count; v++) {
  const p = [P[out[v] * 3], P[out[v] * 3 + 1], P[out[v] * 3 + 2]], list = listFor(p, 9), e = 0.12;
  const grad = () => { const g = [evaluate(list, p[0] + e, p[1], p[2]) - evaluate(list, p[0] - e, p[1], p[2]), evaluate(list, p[0], p[1] + e, p[2]) - evaluate(list, p[0], p[1] - e, p[2]), evaluate(list, p[0], p[1], p[2] + e) - evaluate(list, p[0], p[1], p[2] - e)], l = hypot(...g) || 1; return g.map((o) => o / l); };
  const n = grad(); let o = 0, thin = 0;
  for (const [h, k] of [[0.6, 0.4], [1.5, 0.34], [3.2, 0.26], [7, 0.2]]) o += k * max(0, h - evaluate(list, p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h)) / h;
  thin = 1 - min(1, max(0, -evaluate(list, p[0] - n[0] * 1.6, p[1] - n[1] * 1.6, p[2] - n[2] * 1.6)) / 1.6);      // 뼈가 바로 밑에 있는 뾰족한 곳
  const ao = max(0, 1 - 1.15 * o), [fx, fy, fz] = toFace(...p), inHead = p[1] > 205 && hypot(p[0], p[1] - SKULL[1] - 2, p[2] - SKULL[2] - 6) < 21 && fz > -2;
  const m1 = fbm(p[0] * 0.09, p[1] * 0.07, p[2] * 0.09), m2 = fbm(p[0] * 0.3 + 9, p[1] * 0.22, p[2] * 0.3);
  // 살빛: 핏기 없는 회백색 → 그늘진 골은 거무죽죽하게, 뼈가 닿은 곳은 창백하게, 마디와 손발 끝은 멍든 색
  let c = [146, 149, 147].map((b, i) => mix([20, 18, 22][i], b, soft((ao - 0.08) / 0.84)));
  c = c.map((b, i) => mix(b, [70, 70, 80][i], 0.62 * soft((m1 - 0.48) / 0.2)));
  c = c.map((b, i) => mix(b, [92, 78, 72][i], 0.42 * soft((m2 - 0.55) / 0.18)));
  c = c.map((b, i) => mix(b, [182, 182, 174][i], 0.42 * thin * ao));
  let j = 9; for (const b of knuckles) j = min(j, hypot(p[0] - b.a[0], p[1] - b.a[1], p[2] - b.a[2]) / (/^f/.test(b.name) ? 1.5 : 5));
  const tip = max(soft((78 - p[1]) / 16) * (abs(p[0]) > 24 ? 1 : 0), 0.7 * soft((16 - p[1]) / 22)); c = c.map((b, i) => mix(b, [46, 40, 44][i], 0.5 * soft((1 - j) / 0.8) * (0.5 + m2) + 0.62 * tip));
  let wet = 0.4 + 0.35 * thin;
  if (inHead) {
    const eye = soft((fz + 0.6) / 1.2) * soft((1.62 - hypot((abs(fx) - EYE.x) / 1.75, (fy - EYE.y + 0.1) / 1.7)) / 0.95), nostril = fz > 5.5 ? 0.55 * soft(1.25 - hypot((abs(fx) - 0.7) / 1.0, (fy + 5.0) / 0.95)) : 0;
    const k = (1 - eye) * (1 - 0.85 * nostril); c = c.map((b) => b * k); wet *= 1 - eye;
  }
  qp.set(p.map((q, i) => round((q - LO[i]) / SIZE[1] * 65535)), v * 3); qn.set(n.map((q) => round(q * 127)), v * 4); col.set([...c.map((b) => round(min(255, max(0, b)))), round(wet * 255)], v * 4);
  // 관절: 가장 가까운 뼈와 그 앞뒤 뼈가 나눠 갖는다
  const d = bones.map((b) => dist(p, b.a, b.b) - b.r); let best = 0; d.forEach((q, i) => { if (q < d[best]) best = i; });
  if (inHead && fy > -16) best = bones.findIndex((b) => b.name === 'head');
  const w = d.map((q, i) => { if (i !== best && bones[i].parent !== best && bones[best].parent !== i) return 0; return exp(-max(0, q - d[best]) / (0.5 * min(bones[i].w, bones[best].w))) * (i === best ? 1 : 0.999); });
  const sum = w.reduce((a, q) => a + q, 0); w.forEach((q, i) => { pull[v * bones.length + i] = q / sum; }); trunk[v] = /^(chest|waist|hips|shoulder|arm|thigh|neck)/.test(bones[best].name) ? 1 : 0;
}
// 관절의 영향을 살을 따라 번지게 한다: 겨드랑이나 사타구니에서 살이 찢어지지 않는다. 손가락처럼 가는 곳은 조금만
{
  const n = bones.length, near = Array.from({ length: count }, () => new Set()); for (let i = 0; i < I.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { near[I[i + a]].add(I[i + b]); near[I[i + b]].add(I[i + a]); }
  for (let pass = 0; pass < 26; pass++) { const old = pull.slice(); for (let v = 0; v < count; v++) { if (pass > 1 && !trunk[v]) continue; const k = near[v].size; for (let i = 0; i < n; i++) { let s = 0; for (const u of near[v]) s += old[u * n + i]; pull[v * n + i] = 0.4 * old[v * n + i] + 0.6 * s / k; } } }
  for (let v = 0; v < count; v++) {
    const top = Array.from(pull.subarray(v * n, v * n + n), (q, i) => [q, i]).sort((a, b) => b[0] - a[0]).slice(0, 4), sum = top.reduce((a, q) => a + q[0], 0); let left = 255;
    top.forEach(([q, i], t) => { const r = min(left, round(q / sum * 255)); si[v * 4 + t] = i; sw[v * 4 + t] = r; left -= r; }); sw[v * 4] += left;
  }
}
console.timeEnd('살빛');

const head = Buffer.from(JSON.stringify({ count, index: I.length, lo: LO, size: SIZE[1], bones: bones.map(({ name, parent, a, b }) => ({ name, parent, a: a.map((v) => +v.toFixed(2)), b: b.map((v) => +v.toFixed(2)) })) })), pad = Buffer.alloc((4 - (head.length % 4)) % 4, 32), size = Buffer.alloc(4);
size.writeUInt32LE(head.length + pad.length);
const buf = Buffer.concat([size, head, pad, ...[qn, col, si, sw, qp, I].map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength))]), root = join(dirname(fileURLToPath(import.meta.url)), '..');
mkdirSync(join(root, 'models'), { recursive: true });
const zip = gzipSync(buf, { level: 9 }); writeFileSync(join(root, 'models', process.env.OUT || 'stranger2.bin'), zip);
console.log(`models/ ${(zip.length / 1024).toFixed(0)}KB (푼 크기 ${(buf.length / 1024).toFixed(0)}KB)`);
