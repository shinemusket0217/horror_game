// 뜯으려다 만 종이 스티커: 귀퉁이에서 겉장만 결대로 벗겨져 하얀 속지가 드러난 자리 (textures.js가 그림 위에 덧그린다)
//   [x, y, 방향 x, y, 길이, 폭]   x, y = 뜯기 시작한 곳 (0~1, 왼쪽 위가 0), 방향 = 벗겨져 나간 쪽, 길이·폭은 스티커 폭에 대한 비율
const PEELS = {
  cctv: [[1, 0, -0.88, 0.47, 0.62, 0.5], [0, 1, 0.95, -0.3, 0.46, 0.3]],
  extsign: [[1, 1, -0.55, -0.83, 0.92, 0.72], [0, 0.03, 0.9, 0.44, 0.4, 0.26]],
  office: [[0, 0, 0.86, 0.5, 0.58, 0.44], [1, 0.8, -0.98, -0.2, 0.34, 0.22]],
  notice: [[1, 1, -0.5, -0.86, 1.0, 0.8], [0, 0.03, 0.85, 0.52, 0.52, 0.34]],
  stick0: [[1, 0.02, -0.8, 0.6, 0.6, 0.5], [0, 1, 0.93, -0.36, 0.62, 0.4]],
  stick1: [[1, 1, -0.62, -0.78, 0.86, 0.66], [0, 0.06, 0.94, 0.34, 0.42, 0.24]],
  festival: [[1, 1, -0.72, -0.69, 0.62, 0.42], [0, 0.52, 0.97, 0.22, 0.26, 0.2]],
  howto: [[1, 1, -0.9, -0.43, 0.6, 0.42]],
};

export function peelOff(ctx, w, h, name) {
  const seed = name.length * 131 + name.charCodeAt(0), hash = (i, j) => { const v = Math.sin(i * 127.1 + j * 311.7 + seed * 1.37) * 43758.5453; return v - Math.floor(v); };
  const noise = (x, y) => {                                                          // 부드러운 난수 0~1
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b;
  };
  const m = ctx.getTransform(), img = ctx.getImageData(m.e, m.f, w, h), p = img.data;      // 칸 안의 그림 (늘리지 않은 좌표만 쓴다)
  PEELS[name].forEach(([x0, y0, dx, dy, len, wide], n) => {
    const L = len * w, W = wide * w / 2, l = Math.hypot(dx, dy), ax = dx / l, ay = dy / l, k = n * 40;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const X = x - x0 * w, Y = y - y0 * h, s = X * ax + Y * ay, q = Y * ax - X * ay;      // s: 벗겨진 방향, q: 가로지르는 방향
      const side = 1 - Math.min(1, Math.abs(q + (noise(s * 0.05, k) - 0.5) * 16) / W) ** 1.7;
      if (side <= 0) continue;
      // 결을 따라 갈래갈래 끝난다: 넓은 갈래 + 가는 갈래 + 보풀
      const reach = L * side * (0.42 + 0.5 * noise(q * 0.075, k + 3) + 0.22 * noise(q * 0.3, k + 9)) + (noise(q * 0.9, s * 0.12 + k) - 0.5) * 9;
      const d = reach - s, i = (y * w + x) * 4;                                       // 벗겨진 가장자리에서 안쪽으로 들어온 거리 (픽셀)
      if (d < -2.5) continue;
      if (d < 0) { for (let c = 0; c < 3; c++) p[i + c] *= 0.72; continue; }            // 들뜬 겉장 가장자리의 그늘
      const fibre = (noise(q * 0.55, s * 0.045 + k) - 0.5) * 30 + (noise(q * 1.6, s * 0.16 + k) - 0.5) * 20;
      const skin = Math.max(0, noise(q * 0.2, s * 0.028 + k + 20) - 0.66) * 1.9 * Math.min(1, d / 6);          // 겉장이 얇게 남아 글씨가 희미하게 비치는 줄
      const deep = Math.max(0, noise(q * 0.13 + 7, s * 0.05 + k) - 0.62) * 60, cover = Math.min(1, d / 1.6);
      const paper = [236, 232, 222].map((v) => v + fibre - deep + (d < 4 ? 10 : 0));
      for (let c = 0; c < 3; c++) p[i + c] += (paper[c] - p[i + c]) * cover * (1 - Math.min(0.6, skin));
    }
  });
  ctx.putImageData(img, m.e, m.f);
}
