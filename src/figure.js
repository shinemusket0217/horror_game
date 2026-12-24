import * as THREE from 'three';

// 복도의 사람 몸 만들기: 어깨가 넓고 뼈가 굵은데 살은 다 빠진 몸. 토막을 이어 붙이지 않고, 단면(고리)을 이어 만든 한 장의 살이
// 관절에서 부드럽게 굽는다. (좌표: +y 위, +z 앞, +x 왼쪽. 크기 배율은 intruder.js의 SIZE)

const TAU = Math.PI * 2;
const gauss = (d, s) => Math.exp(-((d / s) ** 2));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

// 단면 표를 부드럽게 이어 살을 만든다
//   rings  [y, 가운데 x, 가운데 z, 반폭 x, 반폭 z] (위 → 아래든 아래 → 위든 한 방향으로)
//   bumps  뼈·근육 [y, 각도, 높이, 세로 폭, 각도 폭] (각도 0 = 앞, π/2 = +x, π = 뒤)
//   shape  (y, 각도) => 더 내밀 높이 (갈비뼈처럼 되풀이되는 것)
//   map    그림을 입힐 살: 가로 = 각도(가운데가 앞), 세로 = 높이. 이음매는 뒤통수에 둔다
function loft(rings, { n = 40, sides: around = 18, bumps = [], shape, seed = 0, map = false } = {}) {
  const pos = [], uv = [], idx = [], m = rings.length - 1, sides = map ? around + 1 : around;
  const cr = (p, a, b, q, t) => 0.5 * (2 * a + (b - p) * t + (2 * p - 5 * a + 4 * b - q) * t * t + (3 * a - p - 3 * b + q) * t ** 3);
  // 높이에 고르게 고리를 놓는다
  const y0 = rings[0][0], y1 = rings[m][0], up = y1 > y0;
  for (let i = 0; i <= n; i++) {
    const y = y0 + (y1 - y0) * i / n;
    let k = 0;
    while (k < m - 1 && (up ? y > rings[k + 1][0] : y < rings[k + 1][0])) k++;
    const a = rings[k], b = rings[k + 1], p = rings[Math.max(0, k - 1)], q = rings[Math.min(m, k + 2)], t = (y - a[0]) / (b[0] - a[0]);
    const [cx, cz, rx, rz] = [1, 2, 3, 4].map((j) => cr(p[j], a[j], b[j], q[j], t));
    for (let s = 0; s < sides; s++) {
      const g = map ? (s / around - 0.5) * TAU : s / sides * TAU, sn = Math.sin(g), cs = Math.cos(g);
      let h = 0;
      for (const [by, ba, bh, sy, sa] of bumps) h += bh * gauss(y - by, sy) * gauss(wrap(g - ba), sa);
      if (shape) h += shape(y, wrap(g));
      // 매끈한 원통으로 보이지 않게 살짝 울퉁불퉁하게
      const rough = 1 + 0.03 * Math.sin(y * 41 + g * 2 + seed) + 0.025 * Math.sin(y * 23 - g * 3 + seed * 2.3);
      const ex = Math.max(0.001, rx) * rough + h, ez = Math.max(0.001, rz) * rough + h;
      pos.push(cx + sn * ex, y, cz + cs * ez);
      if (map) uv.push(s / around, i / n);
    }
  }
  for (let i = 0; i < n; i++) for (let s = 0; s < around; s++) {
    const a = i * sides + s, b = i * sides + (s + 1) % sides, c = a + sides, d = b + sides;
    if (up) idx.push(a, b, d, a, d, c); else idx.push(a, d, b, a, c, d);
  }
  // 양 끝 막기
  for (const [o, flip] of [[0, up], [n * sides, !up]]) {
    for (let s = 1; s < sides - 1; s++) idx.push(o, ...(flip ? [o + s + 1, o + s] : [o + s, o + s + 1]));
  }
  const geo = finish(pos, idx);
  if (map) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}
function finish(pos, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
function join(...geos) {
  const pos = [], idx = [];
  for (const g of geos) {
    const o = pos.length / 3;
    pos.push(...g.attributes.position.array);
    for (const i of g.index.array) idx.push(i + o);
  }
  return finish(pos, idx);
}

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), DOWN = new THREE.Vector3(0, -1, 0);
// 아래로 곧게 뻗은 팔(손가락)을 높이 -at에서 굽힌다. from, to: 관절 위·아래 뼈의 방향
function bendAt(geo, at, from, to, soft) {
  const q1 = new THREE.Quaternion().setFromUnitVectors(DOWN, from.clone().normalize());
  const q2 = new THREE.Quaternion().setFromUnitVectors(DOWN, to.clone().normalize());
  const joint = new THREE.Vector3(0, -at, 0), moved = joint.clone().applyQuaternion(q1), a = geo.attributes.position;
  for (let i = 0; i < a.count; i++) {
    _p.fromBufferAttribute(a, i);
    _q.slerpQuaternions(q1, q2, smooth((-at + soft - _p.y) / (2 * soft)));
    _p.sub(joint).applyQuaternion(_q).add(moved);
    a.setXYZ(i, _p.x, _p.y, _p.z);
  }
  geo.computeVertexNormals();
  return geo;
}

// ── 몸통: 떡 벌어진 어깨와 갈비뼈 통, 그 아래로 푹 꺼진 배, 불거진 골반뼈. 뼈는 굵고 살은 없다 ──
export const torsoGeometry = () => loft([
  [-0.075, 0, -0.012, 0.012, 0.016], [-0.062, 0, -0.012, 0.036, 0.036], [-0.035, 0, -0.01, 0.078, 0.052], [0, 0, -0.008, 0.112, 0.062], [0.045, 0, -0.008, 0.128, 0.06], [0.085, 0, -0.01, 0.12, 0.05],
  [0.13, 0, -0.012, 0.082, 0.042], [0.18, 0, -0.012, 0.08, 0.046], [0.235, 0, -0.008, 0.112, 0.07], [0.3, 0, -0.008, 0.14, 0.088], [0.37, 0, -0.012, 0.163, 0.094], [0.43, 0, -0.02, 0.188, 0.084],
  [0.48, 0, -0.026, 0.226, 0.058], [0.51, 0, -0.026, 0.226, 0.042], [0.532, 0, -0.022, 0.15, 0.042], [0.555, 0, -0.014, 0.07, 0.043], [0.585, 0, 0, 0.043, 0.04], [0.612, 0, 0.008, 0.038, 0.034], [0.628, 0, 0.012, 0.018, 0.016],
], {
  n: 110, sides: 44, seed: 1,
  bumps: [
    [0.078, 0.95, 0.024, 0.02, 0.34], [0.078, -0.95, 0.024, 0.02, 0.34],            // 골반뼈
    [0.03, 0, -0.012, 0.045, 0.5],                                                  // 그 사이로 꺼진 아랫배
    [0.41, Math.PI - 0.62, 0.024, 0.045, 0.2], [0.41, 0.62 - Math.PI, 0.024, 0.045, 0.2],   // 날개뼈
    [0.465, Math.PI - 1.0, 0.016, 0.014, 0.4], [0.465, 1.0 - Math.PI, 0.016, 0.014, 0.4],
    [0.37, 0, -0.008, 0.07, 0.14],                                                  // 가슴 가운데 골
    [0.507, 0.95, 0.017, 0.01, 0.62], [0.507, -0.95, 0.017, 0.01, 0.62],            // 빗장뼈
    [0.482, 0.7, -0.013, 0.013, 0.5], [0.482, -0.7, -0.013, 0.013, 0.5],            // 빗장뼈 아래와
    [0.535, 0.9, -0.012, 0.012, 0.4], [0.535, -0.9, -0.012, 0.012, 0.4],            // 위의 움푹한 자리
    [0.575, 0.55, 0.009, 0.03, 0.2], [0.575, -0.55, 0.009, 0.03, 0.2],              // 목 힘줄
  ],
  shape(y, a) {
    const s = Math.abs(a);
    // 갈비뼈: 뼈는 둥글고 사이는 좁게 팬다
    const wave = 0.5 + 0.5 * Math.sin((y + 0.04 * s) * TAU / 0.04);
    const ribs = (0.013 * wave ** 0.6 - 0.009) * smooth((y - 0.2) / 0.04) * smooth((0.475 - y) / 0.035) * smooth((s - 0.12) / 0.25) * smooth((2.75 - s) / 0.4);
    // 갈비뼈가 끝나는 '∧' 모양 아래로 배가 푹 꺼진다
    const edge = 0.315 - 0.085 * Math.min(1, s / 1.3);
    const belly = -0.026 * smooth((edge - y) / 0.036) * smooth((y - 0.07) / 0.07) * smooth((1.75 - s) / 0.6);
    const spine = (0.009 + 0.007 * Math.sin(y * TAU / 0.038)) * gauss(Math.PI - s, 0.11) * smooth((0.6 - y) / 0.08) * smooth((y + 0.05) / 0.05);
    return ribs + belly + spine - 0.007 * gauss(Math.PI - s - 0.27, 0.13) * smooth((0.45 - y) / 0.1) * smooth((y - 0.05) / 0.05);
  },
});

// ── 머리: 턱이 좁고 뒤통수가 긴 해골 모양. 눈구멍과 볼이 꺼져 있다 (원점 = 목 위 관절) ──
export const headGeometry = () => join(
  loft([
    [0.04, 0, 0.078, 0.008, 0.008], [0.05, 0, 0.07, 0.026, 0.022], [0.075, 0, 0.046, 0.045, 0.05], [0.11, 0, 0.026, 0.057, 0.074], [0.15, 0, 0.012, 0.069, 0.092],
    [0.19, 0, 0.004, 0.077, 0.102], [0.23, 0, -0.002, 0.077, 0.1], [0.265, 0, -0.004, 0.064, 0.083], [0.288, 0, -0.004, 0.042, 0.055], [0.3, 0, -0.004, 0.012, 0.016],
  ], {
    n: 42, sides: 32, seed: 4,
    bumps: [
      [0.182, 0.35, 0.007, 0.01, 0.3], [0.182, -0.35, 0.007, 0.01, 0.3],            // 눈썹뼈
      [0.163, 0.36, -0.017, 0.013, 0.17], [0.163, -0.36, -0.017, 0.013, 0.17],      // 눈구멍
      [0.145, 0, 0.012, 0.022, 0.1],                                                // 코
      [0.138, 0.75, 0.008, 0.012, 0.25], [0.138, -0.75, 0.008, 0.012, 0.25],        // 광대
      [0.105, 0.75, -0.011, 0.018, 0.35], [0.105, -0.75, -0.011, 0.018, 0.35],      // 꺼진 볼
      [0.095, 0, -0.006, 0.005, 0.4],                                               // 입
      [0.155, 1.68, 0.014, 0.022, 0.09], [0.155, -1.68, 0.014, 0.022, 0.09],        // 귀
    ],
  }),
  loft([[-0.06, 0, -0.018, 0.016, 0.016], [-0.035, 0, -0.016, 0.036, 0.034], [0, 0, -0.013, 0.0395, 0.039], [0.03, 0, -0.009, 0.037, 0.039], [0.09, 0, 0, 0.04, 0.05], [0.14, 0, 0, 0.03, 0.04]], { n: 10, sides: 14 }),
);

// ── 얼굴이 있는 머리 (lurker.js) ── 눈꺼풀이 없는 눈구멍, 내려앉은 코, 귀밑까지 늘어나게 벌어진 입. 원점 = 목 위 관절
// FACE: 그림(faceTexture)과 살이 같은 자리를 쓴다. y는 높이, a는 앞에서 옆으로 돌아간 각도
export const FACE = { y0: -0.02, y1: 0.3, eye: { a: 0.37, y: 0.17, ra: 0.2, ry: 0.0155 }, mouth: { y: 0.058, a: 0.92, ry: 0.023, lift: 0.034 } };
const mouthAt = (y, a) => {                      // 입 안이면 1보다 작다: 가운데가 아래로 처지고, 입꼬리는 가늘게 위로 찢어져 있다
  const { mouth: M } = FACE, u = a / M.a, mid = M.y + M.lift * u * u;
  return Math.hypot(u, (y - mid) / (M.ry * Math.max(0.12, 1 - Math.abs(u) ** 1.6 * 0.9)));
};
export const faceGeometry = () => loft([
  [-0.02, 0, 0.074, 0.006, 0.006], [-0.012, 0, 0.068, 0.022, 0.02], [0.008, 0, 0.052, 0.036, 0.04], [0.04, 0, 0.036, 0.045, 0.058], [0.075, 0, 0.026, 0.052, 0.07], [0.11, 0, 0.018, 0.06, 0.08], [0.15, 0, 0.01, 0.07, 0.092],
  [0.19, 0, 0.004, 0.077, 0.101], [0.23, 0, -0.002, 0.078, 0.101], [0.265, 0, -0.004, 0.065, 0.084], [0.288, 0, -0.004, 0.042, 0.055], [0.3, 0, -0.004, 0.012, 0.016],
], {
  n: 120, sides: 128, seed: 4, map: true,
  bumps: [
    [0.194, 0.34, 0.013, 0.009, 0.26], [0.194, -0.34, 0.013, 0.009, 0.26],           // 눈썹뼈
    [0.147, 0, 0.009, 0.02, 0.075], [0.13, 0, 0.008, 0.009, 0.1],                   // 내려앉은 코
    [0.125, 0.07, -0.007, 0.004, 0.035], [0.125, -0.07, -0.007, 0.004, 0.035],      // 콧구멍
    [0.137, 0.72, 0.012, 0.012, 0.26], [0.137, -0.72, 0.012, 0.012, 0.26],          // 광대
    [0.112, 0.95, -0.013, 0.014, 0.3], [0.112, -0.95, -0.013, 0.014, 0.3],                // 꺼진 볼
    [0.21, 1.25, -0.008, 0.02, 0.3], [0.21, -1.25, -0.008, 0.02, 0.3],              // 관자놀이
    [0.155, 1.72, 0.014, 0.022, 0.09], [0.155, -1.72, 0.014, 0.022, 0.09],          // 귀
    [0.0, 0, 0.006, 0.01, 0.4],                                                     // 턱 끝
  ],
  shape(y, a) {
    const { eye: E } = FACE, e = Math.hypot((Math.abs(a) - E.a) / E.ra, (y - E.y) / E.ry), m = mouthAt(y, a), s = Math.abs(a);
    const socket = -0.028 * smooth((1.35 - e) / 0.75) + 0.0025 * gauss(e - 1.5, 0.2);
    const hole = -0.034 * smooth((1.06 - m) / 0.22) + 0.004 * gauss(m - 1.2, 0.16);
    const pull = -0.0022 * smooth((2.6 - m) / 1.4) * smooth((m - 1.15) / 0.3) * (0.5 + 0.5 * Math.sin(a * 46 + y * 60));       // 입가로 당겨진 주름
    const brow = 0.0012 * Math.sin(y * 720 + Math.cos(a * 5) * 1.6) * smooth((y - 0.2) / 0.012) * smooth((0.25 - y) / 0.02) * smooth((0.9 - s) / 0.3);
    return socket + hole + pull + brow;
  },
});
// 목은 몸과 같은 재질이라 따로 둔다
export const neckGeometry = () => loft([[-0.06, 0, -0.018, 0.016, 0.016], [-0.035, 0, -0.016, 0.036, 0.034], [0, 0, -0.013, 0.037, 0.037], [0.03, 0, -0.009, 0.034, 0.037], [0.09, 0, 0, 0.04, 0.05], [0.14, 0, 0, 0.03, 0.04]], {
  n: 34, sides: 30, bumps: [[0.0, 0.6, 0.01, 0.06, 0.2], [0.0, -0.6, 0.01, 0.06, 0.2], [0.0, 0, 0.006, 0.02, 0.2]],
});
// 들쭉날쭉한 긴 이. 위아래 한 줄씩, 입의 굽은 선을 따라 난다
export const teethGeometry = () => {
  const list = [], { mouth: M } = FACE;
  for (const up of [1, -1]) for (let i = 0; i < 19; i++) {
    const r = Math.sin(i * 12.9 + up * 4.1) * 0.5 + 0.5, u = (i - 9 + (r - 0.5) * 0.35) / 10, a = u * M.a * 0.88, w = 0.00235 * (1 - 0.25 * Math.abs(u)) * (0.8 + 0.4 * r), len = (0.0125 + 0.009 * (1 - r)) * (1 - 0.5 * u * u);
    if ((up > 0 && i === 5) || (up < 0 && i === 12)) continue;      // 빠진 이
    const gum = M.y + M.lift * u * u + up * M.ry * (1 - Math.abs(u) ** 1.6 * 0.9) * 0.98, R = 0.0105;
    const t = loft([[0.004, 0, 0, w * 0.8, w * 0.8], [0, 0, 0, w, w * 0.8], [-len * 0.6, 0, 0, w * 0.86, w * 0.6], [-len * 0.93, 0, 0, w * (0.34 + 0.4 * (i % 3) / 2), w * 0.34], [-len, 0, 0, w * 0.12, w * 0.12]], { n: 7, sides: 7, seed: i });
    if (up < 0) t.rotateZ(Math.PI);
    t.rotateX(up * -0.1).rotateZ((r - 0.5) * 0.22).rotateY(a);
    const cz = up > 0 ? 0.02 : 0.034, rx = (up > 0 ? 0.056 : 0.047) - R, rz = (up > 0 ? 0.076 : 0.06) - R;
    list.push(t.translate(Math.sin(a) * rx, gum, cz + Math.cos(a) * rz));
  }
  return join(...list);
};

// ── 팔: 늘어뜨리면 손끝이 무릎 바로 아래에 닿을 만큼 길다. 살 없이 뼈대만: 어깨 끝, 팔꿈치, 손목이 굵게 불거진다 ──
const ARM = (upper, fore, side) => [
  [0.034, -side * 0.075, 0, 0.012, 0.012], [0.028, -side * 0.055, 0, 0.036, 0.024], [0.012, -side * 0.02, 0, 0.046, 0.039], [-0.015, -side * 0.003, 0, 0.042, 0.045], [-0.05, 0, 0, 0.033, 0.038], [-0.1, 0, 0.001, 0.026, 0.03], [-upper * 0.45, 0, 0.002, 0.0245, 0.028], [-upper * 0.75, 0, 0.001, 0.0235, 0.026],
  [-upper + 0.05, 0, 0, 0.027, 0.0265], [-upper, 0, 0, 0.036, 0.0325], [-upper - 0.04, 0, 0, 0.0305, 0.0305], [-upper - fore * 0.3, 0, 0, 0.0235, 0.0245], [-upper - fore * 0.72, 0, 0, 0.0185, 0.0205], [-upper - fore * 0.92, 0, 0, 0.0215, 0.022], [-upper - fore, 0, 0, 0.0165, 0.017], [-upper - fore - 0.016, 0, 0, 0.006, 0.007],
];
const armBumps = (upper, fore, out) => [
  [0.01, out, 0.014, 0.016, 0.5],                                                  // 어깨뼈 끝
  [-upper, Math.PI, 0.02, 0.019, 0.4], [-upper + 0.004, Math.PI / 2, 0.012, 0.018, 0.42], [-upper + 0.004, -Math.PI / 2, 0.012, 0.018, 0.42],   // 팔꿈치
  [-upper - fore * 0.93, out, 0.011, 0.013, 0.42], [-upper - fore * 0.93, -out, 0.006, 0.013, 0.42],     // 손목뼈
];
// 뼈 양옆으로 꺼진 살: 위팔은 뼈 하나, 아래팔은 두 뼈 사이가 팬다
const armHollow = (upper, fore) => (y, a) => {
  const up = smooth((-0.05 - y) / 0.05) * smooth((y + upper - 0.04) / 0.05), low = smooth((-upper - 0.04 - y) / 0.04) * smooth((y + upper + fore * 0.88) / 0.05), s = Math.abs(a);
  return 0.0016 * (up + low) * Math.sin(a * 5 + y * 9) - 0.0065 * up * (gauss(s - 0.85, 0.38) + gauss(s - 2.25, 0.38)) - 0.0085 * low * (gauss(s, 0.42) + gauss(Math.PI - s, 0.42));
};
// 어깨에서 손목까지 한 장. reach(손목이 갈 곳)로 어깨와 팔꿈치를 알아서 굽힌다 (원점 = 어깨)
const UPPER = 0.45, FORE = 0.36, RINGS = 88, SIDES = 22;
export const ARM_LENGTH = UPPER + FORE;
const _w = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _k = new THREE.Vector3();
const _m1 = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _qs = new THREE.Quaternion(), _qe = new THREE.Quaternion(), _qr = new THREE.Quaternion(), ONE = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0);
export class Arm {
  constructor(side, material) {
    const geo = loft(ARM(UPPER, FORE, side), { n: RINGS, sides: SIDES, bumps: armBumps(UPPER, FORE, side * Math.PI / 2), shape: armHollow(UPPER, FORE), seed: side });
    const { position, normal } = geo.attributes;
    position.usage = normal.usage = THREE.DynamicDrawUsage;
    this.rest = position.array.slice();
    this.restN = normal.array.slice();
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1);
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.castShadow = true;
    this.wrist = new THREE.Vector3();      // 실제로 닿은 손목 자리
    this.fore = new THREE.Vector3();       // 팔꿈치 → 손목 방향
    this.at = new THREE.Vector3(9, 9, 9);
    this.pole = new THREE.Vector3();
  }

  // to: 손목이 갈 곳, pole: 팔꿈치가 향하는 쪽 (둘 다 어깨 기준). 멀면 팔을 뻗는 데까지만
  reach(to, pole) {
    if (this.at.distanceToSquared(to) < 1e-10 && this.pole.distanceToSquared(pole) < 1e-8) return;
    this.at.copy(to); this.pole.copy(pole);
    const d = Math.min(UPPER + FORE - 0.004, Math.max(0.12, to.length()));
    const e = Math.PI - Math.acos(Math.max(-1, (UPPER ** 2 + FORE ** 2 - d * d) / (2 * UPPER * FORE)));     // 팔꿈치를 굽힌 각도
    // 굽힌 팔(어깨는 안 돌린 상태)의 손목·팔꿈치 방향을 목표 쪽으로 돌리는 회전
    const basis = (m, dir, side) => {
      _a.copy(dir).normalize();
      _b.copy(side).addScaledVector(_a, -side.dot(_a)).normalize();
      return m.makeBasis(_a, _b, _c.crossVectors(_a, _b));
    };
    basis(_m1, _w.set(0, -UPPER - FORE * Math.cos(e), FORE * Math.sin(e)), _k.set(0, -UPPER, 0));
    basis(_m2, to, pole);
    _qs.setFromRotationMatrix(_m2.multiply(_m1.transpose()));
    this.wrist.copy(_w).applyQuaternion(_qs);
    this.fore.set(0, -Math.cos(e), Math.sin(e)).applyQuaternion(_qs);
    const { rest, restN } = this, { position, normal } = this.mesh.geometry.attributes, P = position.array, N = normal.array;
    for (let i = 0; i <= RINGS; i++) {
      const y = rest[i * SIDES * 3 + 1];
      _qr.copy(ONE).slerp(_qs, smooth((0.03 - y) / 0.09));                    // 어깨 위쪽은 몸에 붙어 있다
      _qe.setFromAxisAngle(X, -e * smooth((-UPPER + 0.045 - y) / 0.09));
      for (let j = i * SIDES * 3, end = j + SIDES * 3; j < end; j += 3) {
        _p.set(rest[j], rest[j + 1] + UPPER, rest[j + 2]).applyQuaternion(_qe);
        _p.y -= UPPER;
        _p.applyQuaternion(_qr);
        P[j] = _p.x; P[j + 1] = _p.y; P[j + 2] = _p.z;
        _p.set(restN[j], restN[j + 1], restN[j + 2]).applyQuaternion(_qe).applyQuaternion(_qr);
        N[j] = _p.x; N[j + 1] = _p.y; N[j + 2] = _p.z;
      }
    }
    position.needsUpdate = normal.needsUpdate = true;
  }
}
// 손전등을 감아쥔 손: 원점 = 손목, -y = 손전등이 향하는 쪽
export const fistGeometry = () => join(
  loft([[0.016, 0, 0, 0.008, 0.01], [0.008, 0, 0, 0.015, 0.018], [-0.015, 0, -0.004, 0.026, 0.026], [-0.05, 0, -0.004, 0.028, 0.026], [-0.074, 0, -0.004, 0.02, 0.02]], { n: 12, sides: 14 }),
  ...[0, 1, 2, 3].map((i) => new THREE.TorusGeometry(0.031 - i * 0.001, 0.0075, 6, 14, 4.4).rotateZ(2.2).rotateX(Math.PI / 2).translate(0, -0.012 - i * 0.0165, 0)),
);

// 관절에서 굽는 살 한 장. joints: 위에서 아래 순서 { y: 관절 높이, top: 굽기 시작하는 높이, len: 굽는 구간 길이 }
// x축 둘레로만 굽는다 (정점의 y, z만 바뀐다)
class Flesh {
  constructor(geo, material, joints) {
    const { position, normal } = geo.attributes;
    position.usage = normal.usage = THREE.DynamicDrawUsage;
    this.rest = position.array.slice();
    this.restN = normal.array.slice();
    this.joints = joints.map(({ y, top, len }) => {
      const w = new Float32Array(position.count);
      for (let i = 0; i < w.length; i++) w[i] = smooth((top - this.rest[i * 3 + 1]) / len);
      return { y, w };
    });
    geo.computeBoundingSphere();
    geo.boundingSphere.radius *= 2.2;                  // 굽혀도 화면 밖으로 잘못 판정되지 않게
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.castShadow = true;
    this.angles = joints.map(() => 0);
  }

  pose(angles) {
    if (angles.every((a, i) => a === this.angles[i])) return;
    this.angles = angles;
    const { rest, restN, joints } = this, { position, normal } = this.mesh.geometry.attributes, P = position.array, N = normal.array;
    for (let i = 0, j = 0; j < rest.length; i++, j += 3) {
      let y = rest[j + 1], z = rest[j + 2], sum = 0;
      for (let n = joints.length - 1; n >= 0; n--) {   // 끝 쪽 관절부터
        const a = angles[n] * joints[n].w[i];
        if (!a) continue;
        const c = Math.cos(a), s = Math.sin(a), yy = y - joints[n].y;
        y = yy * c - z * s + joints[n].y; z = yy * s + z * c;
        sum += a;
      }
      const c = Math.cos(sum), s = Math.sin(sum), ny = restN[j + 1], nz = restN[j + 2];
      P[j + 1] = y; P[j + 2] = z;
      N[j + 1] = ny * c - nz * s; N[j + 2] = ny * s + nz * c;
    }
    position.needsUpdate = normal.needsUpdate = true;
  }
}

// ── 다리: 허벅지부터 발까지 한 장. pose(고관절 각도, 무릎 각도)로 굽힌다 (원점 = 고관절) ──
export const KNEE = 0.44;
export class Leg {
  constructor(side, material) {
    const out = side * Math.PI / 2;
    const skin = loft([
      [0.075, -side * 0.03, -0.004, 0.012, 0.014], [0.052, -side * 0.018, -0.004, 0.03, 0.032], [0.02, -side * 0.006, -0.003, 0.043, 0.045], [-0.03, 0, 0, 0.044, 0.049], [-0.09, 0, 0.003, 0.0395, 0.046], [-0.2, 0, 0.005, 0.0345, 0.041],
      [-0.31, 0, 0.003, 0.03, 0.034], [-0.38, 0, 0.001, 0.0335, 0.034], [-KNEE, 0, 0, 0.043, 0.04], [-0.488, 0, -0.001, 0.036, 0.035], [-0.54, 0, -0.003, 0.0285, 0.031], [-0.6, 0, -0.004, 0.0255, 0.0295],
      [-0.68, 0, -0.003, 0.0225, 0.026], [-0.76, 0, -0.001, 0.02, 0.0235], [-0.82, 0, 0, 0.0235, 0.028], [-0.855, 0, 0.004, 0.027, 0.032], [-0.876, 0, 0.004, 0.019, 0.024],
    ], {
      n: 90, sides: 26, seed: 5 + side,
      bumps: [
        [-0.43, 0, 0.018, 0.024, 0.42], [-0.482, 0, 0.01, 0.012, 0.3],              // 무릎뼈와 그 아래
        [-0.44, Math.PI / 2, 0.013, 0.024, 0.42], [-0.44, -Math.PI / 2, 0.013, 0.024, 0.42],
        [-0.4, Math.PI - 0.6, 0.008, 0.05, 0.2], [-0.4, 0.6 - Math.PI, 0.008, 0.05, 0.2],     // 오금 힘줄
        [-0.005, out, 0.02, 0.03, 0.5],                                               // 골반 옆 뼈
        [-0.62, 0, 0.009, 0.11, 0.16],                                              // 정강이뼈
        [-0.8, Math.PI, 0.007, 0.05, 0.22],                                         // 아킬레스건
        [-0.845, Math.PI / 2, 0.013, 0.013, 0.42], [-0.838, -Math.PI / 2, 0.013, 0.013, 0.42],  // 복사뼈
      ],
      // 뼈 양옆으로 꺼진 살
      shape(y, a) {
        const s = Math.abs(a), thigh = smooth((-0.05 - y) / 0.06) * smooth((y + 0.385) / 0.06), shin = smooth((-0.5 - y) / 0.04) * smooth((y + 0.8) / 0.06);
        return 0.002 * (thigh + shin) * Math.sin(a * 5 + y * 7 + side) - 0.0085 * thigh * (gauss(s - 0.95, 0.45) + 0.8 * gauss(s - 2.3, 0.4)) - 0.008 * shin * (gauss(s - 0.75, 0.32) + gauss(s - 2.1, 0.4));
      },
    });
    // 발: 앞뒤로 긴 단면을 눕혀서 (길이 방향 = z). 바닥은 -0.9에 닿는다
    const foot = loft([
      [-0.062, 0, -0.878, 0.01, 0.01], [-0.052, 0, -0.874, 0.023, 0.022], [-0.02, 0, -0.866, 0.026, 0.032], [0.03, 0, -0.868, 0.026, 0.031], [0.08, 0, -0.878, 0.031, 0.021], [0.125, side * 0.004, -0.885, 0.036, 0.0145],
      [0.165, side * 0.006, -0.889, 0.032, 0.0105], [0.19, side * 0.006, -0.891, 0.02, 0.008], [0.2, side * 0.005, -0.892, 0.006, 0.004],
    ], { n: 28, sides: 14 });
    const a = foot.attributes.position;
    for (let i = 0; i < a.count; i++) a.setXYZ(i, a.getX(i), Math.max(-0.9, a.getZ(i)), a.getY(i));
    for (let i = 0; i < foot.index.count; i += 3) { const k = foot.index.getX(i); foot.index.setX(i, foot.index.getX(i + 1)); foot.index.setX(i + 1, k); }
    this.flesh = new Flesh(join(skin, foot), material, [{ y: 0, top: 0.05, len: 0.13 }, { y: -KNEE, top: -KNEE + 0.045, len: 0.09 }]);
    this.mesh = this.flesh.mesh;
    this.s = side;
  }
  pose(hip, knee) { this.flesh.pose([hip, knee]); }
}

// ── 긴 손가락의 왼손 ── 원점 = 손바닥 가운데. 손바닥은 +z, 손가락은 +y, 손목은 (0, WRIST, 0)
// fine: 화면을 덮칠 때 쓰는 촘촘한 손. 아니면 몸에 붙는 가벼운 손. 팔은 Arm으로 따로 잇는다
export const WRIST = -0.07;
export class GrabHand {
  constructor(material, { fine = true } = {}) {
    const root = this.root = new THREE.Group(), wrist = 0.42;
    const arm = loft([
      [-0.395, 0, 0, 0.01, 0.008], [-0.402, 0, 0, 0.02, 0.018], [-0.415, 0, 0, 0.024, 0.02], [-0.44, 0, 0, 0.034, 0.018], [-0.48, 0, 0, 0.045, 0.016], [-0.52, 0, 0, 0.047, 0.0135], [-0.545, 0, -0.001, 0.044, 0.011], [-0.556, 0, -0.002, 0.036, 0.007],
    ], {
      n: fine ? 70 : 30, sides: fine ? 44 : 18, seed: 7,
      // 손금과 쭈글쭈글한 주름 (손바닥 쪽만)
      shape(y, a) {
        const palm = smooth((-0.4 - y) / 0.03) * smooth((1.35 - Math.abs(a)) / 0.4);
        const line = (c, slope, bend) => gauss(y - c - slope * a - bend * a * a, 0.0028);
        return -palm * (0.0042 * line(-0.522, 0.008, -0.006) + 0.0042 * line(-0.505, -0.007, 0.004) + 0.004 * line(-0.475, 0.035, 0.012)
          + 0.0011 * (1 + Math.sin(y * 640 + a * 5 + Math.sin(a * 9) * 1.5))) - 0.0014 * (1 + Math.sin(y * 420 + Math.sin(a * 6))) * smooth((y + 0.42) / 0.02) * smooth((-0.3 - y) / 0.04);
      },
      bumps: [
        [-0.455, 0.75, 0.012, 0.03, 0.4], [-0.46, -0.75, 0.006, 0.035, 0.35],        // 손바닥 두덩 (엄지 쪽, 새끼 쪽)
        [-0.49, 0, -0.005, 0.022, 0.6], [-0.535, 0, 0.004, 0.009, 1],                // 오목한 손바닥, 손가락 뿌리
        [-0.36, 0.25, 0.005, 0.07, 0.13], [-0.36, -0.2, 0.005, 0.07, 0.13],          // 손목 힘줄
        [-0.4, Math.PI / 2, 0.008, 0.014, 0.4], [-0.4, -Math.PI / 2, 0.009, 0.014, 0.4],
      ],
    });
    arm.translate(0, wrist + 0.07, 0).rotateZ(Math.PI);
    const m = new THREE.Mesh(arm, material);
    m.castShadow = true;
    root.add(m);
    // 마디가 불거진 긴 손가락과 뾰족한 손톱. [뿌리 x, 뿌리 y, 길이, 굵기, 벌어진 각도]
    this.fingers = [[-0.035, 0.057, 0.125, 0.0085, 0.2], [-0.012, 0.064, 0.155, 0.0092, 0.06], [0.012, 0.063, 0.165, 0.0092, -0.07], [0.035, 0.055, 0.15, 0.0088, -0.22], [-0.04, -0.03, 0.115, 0.0105, 0.95]].map(([x, y, len, r, fan]) => {
      const geo = loft([
        [0.012, 0, 0, r * 0.7, r * 0.7], [0, 0, 0, r * 1.25, r * 1.2], [-len * 0.2, 0, 0, r * 0.88, r * 0.9], [-len * 0.38, 0, 0, r * 1.28, r * 1.2], [-len * 0.55, 0, 0, r * 0.78, r * 0.82],
        [-len * 0.68, 0, 0, r * 1.12, r * 1.05], [-len * 0.82, 0, 0, r * 0.72, r * 0.7], [-len * 0.9, 0, -r * 0.1, r * 0.6, r * 0.45], [-len, 0, r * 0.1, r * 0.1, r * 0.08],
      ], {
        n: fine ? 60 : 20, sides: fine ? 12 : 7, seed: x * 90,
        bumps: [0.01, 0.36, 0.4, 0.66, 0.7].map((k) => [-len * k, 0, -r * 0.16, len * 0.012, 1.1]),   // 마디 주름
      });
      const flesh = new Flesh(geo, material, [{ y: 0, top: 0.004, len: 0.02 }, { y: -len * 0.38, top: -len * 0.29, len: len * 0.18 }, { y: -len * 0.68, top: -len * 0.61, len: len * 0.14 }]);
      flesh.mesh.position.set(x, y, 0);
      flesh.mesh.rotation.z = Math.PI + fan;
      root.add(flesh.mesh);
      return flesh;
    });
    this.close(0);
  }
  // k: 0 = 쫙 벌림, 1 = 움켜쥠
  close(k) {
    this.fingers.forEach((f, i) => {
      const late = Math.min(1, Math.max(0, k * 1.25 - i * 0.05));        // 손가락이 조금씩 차례로 감긴다
      f.pose(i === 4 ? [0.1 - 0.75 * late, -0.1 - 0.5 * late, -0.1 - 0.5 * late] : [0.25 - 1.0 * late, -0.2 - 0.85 * late, -0.15 - 0.7 * late]);
    });
  }
}
