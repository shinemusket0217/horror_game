import * as THREE from 'three';

// 찢어진 종이 스티커: 종이가 남은 모양과, 그 위에 인쇄가 남은 모양 (둘 사이는 겉장이 벗겨져 허연 속지가 보인다).
// 그림(textures.js의 tornInk)과 도형(tornPlane)이 같은 모양을 쓴다.
//   paper, ink   0~1 좌표의 다각형 (왼쪽 위가 0, 시계 방향). 셋째 값이 1이면 그 점에서 다음 점까지 우둘투둘하게 찢겼다
//   peels        인쇄면만 벗겨진 자리 [x, y, 반지름 x, y]
//   fold         접혀 넘어온 귀퉁이 [자른 선의 두 점, 넘어온 끝]
export const TORN = {
  cctv: { seed: 3, paper: [[0, 0], [0.72, 0, 1], [0.82, 0.13, 1], [1, 0.22], [1, 0.8], [0.86, 1], [0.34, 1, 1], [0.25, 0.87, 1], [0, 0.8]], ink: [[0, 0], [0.65, 0, 1], [0.77, 0.18, 1], [1, 0.31], [1, 0.8], [0.86, 1], [0.41, 1, 1], [0.29, 0.8, 1], [0, 0.69]], peels: [[0.6, 0.57, 0.07, 0.05]], fold: [[1, 0.8], [0.86, 1], [0.84, 0.77]] },
  extsign: { seed: 11, paper: [[0, 0], [1, 0], [1, 0.72, 1], [0.8, 0.83, 1], [0.6, 1], [0, 1]], ink: [[0, 0], [1, 0], [1, 0.62, 1], [0.7, 0.77, 1], [0.46, 1], [0, 1]], peels: [[0.13, 0.32, 0.09, 0.05]] },
  office: { seed: 24, paper: [[0, 0.3, 1], [0.12, 0.13, 1], [0.24, 0], [1, 0], [1, 0.56, 1], [0.94, 0.63, 1], [1, 0.72], [1, 1], [0, 1]], ink: [[0, 0.4, 1], [0.17, 0.18, 1], [0.32, 0], [1, 0], [1, 0.49, 1], [0.88, 0.63, 1], [1, 0.8], [1, 1], [0, 1]], peels: [[0.42, 0.9, 0.12, 0.04]] },
  notice: { seed: 35, paper: [[0, 0], [1, 0], [1, 0.74, 1], [0.62, 0.86, 1], [0.34, 0.8, 1], [0, 0.93]], ink: [[0, 0], [1, 0], [1, 0.68, 1], [0.6, 0.8, 1], [0.33, 0.745, 1], [0, 0.87]], peels: [[0.72, 0.3, 0.09, 0.03]] },
  howto: { seed: 47, paper: [[0, 0], [1, 0], [1, 0.66, 1], [0.82, 0.8, 1], [0.7, 1], [0, 1]], ink: [[0, 0], [1, 0], [1, 0.56, 1], [0.75, 0.73, 1], [0.6, 1], [0, 1]], peels: [] },
};

// 찢긴 변을 잘게 나눠 흔든다. aspect: 세로 / 가로 (흔들리는 폭이 가로세로 같게)
function ragged(poly, seed, aspect) {
  let s = seed * 7919 + 13;
  const rand = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const out = [];
  poly.forEach(([x0, y0, torn], i) => {
    out.push([x0, y0]);
    if (!torn) return;
    const [x1, y1] = poly[(i + 1) % poly.length], dx = x1 - x0, dy = (y1 - y0) * aspect, l = Math.hypot(dx, dy), n = Math.max(3, Math.round(l / 0.024)), a = rand() * 6, b = rand() * 6;
    for (let k = 1; k < n; k++) {
      const t = k / n, off = Math.sin(t * Math.PI) * (0.022 * Math.sin(t * 7 + a) + 0.012 * Math.sin(t * 17 + b)) + (rand() - 0.5) * 0.02;
      out.push([x0 + dx * t - dy / l * off, y0 + (dy * t + dx / l * off) / aspect].map((v) => Math.min(1, Math.max(0, v))));
    }
  });
  return out;
}

// 종이만 그릴 때: 이 모양 안으로 오려 그린다 (뒤가 같은 그림 속에 있는 스티커)
export function tornClip(ctx, w, h, name) {
  ctx.beginPath(); for (const [x, y] of ragged(TORN[name].paper, TORN[name].seed, h / w)) ctx.lineTo(x * w, y * h); ctx.closePath(); ctx.clip();
}
// 다 그린 스티커 위에 허연 속지를 덮는다
export function tornInk(ctx, w, h, name, rand) {
  const t = TORN[name], line = ragged(t.ink, t.seed + 100, h / w), path = () => { for (const [i, [x, y]] of line.entries()) ctx[i ? 'lineTo' : 'moveTo'](x * w, y * h); ctx.closePath(); };
  const pale = () => { ctx.fillStyle = '#b3ab97'; ctx.fill('evenodd'); };
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, w, h); path(); pale(); ctx.clip('evenodd');
  const fibres = (x0, y0, x1, y1, n) => { for (let i = 0; i < n; i++) { const x = x0 + rand() * (x1 - x0), y = y0 + rand() * (y1 - y0), a = rand() * 6.3, l = 2 + rand() * 6; ctx.strokeStyle = rand() < 0.5 ? 'rgba(232,226,210,0.5)' : 'rgba(96,84,60,0.35)'; ctx.lineWidth = 0.6 + rand() * 0.7; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke(); } };
  fibres(0, 0, w, h, w * h / 40);
  ctx.beginPath(); path(); ctx.strokeStyle = 'rgba(40,32,20,0.55)'; ctx.lineWidth = 1.6; ctx.stroke();      // 벗겨진 겉장의 가장자리
  ctx.restore();
  for (const [cx, cy, rx, ry] of t.peels) {
    ctx.save(); ctx.beginPath();
    for (let k = 0; k < 26; k++) { const a = k / 26 * 6.283, q = 0.75 + 0.25 * Math.sin(a * 3 + cx * 9) + (rand() - 0.5) * 0.35; ctx.lineTo((cx + Math.cos(a) * rx * q) * w, (cy + Math.sin(a) * ry * q) * h); }
    ctx.closePath(); pale(); ctx.strokeStyle = 'rgba(40,32,20,0.4)'; ctx.lineWidth = 1.2; ctx.stroke(); ctx.clip();
    fibres((cx - rx) * w, (cy - ry) * h, (cx + rx) * w, (cy + ry) * h, 30);
    ctx.restore();
  }
}

// PlaneGeometry(w, h) 대신 쓰는 찢어진 종이. uv는 온전한 종이의 0~1 그대로다. back: 뒷면 (유리 너머에서 본다)
export function tornPlane(w, h, name, back = false) {
  const t = TORN[name], g = new THREE.ShapeGeometry(new THREE.Shape(ragged(t.paper, t.seed, h / w).map(([x, y]) => new THREE.Vector2((x - 0.5) * w, (0.5 - y) * h)))).toNonIndexed();
  const pos = [...g.attributes.position.array], uv = [];
  for (let i = 0; i < pos.length; i += 3) uv.push(pos[i] / w + 0.5, pos[i + 1] / h + 0.5);
  if (t.fold && !back) {
    const [a, b, tip] = t.fold, [px, py] = t.ink.find((p) => p[2]);                 // 넘어온 귀퉁이는 종이 뒷면이라 속지 색: 찢긴 자리의 그림을 쓴다
    const V = ([x, y], z) => [(x - 0.5) * w, (0.5 - y) * h, z];
    for (const v of [V(a, 0.003), V(tip, 0.013), V(b, 0.003)]) pos.push(...v);
    for (const [x, y] of [[0.05, 0], [0.07, -0.01], [0.09, 0]]) uv.push(px + x, 1 - Math.max(0.01, py + 0.01 - y));
  }
  const out = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex([...Array(pos.length / 3).keys()]);
  out.computeVertexNormals();
  if (back) { for (let i = 0; i < out.index.count; i += 3) { const k = out.index.getX(i); out.index.setX(i, out.index.getX(i + 1)); out.index.setX(i + 1, k); } out.computeVertexNormals(); }
  return out;
}
